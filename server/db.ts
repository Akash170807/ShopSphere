import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AdminUser, StoreBootstrapData } from '../src/types.ts';
import { createSeedData } from './seedData.ts';

export interface StoredAdminRecord extends AdminUser {
  passwordHash: string; // format: saltHex:derivedKeyHex
}

export interface StoredSessionRecord {
  tokenHash: string;
  adminId: string;
  createdAt: string;
  expiresAt: string;
}

export interface DatabaseSchema extends StoreBootstrapData {
  admins: StoredAdminRecord[];
  sessions: StoredSessionRecord[];
  counters: {
    orderSeq: number;
    customerSeq: number;
    paymentSeq: number;
    productSeq: number;
  };
}

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'shopsphere.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, keyBuffer.length);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function buildFreshDatabase(): DatabaseSchema {
  const seed = createSeedData();
  return {
    ...seed,
    admins: [],
    sessions: [],
    counters: {
      orderSeq: 2416,
      customerSeq: 1016,
      paymentSeq: 5116,
      productSeq: 1021,
    },
  };
}

let cachedDb: DatabaseSchema | null = null;

export function loadDatabase(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDirectories();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.orders)) {
        // Purge expired sessions on boot
        const now = Date.now();
        parsed.sessions = (parsed.sessions || []).filter(
          (s) => new Date(s.expiresAt).getTime() > now
        );
        cachedDb = parsed;
        return cachedDb;
      }
    } catch {
      // Fall back to fresh seeded DB if file is unreadable
    }
  }
  const fresh = buildFreshDatabase();
  cachedDb = fresh;
  saveDatabase(fresh);
  return fresh;
}

export function saveDatabase(db: DatabaseSchema): void {
  ensureDirectories();
  cachedDb = db;
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function resetCatalogSampleData(db: DatabaseSchema): DatabaseSchema {
  const fresh = createSeedData();
  db.categories = fresh.categories;
  db.products = fresh.products;
  db.customers = fresh.customers;
  db.orders = fresh.orders;
  db.payments = fresh.payments;
  db.stockHistory = fresh.stockHistory;
  db.counters = {
    orderSeq: 2416,
    customerSeq: 1016,
    paymentSeq: 5116,
    productSeq: 1021,
  };
  saveDatabase(db);
  return db;
}

export function toPublicAdmin(record: StoredAdminRecord): AdminUser {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    role: record.role,
    createdAt: record.createdAt,
    avatarUrl: record.avatarUrl,
  };
}

export function saveImageDataUrl(dataUrl: string): string {
  ensureDirectories();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Only PNG, JPEG, or WebP images are supported.');
  }
  const mime = match[1];
  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, 'base64');
  const maxBytes = 2 * 1024 * 1024;
  if (buffer.length === 0 || buffer.length > maxBytes) {
    throw new Error('Image size must be under 2 MB.');
  }
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `prod-${crypto.randomUUID()}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(resolved, buffer);
  return `/api/uploads/${filename}`;
}
