import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  ADMIN_AVATAR_PATH,
  buildInitialCategories,
  buildInitialCustomers,
  buildInitialOrdersAndPayments,
  buildInitialProducts,
} from './src/data/seedData.ts';
import type {
  AdminUser,
  Category,
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductStatus,
  StockLog,
} from './src/types/index.ts';

dotenv.config();

interface StoredAdmin extends AdminUser {
  passwordHash: string;
  createdAt: string;
}

interface DatabaseState {
  admins: StoredAdmin[];
  categories: Category[];
  products: Product[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  stockLogs: StockLog[];
}

interface AuthRequest extends Request {
  admin?: AdminUser;
  tokenJti?: string;
}

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'shopsphere-db.json');
const revokedTokens = new Set<string>();

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];
const PAYMENT_METHODS: PaymentMethod[] = [
  'UPI',
  'Cash on Delivery',
  'Credit Card',
  'Debit Card',
  'Net Banking',
];
const PAYMENT_STATUSES: PaymentStatus[] = ['Paid', 'Pending', 'Refunded', 'Failed'];
const PRODUCT_STATUSES: ProductStatus[] = ['Active', 'Inactive'];

function ensureSeededDb(): DatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      return {
        admins: Array.isArray(parsed.admins) ? parsed.admins : [],
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        products: Array.isArray(parsed.products) ? parsed.products : [],
        customers: Array.isArray(parsed.customers) ? parsed.customers : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        stockLogs: Array.isArray(parsed.stockLogs) ? parsed.stockLogs : [],
      };
    } catch {
      // Rebuild seed database if file is corrupted
    }
  }

  const ownerId = 'store_admin';
  const now = new Date().toISOString();
  const { orders, payments, stockLogs } = buildInitialOrdersAndPayments(ownerId);

  const initialState: DatabaseState = {
    admins: [],
    categories: buildInitialCategories(ownerId).map((c) => ({
      ...c,
      createdAt: now,
      updatedAt: now,
    })),
    products: buildInitialProducts(ownerId).map((p) => ({
      ...p,
      createdAt: now,
      updatedAt: now,
    })),
    customers: buildInitialCustomers(ownerId).map((c) => ({
      ...c,
      createdAt: now,
      updatedAt: now,
    })),
    orders: orders.map((o) => ({ ...o, createdAt: now, updatedAt: now })),
    payments: payments.map((p) => ({ ...p, createdAt: now, updatedAt: now })),
    stockLogs: stockLogs.map((l) => ({ ...l, createdAt: now })),
  };

  writeDb(initialState);
  return initialState;
}

function writeDb(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = path.resolve(DATA_DIR, `shopsphere-db.${process.pid}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

let dbState: DatabaseState = ensureSeededDb();

function generateId(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function signToken(admin: AdminUser): string {
  const payload = {
    uid: admin.uid,
    email: admin.email,
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): { uid: string; jti: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid?: string;
      jti?: string;
      exp?: number;
    };
    if (!payload.uid || !payload.jti || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    if (revokedTokens.has(payload.jti)) {
      return null;
    }
    return { uid: payload.uid, jti: payload.jti };
  } catch {
    return null;
  }
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    return;
  }
  const admin = dbState.admins.find((a) => a.uid === verified.uid);
  if (!admin) {
    res.status(401).json({ error: 'Admin account not found.' });
    return;
  }
  req.admin = {
    uid: admin.uid,
    fullName: admin.fullName,
    email: admin.email,
    role: admin.role,
    avatarUrl: admin.avatarUrl,
  };
  req.tokenJti = verified.jti;
  next();
}

function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.length > 150000) return '';
  if (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

function snapshotPayload() {
  const orders = [...dbState.orders].sort((a, b) =>
    b.orderDate.localeCompare(a.orderDate)
  );
  const payments = [...dbState.payments].sort((a, b) =>
    b.paymentDate.localeCompare(a.paymentDate)
  );
  const stockLogs = [...dbState.stockLogs].sort((a, b) =>
    b.loggedAt.localeCompare(a.loggedAt)
  );
  return {
    categories: dbState.categories,
    products: dbState.products,
    customers: dbState.customers,
    orders,
    payments,
    stockLogs,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // --- Auth Routes ---
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({ hasAdmin: dbState.admins.length > 0 });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Full name must be 2–100 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be 6–128 characters.' });
      return;
    }
    if (dbState.admins.some((a) => a.email === email)) {
      res.status(409).json({ error: 'An admin account with this email already exists.' });
      return;
    }

    const newAdmin: StoredAdmin = {
      uid: generateId('adm'),
      fullName,
      email,
      role: dbState.admins.length === 0 ? 'super_admin' : 'admin',
      avatarUrl: ADMIN_AVATAR_PATH,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    dbState.admins.push(newAdmin);
    writeDb(dbState);

    const publicUser: AdminUser = {
      uid: newAdmin.uid,
      fullName: newAdmin.fullName,
      email: newAdmin.email,
      role: newAdmin.role,
      avatarUrl: newAdmin.avatarUrl,
    };
    const token = signToken(publicUser);
    res.status(201).json({ token, user: publicUser });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const admin = dbState.admins.find((a) => a.email === email);
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const publicUser: AdminUser = {
      uid: admin.uid,
      fullName: admin.fullName,
      email: admin.email,
      role: admin.role,
      avatarUrl: admin.avatarUrl,
    };
    const token = signToken(publicUser);
    res.json({ token, user: publicUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({ user: req.admin });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res: Response) => {
    if (req.tokenJti) {
      revokedTokens.add(req.tokenJti);
    }
    res.json({ ok: true });
  });

  // --- Store Snapshot ---
  app.get('/api/store/snapshot', requireAuth, (_req: AuthRequest, res: Response) => {
    res.json(snapshotPayload());
  });

  // --- Categories CRUD ---
  app.post('/api/categories', requireAuth, (req: AuthRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const slug = typeof req.body?.slug === 'string' ? req.body.slug.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const colorToken =
      typeof req.body?.colorToken === 'string' ? req.body.colorToken.trim() : 'indigo';

    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Category name must be 2–60 characters.' });
      return;
    }
    if (!/^[a-z0-9-]+$/.test(slug) || slug.length < 2 || slug.length > 60) {
      res.status(400).json({ error: 'Invalid category slug.' });
      return;
    }

    const now = new Date().toISOString();
    const cat: Category = {
      id: generateId('cat'),
      ownerId: req.admin!.uid,
      name,
      slug,
      description: description.slice(0, 300),
      colorToken: colorToken.slice(0, 30),
      createdAt: now,
      updatedAt: now,
    };
    dbState.categories.push(cat);
    writeDb(dbState);
    res.status(201).json({ item: cat, snapshot: snapshotPayload() });
  });

  app.put('/api/categories/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const idx = dbState.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const slug = typeof req.body?.slug === 'string' ? req.body.slug.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const colorToken =
      typeof req.body?.colorToken === 'string' ? req.body.colorToken.trim() : 'indigo';

    if (name.length < 2 || name.length > 60 || !/^[a-z0-9-]+$/.test(slug)) {
      res.status(400).json({ error: 'Invalid category name or slug.' });
      return;
    }

    const updated: Category = {
      ...dbState.categories[idx],
      name,
      slug,
      description: description.slice(0, 300),
      colorToken: colorToken.slice(0, 30),
      updatedAt: new Date().toISOString(),
    };
    dbState.categories[idx] = updated;
    // Sync categoryName on products
    dbState.products = dbState.products.map((p) =>
      p.categoryId === updated.id ? { ...p, categoryName: updated.name } : p
    );
    writeDb(dbState);
    res.json({ item: updated, snapshot: snapshotPayload() });
  });

  app.delete('/api/categories/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const before = dbState.categories.length;
    dbState.categories = dbState.categories.filter((c) => c.id !== req.params.id);
    if (dbState.categories.length === before) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    writeDb(dbState);
    res.json({ snapshot: snapshotPayload() });
  });

  // --- Products CRUD & Stock ---
  app.post('/api/products', requireAuth, (req: AuthRequest, res: Response) => {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const sku = typeof b.sku === 'string' ? b.sku.trim() : '';
    const categoryId = typeof b.categoryId === 'string' ? b.categoryId : '';
    const brand = typeof b.brand === 'string' ? b.brand.trim() : '';
    const description = typeof b.description === 'string' ? b.description.trim() : '';
    const price = Number(b.price);
    const discountPrice = Number(b.discountPrice || 0);
    const stock = Math.floor(Number(b.stock));
    const lowStockThreshold = Math.floor(Number(b.lowStockThreshold ?? 10));
    const status: ProductStatus = PRODUCT_STATUSES.includes(b.status) ? b.status : 'Active';
    const imageUrl = sanitizeImageUrl(b.imageUrl);

    if (name.length < 2 || name.length > 120) {
      res.status(400).json({ error: 'Product name must be 2–120 characters.' });
      return;
    }
    if (!/^[a-zA-Z0-9\-_]{2,40}$/.test(sku)) {
      res.status(400).json({ error: 'Invalid SKU format.' });
      return;
    }
    if (!Number.isFinite(price) || price < 0 || discountPrice < 0 || discountPrice > price) {
      res.status(400).json({ error: 'Invalid price or discount price.' });
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      res.status(400).json({ error: 'Stock cannot be negative.' });
      return;
    }

    const cat = dbState.categories.find((c) => c.id === categoryId);
    const now = new Date().toISOString();
    const product: Product = {
      id: generateId('prod'),
      ownerId: req.admin!.uid,
      sku,
      name,
      categoryId,
      categoryName: cat?.name || String(b.categoryName || 'Uncategorized'),
      brand: brand.slice(0, 60) || 'ShopSphere',
      description: description.slice(0, 1000),
      price,
      discountPrice,
      stock,
      lowStockThreshold: Math.max(0, lowStockThreshold),
      status,
      imageUrl,
      soldCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    dbState.products.push(product);

    if (stock > 0) {
      dbState.stockLogs.push({
        id: generateId('log'),
        ownerId: req.admin!.uid,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        changeAmount: stock,
        previousStock: 0,
        newStock: stock,
        reason: 'Initial Product Stock',
        orderId: '',
        loggedAt: now,
        createdAt: now,
      });
    }

    writeDb(dbState);
    res.status(201).json({ item: product, snapshot: snapshotPayload() });
  });

  app.put('/api/products/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const idx = dbState.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const existing = dbState.products[idx];
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const sku = typeof b.sku === 'string' ? b.sku.trim() : '';
    const categoryId = typeof b.categoryId === 'string' ? b.categoryId : existing.categoryId;
    const brand = typeof b.brand === 'string' ? b.brand.trim() : '';
    const description = typeof b.description === 'string' ? b.description.trim() : '';
    const price = Number(b.price);
    const discountPrice = Number(b.discountPrice || 0);
    const stock = Math.floor(Number(b.stock));
    const lowStockThreshold = Math.floor(Number(b.lowStockThreshold ?? existing.lowStockThreshold));
    const status: ProductStatus = PRODUCT_STATUSES.includes(b.status) ? b.status : existing.status;
    const imageUrl = sanitizeImageUrl(b.imageUrl) || existing.imageUrl;

    if (name.length < 2 || !/^[a-zA-Z0-9\-_]{2,40}$/.test(sku)) {
      res.status(400).json({ error: 'Invalid product name or SKU.' });
      return;
    }
    if (!Number.isFinite(price) || price < 0 || discountPrice < 0 || discountPrice > price) {
      res.status(400).json({ error: 'Invalid price or discount price.' });
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      res.status(400).json({ error: 'Stock cannot be negative.' });
      return;
    }

    const cat = dbState.categories.find((c) => c.id === categoryId);
    const now = new Date().toISOString();
    const updated: Product = {
      ...existing,
      sku,
      name,
      categoryId,
      categoryName: cat?.name || existing.categoryName,
      brand: brand.slice(0, 60) || existing.brand,
      description: description.slice(0, 1000),
      price,
      discountPrice,
      stock,
      lowStockThreshold: Math.max(0, lowStockThreshold),
      status,
      imageUrl,
      updatedAt: now,
    };
    dbState.products[idx] = updated;

    const delta = stock - existing.stock;
    if (delta !== 0) {
      dbState.stockLogs.push({
        id: generateId('log'),
        ownerId: req.admin!.uid,
        productId: updated.id,
        productName: updated.name,
        sku: updated.sku,
        changeAmount: delta,
        previousStock: existing.stock,
        newStock: stock,
        reason: delta > 0 ? 'Manual Stock Increase (Product Edit)' : 'Manual Stock Adjustment (Product Edit)',
        orderId: '',
        loggedAt: now,
        createdAt: now,
      });
    }

    writeDb(dbState);
    res.json({ item: updated, snapshot: snapshotPayload() });
  });

  app.post('/api/products/:id/stock', requireAuth, (req: AuthRequest, res: Response) => {
    const idx = dbState.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const existing = dbState.products[idx];
    const newStock = Math.floor(Number(req.body?.newStock));
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 160)
        : 'Manual Stock Update';

    if (!Number.isFinite(newStock) || newStock < 0) {
      res.status(400).json({ error: 'Stock must be a non-negative number.' });
      return;
    }

    const delta = newStock - existing.stock;
    const now = new Date().toISOString();
    if (delta !== 0) {
      dbState.products[idx] = { ...existing, stock: newStock, updatedAt: now };
      dbState.stockLogs.push({
        id: generateId('log'),
        ownerId: req.admin!.uid,
        productId: existing.id,
        productName: existing.name,
        sku: existing.sku,
        changeAmount: delta,
        previousStock: existing.stock,
        newStock,
        reason,
        orderId: '',
        loggedAt: now,
        createdAt: now,
      });
      writeDb(dbState);
    }
    res.json({ snapshot: snapshotPayload() });
  });

  app.delete('/api/products/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const before = dbState.products.length;
    dbState.products = dbState.products.filter((p) => p.id !== req.params.id);
    if (dbState.products.length === before) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    writeDb(dbState);
    res.json({ snapshot: snapshotPayload() });
  });

  // --- Customers CRUD ---
  app.post('/api/customers', requireAuth, (req: AuthRequest, res: Response) => {
    const b = req.body || {};
    const fullName = typeof b.fullName === 'string' ? b.fullName.trim() : '';
    const email = typeof b.email === 'string' ? b.email.trim() : '';
    const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
    const city = typeof b.city === 'string' ? b.city.trim() : '';
    const state = typeof b.state === 'string' ? b.state.trim() : '';
    const address = typeof b.address === 'string' ? b.address.trim() : '';
    const registrationDate =
      typeof b.registrationDate === 'string' && b.registrationDate
        ? b.registrationDate
        : new Date().toISOString().slice(0, 10);

    if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length < 7) {
      res.status(400).json({ error: 'Invalid customer name, email, or phone.' });
      return;
    }

    const now = new Date().toISOString();
    const customer: Customer = {
      id: generateId('cust'),
      ownerId: req.admin!.uid,
      customerCode: `CUST-${1001 + dbState.customers.length}`,
      fullName,
      email,
      phone,
      city,
      state,
      address,
      registrationDate,
      isFictionalSample: Boolean(b.isFictionalSample),
      createdAt: now,
      updatedAt: now,
    };
    dbState.customers.push(customer);
    writeDb(dbState);
    res.status(201).json({ item: customer, snapshot: snapshotPayload() });
  });

  app.put('/api/customers/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const idx = dbState.customers.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    const existing = dbState.customers[idx];
    const b = req.body || {};
    const fullName = typeof b.fullName === 'string' ? b.fullName.trim() : '';
    const email = typeof b.email === 'string' ? b.email.trim() : '';
    const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
    const city = typeof b.city === 'string' ? b.city.trim() : '';
    const state = typeof b.state === 'string' ? b.state.trim() : '';
    const address = typeof b.address === 'string' ? b.address.trim() : '';
    const registrationDate =
      typeof b.registrationDate === 'string' && b.registrationDate
        ? b.registrationDate
        : existing.registrationDate;

    if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Invalid customer details.' });
      return;
    }

    const updated: Customer = {
      ...existing,
      fullName,
      email,
      phone,
      city,
      state,
      address,
      registrationDate,
      updatedAt: new Date().toISOString(),
    };
    dbState.customers[idx] = updated;
    writeDb(dbState);
    res.json({ item: updated, snapshot: snapshotPayload() });
  });

  app.delete('/api/customers/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const before = dbState.customers.length;
    dbState.customers = dbState.customers.filter((c) => c.id !== req.params.id);
    if (dbState.customers.length === before) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    writeDb(dbState);
    res.json({ snapshot: snapshotPayload() });
  });

  // --- Orders CRUD + Atomic Inventory & Payment Sync ---
  app.post('/api/orders', requireAuth, (req: AuthRequest, res: Response) => {
    const b = req.body || {};
    const customer = dbState.customers.find((c) => c.id === b.customerId);
    if (!customer) {
      res.status(400).json({ error: 'Valid customer is required.' });
      return;
    }
    const rawItems = Array.isArray(b.items) ? (b.items as OrderItem[]) : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ error: 'Order must contain 1–30 items.' });
      return;
    }

    const status: OrderStatus = ORDER_STATUSES.includes(b.status) ? b.status : 'Pending';
    const paymentMethod: PaymentMethod = PAYMENT_METHODS.includes(b.paymentMethod)
      ? b.paymentMethod
      : 'UPI';
    const paymentStatus: PaymentStatus = PAYMENT_STATUSES.includes(b.paymentStatus)
      ? b.paymentStatus
      : 'Pending';

    const cleanItems: OrderItem[] = [];
    for (const item of rawItems) {
      const prod = dbState.products.find((p) => p.id === item.productId);
      const qty = Math.floor(Number(item.quantity));
      if (!prod || !Number.isFinite(qty) || qty < 1) {
        res.status(400).json({ error: 'Invalid product or quantity in order.' });
        return;
      }
      if (status !== 'Cancelled' && qty > prod.stock) {
        res.status(400).json({
          error: `Insufficient inventory for ${prod.name}: requested ${qty}, available ${prod.stock}.`,
        });
        return;
      }
      const unitPrice = prod.discountPrice > 0 ? prod.discountPrice : prod.price;
      cleanItems.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: qty,
        unitPrice,
        lineTotal: unitPrice * qty,
      });
    }

    const subtotal = cleanItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const discountAmount = Math.min(Math.max(0, Number(b.discountAmount) || 0), subtotal);
    const finalAmount = Math.max(0, subtotal - discountAmount);
    const shouldDeduct = status !== 'Pending' && status !== 'Cancelled';
    const now = new Date().toISOString();
    const orderNumber =
      typeof b.orderNumber === 'string' && b.orderNumber.trim()
        ? b.orderNumber.trim().slice(0, 32)
        : `ORD-2026-${1001 + dbState.orders.length}`;
    const orderDate =
      typeof b.orderDate === 'string' && b.orderDate ? b.orderDate : now.slice(0, 10);
    const orderId = generateId('ord');

    const timeline = [
      { status: 'Pending', timestamp: now, note: 'Order created in ShopSphere admin' },
    ];
    if (status !== 'Pending') {
      timeline.push({
        status,
        timestamp: now,
        note:
          status === 'Cancelled'
            ? 'Order marked cancelled'
            : `Order ${status.toLowerCase()} and inventory reserved`,
      });
    }

    const order: Order = {
      id: orderId,
      ownerId: req.admin!.uid,
      orderNumber,
      customerId: customer.id,
      customerName: customer.fullName,
      customerCity: customer.city,
      items: cleanItems,
      subtotal,
      discountAmount,
      finalAmount,
      status,
      paymentMethod,
      paymentStatus,
      stockDeducted: shouldDeduct,
      orderDate,
      notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 400) : '',
      timeline,
      createdAt: now,
      updatedAt: now,
    };

    const paySuffix = orderNumber.split('-').pop() || String(1001 + dbState.payments.length);
    const payment: Payment = {
      id: generateId('pay'),
      ownerId: req.admin!.uid,
      paymentCode: `PAY-2026-${paySuffix}`,
      orderId,
      orderNumber,
      customerId: customer.id,
      customerName: customer.fullName,
      method: paymentMethod,
      amount: finalAmount,
      paymentDate: orderDate,
      status: paymentStatus,
      referenceNote: `Simulated ${paymentMethod} ref #SIM-${paySuffix}`,
      createdAt: now,
      updatedAt: now,
    };

    if (shouldDeduct) {
      for (const item of cleanItems) {
        const pIdx = dbState.products.findIndex((p) => p.id === item.productId);
        const prod = dbState.products[pIdx];
        const newStock = Math.max(0, prod.stock - item.quantity);
        dbState.products[pIdx] = {
          ...prod,
          stock: newStock,
          soldCount: prod.soldCount + item.quantity,
          updatedAt: now,
        };
        dbState.stockLogs.push({
          id: generateId('log'),
          ownerId: req.admin!.uid,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          changeAmount: -item.quantity,
          previousStock: prod.stock,
          newStock,
          reason: `Order Confirmed (${orderNumber})`,
          orderId,
          loggedAt: now,
          createdAt: now,
        });
      }
    }

    dbState.orders.push(order);
    dbState.payments.push(payment);
    writeDb(dbState);
    res.status(201).json({ item: order, snapshot: snapshotPayload() });
  });

  app.put('/api/orders/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const idx = dbState.orders.findIndex((o) => o.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const existing = dbState.orders[idx];
    if (existing.status === 'Delivered' || existing.status === 'Cancelled') {
      res.status(400).json({ error: 'Delivered or cancelled orders cannot be edited.' });
      return;
    }

    const b = req.body || {};
    const newStatus: OrderStatus = ORDER_STATUSES.includes(b.status)
      ? b.status
      : existing.status;
    const newPaymentMethod: PaymentMethod = PAYMENT_METHODS.includes(b.paymentMethod)
      ? b.paymentMethod
      : existing.paymentMethod;
    const newPaymentStatus: PaymentStatus = PAYMENT_STATUSES.includes(b.paymentStatus)
      ? b.paymentStatus
      : existing.paymentStatus;

    const rawItems = Array.isArray(b.items) ? (b.items as OrderItem[]) : existing.items;
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ error: 'Order must contain 1–30 items.' });
      return;
    }

    const cleanItems: OrderItem[] = [];
    for (const item of rawItems) {
      const prod = dbState.products.find((p) => p.id === item.productId);
      const qty = Math.floor(Number(item.quantity));
      if (!prod || !Number.isFinite(qty) || qty < 1) {
        res.status(400).json({ error: 'Invalid product item in order.' });
        return;
      }
      const unitPrice = prod.discountPrice > 0 ? prod.discountPrice : prod.price;
      cleanItems.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: qty,
        unitPrice,
        lineTotal: unitPrice * qty,
      });
    }

    const shouldHaveDeducted = newStatus !== 'Pending' && newStatus !== 'Cancelled';
    const stockDeltas = new Map<string, number>();

    if (existing.stockDeducted) {
      for (const oldItem of existing.items) {
        stockDeltas.set(
          oldItem.productId,
          (stockDeltas.get(oldItem.productId) || 0) + oldItem.quantity
        );
      }
    }
    if (shouldHaveDeducted) {
      for (const nextItem of cleanItems) {
        stockDeltas.set(
          nextItem.productId,
          (stockDeltas.get(nextItem.productId) || 0) - nextItem.quantity
        );
      }
    }

    // Validate stock availability before applying deltas
    for (const [productId, delta] of stockDeltas.entries()) {
      if (delta < 0) {
        const prod = dbState.products.find((p) => p.id === productId);
        if (!prod || prod.stock + delta < 0) {
          res.status(400).json({
            error: `Insufficient stock for ${prod?.name || productId}.`,
          });
          return;
        }
      }
    }

    const now = new Date().toISOString();
    const subtotal = cleanItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const discountAmount = Math.min(Math.max(0, Number(b.discountAmount) || 0), subtotal);
    const finalAmount = Math.max(0, subtotal - discountAmount);

    const nextTimeline = [...existing.timeline];
    if (newStatus !== existing.status) {
      nextTimeline.push({
        status: newStatus,
        timestamp: now,
        note:
          newStatus === 'Cancelled'
            ? 'Order cancelled and reserved stock restored'
            : `Status updated to ${newStatus}`,
      });
    }

    for (const [productId, delta] of stockDeltas.entries()) {
      if (delta === 0) continue;
      const pIdx = dbState.products.findIndex((p) => p.id === productId);
      if (pIdx === -1) continue;
      const prod = dbState.products[pIdx];
      const newStock = Math.max(0, prod.stock + delta);
      dbState.products[pIdx] = {
        ...prod,
        stock: newStock,
        soldCount: Math.max(0, prod.soldCount - delta),
        updatedAt: now,
      };
      dbState.stockLogs.push({
        id: generateId('log'),
        ownerId: req.admin!.uid,
        productId,
        productName: prod.name,
        sku: prod.sku,
        changeAmount: delta,
        previousStock: prod.stock,
        newStock,
        reason:
          delta < 0
            ? `Order Confirmed (${existing.orderNumber})`
            : `Stock Restored (${existing.orderNumber})`,
        orderId: existing.id,
        loggedAt: now,
        createdAt: now,
      });
    }

    dbState.orders[idx] = {
      ...existing,
      items: cleanItems,
      subtotal,
      discountAmount,
      finalAmount,
      status: newStatus,
      paymentMethod: newPaymentMethod,
      paymentStatus: newPaymentStatus,
      stockDeducted: shouldHaveDeducted,
      notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 400) : existing.notes,
      timeline: nextTimeline.slice(-12),
      updatedAt: now,
    };

    const payIdx = dbState.payments.findIndex((p) => p.orderId === existing.id);
    if (payIdx !== -1) {
      dbState.payments[payIdx] = {
        ...dbState.payments[payIdx],
        method: newPaymentMethod,
        amount: finalAmount,
        status: newPaymentStatus,
        referenceNote: `Simulated ${newPaymentMethod} ref (${newStatus})`,
        updatedAt: now,
      };
    }

    writeDb(dbState);
    res.json({ item: dbState.orders[idx], snapshot: snapshotPayload() });
  });

  app.delete('/api/orders/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const target = dbState.orders.find((o) => o.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const now = new Date().toISOString();
    if (
      target.stockDeducted &&
      target.status !== 'Delivered' &&
      target.status !== 'Cancelled'
    ) {
      for (const item of target.items) {
        const pIdx = dbState.products.findIndex((p) => p.id === item.productId);
        if (pIdx === -1) continue;
        const prod = dbState.products[pIdx];
        const newStock = prod.stock + item.quantity;
        dbState.products[pIdx] = {
          ...prod,
          stock: newStock,
          soldCount: Math.max(0, prod.soldCount - item.quantity),
          updatedAt: now,
        };
        dbState.stockLogs.push({
          id: generateId('log'),
          ownerId: req.admin!.uid,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          changeAmount: item.quantity,
          previousStock: prod.stock,
          newStock,
          reason: `Order Deleted (${target.orderNumber})`,
          orderId: target.id,
          loggedAt: now,
          createdAt: now,
        });
      }
    }
    dbState.orders = dbState.orders.filter((o) => o.id !== req.params.id);
    dbState.payments = dbState.payments.filter((p) => p.orderId !== req.params.id);
    writeDb(dbState);
    res.json({ snapshot: snapshotPayload() });
  });

  // --- Payments Update ---
  app.put('/api/payments/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const idx = dbState.payments.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    const existing = dbState.payments[idx];
    const b = req.body || {};
    const method: PaymentMethod = PAYMENT_METHODS.includes(b.method)
      ? b.method
      : existing.method;
    const status: PaymentStatus = PAYMENT_STATUSES.includes(b.status)
      ? b.status
      : existing.status;
    const referenceNote =
      typeof b.referenceNote === 'string'
        ? b.referenceNote.trim().slice(0, 120)
        : existing.referenceNote;

    dbState.payments[idx] = {
      ...existing,
      method,
      status,
      referenceNote,
      updatedAt: new Date().toISOString(),
    };
    writeDb(dbState);
    res.json({ item: dbState.payments[idx], snapshot: snapshotPayload() });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // --- Frontend Serving (Dev Vite Middleware vs Production Static) ---
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShopSphere server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
