import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  UPLOADS_DIR,
  generateId,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  loadDatabase,
  resetCatalogSampleData,
  saveDatabase,
  saveImageDataUrl,
  toPublicAdmin,
  verifyPassword,
  type StoredAdminRecord,
} from './server/db.ts';
import type { OrderItem, OrderStatus, StockEventType } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE_NAME = 'shopsphere_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const ADMIN_AVATAR_PATH = '/src/assets/images/admin_profile_avatar_1798221593631.jpg';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

// Security headers (no X-Frame-Options so AI Studio preview iframe works seamlessly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Initialize database immediately
loadDatabase();

interface AuthenticatedRequest extends Request {
  admin?: StoredAdminRecord;
  sessionTokenHash?: string;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  if (isSecureRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`
    );
  }
}

function clearSessionCookie(req: Request, res: Response): void {
  if (isSecureRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
  }
}

function extractToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, viaCookie: true };
  return { token: null, viaCookie: false };
}

function requireCsrfForCookieMutations(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  const { viaCookie } = extractToken(req);
  if (!viaCookie) {
    next();
    return;
  }
  const requestedWith = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  const originMatches =
    typeof origin === 'string' &&
    typeof host === 'string' &&
    (() => {
      try {
        return new URL(origin).host === host;
      } catch {
        return false;
      }
    })();

  if (requestedWith === 'ShopSphere' || originMatches) {
    next();
    return;
  }
  res.status(403).json({ error: 'Request verification failed.' });
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { token } = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const db = loadDatabase();
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const session = db.sessions.find(
    (s) => s.tokenHash === tokenHash && new Date(s.expiresAt).getTime() > now
  );
  if (!session) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const admin = db.admins.find((a) => a.id === session.adminId);
  if (!admin) {
    res.status(401).json({ error: 'Account not found. Please sign in again.' });
    return;
  }
  req.admin = admin;
  req.sessionTokenHash = tokenHash;
  next();
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/') || url.startsWith('/api/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getEffectivePrice(price: number, discountPrice: number | null): number {
  return discountPrice !== null && discountPrice > 0 && discountPrice < price ? discountPrice : price;
}

const STOCK_DEDUCTED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
]);

// --- Validation Schemas ---
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  role: z.enum(['Administrator', 'Store Manager']).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  avatarUrl: z.string().trim().max(400),
});

const categorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is required.').max(60),
  description: z.string().trim().max(260).optional().default(''),
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Select a valid color.')
    .optional()
    .default('#1D3773'),
});

const productSchema = z.object({
  sku: z.string().trim().min(2, 'SKU is required.').max(40),
  name: z.string().trim().min(2, 'Product name is required.').max(100),
  categoryId: z.string().trim().min(1, 'Please select a category.'),
  brand: z.string().trim().min(1, 'Brand name is required.').max(60),
  description: z.string().trim().max(600).optional().default(''),
  price: z.number().finite().positive('Price must be greater than zero.').max(10000000),
  discountPrice: z.number().finite().positive().max(10000000).nullable().optional().default(null),
  stock: z.number().int().min(0, 'Stock cannot be negative.').max(1000000),
  lowStockThreshold: z.number().int().min(1).max(10000).optional().default(10),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
  imageUrl: z.string().trim().max(400).optional().default(''),
});

const customerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(100),
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  phone: z
    .string()
    .trim()
    .min(7, 'Please enter a valid phone number.')
    .max(24),
  city: z.string().trim().min(2, 'City is required.').max(60),
  state: z.string().trim().min(2, 'State is required.').max(60),
  address: z.string().trim().min(5, 'Address is required.').max(260),
  isFictional: z.boolean().optional().default(false),
});

const orderItemInputSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.number().int().min(1, 'Quantity must be at least 1.').max(10000),
});

const orderCreateSchema = z.object({
  customerId: z.string().trim().min(1, 'Please select a customer.'),
  items: z.array(orderItemInputSchema).min(1, 'Add at least one product to the order.'),
  discountType: z.enum(['flat', 'percent']).optional().default('flat'),
  discountValue: z.number().finite().min(0).max(10000000).optional().default(0),
  status: z
    .enum(['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'])
    .optional()
    .default('Pending'),
  paymentMethod: z.enum([
    'UPI',
    'Cash on Delivery',
    'Credit Card',
    'Debit Card',
    'Net Banking',
  ]),
  paymentStatus: z.enum(['Pending', 'Paid', 'Failed', 'Refunded']).optional().default('Pending'),
  shippingAddress: z.string().trim().max(260).optional(),
  notes: z.string().trim().max(300).optional().default(''),
});

const orderUpdateSchema = z.object({
  customerId: z.string().trim().min(1).optional(),
  items: z.array(orderItemInputSchema).min(1).optional(),
  discountType: z.enum(['flat', 'percent']).optional(),
  discountValue: z.number().finite().min(0).max(10000000).optional(),
  status: z
    .enum(['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'])
    .optional(),
  paymentMethod: z
    .enum(['UPI', 'Cash on Delivery', 'Credit Card', 'Debit Card', 'Net Banking'])
    .optional(),
  shippingAddress: z.string().trim().max(260).optional(),
  notes: z.string().trim().max(300).optional(),
});

const paymentCreateSchema = z.object({
  orderId: z.string().trim().min(1),
  method: z.enum(['UPI', 'Cash on Delivery', 'Credit Card', 'Debit Card', 'Net Banking']),
  status: z.enum(['Pending', 'Paid', 'Failed', 'Refunded']).default('Paid'),
  referenceNote: z.string().trim().max(240).optional().default(''),
});

const paymentUpdateSchema = z.object({
  method: z
    .enum(['UPI', 'Cash on Delivery', 'Credit Card', 'Debit Card', 'Net Banking'])
    .optional(),
  status: z.enum(['Pending', 'Paid', 'Failed', 'Refunded']).optional(),
  referenceNote: z.string().trim().max(240).optional(),
});

const inventoryAdjustSchema = z.object({
  productId: z.string().trim().min(1),
  mode: z.enum(['set', 'delta']),
  value: z.number().int().min(-100000).max(100000),
  type: z.enum(['restock', 'adjustment', 'damage']),
  reason: z.string().trim().min(2, 'Please provide a brief reason.').max(200),
});

function formatZodError(error: z.ZodError): string {
  return error.issues[0]?.message || 'Invalid request data.';
}

app.use('/api', requireCsrfForCookieMutations);

// --- Public Uploaded Image Serving (Path Traversal Safe) ---
app.get('/api/uploads/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  if (!/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid file name.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.sendFile(resolved);
});

// --- Health Check (for Render) ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// --- Auth Routes ---
app.get('/api/auth/status', (_req, res) => {
  const db = loadDatabase();
  res.json({
    hasAdmin: db.admins.length > 0,
    adminCount: db.admins.length,
  });
});

app.post('/api/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const emailLower = parsed.data.email.toLowerCase();
  if (db.admins.some((a) => a.email.toLowerCase() === emailLower)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const isFirstAdmin = db.admins.length === 0;
  const admin: StoredAdminRecord = {
    id: generateId('adm'),
    name: parsed.data.name,
    email: emailLower,
    role: isFirstAdmin ? 'Administrator' : parsed.data.role || 'Store Manager',
    createdAt: now,
    avatarUrl: ADMIN_AVATAR_PATH,
    passwordHash: hashPassword(parsed.data.password),
  };
  db.admins.push(admin);

  const token = generateSessionToken();
  db.sessions.push({
    tokenHash: hashSessionToken(token),
    adminId: admin.id,
    createdAt: now,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  });
  saveDatabase(db);
  setSessionCookie(req, res, token);

  res.status(201).json({
    user: toPublicAdmin(admin),
    token,
  });
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const emailLower = parsed.data.email.toLowerCase();
  const admin = db.admins.find((a) => a.email.toLowerCase() === emailLower);
  if (!admin || !verifyPassword(parsed.data.password, admin.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const now = new Date().toISOString();
  const token = generateSessionToken();
  db.sessions.push({
    tokenHash: hashSessionToken(token),
    adminId: admin.id,
    createdAt: now,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  });
  // Trim stale sessions
  const nowMs = Date.now();
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > nowMs);
  saveDatabase(db);
  setSessionCookie(req, res, token);

  res.json({
    user: toPublicAdmin(admin),
    token,
  });
});

app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
  const { token } = extractToken(req);
  if (token) {
    const db = loadDatabase();
    const hash = hashSessionToken(token);
    db.sessions = db.sessions.filter((s) => s.tokenHash !== hash);
    saveDatabase(db);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: toPublicAdmin(req.admin!) });
});

app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  if (!isSafeImageUrl(parsed.data.avatarUrl)) {
    res.status(400).json({ error: 'Invalid image URL. Upload a PNG/JPEG/WebP image or use an HTTP(S) link.' });
    return;
  }
  const db = loadDatabase();
  const admin = db.admins.find((a) => a.id === req.admin!.id);
  if (!admin) {
    res.status(404).json({ error: 'Admin account not found.' });
    return;
  }
  admin.name = parsed.data.name;
  admin.avatarUrl = parsed.data.avatarUrl;
  saveDatabase(db);
  res.json({ user: toPublicAdmin(admin) });
});

// --- Protected Store Data Endpoints ---
app.get('/api/bootstrap', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json({
    categories: db.categories,
    products: db.products,
    customers: db.customers,
    orders: db.orders,
    payments: db.payments,
    stockHistory: db.stockHistory,
  });
});

app.post('/api/uploads', requireAuth, (req, res) => {
  const body = z
    .object({ dataUrl: z.string().min(20).max(3_200_000) })
    .safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: 'Invalid image payload.' });
    return;
  }
  try {
    const url = saveImageDataUrl(body.data.dataUrl);
    res.status(201).json({ url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed.' });
  }
});

// --- Categories CRUD ---
app.get('/api/categories', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json(db.categories);
});

app.post('/api/categories', requireAuth, (req, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const slug = slugify(parsed.data.name);
  if (db.categories.some((c) => c.slug === slug)) {
    res.status(409).json({ error: 'A category with that name already exists.' });
    return;
  }
  const now = new Date().toISOString();
  const category = {
    id: generateId('cat'),
    name: parsed.data.name,
    slug,
    description: parsed.data.description,
    colorHex: parsed.data.colorHex,
    createdAt: now,
    updatedAt: now,
  };
  db.categories.push(category);
  saveDatabase(db);
  res.status(201).json(category);
});

app.put('/api/categories/:id', requireAuth, (req, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const category = db.categories.find((c) => c.id === req.params.id);
  if (!category) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  const newSlug = slugify(parsed.data.name);
  if (db.categories.some((c) => c.id !== category.id && c.slug === newSlug)) {
    res.status(409).json({ error: 'Another category already uses this name.' });
    return;
  }
  category.name = parsed.data.name;
  category.slug = newSlug;
  category.description = parsed.data.description;
  category.colorHex = parsed.data.colorHex;
  category.updatedAt = new Date().toISOString();
  saveDatabase(db);
  res.json(category);
});

app.delete('/api/categories/:id', requireAuth, (req, res) => {
  const db = loadDatabase();
  const idx = db.categories.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  const linkedCount = db.products.filter((p) => p.categoryId === req.params.id).length;
  if (linkedCount > 0) {
    res.status(409).json({
      error: `Cannot delete this category while ${linkedCount} product${linkedCount === 1 ? '' : 's'} belong to it. Reassign or remove them first.`,
    });
    return;
  }
  db.categories.splice(idx, 1);
  saveDatabase(db);
  res.json({ ok: true });
});

// --- Products CRUD ---
app.get('/api/products', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json(db.products);
});

app.post('/api/products', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  if (!db.categories.some((c) => c.id === parsed.data.categoryId)) {
    res.status(400).json({ error: 'Selected category does not exist.' });
    return;
  }
  if (
    parsed.data.discountPrice !== null &&
    parsed.data.discountPrice >= parsed.data.price
  ) {
    res.status(400).json({ error: 'Discount price must be lower than the regular price.' });
    return;
  }
  if (!isSafeImageUrl(parsed.data.imageUrl)) {
    res.status(400).json({ error: 'Invalid image URL. Use HTTP(S) or upload an image file.' });
    return;
  }
  if (db.products.some((p) => p.sku.toLowerCase() === parsed.data.sku.toLowerCase())) {
    res.status(409).json({ error: 'A product with this SKU already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const product = {
    id: generateId('prod'),
    ...parsed.data,
    createdAt: now,
    updatedAt: now,
  };
  db.products.unshift(product);
  db.stockHistory.unshift({
    id: generateId('sh'),
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    type: 'initial',
    previousStock: 0,
    newStock: product.stock,
    delta: product.stock,
    reason: 'New product created',
    actor: req.admin!.name,
    createdAt: now,
  });
  db.counters.productSeq += 1;
  saveDatabase(db);
  res.status(201).json(product);
});

app.put('/api/products/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  if (!db.categories.some((c) => c.id === parsed.data.categoryId)) {
    res.status(400).json({ error: 'Selected category does not exist.' });
    return;
  }
  if (
    parsed.data.discountPrice !== null &&
    parsed.data.discountPrice >= parsed.data.price
  ) {
    res.status(400).json({ error: 'Discount price must be lower than the regular price.' });
    return;
  }
  if (!isSafeImageUrl(parsed.data.imageUrl)) {
    res.status(400).json({ error: 'Invalid image URL. Use HTTP(S) or upload an image file.' });
    return;
  }
  if (
    db.products.some(
      (p) => p.id !== product.id && p.sku.toLowerCase() === parsed.data.sku.toLowerCase()
    )
  ) {
    res.status(409).json({ error: 'Another product already uses this SKU.' });
    return;
  }

  const prevStock = product.stock;
  const now = new Date().toISOString();
  Object.assign(product, parsed.data, { updatedAt: now });

  if (prevStock !== product.stock) {
    db.stockHistory.unshift({
      id: generateId('sh'),
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      type: product.stock > prevStock ? 'restock' : 'adjustment',
      previousStock: prevStock,
      newStock: product.stock,
      delta: product.stock - prevStock,
      reason: 'Updated via product editor',
      actor: req.admin!.name,
      createdAt: now,
    });
  }

  saveDatabase(db);
  res.json(product);
});

app.delete('/api/products/:id', requireAuth, (req, res) => {
  const db = loadDatabase();
  const idx = db.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const activeOrderRef = db.orders.some(
    (o) =>
      o.status !== 'Cancelled' &&
      o.status !== 'Delivered' &&
      o.items.some((item) => item.productId === req.params.id)
  );
  if (activeOrderRef) {
    res.status(409).json({
      error: 'Cannot delete this product because it is part of an active order.',
    });
    return;
  }
  db.products.splice(idx, 1);
  saveDatabase(db);
  res.json({ ok: true });
});

// --- Customers CRUD ---
app.get('/api/customers', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json(db.customers);
});

app.post('/api/customers', requireAuth, (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const emailLower = parsed.data.email.toLowerCase();
  if (db.customers.some((c) => c.email.toLowerCase() === emailLower)) {
    res.status(409).json({ error: 'A customer with this email already exists.' });
    return;
  }
  const now = new Date().toISOString();
  const customer = {
    id: generateId('cust'),
    customerCode: `CUST-${db.counters.customerSeq}`,
    ...parsed.data,
    email: emailLower,
    registrationDate: now,
    createdAt: now,
    updatedAt: now,
  };
  db.counters.customerSeq += 1;
  db.customers.unshift(customer);
  saveDatabase(db);
  res.status(201).json(customer);
});

app.put('/api/customers/:id', requireAuth, (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const customer = db.customers.find((c) => c.id === req.params.id);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  const emailLower = parsed.data.email.toLowerCase();
  if (db.customers.some((c) => c.id !== customer.id && c.email.toLowerCase() === emailLower)) {
    res.status(409).json({ error: 'Another customer already uses this email.' });
    return;
  }
  Object.assign(customer, parsed.data, { email: emailLower, updatedAt: new Date().toISOString() });
  // Keep customer display name synchronized in orders/payments
  for (const order of db.orders) {
    if (order.customerId === customer.id) order.customerName = customer.fullName;
  }
  for (const payment of db.payments) {
    if (payment.customerId === customer.id) payment.customerName = customer.fullName;
  }
  saveDatabase(db);
  res.json(customer);
});

app.delete('/api/customers/:id', requireAuth, (req, res) => {
  const db = loadDatabase();
  const idx = db.customers.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  const hasOpenOrders = db.orders.some(
    (o) => o.customerId === req.params.id && o.status !== 'Cancelled' && o.status !== 'Delivered'
  );
  if (hasOpenOrders) {
    res.status(409).json({
      error: 'Cannot delete a customer with open orders. Deliver or cancel them first.',
    });
    return;
  }
  db.customers.splice(idx, 1);
  saveDatabase(db);
  res.json({ ok: true });
});

// --- Orders CRUD + Inventory Sync ---
app.get('/api/orders', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json(db.orders);
});

app.post('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = orderCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const customer = db.customers.find((c) => c.id === parsed.data.customerId);
  if (!customer) {
    res.status(400).json({ error: 'Selected customer does not exist.' });
    return;
  }

  // Consolidate duplicate product IDs in request
  const qtyByProduct = new Map<string, number>();
  for (const item of parsed.data.items) {
    qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
  }

  const orderItems: OrderItem[] = [];
  for (const [productId, quantity] of qtyByProduct.entries()) {
    const prod = db.products.find((p) => p.id === productId);
    if (!prod) {
      res.status(400).json({ error: 'One of the selected products no longer exists.' });
      return;
    }
    if (quantity > prod.stock && parsed.data.status !== 'Cancelled') {
      res.status(400).json({
        error: `Insufficient stock for ${prod.name}. Available: ${prod.stock}, Requested: ${quantity}.`,
      });
      return;
    }
    const unitPrice = getEffectivePrice(prod.price, prod.discountPrice);
    orderItems.push({
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku,
      unitPrice,
      quantity,
      lineTotal: unitPrice * quantity,
    });
  }

  const subtotal = orderItems.reduce((sum, item) => sum + item.lineTotal, 0);
  if (parsed.data.discountType === 'percent' && parsed.data.discountValue > 100) {
    res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    return;
  }
  const discountAmount =
    parsed.data.discountType === 'percent'
      ? Math.round((subtotal * parsed.data.discountValue) / 100)
      : Math.min(Math.round(parsed.data.discountValue), subtotal);
  const finalAmount = Math.max(0, subtotal - discountAmount);

  const now = new Date().toISOString();
  const orderNumber = `ORD-${db.counters.orderSeq}`;
  db.counters.orderSeq += 1;

  const shouldDeduct = STOCK_DEDUCTED_STATUSES.has(parsed.data.status);
  if (shouldDeduct) {
    for (const item of orderItems) {
      const prod = db.products.find((p) => p.id === item.productId)!;
      const prev = prod.stock;
      prod.stock = prev - item.quantity;
      prod.updatedAt = now;
      db.stockHistory.unshift({
        id: generateId('sh'),
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        type: 'order_deduction',
        previousStock: prev,
        newStock: prod.stock,
        delta: -item.quantity,
        reason: `Order ${orderNumber} ${parsed.data.status.toLowerCase()}`,
        referenceOrderNumber: orderNumber,
        actor: req.admin!.name,
        createdAt: now,
      });
    }
  }

  const timeline = [{ status: 'Pending' as OrderStatus, timestamp: now, note: 'Order created' }];
  if (parsed.data.status !== 'Pending') {
    timeline.push({
      status: parsed.data.status,
      timestamp: now,
      note: `Order marked ${parsed.data.status} on creation`,
    });
  }

  const order = {
    id: generateId('ord'),
    orderNumber,
    customerId: customer.id,
    customerName: customer.fullName,
    items: orderItems,
    subtotal,
    discountType: parsed.data.discountType,
    discountValue: parsed.data.discountValue,
    discountAmount,
    finalAmount,
    status: parsed.data.status,
    stockDeducted: shouldDeduct,
    paymentMethod: parsed.data.paymentMethod,
    shippingAddress: parsed.data.shippingAddress?.trim() || customer.address,
    notes: parsed.data.notes,
    orderDate: now,
    timeline,
    createdAt: now,
    updatedAt: now,
  };
  db.orders.unshift(order);

  const payment = {
    id: generateId('pay'),
    paymentCode: `PAY-${db.counters.paymentSeq}`,
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerId: customer.id,
    customerName: customer.fullName,
    method: parsed.data.paymentMethod,
    amount: finalAmount,
    status: parsed.data.paymentStatus,
    paymentDate: now,
    referenceNote:
      parsed.data.paymentStatus === 'Paid'
        ? `Simulated ${parsed.data.paymentMethod} payment recorded`
        : 'Awaiting simulated payment',
    isSimulated: true,
    createdAt: now,
    updatedAt: now,
  };
  db.counters.paymentSeq += 1;
  db.payments.unshift(payment);

  saveDatabase(db);
  res.status(201).json({ order, payment });
});

app.put('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = orderUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const now = new Date().toISOString();
  const isEditingItems = parsed.data.items !== undefined;

  if (
    isEditingItems &&
    (order.status === 'Shipped' || order.status === 'Delivered' || order.status === 'Cancelled')
  ) {
    res.status(400).json({
      error: `Cannot edit items on an order that is already ${order.status}.`,
    });
    return;
  }

  // If items are being edited and stock was previously deducted, temporarily restore for validation
  const tempRestoreMap = new Map<string, number>();
  if (isEditingItems && order.stockDeducted) {
    for (const oldItem of order.items) {
      tempRestoreMap.set(oldItem.productId, (tempRestoreMap.get(oldItem.productId) || 0) + oldItem.quantity);
    }
  }

  const nextStatus = parsed.data.status ?? order.status;

  if (isEditingItems && parsed.data.items) {
    const qtyByProduct = new Map<string, number>();
    for (const item of parsed.data.items) {
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
    }
    const newItems: OrderItem[] = [];
    for (const [productId, quantity] of qtyByProduct.entries()) {
      const prod = db.products.find((p) => p.id === productId);
      if (!prod) {
        res.status(400).json({ error: 'Selected product no longer exists.' });
        return;
      }
      const available = prod.stock + (tempRestoreMap.get(productId) || 0);
      if (quantity > available && nextStatus !== 'Cancelled') {
        res.status(400).json({
          error: `Insufficient stock for ${prod.name}. Available: ${available}, Requested: ${quantity}.`,
        });
        return;
      }
      const unitPrice = getEffectivePrice(prod.price, prod.discountPrice);
      newItems.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        unitPrice,
        quantity,
        lineTotal: unitPrice * quantity,
      });
    }

    // Reconcile inventory if already deducted
    if (order.stockDeducted) {
      for (const [productId, restoredQty] of tempRestoreMap.entries()) {
        const prod = db.products.find((p) => p.id === productId);
        if (prod) {
          prod.stock += restoredQty;
        }
      }
      order.stockDeducted = false;
    }

    order.items = newItems;
  }

  if (parsed.data.customerId && parsed.data.customerId !== order.customerId) {
    const customer = db.customers.find((c) => c.id === parsed.data.customerId);
    if (!customer) {
      res.status(400).json({ error: 'Selected customer does not exist.' });
      return;
    }
    order.customerId = customer.id;
    order.customerName = customer.fullName;
    if (!parsed.data.shippingAddress) {
      order.shippingAddress = customer.address;
    }
  }

  if (parsed.data.shippingAddress !== undefined) order.shippingAddress = parsed.data.shippingAddress;
  if (parsed.data.notes !== undefined) order.notes = parsed.data.notes;
  if (parsed.data.paymentMethod !== undefined) order.paymentMethod = parsed.data.paymentMethod;

  const discountType = parsed.data.discountType ?? order.discountType;
  const discountValue = parsed.data.discountValue ?? order.discountValue;
  if (discountType === 'percent' && discountValue > 100) {
    res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    return;
  }
  const subtotal = order.items.reduce((sum, item) => sum + item.lineTotal, 0);
  const discountAmount =
    discountType === 'percent'
      ? Math.round((subtotal * discountValue) / 100)
      : Math.min(Math.round(discountValue), subtotal);
  order.discountType = discountType;
  order.discountValue = discountValue;
  order.subtotal = subtotal;
  order.discountAmount = discountAmount;
  order.finalAmount = Math.max(0, subtotal - discountAmount);

  // Inventory transition handling for status changes or re-deduction after edits
  const needsDeduction = STOCK_DEDUCTED_STATUSES.has(nextStatus) && !order.stockDeducted;
  const needsRestoration = nextStatus === 'Cancelled' && order.stockDeducted;

  if (needsDeduction) {
    // Verify stock before mutating any product
    for (const item of order.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (!prod || prod.stock < item.quantity) {
        res.status(400).json({
          error: `Insufficient stock for ${item.productName}. Available: ${prod?.stock ?? 0}, Required: ${item.quantity}.`,
        });
        return;
      }
    }
    for (const item of order.items) {
      const prod = db.products.find((p) => p.id === item.productId)!;
      const prev = prod.stock;
      prod.stock = prev - item.quantity;
      prod.updatedAt = now;
      db.stockHistory.unshift({
        id: generateId('sh'),
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        type: 'order_deduction',
        previousStock: prev,
        newStock: prod.stock,
        delta: -item.quantity,
        reason: `Order ${order.orderNumber} ${nextStatus.toLowerCase()}`,
        referenceOrderNumber: order.orderNumber,
        actor: req.admin!.name,
        createdAt: now,
      });
    }
    order.stockDeducted = true;
  } else if (needsRestoration) {
    for (const item of order.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (!prod) continue;
      const prev = prod.stock;
      prod.stock = prev + item.quantity;
      prod.updatedAt = now;
      db.stockHistory.unshift({
        id: generateId('sh'),
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        type: 'order_cancellation',
        previousStock: prev,
        newStock: prod.stock,
        delta: item.quantity,
        reason: `Order ${order.orderNumber} cancelled (stock restored)`,
        referenceOrderNumber: order.orderNumber,
        actor: req.admin!.name,
        createdAt: now,
      });
    }
    order.stockDeducted = false;
  }

  if (nextStatus !== order.status) {
    order.status = nextStatus;
    order.timeline.push({
      status: nextStatus,
      timestamp: now,
      note:
        nextStatus === 'Confirmed'
          ? 'Order confirmed and inventory reserved'
          : nextStatus === 'Processing'
          ? 'Order moved to packing & processing'
          : nextStatus === 'Shipped'
          ? 'Dispatched for delivery'
          : nextStatus === 'Delivered'
          ? 'Delivered to customer'
          : nextStatus === 'Cancelled'
          ? 'Order cancelled and reserved stock restored'
          : 'Status updated to Pending',
    });
  }

  order.updatedAt = now;

  // Keep linked payment amount/method synchronized
  const linkedPayment = db.payments.find((p) => p.orderId === order.id);
  if (linkedPayment) {
    linkedPayment.amount = order.finalAmount;
    linkedPayment.method = order.paymentMethod;
    linkedPayment.customerId = order.customerId;
    linkedPayment.customerName = order.customerName;
    if (nextStatus === 'Cancelled' && linkedPayment.status === 'Paid') {
      linkedPayment.status = 'Refunded';
      linkedPayment.referenceNote = 'Simulated refund after order cancellation';
    }
    linkedPayment.updatedAt = now;
  }

  saveDatabase(db);
  res.json({ order, payment: linkedPayment || null });
});

app.delete('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const idx = db.orders.findIndex((o) => o.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const order = db.orders[idx];
  const now = new Date().toISOString();
  if (order.stockDeducted && order.status !== 'Delivered') {
    for (const item of order.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (!prod) continue;
      const prev = prod.stock;
      prod.stock = prev + item.quantity;
      prod.updatedAt = now;
      db.stockHistory.unshift({
        id: generateId('sh'),
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        type: 'order_cancellation',
        previousStock: prev,
        newStock: prod.stock,
        delta: item.quantity,
        reason: `Order ${order.orderNumber} deleted (stock restored)`,
        referenceOrderNumber: order.orderNumber,
        actor: req.admin!.name,
        createdAt: now,
      });
    }
  }
  db.orders.splice(idx, 1);
  db.payments = db.payments.filter((p) => p.orderId !== order.id);
  saveDatabase(db);
  res.json({ ok: true });
});

// --- Inventory Endpoints ---
app.get('/api/inventory/history', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json(db.stockHistory);
});

app.post('/api/inventory/adjust', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = inventoryAdjustSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const prod = db.products.find((p) => p.id === parsed.data.productId);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const prev = prod.stock;
  const next = parsed.data.mode === 'set' ? parsed.data.value : prev + parsed.data.value;
  if (next < 0) {
    res.status(400).json({ error: 'Resulting stock cannot be negative.' });
    return;
  }
  const now = new Date().toISOString();
  prod.stock = next;
  prod.updatedAt = now;

  const entry = {
    id: generateId('sh'),
    productId: prod.id,
    productName: prod.name,
    sku: prod.sku,
    type: parsed.data.type as StockEventType,
    previousStock: prev,
    newStock: next,
    delta: next - prev,
    reason: parsed.data.reason,
    actor: req.admin!.name,
    createdAt: now,
  };
  db.stockHistory.unshift(entry);
  saveDatabase(db);
  res.json({ product: prod, historyEntry: entry });
});

// --- Payments CRUD ---
app.get('/api/payments', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json(db.payments);
});

app.post('/api/payments', requireAuth, (req, res) => {
  const parsed = paymentCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const order = db.orders.find((o) => o.id === parsed.data.orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const now = new Date().toISOString();
  const payment = {
    id: generateId('pay'),
    paymentCode: `PAY-${db.counters.paymentSeq}`,
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    customerName: order.customerName,
    method: parsed.data.method,
    amount: order.finalAmount,
    status: parsed.data.status,
    paymentDate: now,
    referenceNote:
      parsed.data.referenceNote || `Simulated ${parsed.data.method} transaction`,
    isSimulated: true,
    createdAt: now,
    updatedAt: now,
  };
  db.counters.paymentSeq += 1;
  db.payments.unshift(payment);
  saveDatabase(db);
  res.status(201).json(payment);
});

app.put('/api/payments/:id', requireAuth, (req, res) => {
  const parsed = paymentUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  const db = loadDatabase();
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }
  if (parsed.data.method !== undefined) payment.method = parsed.data.method;
  if (parsed.data.status !== undefined) payment.status = parsed.data.status;
  if (parsed.data.referenceNote !== undefined) payment.referenceNote = parsed.data.referenceNote;
  payment.updatedAt = new Date().toISOString();
  if (parsed.data.status === 'Paid') {
    payment.paymentDate = payment.updatedAt;
  }
  saveDatabase(db);
  res.json(payment);
});

app.delete('/api/payments/:id', requireAuth, (req, res) => {
  const db = loadDatabase();
  const idx = db.payments.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }
  db.payments.splice(idx, 1);
  saveDatabase(db);
  res.json({ ok: true });
});

// --- Reset Sample Data ---
app.post('/api/admin/reset-sample-data', requireAuth, (_req, res) => {
  const db = loadDatabase();
  resetCatalogSampleData(db);
  res.json({
    categories: db.categories,
    products: db.products,
    customers: db.customers,
    orders: db.orders,
    payments: db.payments,
    stockHistory: db.stockHistory,
  });
});

// --- Frontend Serving (Vite in Dev, Static in Prod) ---
async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShopSphere server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ShopSphere server:', err);
  process.exit(1);
});
