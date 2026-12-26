import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveServerPort(): number {
  const portFlagIdx = process.argv.findIndex((arg) => arg === '--port' || arg === '-p');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0 && cliPort < 65536) return cliPort;
  }
  const inlineFlag = process.argv.find((arg) => arg.startsWith('--port='));
  if (inlineFlag) {
    const cliPort = Number(inlineFlag.slice('--port='.length));
    if (Number.isInteger(cliPort) && cliPort > 0 && cliPort < 65536) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) {
    if (Number.isInteger(nginxPort) && nginxPort > 0 && envPort === nginxPort) {
      return defaultAppPort;
    }
    return envPort;
  }
  return defaultAppPort;
}

const PORT = resolveServerPort();
const ENV_ADMIN_PASSWORD = process.env.INITIAL_ADMIN_PASSWORD?.trim() || '';
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');
const SETTINGS_PERSIST_FILE = path.resolve(DATA_DIR, 'settings.persist.json');
const EMPLOYEES_PERSIST_FILE = path.resolve(DATA_DIR, 'employees.persist.json');
const PROFIT_SHARE_PERSIST_FILE = path.resolve(DATA_DIR, 'profit_share.persist.json');
const PROFIT_SHARE_WITHDRAWALS_PERSIST_FILE = path.resolve(DATA_DIR, 'profit_share_withdrawals.persist.json');
const AUDIT_LOGS_PERSIST_FILE = path.resolve(DATA_DIR, 'audit_logs.persist.json');
const RECORDS_PERSIST_FILE = path.resolve(DATA_DIR, 'records.persist.json');
const TOKEN_SECRET_FILE = path.resolve(DATA_DIR, '.token_secret');

// Verify resolved paths remain strictly inside DATA_DIR
if (
  !DB_FILE.startsWith(DATA_DIR + path.sep) ||
  !SETTINGS_PERSIST_FILE.startsWith(DATA_DIR + path.sep) ||
  !EMPLOYEES_PERSIST_FILE.startsWith(DATA_DIR + path.sep) ||
  !PROFIT_SHARE_PERSIST_FILE.startsWith(DATA_DIR + path.sep) ||
  !PROFIT_SHARE_WITHDRAWALS_PERSIST_FILE.startsWith(DATA_DIR + path.sep) ||
  !AUDIT_LOGS_PERSIST_FILE.startsWith(DATA_DIR + path.sep) ||
  !RECORDS_PERSIST_FILE.startsWith(DATA_DIR + path.sep) ||
  !TOKEN_SECRET_FILE.startsWith(DATA_DIR + path.sep)
) {
  throw new Error('Invalid database file path.');
}

const FIREBASE_CONFIG_FILE = path.resolve(__dirname, 'firebase-applet-config.json');

function loadOrCreateTokenSecret(): string {
  const fromEnv = process.env.TOKEN_SECRET?.trim();
  if (fromEnv) return fromEnv;
  // Derive a stable signing secret from firebase-applet-config.json so tokens survive
  // container updates/restarts that reset ephemeral files inside data/.
  try {
    if (fs.existsSync(FIREBASE_CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8')) as {
        projectId?: string;
        appId?: string;
        firestoreDatabaseId?: string;
      };
      const seed = [cfg.projectId || '', cfg.appId || '', cfg.firestoreDatabaseId || ''].join(':');
      if (seed.length > 10) {
        return crypto
          .createHash('sha256')
          .update(`csc-token-v2:${seed}`)
          .digest('hex');
      }
    }
  } catch {
    // Fall through to deterministic path-based fallback
  }
  return crypto
    .createHash('sha256')
    .update(`${__dirname}:csc-enterprise-session-v2`)
    .digest('hex');
}

const TOKEN_SECRET = loadOrCreateTokenSecret();

interface StoredEmployee {
  id: string;
  name: string;
  email: string;
  password: string; // scrypt salt:hash, empty string when unclaimed
  role: 'Akun Server' | 'Komisaris' | 'Direktur Utama' | 'Admin' | 'Karyawan';
  position: string;
  department: string;
  parentId: string;
  isServerAccount: boolean;
  phone: string;
  status: 'Aktif' | 'Nonaktif';
}

interface StoredLineItem {
  code?: string;
  desc: string;
  unit?: string;
  qty: number;
  price: number;
  discountPct?: number;
}

interface StoredOrder {
  id: string;
  invoiceNumber: string;
  receiptNumber: string;
  workId?: string;
  date: string;
  dueDate: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerAddress?: string;
  customerNpwp?: string;
  notes?: string;
  items: StoredLineItem[];
  serviceItems?: StoredLineItem[];
  goodsSubtotal?: number;
  serviceSubtotal?: number;
  subtotal: number;
  extraDiscount?: number;
  dpp?: number;
  taxRate: number;
  tax: number;
  total: number;
  paidAmount: number;
  status: 'Lunas' | 'Sebagian' | 'Menunggu' | 'Jatuh Tempo' | 'Draft';
  paymentMethod: string;
  includeStamp?: boolean;
  includeSignature?: boolean;
  createdBy: string;
}

interface StoredReceipt {
  id: string;
  receiptNumber: string;
  date: string;
  paidDate: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  customerAddress?: string;
  receivedFrom: string;
  purpose: string;
  notes?: string;
  amount: number;
  paymentMethod: string;
  invoiceRef?: string;
  status: 'Lunas' | 'Sebagian' | 'Menunggu Verifikasi';
  receivedBy: string;
  includeStamp?: boolean;
  includeSignature?: boolean;
  includeMaterai?: boolean;
  materaiImage?: string;
  createdBy: string;
}

interface StoredExpense {
  id: string;
  date: string;
  category: string;
  desc: string;
  amount: number;
  proofImage?: string;
  proofName?: string;
  proofMimeType?: string;
  createdBy: string;
}

interface StoredAuditLog {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  detail: string;
  category?: string;
}

interface StoredSettings {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  npwp: string;
  bankAccount: string;
  city?: string;
  authorizedSigner?: string;
  authorizedTitle?: string;
  invoicePrefix?: string;
  receiptPrefix?: string;
  logo: string;
  stampImage?: string;
  signatureImage?: string;
  materaiImage?: string;
  monthlyTarget: number;
  taxRateDefault: number;
  menus: {
    dashboard: string;
    orders: string;
    finance: string;
    profitShare?: string;
    employees: string;
    audit: string;
    settings: string;
  };
}

interface StoredProfitShare {
  komisarisPct: number;
  direksiPct: number;
  kasPerusahaanPct: number;
  operasionalPct: number;
  updatedAt?: number;
  updatedBy?: string;
}

const DEFAULT_PROFIT_SHARE: StoredProfitShare = {
  komisarisPct: 30,
  direksiPct: 30,
  kasPerusahaanPct: 30,
  operasionalPct: 10,
};

interface StoredProfitShareWithdrawal {
  id: string;
  date: string;
  recipient: 'Komisaris' | 'Direksi';
  recipientName: string;
  amount: number;
  method: string;
  referenceNo?: string;
  notes?: string;
  createdBy: string;
  createdAt: number;
}

interface DatabaseSchema {
  adminClaimed: boolean;
  settings: StoredSettings;
  settingsUpdatedAt?: number;
  employees: StoredEmployee[];
  employeesUpdatedAt?: number;
  deletedEmployeeIds?: string[];
  orders: StoredOrder[];
  receipts: StoredReceipt[];
  expenses: StoredExpense[];
  recordsUpdatedAt?: number;
  deletedOrderIds?: string[];
  deletedReceiptIds?: string[];
  deletedExpenseIds?: string[];
  auditLogs: StoredAuditLog[];
  usedInvoiceNumbers?: string[];
  usedReceiptNumbers?: string[];
  profitShare?: StoredProfitShare;
  profitShareUpdatedAt?: number;
  profitShareWithdrawals?: StoredProfitShareWithdrawal[];
  profitShareWithdrawalsUpdatedAt?: number;
  deletedProfitShareWithdrawalIds?: string[];
}

interface AuthRequest extends Request {
  user?: StoredEmployee;
}

// --- Security Utilities ---
function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')): string {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  try {
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    const keyBuf = Buffer.from(key, 'hex');
    const hashBuf = Buffer.from(hash, 'hex');
    if (keyBuf.length !== hashBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, hashBuf);
  } catch {
    return false;
  }
}

function createToken(payload: { id: string; role: string }): string {
  const data = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + 30 * 86400000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string | null): { id: string; role: string; exp: number } | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isValidImageDataUrl(val: string): boolean {
  if (!val) return true;
  if (val.length > 6_500_000) return false; // generous limit (~4.8MB binary)
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(val);
}

function isValidProofDataUrl(val: string): boolean {
  if (!val) return true;
  if (val.length > 6_500_000) return false;
  return /^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=\s]+$/i.test(val);
}

function getProofMimeFromDataUrl(val: string): string {
  const m = val.match(/^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,/i);
  if (!m) return '';
  const mime = m[1].toLowerCase();
  return mime === 'image/jpg' ? 'image/jpeg' : mime;
}

function sanitizeProofName(val: unknown): string {
  return String(val || '')
    .replace(/[\r\n\t\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 140);
}

function normalizeImageDataUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.trim();
}

function sanitizeNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

// --- Seed Centralized Enterprise Database ---
function getInitialDB(): DatabaseSchema {
  return {
    adminClaimed: Boolean(ENV_ADMIN_PASSWORD),
    settings: {
      companyName: 'PT. CAKRAWALA SUPPLAY CHAIN',
      tagline: 'Solusi Lengkap Kebutuhan Usaha Anda',
      address: 'Jl. Sampora, Griya Mulya Indah No.16, Serang Baru, Kab. Bekasi, Jawa Barat 17330',
      phone: '(021) 555-0199',
      email: 'pt.cakrawala.supplay.chain@gmail.com',
      npwp: '01.234.567.8-012.000',
      bankAccount: 'BCA 8820-1122-3344 a.n PT. Cakrawala Supplay Chain',
      logo: '',
      monthlyTarget: 150000000,
      taxRateDefault: 11,
      menus: {
        dashboard: 'Dashboard',
        orders: 'Pesanan & Invoice',
        finance: 'Buku Besar & Laba',
        profitShare: 'Pembagian Hasil',
        employees: 'Data Karyawan',
        audit: 'Riwayat Data',
        settings: 'Pengaturan',
      },
    },
    employees: [
      {
        id: 'EMP-001',
        name: 'Server Terpusat',
        email: 'pt.cakrawala.supplay.chain@gmail.com',
        password: ENV_ADMIN_PASSWORD ? hashPassword(ENV_ADMIN_PASSWORD) : '',
        role: 'Akun Server',
        position: 'Administrator Server Pusat',
        department: 'IT & Server Pusat',
        parentId: '',
        isServerAccount: true,
        phone: '-',
        status: 'Aktif',
      },
      {
        id: 'EMP-KOM',
        name: 'Hendra Gunawan',
        email: 'komisaris@cakrawalasupplay.co.id',
        password: '',
        role: 'Komisaris',
        position: 'Komisaris Utama',
        department: 'Dewan Komisaris',
        parentId: '',
        isServerAccount: false,
        phone: '0811-1000-001',
        status: 'Aktif',
      },
      {
        id: 'EMP-DIR',
        name: 'Budi Santoso',
        email: 'direktur@cakrawalasupplay.co.id',
        password: '',
        role: 'Direktur Utama',
        position: 'Direktur Utama',
        department: 'Direksi',
        parentId: 'EMP-KOM',
        isServerAccount: false,
        phone: '0811-2000-002',
        status: 'Aktif',
      },
      {
        id: 'EMP-002',
        name: 'Siti Rahmawati',
        email: 'admin@cakrawalasupplay.co.id',
        password: '',
        role: 'Admin',
        position: 'Manajer Keuangan & Admin',
        department: 'Keuangan & Operasional',
        parentId: 'EMP-DIR',
        isServerAccount: false,
        phone: '0812-2000-002',
        status: 'Aktif',
      },
      {
        id: 'EMP-003',
        name: 'Andi Wijaya',
        email: 'andi@nusantaradigital.co.id',
        password: '',
        role: 'Karyawan',
        position: 'Staf Penjualan & Order',
        department: 'Penjualan',
        parentId: 'EMP-002',
        isServerAccount: false,
        phone: '0813-3000-003',
        status: 'Aktif',
      },
      {
        id: 'EMP-004',
        name: 'Dewi Lestari',
        email: 'dewi@nusantaradigital.co.id',
        password: '',
        role: 'Karyawan',
        position: 'Staf Administrasi & Penagihan',
        department: 'Keuangan & Operasional',
        parentId: 'EMP-002',
        isServerAccount: false,
        phone: '0815-4000-004',
        status: 'Aktif',
      },
      {
        id: 'EMP-005',
        name: 'Rizky Pratama',
        email: 'rizky@nusantaradigital.co.id',
        password: '',
        role: 'Karyawan',
        position: 'Koordinator Logistik & Supply',
        department: 'Operasional',
        parentId: 'EMP-002',
        isServerAccount: false,
        phone: '0817-5000-005',
        status: 'Aktif',
      },
    ],
    orders: [
      {
        id: 'ORD-2512-01',
        invoiceNumber: 'INV/2025/12/0001',
        receiptNumber: 'KWT/2025/12/0001',
        date: '2025-12-12',
        dueDate: '2025-12-26',
        customerName: 'PT Maju Bersama',
        customerEmail: 'finance@majubersama.id',
        items: [{ desc: 'Audit Akhir Tahun & Lisensi Sistem', qty: 1, price: 115000000 }],
        subtotal: 115000000,
        taxRate: 11,
        tax: 12650000,
        total: 127650000,
        paidAmount: 127650000,
        status: 'Lunas',
        paymentMethod: 'Transfer BCA',
        createdBy: 'Siti Rahmawati',
      },
      {
        id: 'ORD-2509-01',
        invoiceNumber: 'INV/2025/09/0001',
        receiptNumber: 'KWT/2025/09/0001',
        date: '2025-09-18',
        dueDate: '2025-10-02',
        customerName: 'PT Sinar Harapan',
        customerEmail: 'info@sinarharapan.id',
        items: [{ desc: 'Pengembangan Portal HR & Absensi', qty: 1, price: 78000000 }],
        subtotal: 78000000,
        taxRate: 11,
        tax: 8580000,
        total: 86580000,
        paidAmount: 86580000,
        status: 'Lunas',
        paymentMethod: 'Transfer Mandiri',
        createdBy: 'Andi Wijaya',
      },
    ],
    receipts: [],
    expenses: [
      { id: 'EXP-2512-01', date: '2025-12-05', category: 'Gaji Karyawan', desc: 'Gaji & Bonus Akhir Tahun 2025', amount: 52000000, createdBy: 'Siti Rahmawati' },
      { id: 'EXP-2509-01', date: '2025-09-05', category: 'Operasional Server', desc: 'Infrastruktur Cloud Q3 2025', amount: 11200000, createdBy: 'Budi Santoso' },
    ],
    auditLogs: [
      {
        id: 'LOG-INIT-1',
        timestamp: new Date().toISOString(),
        user: 'Sistem Pusat',
        role: 'Direktur Utama',
        action: 'Inisialisasi Database',
        detail: 'Database perusahaan terpusat berhasil disiapkan untuk digunakan.',
      },
    ],
  };
}

let fsReadOnlyWarned = false;
function isReadOnlyFsError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === 'EACCES' || code === 'EROFS' || code === 'EPERM';
}

function writeJsonAtomic(filePath: string, data: unknown): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = JSON.stringify(data);
    const fd = fs.openSync(temp, 'w');
    try {
      fs.writeFileSync(fd, payload, 'utf8');
      try {
        fs.fsyncSync(fd);
      } catch {
        // Some virtual/overlay filesystems (e.g. Cloud Run tmpfs/gVisor) reject fsync
      }
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, filePath);
    return true;
  } catch (err) {
    if (isReadOnlyFsError(err)) {
      if (!fsReadOnlyWarned) {
        fsReadOnlyWarned = true;
        console.warn('Direktori data bersifat read-only; server beralih ke cache memori sementara.');
      }
      return false;
    }
    throw err;
  }
}

interface PersistedSettingsEnvelope {
  settings: Partial<StoredSettings>;
  updatedAt: number;
  updatedBy?: string;
}

function writeSettingsPersist(
  settings: StoredSettings,
  updatedAt = Date.now(),
  updatedBy?: string
): void {
  const envelope: PersistedSettingsEnvelope = {
    settings,
    updatedAt: Math.max(0, Math.round(updatedAt)),
    ...(updatedBy ? { updatedBy } : {}),
  };
  writeJsonAtomic(SETTINGS_PERSIST_FILE, envelope);
}

function readSettingsPersist(): PersistedSettingsEnvelope | null {
  try {
    if (!fs.existsSync(SETTINGS_PERSIST_FILE)) return null;
    const raw = fs.readFileSync(SETTINGS_PERSIST_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    // Support new envelope format { settings, updatedAt, updatedBy }
    if ('settings' in parsed && parsed.settings && typeof parsed.settings === 'object') {
      const env = parsed as Partial<PersistedSettingsEnvelope>;
      const statMs = (() => {
        try {
          return Math.round(fs.statSync(SETTINGS_PERSIST_FILE).mtimeMs);
        } catch {
          return 0;
        }
      })();
      return {
        settings: env.settings as Partial<StoredSettings>,
        updatedAt: typeof env.updatedAt === 'number' && env.updatedAt > 0 ? env.updatedAt : statMs,
        updatedBy: typeof env.updatedBy === 'string' ? env.updatedBy : undefined,
      };
    }
    // Backward compatibility with legacy flat settings.persist.json
    let statMs = 0;
    try {
      statMs = Math.round(fs.statSync(SETTINGS_PERSIST_FILE).mtimeMs);
    } catch {
      statMs = 0;
    }
    return {
      settings: parsed as Partial<StoredSettings>,
      updatedAt: statMs,
    };
  } catch {
    return null;
  }
}

interface PersistedEmployeesEnvelope {
  employees: StoredEmployee[];
  deletedEmployeeIds: string[];
  updatedAt: number;
  updatedBy?: string;
}

function writeEmployeesPersist(
  employees: StoredEmployee[],
  deletedEmployeeIds: string[] = [],
  updatedAt = Date.now(),
  updatedBy?: string
): void {
  const envelope: PersistedEmployeesEnvelope = {
    employees,
    deletedEmployeeIds: Array.from(new Set(deletedEmployeeIds.map((x) => String(x || '').trim()).filter(Boolean))).slice(-500),
    updatedAt: Math.max(0, Math.round(updatedAt)),
    ...(updatedBy ? { updatedBy } : {}),
  };
  writeJsonAtomic(EMPLOYEES_PERSIST_FILE, envelope);
}

function readEmployeesPersist(): PersistedEmployeesEnvelope | null {
  try {
    if (!fs.existsSync(EMPLOYEES_PERSIST_FILE)) return null;
    const raw = fs.readFileSync(EMPLOYEES_PERSIST_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedEmployeesEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.employees) || parsed.employees.length === 0) {
      return null;
    }
    return {
      employees: parsed.employees,
      deletedEmployeeIds: Array.isArray(parsed.deletedEmployeeIds)
        ? Array.from(new Set(parsed.deletedEmployeeIds.map((x) => String(x || '').trim()).filter(Boolean))).slice(-500)
        : [],
      updatedAt: typeof parsed.updatedAt === 'number' && parsed.updatedAt > 0 ? parsed.updatedAt : 0,
      updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : undefined,
    };
  } catch {
    return null;
  }
}

interface PersistedProfitShareEnvelope {
  config: StoredProfitShare;
  updatedAt: number;
  updatedBy?: string;
}

function validateAndNormalizeProfitShare(raw: unknown): { ok: true; value: StoredProfitShare } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Format pembagian hasil tidak valid.' };
  }
  const src = raw as Partial<StoredProfitShare>;
  const parsePct = (val: unknown, label: string): number | null => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0 || n > 100) return null;
    return Math.round(n * 100) / 100;
  };
  const komisarisPct = parsePct(src.komisarisPct, 'Komisaris');
  const direksiPct = parsePct(src.direksiPct, 'Direksi');
  const kasPerusahaanPct = parsePct(src.kasPerusahaanPct, 'Kas Perusahaan');
  const operasionalPct = parsePct(src.operasionalPct, 'Biaya Operasional Perusahaan');
  if (
    komisarisPct === null ||
    direksiPct === null ||
    kasPerusahaanPct === null ||
    operasionalPct === null
  ) {
    return { ok: false, error: 'Setiap persentase harus berupa angka antara 0% hingga 100%.' };
  }
  const sum = Math.round((komisarisPct + direksiPct + kasPerusahaanPct + operasionalPct) * 100) / 100;
  if (Math.abs(sum - 100) > 0.01) {
    return {
      ok: false,
      error: `Total persentase harus tepat 100% (saat ini ${sum}%).`,
    };
  }
  return {
    ok: true,
    value: {
      komisarisPct,
      direksiPct,
      kasPerusahaanPct,
      operasionalPct,
      ...(typeof src.updatedBy === 'string' && src.updatedBy.trim()
        ? { updatedBy: src.updatedBy.trim().slice(0, 120) }
        : {}),
    },
  };
}

function writeProfitSharePersist(
  config: StoredProfitShare,
  updatedAt = Date.now(),
  updatedBy?: string
): void {
  const cleanTs = Math.max(0, Math.round(updatedAt));
  const envelope: PersistedProfitShareEnvelope = {
    config: {
      komisarisPct: config.komisarisPct,
      direksiPct: config.direksiPct,
      kasPerusahaanPct: config.kasPerusahaanPct,
      operasionalPct: config.operasionalPct,
      updatedAt: cleanTs,
      ...(updatedBy ? { updatedBy } : config.updatedBy ? { updatedBy: config.updatedBy } : {}),
    },
    updatedAt: cleanTs,
    ...(updatedBy ? { updatedBy } : {}),
  };
  writeJsonAtomic(PROFIT_SHARE_PERSIST_FILE, envelope);
}

function readProfitSharePersist(): PersistedProfitShareEnvelope | null {
  try {
    if (!fs.existsSync(PROFIT_SHARE_PERSIST_FILE)) return null;
    const raw = fs.readFileSync(PROFIT_SHARE_PERSIST_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedProfitShareEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !parsed.config) return null;
    const check = validateAndNormalizeProfitShare(parsed.config);
    if (!check.ok) return null;
    return {
      config: {
        ...check.value,
        updatedAt: typeof parsed.updatedAt === 'number' && parsed.updatedAt > 0 ? Math.round(parsed.updatedAt) : 0,
        ...(typeof parsed.updatedBy === 'string' ? { updatedBy: parsed.updatedBy } : {}),
      },
      updatedAt: typeof parsed.updatedAt === 'number' && parsed.updatedAt > 0 ? Math.round(parsed.updatedAt) : 0,
      updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : undefined,
    };
  } catch {
    return null;
  }
}

interface PersistedProfitShareWithdrawalsEnvelope {
  withdrawals: StoredProfitShareWithdrawal[];
  deletedIds: string[];
  updatedAt: number;
}

function sanitizeProfitShareWithdrawals(raw: unknown): StoredProfitShareWithdrawal[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((w): w is StoredProfitShareWithdrawal => Boolean(w && typeof w === 'object' && typeof (w as StoredProfitShareWithdrawal).id === 'string'))
    .map((w) => {
      const recipient: 'Komisaris' | 'Direksi' = w.recipient === 'Komisaris' ? 'Komisaris' : 'Direksi';
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(w.date || ''))
        ? String(w.date)
        : new Date().toISOString().slice(0, 10);
      const amount = Math.max(0, Math.round(sanitizeNumber(w.amount, 0)));
      const referenceNo = String(w.referenceNo || '').trim().slice(0, 80);
      const notes = String(w.notes || '').trim().slice(0, 240);
      return {
        id: String(w.id).trim().slice(0, 64),
        date: dateStr,
        recipient,
        recipientName: String(w.recipientName || recipient).trim().slice(0, 120) || recipient,
        amount,
        method: String(w.method || 'Transfer Bank BCA').trim().slice(0, 60) || 'Transfer Bank BCA',
        ...(referenceNo ? { referenceNo } : {}),
        ...(notes ? { notes } : {}),
        createdBy: String(w.createdBy || 'Direksi').trim().slice(0, 120),
        createdAt: typeof w.createdAt === 'number' && Number.isFinite(w.createdAt) ? Math.round(w.createdAt) : Date.now(),
      };
    })
    .filter((w) => w.id.length > 0 && w.amount > 0)
    .slice(0, 1000);
}

function writeProfitShareWithdrawalsPersist(
  withdrawals: StoredProfitShareWithdrawal[],
  deletedIds: string[] = [],
  updatedAt = Date.now()
): void {
  const envelope: PersistedProfitShareWithdrawalsEnvelope = {
    withdrawals: sanitizeProfitShareWithdrawals(withdrawals),
    deletedIds: Array.from(new Set(deletedIds.map((x) => String(x || '').trim()).filter(Boolean))).slice(-500),
    updatedAt: Math.max(0, Math.round(updatedAt)),
  };
  writeJsonAtomic(PROFIT_SHARE_WITHDRAWALS_PERSIST_FILE, envelope);
}

function readProfitShareWithdrawalsPersist(): PersistedProfitShareWithdrawalsEnvelope | null {
  try {
    if (!fs.existsSync(PROFIT_SHARE_WITHDRAWALS_PERSIST_FILE)) return null;
    const raw = fs.readFileSync(PROFIT_SHARE_WITHDRAWALS_PERSIST_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedProfitShareWithdrawalsEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.withdrawals)) return null;
    return {
      withdrawals: sanitizeProfitShareWithdrawals(parsed.withdrawals),
      deletedIds: Array.isArray(parsed.deletedIds)
        ? Array.from(new Set(parsed.deletedIds.map((x) => String(x || '').trim()).filter(Boolean))).slice(-500)
        : [],
      updatedAt: typeof parsed.updatedAt === 'number' && parsed.updatedAt > 0 ? Math.round(parsed.updatedAt) : 0,
    };
  } catch {
    return null;
  }
}

interface PersistedRecordsEnvelope {
  orders: StoredOrder[];
  receipts: StoredReceipt[];
  expenses: StoredExpense[];
  deletedOrderIds: string[];
  deletedReceiptIds: string[];
  deletedExpenseIds: string[];
  usedInvoiceNumbers: string[];
  usedReceiptNumbers: string[];
  updatedAt: number;
  updatedBy?: string;
}

function normalizeIdListServer(list: unknown, maxLen = 1000): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(
    new Set(
      list
        .map((x) => String(x || '').trim().slice(0, 128))
        .filter(Boolean)
    )
  ).slice(-maxLen);
}

function normalizeUpperListServer(list: unknown, maxLen = 1000): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(
    new Set(
      list
        .map((x) => String(x || '').trim().toUpperCase().slice(0, 128))
        .filter(Boolean)
    )
  ).slice(-maxLen);
}

function writeRecordsPersist(
  db: Pick<
    DatabaseSchema,
    | 'orders'
    | 'receipts'
    | 'expenses'
    | 'deletedOrderIds'
    | 'deletedReceiptIds'
    | 'deletedExpenseIds'
    | 'usedInvoiceNumbers'
    | 'usedReceiptNumbers'
  >,
  updatedAt = Date.now(),
  updatedBy?: string
): void {
  const envelope: PersistedRecordsEnvelope = {
    orders: Array.isArray(db.orders) ? db.orders.slice(0, 1000) : [],
    receipts: Array.isArray(db.receipts) ? db.receipts.slice(0, 1000) : [],
    expenses: Array.isArray(db.expenses) ? db.expenses.slice(0, 1000) : [],
    deletedOrderIds: normalizeIdListServer(db.deletedOrderIds, 1000),
    deletedReceiptIds: normalizeIdListServer(db.deletedReceiptIds, 1000),
    deletedExpenseIds: normalizeIdListServer(db.deletedExpenseIds, 1000),
    usedInvoiceNumbers: normalizeUpperListServer(db.usedInvoiceNumbers, 1000),
    usedReceiptNumbers: normalizeUpperListServer(db.usedReceiptNumbers, 1000),
    updatedAt: Math.max(0, Math.round(updatedAt)),
    ...(updatedBy ? { updatedBy } : {}),
  };
  writeJsonAtomic(RECORDS_PERSIST_FILE, envelope);
}

function readRecordsPersist(): PersistedRecordsEnvelope | null {
  try {
    if (!fs.existsSync(RECORDS_PERSIST_FILE)) return null;
    const raw = fs.readFileSync(RECORDS_PERSIST_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedRecordsEnvelope>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.orders) || !Array.isArray(parsed.expenses)) return null;
    const statMs = (() => {
      try {
        return Math.round(fs.statSync(RECORDS_PERSIST_FILE).mtimeMs);
      } catch {
        return 0;
      }
    })();
    return {
      orders: parsed.orders.filter((o) => o && typeof o === 'object' && typeof o.id === 'string').slice(0, 1000),
      receipts: Array.isArray(parsed.receipts)
        ? parsed.receipts.filter((r) => r && typeof r === 'object' && typeof r.id === 'string').slice(0, 1000)
        : [],
      expenses: parsed.expenses.filter((e) => e && typeof e === 'object' && typeof e.id === 'string').slice(0, 1000),
      deletedOrderIds: normalizeIdListServer(parsed.deletedOrderIds, 1000),
      deletedReceiptIds: normalizeIdListServer(parsed.deletedReceiptIds, 1000),
      deletedExpenseIds: normalizeIdListServer(parsed.deletedExpenseIds, 1000),
      usedInvoiceNumbers: normalizeUpperListServer(parsed.usedInvoiceNumbers, 1000),
      usedReceiptNumbers: normalizeUpperListServer(parsed.usedReceiptNumbers, 1000),
      updatedAt: typeof parsed.updatedAt === 'number' && parsed.updatedAt > 0 ? Math.round(parsed.updatedAt) : statMs,
      updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : undefined,
    };
  } catch {
    return null;
  }
}

function computeRecordsSyncSignature(
  db: Pick<
    DatabaseSchema,
    | 'orders'
    | 'receipts'
    | 'expenses'
    | 'deletedOrderIds'
    | 'deletedReceiptIds'
    | 'deletedExpenseIds'
  >
): string {
  const payload = JSON.stringify({
    o: (db.orders || []).map((o) => [
      o.id,
      o.status,
      o.paidAmount,
      o.total,
      o.receiptNumber || '',
      o.paymentMethod || '',
      o.notes || '',
      o.customerName || '',
      o.date || '',
      o.dueDate || '',
    ]),
    r: (db.receipts || []).map((r) => [
      r.id,
      r.status,
      r.amount,
      r.paidDate || '',
      r.paymentMethod || '',
      r.invoiceRef || '',
      r.receivedFrom || '',
      r.purpose || '',
      r.notes || '',
    ]),
    e: (db.expenses || []).map((e) => [
      e.id,
      e.date || '',
      e.category || '',
      e.desc || '',
      e.amount,
      Boolean(e.proofImage),
    ]),
    do: db.deletedOrderIds || [],
    dr: db.deletedReceiptIds || [],
    de: db.deletedExpenseIds || [],
  });
  return crypto.createHash('sha1').update(payload).digest('hex').slice(0, 16);
}

function touchAndPersistRecords(db: DatabaseSchema, updatedBy?: string): void {
  const now = Math.max(Date.now(), (db.recordsUpdatedAt || 0) + 1);
  db.recordsUpdatedAt = now;
  db.deletedOrderIds = normalizeIdListServer(db.deletedOrderIds, 1000);
  db.deletedReceiptIds = normalizeIdListServer(db.deletedReceiptIds, 1000);
  db.deletedExpenseIds = normalizeIdListServer(db.deletedExpenseIds, 1000);
  writeRecordsPersist(db, now, updatedBy);
}

function computeSettingsSyncSignature(settings: StoredSettings): string {
  const hashStr = (v?: string) =>
    v ? `${v.length}:${crypto.createHash('sha1').update(v).digest('hex').slice(0, 8)}` : '0';
  const payload = JSON.stringify({
    ...settings,
    logo: hashStr(settings.logo),
    stampImage: hashStr(settings.stampImage),
    signatureImage: hashStr(settings.signatureImage),
    materaiImage: hashStr(settings.materaiImage),
  });
  return crypto.createHash('sha1').update(payload).digest('hex').slice(0, 16);
}

function computeEmployeesSyncSignature(
  db: Pick<DatabaseSchema, 'employees' | 'deletedEmployeeIds'>
): string {
  const payload = JSON.stringify({
    e: (db.employees || []).map((e) => [
      e.id,
      e.email,
      e.name,
      e.role,
      e.position,
      e.department,
      e.parentId,
      e.phone,
      e.status,
      Boolean(e.isServerAccount),
      Boolean(e.password),
    ]),
    d: db.deletedEmployeeIds || [],
  });
  return crypto.createHash('sha1').update(payload).digest('hex').slice(0, 16);
}

function computeProfitShareSyncSignature(
  db: Pick<
    DatabaseSchema,
    'profitShare' | 'profitShareWithdrawals' | 'deletedProfitShareWithdrawalIds'
  >
): string {
  const payload = JSON.stringify({
    cfg: db.profitShare || DEFAULT_PROFIT_SHARE,
    w: (db.profitShareWithdrawals || []).map((w) => [
      w.id,
      w.date,
      w.recipient,
      w.recipientName,
      w.amount,
      w.method,
      w.referenceNo || '',
      w.notes || '',
    ]),
    d: db.deletedProfitShareWithdrawalIds || [],
  });
  return crypto.createHash('sha1').update(payload).digest('hex').slice(0, 16);
}

function computeWorkspaceDataVersion(db: DatabaseSchema): number {
  return Math.max(
    Number(db.settingsUpdatedAt || 0),
    Number(db.employeesUpdatedAt || 0),
    Number(db.recordsUpdatedAt || 0),
    Number(db.profitShareUpdatedAt || 0),
    Number(db.profitShareWithdrawalsUpdatedAt || 0)
  );
}

function buildWorkspaceSnapshot(db: DatabaseSchema, user: StoredEmployee) {
  const isExecutive =
    user.isServerAccount ||
    user.role === 'Akun Server' ||
    user.role === 'Komisaris' ||
    user.role === 'Direktur Utama';
  return {
    user: sanitizeEmployee(user),
    settings: db.settings,
    settingsUpdatedAt: db.settingsUpdatedAt || 0,
    settingsSig: computeSettingsSyncSignature(db.settings),
    employees: db.employees.map(sanitizeEmployee),
    employeesUpdatedAt: db.employeesUpdatedAt || 0,
    employeesSig: computeEmployeesSyncSignature(db),
    deletedEmployeeIds: db.deletedEmployeeIds || [],
    orders: db.orders,
    receipts: db.receipts,
    expenses: db.expenses,
    recordsUpdatedAt: db.recordsUpdatedAt || 0,
    recordsSig: computeRecordsSyncSignature(db),
    deletedOrderIds: db.deletedOrderIds || [],
    deletedReceiptIds: db.deletedReceiptIds || [],
    deletedExpenseIds: db.deletedExpenseIds || [],
    auditLogs: isExecutive ? db.auditLogs : [],
    usedInvoiceNumbers: db.usedInvoiceNumbers || [],
    usedReceiptNumbers: db.usedReceiptNumbers || [],
    ...(isExecutive
      ? {
          profitShare: db.profitShare || { ...DEFAULT_PROFIT_SHARE },
          profitShareUpdatedAt: db.profitShareUpdatedAt || 0,
          profitShareSig: computeProfitShareSyncSignature(db),
          profitShareWithdrawals: db.profitShareWithdrawals || [],
          profitShareWithdrawalsUpdatedAt: db.profitShareWithdrawalsUpdatedAt || 0,
          deletedProfitShareWithdrawalIds: db.deletedProfitShareWithdrawalIds || [],
        }
      : {}),
  };
}

function computeProfitShareBankBalances(db: DatabaseSchema, targetYear?: string) {
  const cfg = db.profitShare || DEFAULT_PROFIT_SHARE;
  const filterByYear = /^\d{4}$/.test(String(targetYear || ''));
  const prefix = `${targetYear}-`;

  const scopedOrders = filterByYear
    ? db.orders.filter((o) => String(o.date || '').startsWith(prefix))
    : db.orders;
  const scopedExpenses = filterByYear
    ? db.expenses.filter((e) => String(e.date || '').startsWith(prefix))
    : db.expenses;

  const totalCashIn = scopedOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
  const totalCashOut = scopedExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const grossBankBalance = totalCashIn - totalCashOut;
  const distributableBase = Math.max(0, grossBankBalance);

  const komisarisAlloc = Math.round((distributableBase * Number(cfg.komisarisPct || 0)) / 100);
  const direksiAlloc = Math.round((distributableBase * Number(cfg.direksiPct || 0)) / 100);
  const cashOpsAlloc =
    grossBankBalance > 0 ? Math.max(0, grossBankBalance - komisarisAlloc - direksiAlloc) : grossBankBalance;

  const rawList = Array.isArray(db.profitShareWithdrawals) ? db.profitShareWithdrawals : [];
  const list = filterByYear
    ? rawList.filter((w) => String(w.date || '').startsWith(prefix))
    : rawList;
  const komisarisWithdrawn = list
    .filter((w) => w.recipient === 'Komisaris')
    .reduce((s, w) => s + Number(w.amount || 0), 0);
  const direksiWithdrawn = list
    .filter((w) => w.recipient === 'Direksi')
    .reduce((s, w) => s + Number(w.amount || 0), 0);

  return {
    totalCashIn,
    totalCashOut,
    grossBankBalance,
    komisarisAlloc,
    direksiAlloc,
    cashOpsAlloc,
    komisarisWithdrawn,
    direksiWithdrawn,
    komisarisBalance: Math.max(0, komisarisAlloc - komisarisWithdrawn),
    direksiBalance: Math.max(0, direksiAlloc - direksiWithdrawn),
    totalBcaBalance: grossBankBalance - komisarisWithdrawn - direksiWithdrawn,
  };
}

function mergeSettingsWithDefaults(
  base: StoredSettings,
  override: Partial<StoredSettings> | null | undefined
): StoredSettings {
  if (!override) return base;
  return {
    companyName: String(override.companyName || base.companyName).trim(),
    tagline: String(override.tagline ?? base.tagline).trim(),
    address: String(override.address ?? base.address).trim(),
    phone: String(override.phone ?? base.phone).trim(),
    email: String(override.email ?? base.email).trim(),
    npwp: String(override.npwp ?? base.npwp).trim(),
    bankAccount: String(override.bankAccount ?? base.bankAccount).trim(),
    city: String(override.city ?? base.city ?? 'Jakarta').trim(),
    authorizedSigner: String(override.authorizedSigner ?? base.authorizedSigner ?? 'Keuangan / Otorisasi').trim(),
    authorizedTitle: String(override.authorizedTitle ?? base.authorizedTitle ?? 'Direktur Utama').trim(),
    invoicePrefix: normalizePrefix(override.invoicePrefix ?? base.invoicePrefix, 'INV'),
    receiptPrefix: normalizePrefix(override.receiptPrefix ?? base.receiptPrefix, 'KWT'),
    logo: override.logo !== undefined ? normalizeImageDataUrl(override.logo) : base.logo,
    stampImage: override.stampImage !== undefined ? normalizeImageDataUrl(override.stampImage) : (base.stampImage || ''),
    signatureImage: override.signatureImage !== undefined ? normalizeImageDataUrl(override.signatureImage) : (base.signatureImage || ''),
    materaiImage: override.materaiImage !== undefined ? normalizeImageDataUrl(override.materaiImage) : (base.materaiImage || ''),
    monthlyTarget: Math.max(1, sanitizeNumber(override.monthlyTarget, base.monthlyTarget)),
    taxRateDefault: Math.min(100, sanitizeNumber(override.taxRateDefault, base.taxRateDefault)),
    menus: {
      dashboard: String(override.menus?.dashboard || base.menus.dashboard).trim(),
      orders: String(override.menus?.orders || base.menus.orders).trim(),
      finance: String(override.menus?.finance || base.menus.finance).trim(),
      profitShare: String(override.menus?.profitShare || base.menus.profitShare || 'Pembagian Hasil').trim(),
      employees: String(override.menus?.employees || base.menus.employees).trim(),
      audit: String(override.menus?.audit || base.menus.audit).trim(),
      settings: String(override.menus?.settings || base.menus.settings).trim(),
    },
  };
}

let cachedDbState: { mtimeMs: number; size: number; data: DatabaseSchema } | null = null;
let inMemoryDbFallback: DatabaseSchema | null = null;

function readDB(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch {
    // Read-only container filesystem — continue with in-memory fallback
  }
  if (!fs.existsSync(DB_FILE)) {
    if (inMemoryDbFallback) return inMemoryDbFallback;
    const init = getInitialDB();
    const persisted = readSettingsPersist();
    if (persisted?.settings) {
      init.settings = mergeSettingsWithDefaults(init.settings, persisted.settings);
      init.settingsUpdatedAt = persisted.updatedAt || Date.now();
    } else {
      init.settingsUpdatedAt = 0;
    }
    const persistedEmps = readEmployeesPersist();
    if (persistedEmps) {
      init.employees = persistedEmps.employees;
      init.deletedEmployeeIds = persistedEmps.deletedEmployeeIds;
      init.employeesUpdatedAt = persistedEmps.updatedAt;
      const restoredServer = init.employees.find((e) => e.isServerAccount || e.role === 'Akun Server') || init.employees[0];
      if (restoredServer?.password) {
        init.adminClaimed = true;
      }
    }
    const persistedPS = readProfitSharePersist();
    if (persistedPS) {
      init.profitShare = persistedPS.config;
      init.profitShareUpdatedAt = persistedPS.updatedAt;
    }
    const persistedWD = readProfitShareWithdrawalsPersist();
    if (persistedWD) {
      init.profitShareWithdrawals = persistedWD.withdrawals;
      init.deletedProfitShareWithdrawalIds = persistedWD.deletedIds;
      init.profitShareWithdrawalsUpdatedAt = persistedWD.updatedAt;
    }
    const persistedLogs = readAuditLogsPersist();
    if (persistedLogs.length > 0) {
      init.auditLogs = mergeAuditLogs(init.auditLogs, persistedLogs);
    }
    const persistedRecords = readRecordsPersist();
    if (persistedRecords) {
      init.orders = persistedRecords.orders;
      init.receipts = persistedRecords.receipts;
      init.expenses = persistedRecords.expenses;
      init.deletedOrderIds = persistedRecords.deletedOrderIds;
      init.deletedReceiptIds = persistedRecords.deletedReceiptIds;
      init.deletedExpenseIds = persistedRecords.deletedExpenseIds;
      init.usedInvoiceNumbers = persistedRecords.usedInvoiceNumbers;
      init.usedReceiptNumbers = persistedRecords.usedReceiptNumbers;
      init.recordsUpdatedAt = persistedRecords.updatedAt;
    }
    inMemoryDbFallback = init;
    writeDB(init);
    return init;
  }

  try {
    const stat = fs.statSync(DB_FILE);
    if (cachedDbState && cachedDbState.mtimeMs === stat.mtimeMs && cachedDbState.size === stat.size) {
      return cachedDbState.data;
    }
  } catch {
    // Fall through to full read
  }

  let parsed: DatabaseSchema;
  try {
    parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as DatabaseSchema;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Empty DB payload');
    }
  } catch (err) {
    console.error('Database file unreadable, recovering from defaults & persist snapshots:', err instanceof Error ? err.message : err);
    parsed = getInitialDB();
  }
  // Normalize settings fields so undefined optional properties are cleanly preserved
  parsed.settings = mergeSettingsWithDefaults(getInitialDB().settings, parsed.settings);

  const lastSettingsAuditMs = (Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [])
    .filter((l) => l && l.action === 'Update Pengaturan' && l.timestamp)
    .reduce((max, l) => Math.max(max, Date.parse(l.timestamp) || 0), 0);

  if (typeof parsed.settingsUpdatedAt !== 'number' || parsed.settingsUpdatedAt <= 0) {
    parsed.settingsUpdatedAt = lastSettingsAuditMs;
  }

  // Keep ALL settings (text, numbers, menus, AND images) permanently locked to the latest
  // saved snapshot in settings.persist.json whenever db.json reverts to an older snapshot.
  if (!fs.existsSync(SETTINGS_PERSIST_FILE)) {
    writeSettingsPersist(parsed.settings, parsed.settingsUpdatedAt || Date.now());
  } else {
    const persisted = readSettingsPersist();
    if (persisted?.settings) {
      const dbTs = parsed.settingsUpdatedAt || 0;
      if (persisted.updatedAt > dbTs + 1000) {
        const mergedAll = mergeSettingsWithDefaults(parsed.settings, persisted.settings);
        const isChanged = JSON.stringify(mergedAll) !== JSON.stringify(parsed.settings);
        // Validate any restored images before committing
        const imagesValid =
          isValidImageDataUrl(mergedAll.logo) &&
          isValidImageDataUrl(mergedAll.stampImage || '') &&
          isValidImageDataUrl(mergedAll.signatureImage || '') &&
          isValidImageDataUrl(mergedAll.materaiImage || '');
        if (imagesValid && isChanged) {
          parsed.settings = mergedAll;
          parsed.settingsUpdatedAt = persisted.updatedAt;
          writeDB(parsed);
        }
      }
    }
  }

  // Keep ALL employees (names, directors, server account email, additions, deletions) locked
  // to the latest snapshot in employees.persist.json whenever db.json reverts to an older snapshot.
  const lastEmployeeAuditMs = (Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [])
    .filter(
      (l) =>
        l &&
        (l.action === 'Tambah Karyawan' ||
          l.action === 'Update Karyawan' ||
          l.action === 'Hapus Karyawan' ||
          l.action === 'Aktivasi Akun Server') &&
        l.timestamp
    )
    .reduce((max, l) => Math.max(max, Date.parse(l.timestamp) || 0), 0);

  if (typeof parsed.employeesUpdatedAt !== 'number' || parsed.employeesUpdatedAt <= 0) {
    parsed.employeesUpdatedAt = lastEmployeeAuditMs;
  }
  if (!Array.isArray(parsed.deletedEmployeeIds)) {
    parsed.deletedEmployeeIds = [];
  }

  if (!fs.existsSync(EMPLOYEES_PERSIST_FILE)) {
    writeEmployeesPersist(parsed.employees, parsed.deletedEmployeeIds, parsed.employeesUpdatedAt || 0);
  } else {
    const persistedEmps = readEmployeesPersist();
    if (persistedEmps && persistedEmps.updatedAt > (parsed.employeesUpdatedAt || 0) + 1000) {
      const currentById = new Map(parsed.employees.map((e) => [e.id, e]));
      parsed.employees = persistedEmps.employees.map((e) => {
        const existing = currentById.get(e.id);
        return {
          ...e,
          password: e.password || existing?.password || '',
        };
      });
      parsed.deletedEmployeeIds = persistedEmps.deletedEmployeeIds;
      parsed.employeesUpdatedAt = persistedEmps.updatedAt;
      writeDB(parsed);
    }
  }

  // Keep profit sharing percentages permanently locked to the latest saved configuration
  const validDbProfitShare = validateAndNormalizeProfitShare(parsed.profitShare);
  if (!validDbProfitShare.ok) {
    parsed.profitShare = { ...DEFAULT_PROFIT_SHARE };
  } else {
    parsed.profitShare = {
      ...validDbProfitShare.value,
      ...(typeof parsed.profitShareUpdatedAt === 'number' && parsed.profitShareUpdatedAt > 0
        ? { updatedAt: parsed.profitShareUpdatedAt }
        : {}),
      ...(parsed.profitShare?.updatedBy ? { updatedBy: parsed.profitShare.updatedBy } : {}),
    };
  }
  if (typeof parsed.profitShareUpdatedAt !== 'number' || parsed.profitShareUpdatedAt < 0) {
    parsed.profitShareUpdatedAt = 0;
  }

  if (!fs.existsSync(PROFIT_SHARE_PERSIST_FILE)) {
    writeProfitSharePersist(
      parsed.profitShare,
      parsed.profitShareUpdatedAt || 0,
      parsed.profitShare.updatedBy
    );
  } else {
    const persistedPS = readProfitSharePersist();
    if (persistedPS && persistedPS.updatedAt > (parsed.profitShareUpdatedAt || 0) + 1000) {
      parsed.profitShare = {
        ...persistedPS.config,
        updatedAt: persistedPS.updatedAt,
        ...(persistedPS.updatedBy ? { updatedBy: persistedPS.updatedBy } : {}),
      };
      parsed.profitShareUpdatedAt = persistedPS.updatedAt;
      writeDB(parsed);
    }
  }

  // Keep profit sharing withdrawals permanently locked to the latest saved snapshot
  parsed.profitShareWithdrawals = sanitizeProfitShareWithdrawals(parsed.profitShareWithdrawals);
  if (!Array.isArray(parsed.deletedProfitShareWithdrawalIds)) {
    parsed.deletedProfitShareWithdrawalIds = [];
  }
  if (typeof parsed.profitShareWithdrawalsUpdatedAt !== 'number' || parsed.profitShareWithdrawalsUpdatedAt < 0) {
    parsed.profitShareWithdrawalsUpdatedAt = 0;
  }
  if (!fs.existsSync(PROFIT_SHARE_WITHDRAWALS_PERSIST_FILE)) {
    writeProfitShareWithdrawalsPersist(
      parsed.profitShareWithdrawals,
      parsed.deletedProfitShareWithdrawalIds,
      parsed.profitShareWithdrawalsUpdatedAt
    );
  } else {
    const persistedWD = readProfitShareWithdrawalsPersist();
    if (persistedWD && persistedWD.updatedAt > (parsed.profitShareWithdrawalsUpdatedAt || 0) + 1000) {
      parsed.profitShareWithdrawals = persistedWD.withdrawals;
      parsed.deletedProfitShareWithdrawalIds = persistedWD.deletedIds;
      parsed.profitShareWithdrawalsUpdatedAt = persistedWD.updatedAt;
      writeDB(parsed);
    }
  }

  // Merge durable audit logs so activity history never rolls back or disappears
  if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];
  if (!fs.existsSync(AUDIT_LOGS_PERSIST_FILE)) {
    writeAuditLogsPersist(parsed.auditLogs);
  } else {
    const persistedLogs = readAuditLogsPersist();
    if (persistedLogs.length > 0) {
      const merged = mergeAuditLogs(parsed.auditLogs, persistedLogs);
      if (merged.length !== parsed.auditLogs.length || (merged[0]?.id && merged[0].id !== parsed.auditLogs[0]?.id)) {
        parsed.auditLogs = merged;
        writeDB(parsed);
      }
    }
  }

  if (!Array.isArray(parsed.receipts)) {
    parsed.receipts = parsed.orders
      .filter((o) => Number(o.paidAmount || 0) > 0 && o.receiptNumber)
      .map((o) => ({
        id: `KWT-${o.id}`,
        receiptNumber: o.receiptNumber,
        date: o.date,
        paidDate: o.date,
        customerName: o.customerName,
        customerEmail: o.customerEmail || '',
        customerPhone: o.customerPhone || '',
        customerAddress: o.customerAddress || '',
        receivedFrom: o.customerName,
        purpose: `Pembayaran untuk ${o.invoiceNumber} — ${o.items.map((i) => i.desc).join(', ')}`,
        notes: o.notes || '',
        amount: Number(o.paidAmount || 0),
        paymentMethod: o.paymentMethod || 'Transfer Bank',
        invoiceRef: o.invoiceNumber,
        status: o.status === 'Lunas' ? 'Lunas' : 'Sebagian',
        receivedBy: parsed.settings.authorizedSigner || o.createdBy || 'Keuangan',
        createdBy: o.createdBy || 'Admin',
      }));
  }

  // Keep ALL transactional records (orders, receipts, expenses, tombstones, used numbers)
  // permanently locked to records.persist.json whenever db.json reverts to an older snapshot.
  parsed.deletedOrderIds = normalizeIdListServer(parsed.deletedOrderIds, 1000);
  parsed.deletedReceiptIds = normalizeIdListServer(parsed.deletedReceiptIds, 1000);
  parsed.deletedExpenseIds = normalizeIdListServer(parsed.deletedExpenseIds, 1000);
  if (typeof parsed.recordsUpdatedAt !== 'number' || parsed.recordsUpdatedAt < 0) {
    parsed.recordsUpdatedAt = 0;
  }
  if (!fs.existsSync(RECORDS_PERSIST_FILE)) {
    const initialRecordsTs = parsed.recordsUpdatedAt || Date.now();
    parsed.recordsUpdatedAt = initialRecordsTs;
    writeRecordsPersist(parsed, initialRecordsTs);
  } else {
    const persistedRecords = readRecordsPersist();
    if (persistedRecords && persistedRecords.updatedAt > (parsed.recordsUpdatedAt || 0)) {
      parsed.orders = persistedRecords.orders;
      parsed.receipts = persistedRecords.receipts;
      parsed.expenses = persistedRecords.expenses;
      parsed.deletedOrderIds = persistedRecords.deletedOrderIds;
      parsed.deletedReceiptIds = persistedRecords.deletedReceiptIds;
      parsed.deletedExpenseIds = persistedRecords.deletedExpenseIds;
      parsed.usedInvoiceNumbers = normalizeUpperListServer([
        ...(Array.isArray(parsed.usedInvoiceNumbers) ? parsed.usedInvoiceNumbers : []),
        ...persistedRecords.usedInvoiceNumbers,
      ]);
      parsed.usedReceiptNumbers = normalizeUpperListServer([
        ...(Array.isArray(parsed.usedReceiptNumbers) ? parsed.usedReceiptNumbers : []),
        ...persistedRecords.usedReceiptNumbers,
      ]);
      parsed.recordsUpdatedAt = persistedRecords.updatedAt;
      writeDB(parsed);
    }
  }
  // Permanently track all ever-used Invoice & Kwitansi numbers so none can be reused
  const invSet = new Set<string>(
    (Array.isArray(parsed.usedInvoiceNumbers) ? parsed.usedInvoiceNumbers : [])
      .map((n) => String(n || '').trim().toUpperCase())
      .filter(Boolean)
  );
  parsed.orders.forEach((o) => {
    if (o.invoiceNumber) invSet.add(String(o.invoiceNumber).trim().toUpperCase());
  });
  parsed.usedInvoiceNumbers = Array.from(invSet);

  const kwtSet = new Set<string>(
    (Array.isArray(parsed.usedReceiptNumbers) ? parsed.usedReceiptNumbers : [])
      .map((n) => String(n || '').trim().toUpperCase())
      .filter(Boolean)
  );
  parsed.orders.forEach((o) => {
    if (o.receiptNumber) kwtSet.add(String(o.receiptNumber).trim().toUpperCase());
  });
  parsed.receipts.forEach((r) => {
    if (r.receiptNumber) kwtSet.add(String(r.receiptNumber).trim().toUpperCase());
  });
  parsed.usedReceiptNumbers = Array.from(kwtSet);

  // Permanently purge legacy sample 2026 codes (INV/2026/*, KWT/2026/*) and purged 2026 expenses
  const purged = purgeLegacySample2026Records(parsed);
  if (purged.removedOrders > 0 || purged.removedReceipts > 0 || purged.removedExpenses > 0) {
    parsed.auditLogs = [
      {
        id: `AUD-PURGE-2026-${Date.now()}`,
        timestamp: new Date().toISOString(),
        user: 'Sistem',
        role: 'Akun Server',
        action: 'Hapus Permanen Data 2026',
        detail: `Menghapus permanen ${purged.removedOrders} invoice contoh (INV/2026/), ${purged.removedReceipts} kwitansi contoh (KWT/2026/), dan ${purged.removedExpenses} catatan pengeluaran 2026.`,
        category: 'Transaksi',
      },
      ...(Array.isArray(parsed.auditLogs) ? parsed.auditLogs : []),
    ].slice(0, MAX_AUDIT_LOGS);
    writeAuditLogsPersist(parsed.auditLogs);
    touchAndPersistRecords(parsed, 'system-purge');
    writeDB(parsed);
  }

  // If INITIAL_ADMIN_PASSWORD is set via env, ensure server account exists and is usable
  if (ENV_ADMIN_PASSWORD) {
    parsed.adminClaimed = true;
  }

  try {
    const stat = fs.statSync(DB_FILE);
    cachedDbState = { mtimeMs: stat.mtimeMs, size: stat.size, data: parsed };
  } catch {
    cachedDbState = null;
  }
  return parsed;
}

const LEGACY_SAMPLE_INV_2026_RE = /^INV\/2026\//i;
const LEGACY_SAMPLE_KWT_2026_RE = /^KWT\/2026\//i;
const PURGED_EXPENSE_2026_IDS = new Set([
  'EXP-2601-01',
  'EXP-2602-01',
  'EXP-2603-01',
  'EXP-2604-01',
  'EXP-2605-01',
  'EXP-2606-01',
  'EXP-2606-02',
  'EXP-2607-01',
  'EXP-2608-01',
  'EXP-2609-01',
  'EXP-2610-01',
  'EXP-2610-02',
  'EXP-2611-01',
  'EXP-2612-01',
  'EXP-2612-02',
  'EXP-2612-03',
  'EXP-1798188055522',
  'EXP-1798130650996',
]);

function isLegacySampleOrder(order: Partial<StoredOrder> | null | undefined): boolean {
  if (!order) return false;
  return LEGACY_SAMPLE_INV_2026_RE.test(String(order.invoiceNumber || '').trim());
}

function isLegacySampleReceipt(receipt: Partial<StoredReceipt> | null | undefined): boolean {
  if (!receipt) return false;
  return (
    LEGACY_SAMPLE_KWT_2026_RE.test(String(receipt.receiptNumber || '').trim()) ||
    LEGACY_SAMPLE_INV_2026_RE.test(String(receipt.invoiceRef || '').trim())
  );
}

function isPurged2026Expense(expense: Partial<StoredExpense> | null | undefined): boolean {
  if (!expense?.id) return false;
  return PURGED_EXPENSE_2026_IDS.has(String(expense.id).trim());
}

function purgeLegacySample2026Records(
  db: DatabaseSchema
): { removedOrders: number; removedReceipts: number; removedExpenses: number } {
  const prevOrders = Array.isArray(db.orders) ? db.orders : [];
  const prevReceipts = Array.isArray(db.receipts) ? db.receipts : [];
  const prevExpenses = Array.isArray(db.expenses) ? db.expenses : [];
  const removedOrderIds: string[] = [];
  const removedReceiptIds: string[] = [];
  const removedExpenseIds: string[] = [];

  db.orders = prevOrders.filter((o) => {
    if (isLegacySampleOrder(o)) {
      if (o?.id) removedOrderIds.push(o.id);
      return false;
    }
    return true;
  });

  db.receipts = prevReceipts.filter((r) => {
    if (isLegacySampleReceipt(r)) {
      if (r?.id) removedReceiptIds.push(r.id);
      return false;
    }
    return true;
  });

  db.expenses = prevExpenses.filter((e) => {
    if (isPurged2026Expense(e)) {
      if (e?.id) removedExpenseIds.push(e.id);
      return false;
    }
    return true;
  });

  if (removedOrderIds.length > 0) {
    db.deletedOrderIds = normalizeIdListServer([...(db.deletedOrderIds || []), ...removedOrderIds], 1000);
  }
  if (removedReceiptIds.length > 0) {
    db.deletedReceiptIds = normalizeIdListServer([...(db.deletedReceiptIds || []), ...removedReceiptIds], 1000);
  }
  db.deletedExpenseIds = normalizeIdListServer(
    [...(db.deletedExpenseIds || []), ...removedExpenseIds, ...PURGED_EXPENSE_2026_IDS],
    1000
  );

  db.usedInvoiceNumbers = normalizeUpperListServer(
    (Array.isArray(db.usedInvoiceNumbers) ? db.usedInvoiceNumbers : []).filter(
      (n) => !LEGACY_SAMPLE_INV_2026_RE.test(String(n || '').trim())
    ),
    1000
  );
  db.usedReceiptNumbers = normalizeUpperListServer(
    (Array.isArray(db.usedReceiptNumbers) ? db.usedReceiptNumbers : []).filter(
      (n) => !LEGACY_SAMPLE_KWT_2026_RE.test(String(n || '').trim())
    ),
    1000
  );

  return {
    removedOrders: removedOrderIds.length,
    removedReceipts: removedReceiptIds.length,
    removedExpenses: removedExpenseIds.length,
  };
}

// --- Real-Time SSE Broadcast Hub (instant cross-account sync on every mutation) ---
const liveSseClients = new Set<Response>();
let liveBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
let lastBroadcastTs = 0;

function scheduleLiveBroadcast(): void {
  if (liveSseClients.size === 0) return;
  if (liveBroadcastTimer) return;
  liveBroadcastTimer = setTimeout(() => {
    liveBroadcastTimer = null;
    lastBroadcastTs = Date.now();
    const payload = `data: ${JSON.stringify({ type: 'sync', ts: lastBroadcastTs })}\n\n`;
    for (const client of liveSseClients) {
      try {
        if (!client.writableEnded) {
          client.write(payload);
        } else {
          liveSseClients.delete(client);
        }
      } catch {
        liveSseClients.delete(client);
      }
    }
  }, 15);
}

function writeDB(db: DatabaseSchema): void {
  inMemoryDbFallback = db;
  const saved = writeJsonAtomic(DB_FILE, db);
  if (!saved) {
    cachedDbState = null;
    scheduleLiveBroadcast();
    return;
  }
  try {
    const stat = fs.statSync(DB_FILE);
    cachedDbState = { mtimeMs: stat.mtimeMs, size: stat.size, data: db };
  } catch {
    cachedDbState = null;
  }
  scheduleLiveBroadcast();
}

const MAX_AUDIT_LOGS = 2000;

function inferAuditCategory(action: string): string {
  const a = String(action || '').toLowerCase();
  if (/login|logout|aktivasi akun/.test(a)) return 'Login';
  if (/invoice|kwitansi|pembayaran|pengeluaran/.test(a)) return 'Transaksi';
  if (/pembagian hasil|profit sharing/.test(a)) return 'Profit Sharing';
  if (/karyawan|struktur|link akses|undangan/.test(a)) return 'Karyawan';
  if (/pengaturan|menu|bahasa|fitur/.test(a)) return 'Pengaturan';
  return 'Sistem';
}

function sanitizeAuditLogs(raw: unknown): StoredAuditLog[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is StoredAuditLog => Boolean(item && typeof item === 'object' && typeof (item as StoredAuditLog).id === 'string'))
    .map((l) => {
      const action = String(l.action || 'Aktivitas').trim().slice(0, 80);
      return {
        id: String(l.id).trim().slice(0, 80),
        timestamp: String(l.timestamp || new Date().toISOString()),
        user: String(l.user || 'Sistem').trim().slice(0, 120),
        role: String(l.role || '-').trim().slice(0, 60),
        action,
        detail: String(l.detail || '').trim().slice(0, 400),
        category: l.category ? String(l.category).trim().slice(0, 40) : inferAuditCategory(action),
      };
    })
    .slice(0, MAX_AUDIT_LOGS);
}

function mergeAuditLogs(a: StoredAuditLog[], b: StoredAuditLog[]): StoredAuditLog[] {
  const map = new Map<string, StoredAuditLog>();
  for (const item of [...sanitizeAuditLogs(a), ...sanitizeAuditLogs(b)]) {
    if (!item.id) continue;
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values())
    .sort((x, y) => (Date.parse(y.timestamp) || 0) - (Date.parse(x.timestamp) || 0))
    .slice(0, MAX_AUDIT_LOGS);
}

function writeAuditLogsPersist(logs: StoredAuditLog[]): void {
  try {
    writeJsonAtomic(AUDIT_LOGS_PERSIST_FILE, {
      logs: sanitizeAuditLogs(logs),
      updatedAt: Date.now(),
    });
  } catch {
    // Non-fatal fallback
  }
}

function readAuditLogsPersist(): StoredAuditLog[] {
  try {
    if (!fs.existsSync(AUDIT_LOGS_PERSIST_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(AUDIT_LOGS_PERSIST_FILE, 'utf8')) as { logs?: unknown };
    return sanitizeAuditLogs(parsed?.logs);
  } catch {
    return [];
  }
}

function addAudit(
  db: DatabaseSchema,
  user: { name: string; role: string },
  action: string,
  detail: string,
  category?: string
) {
  if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
  const safeAction = String(action || 'Aktivitas').trim().slice(0, 80);
  db.auditLogs.unshift({
    id: `LOG-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    timestamp: new Date().toISOString(),
    user: String(user?.name || 'Sistem').trim().slice(0, 120),
    role: String(user?.role || '-').trim().slice(0, 60),
    action: safeAction,
    detail: String(detail || '').trim().slice(0, 400),
    category: category || inferAuditCategory(safeAction),
  });
  if (db.auditLogs.length > MAX_AUDIT_LOGS) {
    db.auditLogs = db.auditLogs.slice(0, MAX_AUDIT_LOGS);
  }
  writeAuditLogsPersist(db.auditLogs);
}

function sanitizeEmployee(emp: StoredEmployee) {
  const { password, ...rest } = emp;
  return { ...rest, hasPassword: Boolean(password) };
}

function normalizePrefix(raw: string | undefined, fallback: 'INV' | 'KWT'): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9/_-]/g, '')
    .replace(/\/+/g, '/')
    .replace(/^\/|\/$/g, '');
  return cleaned || fallback;
}

function generateDocNumber(
  rawPrefix: string | undefined,
  dateStr: string,
  existingNumbers: string[],
  fallback: 'INV' | 'KWT' = 'INV'
): string {
  const prefix = normalizePrefix(rawPrefix, fallback);
  const parts = String(dateStr || '').split('-');
  let yyyy: number;
  let mm: string;
  if (parts.length === 3 && /^\d{4}$/.test(parts[0]) && /^\d{2}$/.test(parts[1])) {
    yyyy = Number(parts[0]);
    mm = parts[1];
  } else {
    const now = new Date();
    yyyy = now.getFullYear();
    mm = String(now.getMonth() + 1).padStart(2, '0');
  }
  const pattern = `${prefix}/${yyyy}/${mm}/`;
  const usedSet = new Set(existingNumbers.map((n) => String(n || '').trim().toUpperCase()));
  let maxSeq = 0;
  for (const val of existingNumbers) {
    const clean = String(val || '').trim().toUpperCase();
    if (clean.startsWith(pattern)) {
      const seq = parseInt(clean.slice(pattern.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  let nextSeq = maxSeq + 1;
  while (usedSet.has(`${pattern}${String(nextSeq).padStart(4, '0')}`)) {
    nextSeq += 1;
  }
  return `${pattern}${String(nextSeq).padStart(4, '0')}`;
}

function recordUsedNumber(list: string[] | undefined, docNo: string): string[] {
  const set = new Set((list || []).map((n) => String(n || '').trim().toUpperCase()).filter(Boolean));
  if (docNo.trim()) set.add(docNo.trim().toUpperCase());
  return Array.from(set);
}

function generateRandomWorkId(existingOrders: StoredOrder[]): string {
  const used = new Set(
    existingOrders.map((o) => String(o.workId || '').trim().toUpperCase()).filter(Boolean)
  );
  for (let i = 0; i < 40; i++) {
    const digits = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const candidate = `CSC${digits}`;
    if (!used.has(candidate)) return candidate;
  }
  return `CSC${String(Date.now()).slice(-6)}`;
}

const TRANSLATE_CACHE_FILE = path.resolve(DATA_DIR, 'i18n_cache.json');
const translateCache = new Map<string, Map<string, string>>();
const VALID_LANG_CODE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim() || '';
let geminiAi: GoogleGenAI | null = null;
if (GEMINI_API_KEY) {
  try {
    geminiAi = new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  } catch (err) {
    console.warn('Inisialisasi Gemini dinonaktifkan:', err instanceof Error ? err.message : err);
    geminiAi = null;
  }
}

function loadTranslateCacheFromDisk(): void {
  try {
    if (!fs.existsSync(TRANSLATE_CACHE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(TRANSLATE_CACHE_FILE, 'utf8')) as Record<
      string,
      Record<string, string>
    >;
    if (!raw || typeof raw !== 'object') return;
    for (const [lang, entries] of Object.entries(raw)) {
      if (!VALID_LANG_CODE_RE.test(lang) || !entries || typeof entries !== 'object') continue;
      const map = new Map<string, string>();
      for (const [k, v] of Object.entries(entries)) {
        if (typeof v === 'string' && v.trim()) map.set(k, v);
      }
      translateCache.set(lang, map);
    }
  } catch {
    // Ignore invalid cache file on startup
  }
}

let persistCacheTimer: NodeJS.Timeout | null = null;
function schedulePersistTranslateCache(): void {
  if (persistCacheTimer) return;
  persistCacheTimer = setTimeout(() => {
    persistCacheTimer = null;
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const obj: Record<string, Record<string, string>> = {};
      for (const [lang, map] of translateCache.entries()) {
        const inner: Record<string, string> = {};
        let count = 0;
        for (const [k, v] of map.entries()) {
          inner[k] = v;
          count += 1;
          if (count >= 4000) break;
        }
        obj[lang] = inner;
      }
      writeJsonAtomic(TRANSLATE_CACHE_FILE, obj);
    } catch {
      // Ignore write failures cleanly
    }
  }, 1500);
}

loadTranslateCacheFromDisk();

function getLangCache(lang: string): Map<string, string> {
  let map = translateCache.get(lang);
  if (!map) {
    map = new Map<string, string>();
    translateCache.set(lang, map);
  }
  return map;
}

interface BatchTranslationResult {
  values: string[];
  confirmed: boolean[];
  provider: 'gemini' | 'mymemory' | 'none';
}

let geminiAuthDisabledUntil = 0;

async function translateBatchWithGemini(
  targetLang: string,
  languageName: string,
  items: string[]
): Promise<BatchTranslationResult | null> {
  if (!geminiAi || items.length === 0 || Date.now() < geminiAuthDisabledUntil) return null;
  try {
    const label = languageName ? `${languageName} [${targetLang}]` : targetLang;
    const interaction = await geminiAi.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: {
        thinking_level: 'minimal',
      },
      system_instruction:
        'You are a fast, accurate enterprise ERP/accounting UI translator. Translate every string in the input array from Indonesian (or mixed Indonesian/English UI text) into the target language. Preserve brand names (PT. Cakrawala Supplay Chain, CSC), currency codes (Rp, IDR), placeholders, and invoice/receipt codes. Return ONLY JSON {"translations":[...]} with the EXACT same length and order as the input array.',
      input: `Target: ${label}\nStrings (${items.length}):\n${JSON.stringify(items)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            translations: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['translations'],
        },
      },
    });
    const rawText = (interaction as { output_text?: string }).output_text?.trim() || '';
    if (!rawText) return null;
    const parsed = JSON.parse(rawText) as { translations?: unknown };
    if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
      return null;
    }
    const values = parsed.translations.map((v, idx) =>
      typeof v === 'string' && v.trim() ? v.trim() : items[idx]
    );
    const confirmed = parsed.translations.map((v) => typeof v === 'string' && v.trim().length > 0);
    return { values, confirmed, provider: 'gemini' };
  } catch (err) {
    const status = typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
    const msg = err instanceof Error ? err.message : String(err);
    if (status === 401 || status === 403 || /\b(401|403|UNAUTHENTICATED|ACCOUNT_STATE_INVALID)\b/i.test(msg)) {
      geminiAuthDisabledUntil = Date.now() + 30 * 60_000;
      console.warn('Gemini translation unavailable (auth disabled); using fast fallback translator.');
    } else {
      console.warn('Gemini fast translate fallback:', msg);
    }
    return null;
  }
}

async function translateSingleMyMemory(targetLang: string, text: string): Promise<{ value: string; ok: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=${encodeURIComponent(`id|${targetLang}`)}`;
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return { value: text, ok: false };
    const json = (await resp.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const translated = json?.responseData?.translatedText?.trim() || '';
    if (
      json?.responseStatus === 200 &&
      translated &&
      !/^MYMEMORY WARNING/i.test(translated) &&
      !/^INVALID TARGET LANGUAGE/i.test(translated)
    ) {
      return { value: translated, ok: true };
    }
    return { value: text, ok: false };
  } catch {
    return { value: text, ok: false };
  } finally {
    clearTimeout(timer);
  }
}

async function translateBatchWithMyMemory(
  targetLang: string,
  items: string[]
): Promise<BatchTranslationResult> {
  const values = new Array<string>(items.length);
  const confirmed = new Array<boolean>(items.length);
  const concurrency = 12;
  for (let i = 0; i < items.length; i += concurrency) {
    const slice = items.slice(i, i + concurrency);
    const results = await Promise.all(
      slice.map((item) => translateSingleMyMemory(targetLang, item))
    );
    results.forEach((r, idx) => {
      values[i + idx] = r.value;
      confirmed[i + idx] = r.ok;
    });
  }
  const anyOk = confirmed.some(Boolean);
  return { values, confirmed, provider: anyOk ? 'mymemory' : 'none' };
}

async function translateBatchReliable(
  targetLang: string,
  languageName: string,
  items: string[]
): Promise<BatchTranslationResult> {
  const gemResult = await translateBatchWithGemini(targetLang, languageName, items);
  if (gemResult) return gemResult;
  return translateBatchWithMyMemory(targetLang, items);
}

function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Sesi berakhir. Silakan login kembali.' });
    return;
  }
  const db = readDB();
  const emp = db.employees.find((e) => e.id === decoded.id);
  if (!emp || emp.status !== 'Aktif') {
    res.status(401).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
    return;
  }
  req.user = emp;
  next();
}

function requireRole(...roles: Array<'Akun Server' | 'Komisaris' | 'Direktur Utama' | 'Admin' | 'Karyawan'>) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.user && (req.user.isServerAccount || req.user.role === 'Akun Server' || roles.includes(req.user.role))) {
      next();
      return;
    }
    res.status(403).json({ error: 'Akses ditolak: Jabatan Anda tidak memiliki izin untuk aksi ini.' });
  };
}

function isServerAccountUser(user?: StoredEmployee): boolean {
  return Boolean(user && (user.isServerAccount || user.role === 'Akun Server'));
}

function requireServerAccount(req: AuthRequest, res: Response, next: NextFunction) {
  if (isServerAccountUser(req.user)) {
    next();
    return;
  }
  res.status(403).json({
    error: 'Pengaturan perusahaan terkunci. Hanya Akun Server Pusat yang dapat mengubah data di menu Settings.',
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });
  // Built-in gzip compression for large JSON API responses (cuts bootstrap/sync bandwidth significantly)
  app.use((req, res, next) => {
    const accept = String(req.headers['accept-encoding'] || '');
    if (!accept.includes('gzip') || !req.path.startsWith('/api/')) {
      next();
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      try {
        const serialized = JSON.stringify(body);
        if (serialized && serialized.length >= 1024 && !res.headersSent) {
          zlib.gzip(serialized, { level: 6 }, (err, compressed) => {
            if (res.headersSent || res.writableEnded) {
              return;
            }
            if (err) {
              origJson(body);
              return;
            }
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('Content-Length', String(compressed.length));
            res.end(compressed);
          });
          return res;
        }
      } catch {
        // Fallback to standard JSON response
      }
      return origJson(body);
    }) as typeof res.json;
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  // Lightweight per-IP sliding-window guard for public translation proxy
  const translateHits = new Map<string, { count: number; resetAt: number }>();
  const checkTranslateRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const rec = translateHits.get(ip);
    if (!rec || now > rec.resetAt) {
      translateHits.set(ip, { count: 1, resetAt: now + 60_000 });
      if (translateHits.size > 500) {
        for (const [k, v] of translateHits.entries()) {
          if (now > v.resetAt) translateHits.delete(k);
        }
      }
      return true;
    }
    if (rec.count >= 120) return false;
    rec.count += 1;
    return true;
  };

  // Health check endpoint (never blocks on DB initialization)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
  });

  // Ensure DB exists on startup without crashing the HTTP listener if filesystem is temporarily constrained
  try {
    readDB();
  } catch (err) {
    console.error('Peringatan inisialisasi database awal:', err instanceof Error ? err.message : err);
  }

  // --- Public Company Info & Setup Status ---
  app.get('/api/public-info', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const db = readDB();
    const serverEmp = db.employees.find((e) => e.isServerAccount) || db.employees[0];
    const needsSetup = !ENV_ADMIN_PASSWORD && !db.adminClaimed && !serverEmp?.password;
    const envShare = (process.env.SHARED_APP_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
    let shareUrl = '';
    if (envShare && /^https?:\/\//i.test(envShare)) {
      shareUrl = envShare.replace('://ais-dev-', '://ais-pre-');
    } else {
      const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const proto = forwardedProto === 'http' ? 'http' : 'https';
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
        shareUrl = `${proto}://${host}`.replace('://ais-dev-', '://ais-pre-');
      }
    }
    res.json({
      companyName: db.settings.companyName,
      tagline: db.settings.tagline,
      logo: db.settings.logo,
      needsSetup,
      defaultServerEmail: serverEmp?.email || 'server@nusantaradigital.co.id',
      settingsUpdatedAt: db.settingsUpdatedAt || 0,
      dataVersion: computeWorkspaceDataVersion(db),
      ...(shareUrl ? { shareUrl } : {}),
    });
  });

  // --- Full-Website Translation Proxy (Fast gemini-3.5-flash-lite + parallel batch + persistent cache) ---
  app.post('/api/translate', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkTranslateRateLimit(clientIp)) {
      res.status(429).json({ error: 'Terlalu banyak permintaan terjemahan. Coba lagi sebentar.' });
      return;
    }
    const targetLang = String(req.body?.targetLang || '').trim();
    const languageName = String(req.body?.languageName || '').trim().slice(0, 120);
    const rawTexts = req.body?.texts;
    if (!targetLang || targetLang === 'id' || !VALID_LANG_CODE_RE.test(targetLang)) {
      res.status(400).json({ error: 'Kode bahasa tidak valid.' });
      return;
    }
    if (!Array.isArray(rawTexts) || rawTexts.length === 0) {
      res.json({ translations: {}, translatedKeys: [], provider: 'none' });
      return;
    }

    const cache = getLangCache(targetLang);
    const uniqueTexts = Array.from(
      new Set(
        rawTexts
          .map((t) => (typeof t === 'string' ? t.trim() : ''))
          .filter((t) => t.length > 0 && t.length <= 800)
      )
    ).slice(0, 500);

    const result: Record<string, string> = {};
    const translatedKeys: string[] = [];
    const missing: string[] = [];

    for (const txt of uniqueTexts) {
      const hit = cache.get(txt);
      if (hit !== undefined) {
        result[txt] = hit;
        translatedKeys.push(txt);
      } else {
        missing.push(txt);
      }
    }

    let lastProvider: 'gemini' | 'mymemory' | 'cache' | 'none' =
      translatedKeys.length > 0 && missing.length === 0 ? 'cache' : 'none';
    let cacheChanged = false;

    if (missing.length > 0) {
      const chunkSize = 80;
      const chunks: string[][] = [];
      for (let i = 0; i < missing.length; i += chunkSize) {
        chunks.push(missing.slice(i, i + chunkSize));
      }

      // Run up to 3 chunks in parallel for sub-2s full-page translation
      const concurrency = 3;
      for (let i = 0; i < chunks.length; i += concurrency) {
        const group = chunks.slice(i, i + concurrency);
        const groupResults = await Promise.all(
          group.map((chunk) => translateBatchReliable(targetLang, languageName, chunk))
        );
        groupResults.forEach((batchRes, gIdx) => {
          const chunk = group[gIdx];
          if (batchRes.provider !== 'none') {
            lastProvider = batchRes.provider;
          }
          chunk.forEach((orig, idx) => {
            const val = batchRes.values[idx] || orig;
            const ok = batchRes.confirmed[idx];
            if (ok && val.length > 0) {
              if (cache.size < 12000) cache.set(orig, val);
              translatedKeys.push(orig);
              cacheChanged = true;
            }
            result[orig] = val;
          });
        });
      }
    }

    if (cacheChanged) {
      schedulePersistTranslateCache();
    }

    res.json({ translations: result, translatedKeys, provider: lastProvider });
  });

  // --- One-time First-Run Admin Claim (only when INITIAL_ADMIN_PASSWORD is unset & unclaimed) ---
  app.post('/api/setup', (req, res) => {
    const db = readDB();
    const serverEmp = db.employees.find((e) => e.isServerAccount) || db.employees[0];
    if (ENV_ADMIN_PASSWORD || db.adminClaimed || serverEmp?.password) {
      res.status(409).json({ error: 'Akun Direktur Utama sudah dikonfigurasi. Silakan login.' });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    const password = String(req.body?.password || '');

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Masukkan alamat email perusahaan yang valid.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }

    if (serverEmp) {
      serverEmp.email = email;
      serverEmp.name = name || 'Server Terpusat';
      serverEmp.password = hashPassword(password);
      serverEmp.isServerAccount = true;
      serverEmp.role = 'Akun Server';
      serverEmp.position = 'Administrator Server Pusat';
      serverEmp.department = 'IT & Server Pusat';
      serverEmp.parentId = '';
      serverEmp.status = 'Aktif';
      db.settings.email = email;
      db.adminClaimed = true;
      addAudit(db, serverEmp, 'Aktivasi Akun Server', `Akun Server Pusat (${email}) berhasil diaktifkan.`);
      writeDB(db);
      const token = createToken({ id: serverEmp.id, role: serverEmp.role });
      res.json({ token, user: sanitizeEmployee(serverEmp) });
      return;
    }
    res.status(500).json({ error: 'Gagal menemukan struktur akun pusat.' });
  });

  // --- Login (logs both successful & failed attempts without logging passwords) ---
  app.post('/api/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
    const password = String(req.body?.password || '');
    if (!email || !password) {
      res.status(400).json({ error: 'Email perusahaan dan kata sandi wajib diisi.' });
      return;
    }
    const db = readDB();
    const emp = db.employees.find((e) => e.email.toLowerCase() === email);
    if (!emp) {
      addAudit(db, { name: email, role: 'Tidak Dikenal' }, 'Login Gagal', `Percobaan masuk dengan email tidak terdaftar: ${email}`, 'Login');
      writeDB(db);
      res.status(401).json({ error: 'Email perusahaan atau kata sandi salah.' });
      return;
    }

    if (emp.status !== 'Aktif') {
      addAudit(db, emp, 'Login Ditolak', `Percobaan masuk ke akun nonaktif (${emp.email})`, 'Login');
      writeDB(db);
      res.status(403).json({ error: 'Akun karyawan ini sedang dinonaktifkan.' });
      return;
    }

    // If employee has no password configured yet and no env override applies
    if (!emp.password && !(emp.isServerAccount && ENV_ADMIN_PASSWORD)) {
      addAudit(db, emp, 'Login Ditolak', `Akun ${emp.email} belum memiliki kata sandi login.`, 'Login');
      writeDB(db);
      res.status(401).json({
        error: 'Akun Anda belum memiliki kata sandi login. Hubungi Akun Server atau Direksi untuk mengatur kata sandi terlebih dahulu.',
      });
      return;
    }

    // Env override for server account (INITIAL_ADMIN_PASSWORD always takes precedence)
    let valid = false;
    if (emp.isServerAccount && ENV_ADMIN_PASSWORD) {
      const a = Buffer.from(password);
      const b = Buffer.from(ENV_ADMIN_PASSWORD);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      valid = verifyPassword(password, emp.password);
    }

    if (!valid) {
      addAudit(db, emp, 'Login Gagal', `Kata sandi salah untuk akun ${emp.email}`, 'Login');
      writeDB(db);
      res.status(401).json({ error: 'Email perusahaan atau kata sandi salah.' });
      return;
    }

    const token = createToken({ id: emp.id, role: emp.role });
    addAudit(db, emp, 'Login Sistem', `Masuk ke sistem menggunakan ${emp.email}`, 'Login');
    writeDB(db);
    res.json({ token, user: sanitizeEmployee(emp) });
  });

  // --- Logout Audit Trail ---
  app.post('/api/logout', authMiddleware, (req: AuthRequest, res) => {
    const db = readDB();
    addAudit(db, req.user!, 'Logout Sistem', `Keluar dari sistem (${req.user!.email})`, 'Login');
    writeDB(db);
    res.json({ ok: true });
  });

  // --- Live Audit Logs (Strictly Komisaris, Direktur Utama & Akun Server) ---
  app.get('/api/audit-logs', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (_req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const db = readDB();
    res.json({ auditLogs: db.auditLogs });
  });

  // --- Client-side Activity Logger (Allowlisted actions, server-verified actor) ---
  const ALLOWED_CLIENT_AUDIT_ACTIONS = new Set([
    'Ekspor PDF Invoice',
    'Ekspor PDF Kwitansi',
    'Ekspor PDF Laporan',
    'Ekspor PDF Pembagian Hasil',
    'Ekspor Excel',
    'Bagikan Link Akses',
    'Sinkronisasi Cloud',
    'Ubah Bahasa',
  ]);
  app.post('/api/audit-events', authMiddleware, (req: AuthRequest, res) => {
    const action = String(req.body?.action || '').trim().slice(0, 80);
    const detail = String(req.body?.detail || '').trim().slice(0, 260);
    if (!ALLOWED_CLIENT_AUDIT_ACTIONS.has(action) || !detail) {
      res.status(400).json({ error: 'Aktivitas audit tidak valid.' });
      return;
    }
    const db = readDB();
    addAudit(db, req.user!, action, detail);
    writeDB(db);
    res.status(201).json({ ok: true });
  });

  // --- Bootstrap Authenticated Workspace ---
  app.get('/api/bootstrap', authMiddleware, (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const db = readDB();
    res.json(buildWorkspaceSnapshot(db, req.user!));
  });

  // --- Silent Live Sync Snapshot (role-scoped, conditional short-circuit, no audit spam) ---
  app.get('/api/sync-snapshot', authMiddleware, (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const db = readDB();
    const user = req.user!;
    const q = req.query;
    if (q.sTs !== undefined) {
      const isExecutive =
        user.isServerAccount ||
        user.role === 'Akun Server' ||
        user.role === 'Komisaris' ||
        user.role === 'Direktur Utama';
      const sameSettings =
        Number(q.sTs) === Number(db.settingsUpdatedAt || 0) &&
        String(q.sSig || '') === computeSettingsSyncSignature(db.settings);
      const sameEmps =
        Number(q.eTs) === Number(db.employeesUpdatedAt || 0) &&
        Number(q.emLen) === db.employees.length &&
        String(q.eSig || '') === computeEmployeesSyncSignature(db);
      const currentSig = computeRecordsSyncSignature(db);
      const sameRecords =
        Number(q.rTs) === Number(db.recordsUpdatedAt || 0) &&
        Number(q.oLen) === db.orders.length &&
        Number(q.rcLen) === db.receipts.length &&
        Number(q.exLen) === db.expenses.length &&
        Number(q.doLen ?? -1) === (db.deletedOrderIds || []).length &&
        Number(q.drLen ?? -1) === (db.deletedReceiptIds || []).length &&
        Number(q.deLen ?? -1) === (db.deletedExpenseIds || []).length &&
        String(q.rSig || '') === currentSig;
      const sameExec = !isExecutive
        ? true
        : Number(q.pTs) === Number(db.profitShareUpdatedAt || 0) &&
          Number(q.wTs) === Number(db.profitShareWithdrawalsUpdatedAt || 0) &&
          Number(q.wLen) === (db.profitShareWithdrawals || []).length &&
          String(q.pSig || '') === computeProfitShareSyncSignature(db) &&
          Number(q.lLen) === db.auditLogs.length &&
          String(q.lId || '') === String(db.auditLogs[0]?.id || '');
      if (sameSettings && sameEmps && sameRecords && sameExec) {
        res.json({ unchanged: true });
        return;
      }
    }
    res.json(buildWorkspaceSnapshot(db, user));
  });

  // --- Real-Time SSE Event Stream (pushes instant update notice to all connected accounts) ---
  app.get('/api/events', authMiddleware, (req: AuthRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: lastBroadcastTs || Date.now() })}\n\n`);
    liveSseClients.add(res);
    const keepalive = setInterval(() => {
      try {
        if (!res.writableEnded) res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepalive);
        liveSseClients.delete(res);
      }
    }, 25_000);
    req.on('close', () => {
      clearInterval(keepalive);
      liveSseClients.delete(res);
    });
  });

  // --- Orders & Auto-Numbered Invoice / Receipt ---
  app.post('/api/orders', authMiddleware, (req: AuthRequest, res) => {
    const db = readDB();
    const b = req.body || {};
    const customerName = String(b.customerName || '').trim();
    if (!customerName) {
      res.status(400).json({ error: 'Nama pelanggan wajib diisi.' });
      return;
    }
    const sanitizeLineList = (raw: unknown, defaultUnit: string): StoredLineItem[] => {
      if (!Array.isArray(raw)) return [];
      return raw
        .map((it: { code?: string; desc?: string; unit?: string; qty?: number; price?: number; discountPct?: number }) => ({
          code: String(it.code || '').trim(),
          desc: String(it.desc || '').trim(),
          unit: String(it.unit || defaultUnit).trim() || defaultUnit,
          qty: Math.max(1, sanitizeNumber(it.qty, 1)),
          price: sanitizeNumber(it.price, 0),
          discountPct: Math.min(100, sanitizeNumber(it.discountPct, 0)),
        }))
        .filter((it) => it.desc.length > 0);
    };

    const items = sanitizeLineList(b.items, 'Pcs');

    if (items.length === 0) {
      res.status(400).json({ error: 'Tambahkan minimal 1 baris barang.' });
      return;
    }

    const calcLineNet = (it: StoredLineItem) =>
      Math.round(it.qty * it.price * (1 - (it.discountPct || 0) / 100));

    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))
      ? String(b.date)
      : new Date().toISOString().slice(0, 10);
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate || ''))
      ? String(b.dueDate)
      : date;

    const goodsSubtotal = items.reduce((sum, it) => sum + calcLineNet(it), 0);
    const subtotal = goodsSubtotal;
    const extraDiscount = Math.min(subtotal, sanitizeNumber(b.extraDiscount, 0));
    const dpp = Math.max(0, subtotal - extraDiscount);
    const taxRate = Math.min(100, sanitizeNumber(b.taxRate, db.settings.taxRateDefault));
    const tax = Math.round(dpp * (taxRate / 100));
    const total = dpp + tax;
    const paidAmount = Math.min(total, sanitizeNumber(b.paidAmount, 0));

    const allowedStatuses = ['Lunas', 'Sebagian', 'Menunggu', 'Jatuh Tempo', 'Draft'] as const;
    const requestedStatus = allowedStatuses.includes(b.status) ? b.status : undefined;
    const status =
      requestedStatus ||
      (paidAmount >= total && total > 0 ? 'Lunas' : paidAmount > 0 ? 'Sebagian' : 'Menunggu');

    const usedInvoices = recordUsedNumber(db.usedInvoiceNumbers, '');
    const customInvRaw = String(b.customInvoiceNumber || '').trim().toUpperCase();
    if (customInvRaw && usedInvoices.includes(customInvRaw)) {
      res.status(409).json({
        error: `Nomor Invoice "${customInvRaw}" sudah pernah digunakan dan tidak dapat dipakai ulang.`,
      });
      return;
    }
    const invoiceNumber =
      customInvRaw || generateDocNumber(db.settings.invoicePrefix, date, usedInvoices, 'INV');

    const requestedWorkId = String(b.workId || '').trim().toUpperCase();
    const workId = requestedWorkId || generateRandomWorkId(db.orders);

    const newOrder: StoredOrder = {
      id: `ORD-${Date.now()}`,
      invoiceNumber,
      receiptNumber: '',
      workId,
      date,
      dueDate,
      customerName,
      customerEmail: String(b.customerEmail || '').trim(),
      customerPhone: String(b.customerPhone || '').trim(),
      customerAddress: String(b.customerAddress || '').trim(),
      customerNpwp: String(b.customerNpwp || '').trim(),
      notes: String(b.notes || '').trim(),
      items,
      serviceItems: [],
      goodsSubtotal,
      serviceSubtotal: 0,
      subtotal,
      extraDiscount,
      dpp,
      taxRate,
      tax,
      total,
      paidAmount,
      status,
      paymentMethod: String(b.paymentMethod || 'Transfer Bank').trim(),
      includeStamp: Boolean(b.includeStamp),
      includeSignature: Boolean(b.includeSignature),
      createdBy: req.user!.name,
    };

    db.orders.unshift(newOrder);
    db.usedInvoiceNumbers = recordUsedNumber(db.usedInvoiceNumbers, invoiceNumber);
    addAudit(
      db,
      req.user!,
      'Buat Invoice',
      `Membuat ${invoiceNumber} untuk ${customerName} (Rp ${total.toLocaleString('id-ID')})`
    );
    touchAndPersistRecords(db, req.user?.email);
    writeDB(db);
    res.json(newOrder);
  });

  app.put('/api/orders/:id', authMiddleware, (req: AuthRequest, res) => {
    const db = readDB();
    const idx = db.orders.findIndex((o) => o.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Invoice tidak ditemukan.' });
      return;
    }
    const existing = db.orders[idx];
    const b = req.body || {};

    const paidAmount =
      b.paidAmount !== undefined ? Math.min(existing.total, sanitizeNumber(b.paidAmount, existing.paidAmount)) : existing.paidAmount;
    const allowedStatuses = ['Lunas', 'Sebagian', 'Menunggu', 'Jatuh Tempo', 'Draft'] as const;
    let status = allowedStatuses.includes(b.status) ? b.status : existing.status;

    if (b.paidAmount !== undefined && !b.status) {
      status = paidAmount >= existing.total ? 'Lunas' : paidAmount > 0 ? 'Sebagian' : 'Menunggu';
    }

    let receiptNumber = existing.receiptNumber;
    if (paidAmount > 0 && !receiptNumber) {
      const allReceiptNos = recordUsedNumber(db.usedReceiptNumbers, '');
      receiptNumber = generateDocNumber(db.settings.receiptPrefix, existing.date, allReceiptNos, 'KWT');
      db.usedReceiptNumbers = recordUsedNumber(db.usedReceiptNumbers, receiptNumber);
    }

    const updated: StoredOrder = {
      ...existing,
      paidAmount,
      status,
      receiptNumber,
      paymentMethod: b.paymentMethod !== undefined ? String(b.paymentMethod).trim() : existing.paymentMethod,
      notes: b.notes !== undefined ? String(b.notes).trim() : existing.notes,
    };

    db.orders[idx] = updated;
    addAudit(
      db,
      req.user!,
      'Update Pembayaran',
      `Memperbarui ${existing.invoiceNumber} — Status: ${status}, Terbayar: Rp ${paidAmount.toLocaleString('id-ID')}`
    );
    touchAndPersistRecords(db, req.user?.email);
    writeDB(db);
    res.json(updated);
  });

  app.delete('/api/orders/:id', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const target = db.orders.find((o) => o.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Invoice tidak ditemukan.' });
      return;
    }
    db.orders = db.orders.filter((o) => o.id !== req.params.id);
    db.deletedOrderIds = normalizeIdListServer([...(db.deletedOrderIds || []), target.id], 1000);
    addAudit(db, req.user!, 'Hapus Invoice', `Menghapus ${target.invoiceNumber} (${target.customerName})`);
    touchAndPersistRecords(db, req.user?.email);
    writeDB(db);
    res.json({ ok: true });
  });

  // --- Standalone Kwitansi (Receipts) ---
  app.post('/api/receipts', authMiddleware, (req: AuthRequest, res) => {
    const db = readDB();
    const b = req.body || {};
    const customerName = String(b.customerName || '').trim();
    const receivedFrom = String(b.receivedFrom || customerName).trim();
    const purpose = String(b.purpose || '').trim();
    const amount = sanitizeNumber(b.amount, 0);

    if (!customerName || !purpose || amount <= 0) {
      res.status(400).json({ error: 'Nama customer, keterangan pembayaran, dan nominal wajib diisi.' });
      return;
    }

    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))
      ? String(b.date)
      : new Date().toISOString().slice(0, 10);
    const paidDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.paidDate || ''))
      ? String(b.paidDate)
      : date;

    const usedReceipts = recordUsedNumber(db.usedReceiptNumbers, '');
    const customKwtRaw = String(b.customReceiptNumber || '').trim().toUpperCase();
    if (customKwtRaw && usedReceipts.includes(customKwtRaw)) {
      res.status(409).json({
        error: `Nomor Kwitansi "${customKwtRaw}" sudah pernah digunakan dan tidak dapat dipakai ulang.`,
      });
      return;
    }
    const receiptNumber =
      customKwtRaw || generateDocNumber(db.settings.receiptPrefix, date, usedReceipts, 'KWT');

    const allowedStatuses = ['Lunas', 'Sebagian', 'Menunggu Verifikasi'] as const;
    const status = allowedStatuses.includes(b.status) ? b.status : 'Lunas';

    const invoiceRef = String(b.invoiceRef || '').trim();

    const includeMaterai = Boolean(b.includeMaterai);
    const materaiImage = b.materaiImage !== undefined ? String(b.materaiImage) : '';
    if (materaiImage && !isValidImageDataUrl(materaiImage)) {
      res.status(400).json({ error: 'Format gambar materai tidak didukung atau ukuran terlalu besar.' });
      return;
    }

    const newReceipt: StoredReceipt = {
      id: `KWT-${Date.now()}`,
      receiptNumber,
      date,
      paidDate,
      customerName,
      customerPhone: String(b.customerPhone || '').trim(),
      customerEmail: String(b.customerEmail || '').trim(),
      customerAddress: String(b.customerAddress || '').trim(),
      receivedFrom,
      purpose,
      notes: String(b.notes || '').trim(),
      amount,
      paymentMethod: String(b.paymentMethod || 'Transfer Bank').trim(),
      invoiceRef,
      status,
      receivedBy: String(b.receivedBy || db.settings.authorizedSigner || req.user!.name).trim(),
      includeStamp: Boolean(b.includeStamp),
      includeSignature: Boolean(b.includeSignature),
      includeMaterai,
      materaiImage,
      createdBy: req.user!.name,
    };

    db.receipts.unshift(newReceipt);
    db.usedReceiptNumbers = recordUsedNumber(db.usedReceiptNumbers, receiptNumber);

    // Kwitansi deliberately does NOT alter invoice paidAmount or add to Buku Besar
    // to prevent double-counting with the linked Invoice.
    if (invoiceRef) {
      const targetOrder = db.orders.find((o) => o.invoiceNumber === invoiceRef);
      if (targetOrder && !targetOrder.receiptNumber) {
        targetOrder.receiptNumber = receiptNumber;
      }
    }

    addAudit(
      db,
      req.user!,
      'Buat Kwitansi',
      `Menerbitkan ${receiptNumber} dari ${receivedFrom} (Rp ${amount.toLocaleString('id-ID')})${invoiceRef ? ` · Ref ${invoiceRef}` : ''} [tidak menggandakan buku besar]`
    );
    touchAndPersistRecords(db, req.user?.email);
    writeDB(db);
    res.json(newReceipt);
  });

  app.delete('/api/receipts/:id', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const target = db.receipts.find((r) => r.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Kwitansi tidak ditemukan.' });
      return;
    }
    db.receipts = db.receipts.filter((r) => r.id !== req.params.id);
    db.deletedReceiptIds = normalizeIdListServer([...(db.deletedReceiptIds || []), target.id], 1000);
    addAudit(db, req.user!, 'Hapus Kwitansi', `Menghapus ${target.receiptNumber} (${target.customerName})`);
    touchAndPersistRecords(db, req.user?.email);
    writeDB(db);
    res.json({ ok: true });
  });

  // --- Expenses ---
  app.post('/api/expenses', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const b = req.body || {};
    const desc = String(b.desc || '').trim();
    const amount = sanitizeNumber(b.amount, 0);
    if (!desc || amount <= 0) {
      res.status(400).json({ error: 'Keterangan dan nominal pengeluaran valid wajib diisi.' });
      return;
    }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))
      ? String(b.date)
      : new Date().toISOString().slice(0, 10);

    const proofImage = b.proofImage !== undefined ? normalizeImageDataUrl(b.proofImage) : '';
    if (proofImage && !isValidProofDataUrl(proofImage)) {
      res.status(400).json({ error: 'Format bukti pengeluaran harus PNG, JPG, WebP, atau PDF (maks. ~4,5MB).' });
      return;
    }
    const proofMimeType = proofImage ? getProofMimeFromDataUrl(proofImage) : '';
    const proofName = proofImage ? (sanitizeProofName(b.proofName) || (proofMimeType === 'application/pdf' ? 'bukti-pengeluaran.pdf' : 'bukti-pengeluaran.png')) : '';

    const exp: StoredExpense = {
      id: `EXP-${Date.now()}`,
      date,
      category: String(b.category || 'Operasional').trim(),
      desc,
      amount,
      ...(proofImage ? { proofImage, proofName, proofMimeType } : {}),
      createdBy: req.user!.name,
    };
    db.expenses.unshift(exp);
    addAudit(
      db,
      req.user!,
      'Catat Pengeluaran',
      `${exp.category}: ${exp.desc} (Rp ${exp.amount.toLocaleString('id-ID')})${proofName ? ` · Bukti: ${proofName}` : ''}`
    );
    touchAndPersistRecords(db, req.user?.email);
    writeDB(db);
    res.json(exp);
  });

  app.delete('/api/expenses/:id', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const target = db.expenses.find((e) => e.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Catatan pengeluaran tidak ditemukan.' });
      return;
    }
    db.expenses = db.expenses.filter((e) => e.id !== req.params.id);
    db.deletedExpenseIds = normalizeIdListServer([...(db.deletedExpenseIds || []), target.id], 1000);
    addAudit(db, req.user!, 'Hapus Pengeluaran', `Menghapus pengeluaran ${target.desc}`);
    touchAndPersistRecords(db, req.user?.email);
    writeDB(db);
    res.json({ ok: true });
  });

  // --- Employees & Org Structure ---
  app.post('/api/employees', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const position = String(b.position || '').trim();
    if (!name || !email || !email.includes('@') || !position) {
      res.status(400).json({ error: 'Nama, email perusahaan valid, dan jabatan wajib diisi.' });
      return;
    }
    if (db.employees.some((e) => e.email.toLowerCase() === email)) {
      res.status(400).json({ error: 'Email perusahaan sudah terdaftar.' });
      return;
    }
    const isTopAuthority =
      req.user!.isServerAccount ||
      req.user!.role === 'Akun Server' ||
      req.user!.role === 'Komisaris' ||
      req.user!.role === 'Direktur Utama';
    const wantServer = Boolean(b.isServerAccount) || b.role === 'Akun Server';
    if (wantServer && !req.user!.isServerAccount && req.user!.role !== 'Akun Server') {
      res.status(403).json({ error: 'Hanya Akun Server Pusat yang dapat mengubah penetapan Akun Server.' });
      return;
    }
    if ((b.role === 'Direktur Utama' || b.role === 'Komisaris') && !isTopAuthority) {
      res.status(403).json({ error: 'Admin tidak dapat membuat akun Komisaris atau Direktur Utama.' });
      return;
    }
    if (wantServer) {
      db.employees.forEach((e) => {
        e.isServerAccount = false;
      });
    }
    const passwordRaw = String(b.password || '');
    if (passwordRaw && passwordRaw.length < 6) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }
    const allowedRoles = ['Akun Server', 'Komisaris', 'Direktur Utama', 'Admin', 'Karyawan'];
    const assignedRole = wantServer
      ? 'Akun Server'
      : (allowedRoles.includes(b.role) ? b.role : 'Karyawan');
    const newEmp: StoredEmployee = {
      id: `EMP-${String(Date.now()).slice(-5)}`,
      name,
      email,
      password: passwordRaw ? hashPassword(passwordRaw) : '',
      role: assignedRole,
      position: wantServer ? (position || 'Administrator Server Pusat') : position,
      department: wantServer ? 'IT & Server Pusat' : String(b.department || 'Operasional').trim(),
      parentId: wantServer ? '' : String(b.parentId || '').trim(),
      isServerAccount: wantServer,
      phone: String(b.phone || '-').trim(),
      status: b.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
    };
    const empUpdatedAt = Math.max(Date.now(), Number(db.employeesUpdatedAt || 0) + 1);
    db.employees.push(newEmp);
    db.deletedEmployeeIds = (db.deletedEmployeeIds || []).filter((id) => id !== newEmp.id);
    db.employeesUpdatedAt = empUpdatedAt;
    addAudit(db, req.user!, 'Tambah Karyawan', `Menambahkan ${newEmp.name} (${newEmp.position})`);
    writeDB(db);
    writeEmployeesPersist(db.employees, db.deletedEmployeeIds, empUpdatedAt, req.user?.email);
    res.setHeader('X-Employees-Updated-At', String(empUpdatedAt));
    res.json(sanitizeEmployee(newEmp));
  });

  app.put('/api/employees/:id', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const idx = db.employees.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Karyawan tidak ditemukan.' });
      return;
    }
    const target = db.employees[idx];
    const isServerUser = req.user!.isServerAccount || req.user!.role === 'Akun Server';
    const isTopAuthority =
      isServerUser || req.user!.role === 'Komisaris' || req.user!.role === 'Direktur Utama';
    if (target.isServerAccount && !isServerUser) {
      res.status(403).json({ error: 'Hanya Akun Server Pusat yang dapat mengubah Akun Server.' });
      return;
    }
    if ((target.role === 'Direktur Utama' || target.role === 'Komisaris') && !isTopAuthority) {
      res.status(403).json({ error: 'Admin tidak dapat mengubah data Komisaris atau Direktur Utama.' });
      return;
    }
    const b = req.body || {};
    const email = b.email !== undefined ? String(b.email).trim().toLowerCase() : target.email;
    if (db.employees.some((e) => e.id !== target.id && e.email.toLowerCase() === email)) {
      res.status(400).json({ error: 'Email perusahaan sudah digunakan karyawan lain.' });
      return;
    }
    const nextIsServer =
      b.isServerAccount !== undefined && isServerUser
        ? Boolean(b.isServerAccount)
        : target.isServerAccount;
    if (nextIsServer && isServerUser && b.isServerAccount) {
      db.employees.forEach((e) => {
        if (e.id !== target.id) e.isServerAccount = false;
      });
    }
    const passwordRaw = String(b.password || '');
    if (passwordRaw && passwordRaw.length < 6) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }
    const allowedRoles = ['Akun Server', 'Komisaris', 'Direktur Utama', 'Admin', 'Karyawan'];
    const nextRole = nextIsServer
      ? 'Akun Server'
      : b.role !== undefined && allowedRoles.includes(b.role)
        ? ((b.role === 'Direktur Utama' || b.role === 'Komisaris') && !isTopAuthority ? target.role : b.role)
        : target.role;
    const updated: StoredEmployee = {
      ...target,
      name: b.name !== undefined ? String(b.name).trim() : target.name,
      email,
      role: nextRole,
      position: b.position !== undefined ? String(b.position).trim() : target.position,
      department: nextIsServer
        ? 'IT & Server Pusat'
        : b.department !== undefined ? String(b.department).trim() : target.department,
      parentId: nextIsServer ? '' : (b.parentId !== undefined ? String(b.parentId).trim() : target.parentId),
      isServerAccount: nextIsServer,
      phone: b.phone !== undefined ? String(b.phone).trim() : target.phone,
      status: b.status === 'Nonaktif' ? 'Nonaktif' : b.status === 'Aktif' ? 'Aktif' : target.status,
      password: passwordRaw ? hashPassword(passwordRaw) : target.password,
    };
    const oldEmail = target.email;
    const empUpdatedAt = Math.max(Date.now(), Number(db.employeesUpdatedAt || 0) + 1);
    db.employees[idx] = updated;
    db.employeesUpdatedAt = empUpdatedAt;

    // Keep company settings email aligned when the Server/Owner account email changes
    if (
      updated.isServerAccount &&
      oldEmail.toLowerCase() !== updated.email.toLowerCase() &&
      db.settings.email.trim().toLowerCase() === oldEmail.toLowerCase()
    ) {
      db.settings.email = updated.email;
      db.settingsUpdatedAt = empUpdatedAt;
      writeSettingsPersist(db.settings, empUpdatedAt, updated.email);
    }

    addAudit(db, req.user!, 'Update Karyawan', `Memperbarui data jabatan/akun ${updated.name} (${updated.email})`);
    writeDB(db);
    writeEmployeesPersist(db.employees, db.deletedEmployeeIds || [], empUpdatedAt, req.user?.email);
    res.setHeader('X-Employees-Updated-At', String(empUpdatedAt));
    res.json(sanitizeEmployee(updated));
  });

  app.delete('/api/employees/:id', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (req: AuthRequest, res) => {
    const db = readDB();
    if (req.params.id === req.user!.id) {
      res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang login.' });
      return;
    }
    const target = db.employees.find((e) => e.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Karyawan tidak ditemukan.' });
      return;
    }
    if (target.isServerAccount) {
      res.status(403).json({ error: 'Akun Server Pusat tidak dapat dihapus.' });
      return;
    }
    const empUpdatedAt = Math.max(Date.now(), Number(db.employeesUpdatedAt || 0) + 1);
    db.employees = db.employees.filter((e) => e.id !== req.params.id);
    // Re-parent direct reports so the org tree stays connected
    db.employees.forEach((e) => {
      if (e.parentId === target.id) e.parentId = target.parentId;
    });
    db.deletedEmployeeIds = Array.from(new Set([...(db.deletedEmployeeIds || []), target.id])).slice(-500);
    db.employeesUpdatedAt = empUpdatedAt;
    addAudit(db, req.user!, 'Hapus Karyawan', `Menghapus data karyawan ${target.name}`);
    writeDB(db);
    writeEmployeesPersist(db.employees, db.deletedEmployeeIds, empUpdatedAt, req.user?.email);
    res.setHeader('X-Employees-Updated-At', String(empUpdatedAt));
    res.json({ ok: true });
  });

  // --- Timestamp-Guarded Employees Hydration (restores newer browser edits if db.json reset) ---
  app.post('/api/sync-employees', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const b = req.body || {};
    const incomingUpdatedAt = Number(b.updatedAt || 0);
    const serverUpdatedAt = Number(db.employeesUpdatedAt || 0);

    // Reject stale browser caches so older tabs can never revert newer employee changes
    if (!Number.isFinite(incomingUpdatedAt) || incomingUpdatedAt <= serverUpdatedAt + 1000) {
      res.json({
        applied: false,
        employees: db.employees.map(sanitizeEmployee),
        deletedEmployeeIds: db.deletedEmployeeIds || [],
        employeesUpdatedAt: serverUpdatedAt,
      });
      return;
    }

    if (!Array.isArray(b.employees) || b.employees.length === 0) {
      res.status(400).json({ error: 'Data karyawan tidak valid.' });
      return;
    }

    const isServerUser = isServerAccountUser(req.user);
    const isTopAuthority =
      isServerUser || req.user!.role === 'Komisaris' || req.user!.role === 'Direktur Utama';

    const existingById = new Map(db.employees.map((e) => [e.id, e]));
    const incomingDeleted = Array.isArray(b.deletedEmployeeIds)
      ? b.deletedEmployeeIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];
    const mergedDeletedSet = new Set<string>([...(db.deletedEmployeeIds || []), ...incomingDeleted]);

    const allowedRoles = ['Akun Server', 'Komisaris', 'Direktur Utama', 'Admin', 'Karyawan'];
    const nextMap = new Map<string, StoredEmployee>();

    // Always keep existing server-side employee records that caller is not allowed to remove/alter
    for (const emp of db.employees) {
      if (emp.isServerAccount && !isServerUser) {
        mergedDeletedSet.delete(emp.id);
        nextMap.set(emp.id, emp);
      } else if ((emp.role === 'Komisaris' || emp.role === 'Direktur Utama') && !isTopAuthority) {
        mergedDeletedSet.delete(emp.id);
        nextMap.set(emp.id, emp);
      }
    }

    for (const raw of b.employees as Partial<StoredEmployee>[]) {
      if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') continue;
      const id = raw.id.trim();
      if (!id || id.length > 128) continue;
      const prev = existingById.get(id);
      if (mergedDeletedSet.has(id) && !(prev?.isServerAccount)) continue;
      if (prev?.isServerAccount && !isServerUser) continue;
      if (prev && (prev.role === 'Komisaris' || prev.role === 'Direktur Utama') && !isTopAuthority) continue;

      const name = String(raw.name || prev?.name || '').trim();
      const email = String(raw.email || prev?.email || '').trim().toLowerCase();
      if (!name || !email || !email.includes('@')) continue;

      const wantServer = Boolean(raw.isServerAccount) || raw.role === 'Akun Server';
      const nextIsServer = prev?.isServerAccount
        ? true
        : wantServer && isServerUser;
      const roleCandidate = allowedRoles.includes(String(raw.role)) ? (raw.role as StoredEmployee['role']) : (prev?.role || 'Karyawan');
      const finalRole: StoredEmployee['role'] = nextIsServer
        ? 'Akun Server'
        : (roleCandidate === 'Akun Server' ? 'Karyawan' : roleCandidate);
      if (!isTopAuthority && (finalRole === 'Komisaris' || finalRole === 'Direktur Utama')) {
        if (prev) nextMap.set(id, prev);
        continue;
      }

      nextMap.set(id, {
        id,
        name,
        email,
        password: prev?.password || '',
        role: finalRole,
        position: String(raw.position || prev?.position || 'Karyawan').trim(),
        department: nextIsServer ? 'IT & Server Pusat' : String(raw.department || prev?.department || 'Operasional').trim(),
        parentId: nextIsServer ? '' : String(raw.parentId ?? prev?.parentId ?? '').trim(),
        isServerAccount: nextIsServer,
        phone: String(raw.phone || prev?.phone || '-').trim(),
        status: raw.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      });
    }

    // Apply deletions for records caller is authorized to delete
    for (const delId of mergedDeletedSet) {
      const target = nextMap.get(delId);
      if (!target) continue;
      if (target.isServerAccount) continue;
      if ((target.role === 'Komisaris' || target.role === 'Direktur Utama') && !isTopAuthority) continue;
      nextMap.delete(delId);
    }

    if (nextMap.size === 0) {
      res.status(400).json({ error: 'Daftar karyawan tidak boleh kosong.' });
      return;
    }

    db.employees = Array.from(nextMap.values());
    db.deletedEmployeeIds = Array.from(mergedDeletedSet).slice(-500);
    db.employeesUpdatedAt = incomingUpdatedAt;
    addAudit(
      db,
      req.user!,
      'Sinkronisasi Karyawan',
      `Menyinkronkan struktur organisasi (${db.employees.length} akun aktif/terdaftar).`,
      'Karyawan'
    );
    writeDB(db);
    writeEmployeesPersist(db.employees, db.deletedEmployeeIds, incomingUpdatedAt, req.user?.email);

    res.json({
      applied: true,
      employees: db.employees.map(sanitizeEmployee),
      deletedEmployeeIds: db.deletedEmployeeIds,
      employeesUpdatedAt: incomingUpdatedAt,
    });
  });

  // --- Company Settings (STRICTLY locked to Akun Server Pusat only) ---
  app.put('/api/settings', authMiddleware, requireServerAccount, (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const db = readDB();
    const b = req.body || {};
    const logo = b.logo !== undefined ? normalizeImageDataUrl(b.logo) : db.settings.logo;
    const stampImage = b.stampImage !== undefined ? normalizeImageDataUrl(b.stampImage) : (db.settings.stampImage || '');
    const signatureImage = b.signatureImage !== undefined ? normalizeImageDataUrl(b.signatureImage) : (db.settings.signatureImage || '');
    const materaiImage = b.materaiImage !== undefined ? normalizeImageDataUrl(b.materaiImage) : (db.settings.materaiImage || '');
    if (
      !isValidImageDataUrl(logo) ||
      !isValidImageDataUrl(stampImage) ||
      !isValidImageDataUrl(signatureImage) ||
      !isValidImageDataUrl(materaiImage)
    ) {
      res.status(400).json({ error: 'Format gambar (logo/stempel/tanda tangan/materai) tidak didukung atau ukuran terlalu besar.' });
      return;
    }

    const prevSettings = db.settings;
    const updatedAt = Math.max(Date.now(), Number(db.settingsUpdatedAt || 0) + 1);
    db.settings = mergeSettingsWithDefaults(db.settings, {
      ...b,
      logo,
      stampImage,
      signatureImage,
      materaiImage,
    });
    db.settingsUpdatedAt = updatedAt;

    const changedParts: string[] = [];
    if (b.companyName !== undefined && b.companyName !== prevSettings.companyName) changedParts.push(`Nama Perusahaan → ${db.settings.companyName}`);
    if (b.tagline !== undefined && b.tagline !== prevSettings.tagline) changedParts.push('Tagline');
    if (b.address !== undefined && b.address !== prevSettings.address) changedParts.push('Alamat');
    if (b.phone !== undefined && b.phone !== prevSettings.phone) changedParts.push('Telepon');
    if (b.email !== undefined && b.email !== prevSettings.email) changedParts.push(`Email → ${db.settings.email}`);
    if (b.npwp !== undefined && b.npwp !== prevSettings.npwp) changedParts.push('NPWP');
    if (b.bankAccount !== undefined && b.bankAccount !== prevSettings.bankAccount) changedParts.push('Rekening Bank');
    if (b.monthlyTarget !== undefined && Number(b.monthlyTarget) !== Number(prevSettings.monthlyTarget)) {
      changedParts.push(`Target Bulanan → Rp ${Number(db.settings.monthlyTarget).toLocaleString('id-ID')}`);
    }
    if (b.taxRateDefault !== undefined && Number(b.taxRateDefault) !== Number(prevSettings.taxRateDefault)) {
      changedParts.push(`PPN Default → ${db.settings.taxRateDefault}%`);
    }
    if (b.invoicePrefix !== undefined && b.invoicePrefix !== prevSettings.invoicePrefix) changedParts.push(`Prefix Invoice → ${db.settings.invoicePrefix}`);
    if (b.receiptPrefix !== undefined && b.receiptPrefix !== prevSettings.receiptPrefix) changedParts.push(`Prefix Kwitansi → ${db.settings.receiptPrefix}`);
    if (b.menus && typeof b.menus === 'object') {
      const menuDiff = Object.keys(db.settings.menus).filter(
        (k) => (db.settings.menus as unknown as Record<string, unknown>)[k] !== (prevSettings.menus as unknown as Record<string, unknown>)[k]
      );
      if (menuDiff.length > 0) changedParts.push(`Nama Menu/Fitur (${menuDiff.join(', ')})`);
    }
    const updatedAssets = (['logo', 'stampImage', 'signatureImage', 'materaiImage'] as const).filter(
      (k) => b[k] !== undefined && b[k] !== (prevSettings[k] || '')
    );
    updatedAssets.forEach((k) => {
      changedParts.push(
        k === 'logo' ? 'Logo Perusahaan' : k === 'stampImage' ? 'Stempel' : k === 'signatureImage' ? 'TTD Direktur' : 'Materai Kwitansi'
      );
    });
    const detail = changedParts.length > 0
      ? `Mengubah: ${changedParts.join(', ')}.`
      : 'Memperbarui identitas perusahaan, stempel/TTD, materai, target, atau nama menu.';
    addAudit(db, req.user!, 'Update Pengaturan', detail, 'Pengaturan');
    writeDB(db);
    writeSettingsPersist(db.settings, updatedAt, req.user?.email);
    res.setHeader('X-Settings-Updated-At', String(updatedAt));
    res.json(db.settings);
  });

  // --- Backup & Restore Database (Strictly Komisaris, Direktur Utama & Akun Server) ---
  app.get('/api/backup', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (req: AuthRequest, res) => {
    const db = readDB();
    addAudit(db, req.user!, 'Backup Data', 'Mengunduh salinan database perusahaan (.json)');
    writeDB(db);
    const filename = `backup-perusahaan-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(db, null, 2));
  });

  app.post('/api/restore', authMiddleware, requireRole('Direktur Utama'), (req: AuthRequest, res) => {
    const incoming = req.body as Partial<DatabaseSchema>;
    if (
      !incoming ||
      typeof incoming !== 'object' ||
      !incoming.settings ||
      !Array.isArray(incoming.employees) ||
      !Array.isArray(incoming.orders) ||
      !Array.isArray(incoming.expenses)
    ) {
      res.status(400).json({ error: 'Format file backup tidak valid.' });
      return;
    }

    const mergedSettings = mergeSettingsWithDefaults(getInitialDB().settings, incoming.settings);
    if (
      !isValidImageDataUrl(mergedSettings.logo) ||
      !isValidImageDataUrl(mergedSettings.stampImage || '') ||
      !isValidImageDataUrl(mergedSettings.signatureImage || '') ||
      !isValidImageDataUrl(mergedSettings.materaiImage || '')
    ) {
      res.status(400).json({ error: 'File backup memuat gambar yang tidak valid atau melebihi batas ukuran.' });
      return;
    }

    const currentDb = readDB();
    const canRestoreSettings = isServerAccountUser(req.user);
    const effectiveSettings = canRestoreSettings ? mergedSettings : currentDb.settings;
    const effectiveSettingsUpdatedAt = canRestoreSettings
      ? Date.now()
      : (currentDb.settingsUpdatedAt || 0);

    const restoreTs = Date.now();
    const validRestoredPS = validateAndNormalizeProfitShare(incoming.profitShare);
    const restoredPS: StoredProfitShare = validRestoredPS.ok
      ? { ...validRestoredPS.value, updatedAt: restoreTs, updatedBy: req.user?.email || 'restore' }
      : currentDb.profitShare || { ...DEFAULT_PROFIT_SHARE };
    const restoredWithdrawals = Array.isArray(incoming.profitShareWithdrawals)
      ? sanitizeProfitShareWithdrawals(incoming.profitShareWithdrawals)
      : currentDb.profitShareWithdrawals || [];
    const restoredDeletedWdIds = Array.isArray(incoming.deletedProfitShareWithdrawalIds)
      ? normalizeIdListServer(incoming.deletedProfitShareWithdrawalIds, 500)
      : currentDb.deletedProfitShareWithdrawalIds || [];

    const restored: DatabaseSchema = {
      adminClaimed: true,
      settings: effectiveSettings,
      settingsUpdatedAt: effectiveSettingsUpdatedAt,
      employees: incoming.employees,
      employeesUpdatedAt: restoreTs,
      deletedEmployeeIds: normalizeIdListServer(incoming.deletedEmployeeIds, 500),
      orders: incoming.orders,
      receipts: Array.isArray(incoming.receipts) ? incoming.receipts : [],
      expenses: incoming.expenses,
      recordsUpdatedAt: restoreTs,
      deletedOrderIds: normalizeIdListServer(incoming.deletedOrderIds, 1000),
      deletedReceiptIds: normalizeIdListServer(incoming.deletedReceiptIds, 1000),
      deletedExpenseIds: normalizeIdListServer(incoming.deletedExpenseIds, 1000),
      auditLogs: mergeAuditLogs(
        Array.isArray(currentDb.auditLogs) ? currentDb.auditLogs : [],
        Array.isArray(incoming.auditLogs) ? incoming.auditLogs : []
      ),
      usedInvoiceNumbers: normalizeUpperListServer(incoming.usedInvoiceNumbers, 1000),
      usedReceiptNumbers: normalizeUpperListServer(incoming.usedReceiptNumbers, 1000),
      profitShare: restoredPS,
      profitShareUpdatedAt: validRestoredPS.ok ? restoreTs : (currentDb.profitShareUpdatedAt || 0),
      profitShareWithdrawals: restoredWithdrawals,
      profitShareWithdrawalsUpdatedAt: Array.isArray(incoming.profitShareWithdrawals)
        ? restoreTs
        : (currentDb.profitShareWithdrawalsUpdatedAt || 0),
      deletedProfitShareWithdrawalIds: restoredDeletedWdIds,
    };
    purgeLegacySample2026Records(restored);
    addAudit(
      restored,
      req.user!,
      'Restore Database',
      canRestoreSettings
        ? 'Memulihkan seluruh data perusahaan dan pengaturan dari file backup.'
        : 'Memulihkan data transaksi dari backup (pengaturan perusahaan tetap terkunci).'
    );
    writeDB(restored);
    writeRecordsPersist(restored, restoreTs, req.user?.email);
    writeEmployeesPersist(restored.employees, restored.deletedEmployeeIds || [], restoreTs, req.user?.email);
    writeProfitSharePersist(restoredPS, restored.profitShareUpdatedAt || 0, restoredPS.updatedBy);
    writeProfitShareWithdrawalsPersist(
      restoredWithdrawals,
      restoredDeletedWdIds,
      restored.profitShareWithdrawalsUpdatedAt || 0
    );
    writeAuditLogsPersist(restored.auditLogs);
    if (canRestoreSettings) {
      writeSettingsPersist(restored.settings, effectiveSettingsUpdatedAt, req.user?.email);
    }
    res.json({ ok: true });
  });

  // --- Safe Merge Records Hydration (merges by ID, respects tombstones, never wipes newer server records) ---
  app.post('/api/sync-records', authMiddleware, requireRole('Komisaris', 'Direktur Utama', 'Admin'), (req: AuthRequest, res) => {
    const db = readDB();
    const b = req.body || {};

    const prevSignature = JSON.stringify({
      o: db.orders.map((o) => [o.id, o.paidAmount, o.status, o.receiptNumber || '']),
      r: db.receipts.map((r) => r.id),
      e: db.expenses.map((e) => [e.id, Boolean(e.proofImage)]),
      do: db.deletedOrderIds || [],
      dr: db.deletedReceiptIds || [],
      de: db.deletedExpenseIds || [],
      ui: db.usedInvoiceNumbers || [],
      ur: db.usedReceiptNumbers || [],
    });

    const deletedOrderIds = normalizeIdListServer([
      ...(db.deletedOrderIds || []),
      ...(Array.isArray(b.deletedOrderIds) ? b.deletedOrderIds : []),
    ], 1000);
    const deletedReceiptIds = normalizeIdListServer([
      ...(db.deletedReceiptIds || []),
      ...(Array.isArray(b.deletedReceiptIds) ? b.deletedReceiptIds : []),
    ], 1000);
    const deletedExpenseIds = normalizeIdListServer([
      ...(db.deletedExpenseIds || []),
      ...(Array.isArray(b.deletedExpenseIds) ? b.deletedExpenseIds : []),
    ], 1000);

    const deletedOrderSet = new Set<string>(deletedOrderIds);
    const deletedReceiptSet = new Set<string>(deletedReceiptIds);
    const deletedExpenseSet = new Set<string>(deletedExpenseIds);

    // Merge orders safely by ID: preserve server records and newer payment progress
    const orderMap = new Map<string, StoredOrder>();
    for (const existing of db.orders) {
      if (existing && typeof existing.id === 'string' && !deletedOrderSet.has(existing.id)) {
        orderMap.set(existing.id, existing);
      }
    }
    if (Array.isArray(b.orders)) {
      for (const raw of b.orders as StoredOrder[]) {
        if (
          !raw ||
          typeof raw !== 'object' ||
          typeof raw.id !== 'string' ||
          deletedOrderSet.has(raw.id) ||
          isLegacySampleOrder(raw)
        ) {
          continue;
        }
        const prev = orderMap.get(raw.id);
        if (!prev) {
          orderMap.set(raw.id, raw);
        } else {
          const prevPaid = Number(prev.paidAmount || 0);
          const nextPaid = Number(raw.paidAmount || 0);
          if (nextPaid > prevPaid || (!prev.receiptNumber && raw.receiptNumber)) {
            orderMap.set(raw.id, {
              ...prev,
              ...raw,
              paidAmount: Math.max(prevPaid, nextPaid),
              receiptNumber: prev.receiptNumber || raw.receiptNumber || '',
            });
          }
        }
      }
    }
    db.orders = Array.from(orderMap.values()).slice(0, 1000);

    // Merge receipts safely by ID
    const receiptMap = new Map<string, StoredReceipt>();
    for (const existing of db.receipts) {
      if (existing && typeof existing.id === 'string' && !deletedReceiptSet.has(existing.id)) {
        receiptMap.set(existing.id, existing);
      }
    }
    if (Array.isArray(b.receipts)) {
      for (const raw of b.receipts as StoredReceipt[]) {
        if (
          !raw ||
          typeof raw !== 'object' ||
          typeof raw.id !== 'string' ||
          deletedReceiptSet.has(raw.id) ||
          isLegacySampleReceipt(raw)
        ) {
          continue;
        }
        if (!receiptMap.has(raw.id)) {
          receiptMap.set(raw.id, raw);
        }
      }
    }
    db.receipts = Array.from(receiptMap.values()).slice(0, 1000);

    // Merge expenses safely by ID and preserve proof attachments
    const expenseMap = new Map<string, StoredExpense>();
    for (const existing of db.expenses) {
      if (existing && typeof existing.id === 'string' && !deletedExpenseSet.has(existing.id)) {
        expenseMap.set(existing.id, existing);
      }
    }
    if (Array.isArray(b.expenses)) {
      for (const e of b.expenses as StoredExpense[]) {
        if (!e || typeof e !== 'object' || typeof e.id !== 'string' || deletedExpenseSet.has(e.id)) {
          continue;
        }
        const prev = expenseMap.get(e.id);
        const rawProof = e.proofImage ? normalizeImageDataUrl(e.proofImage) : '';
        const candidateProof =
          prev?.proofImage || (rawProof && isValidProofDataUrl(rawProof) ? rawProof : '');
        const proofMimeType = candidateProof ? getProofMimeFromDataUrl(candidateProof) : '';
        const proofName = candidateProof
          ? sanitizeProofName(prev?.proofName || e.proofName) ||
            (proofMimeType === 'application/pdf' ? 'bukti-pengeluaran.pdf' : 'bukti-pengeluaran.png')
          : '';
        if (!prev) {
          expenseMap.set(e.id, {
            id: e.id,
            date: String(e.date || ''),
            category: String(e.category || ''),
            desc: String(e.desc || ''),
            amount: sanitizeNumber(e.amount, 0),
            createdBy: String(e.createdBy || ''),
            ...(candidateProof ? { proofImage: candidateProof, proofName, proofMimeType } : {}),
          });
        } else if (!prev.proofImage && candidateProof) {
          expenseMap.set(e.id, {
            ...prev,
            proofImage: candidateProof,
            proofName,
            proofMimeType,
          });
        }
      }
    }
    db.expenses = Array.from(expenseMap.values()).slice(0, 1000);

    db.deletedOrderIds = deletedOrderIds;
    db.deletedReceiptIds = deletedReceiptIds;
    db.deletedExpenseIds = deletedExpenseIds;

    db.usedInvoiceNumbers = normalizeUpperListServer([
      ...(Array.isArray(db.usedInvoiceNumbers) ? db.usedInvoiceNumbers : []),
      ...(Array.isArray(b.usedInvoiceNumbers) ? b.usedInvoiceNumbers : []),
      ...db.orders.map((o) => o.invoiceNumber),
    ], 1000);

    db.usedReceiptNumbers = normalizeUpperListServer([
      ...(Array.isArray(db.usedReceiptNumbers) ? db.usedReceiptNumbers : []),
      ...(Array.isArray(b.usedReceiptNumbers) ? b.usedReceiptNumbers : []),
      ...db.orders.map((o) => o.receiptNumber),
      ...db.receipts.map((r) => r.receiptNumber),
    ], 1000);

    const nextSignature = JSON.stringify({
      o: db.orders.map((o) => [o.id, o.paidAmount, o.status, o.receiptNumber || '']),
      r: db.receipts.map((r) => r.id),
      e: db.expenses.map((e) => [e.id, Boolean(e.proofImage)]),
      do: db.deletedOrderIds,
      dr: db.deletedReceiptIds,
      de: db.deletedExpenseIds,
      ui: db.usedInvoiceNumbers,
      ur: db.usedReceiptNumbers,
    });

    const changed = nextSignature !== prevSignature;
    if (changed) {
      addAudit(
        db,
        req.user!,
        'Sinkronisasi Transaksi',
        `Sinkronisasi otomatis data (${db.orders.length} invoice, ${db.receipts.length} kwitansi, ${db.expenses.length} pengeluaran).`,
        'Transaksi'
      );
      touchAndPersistRecords(db, req.user?.email);
      writeDB(db);
    }
    res.json({
      applied: changed,
      orders: db.orders,
      receipts: db.receipts,
      expenses: db.expenses,
      recordsUpdatedAt: db.recordsUpdatedAt || 0,
      deletedOrderIds: db.deletedOrderIds,
      deletedReceiptIds: db.deletedReceiptIds,
      deletedExpenseIds: db.deletedExpenseIds,
      usedInvoiceNumbers: db.usedInvoiceNumbers,
      usedReceiptNumbers: db.usedReceiptNumbers,
    });
  });

  // --- Executive Net Profit Sharing (Strictly Komisaris, Direktur Utama & Akun Server) ---
  app.get('/api/profit-share', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (_req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const db = readDB();
    res.json({
      profitShare: db.profitShare || { ...DEFAULT_PROFIT_SHARE },
      profitShareUpdatedAt: db.profitShareUpdatedAt || 0,
    });
  });

  app.put('/api/profit-share', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (req: AuthRequest, res) => {
    const check = validateAndNormalizeProfitShare(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const db = readDB();
    const now = Date.now();
    const actorName = req.user?.name || req.user?.email || 'Direksi';
    const nextConfig: StoredProfitShare = {
      ...check.value,
      updatedAt: now,
      updatedBy: actorName,
    };
    db.profitShare = nextConfig;
    db.profitShareUpdatedAt = now;
    addAudit(
      db,
      req.user!,
      'Update Pembagian Hasil',
      `Komisaris ${nextConfig.komisarisPct}% · Direksi ${nextConfig.direksiPct}% · Kas ${nextConfig.kasPerusahaanPct}% · Operasional ${nextConfig.operasionalPct}%`
    );
    writeDB(db);
    writeProfitSharePersist(nextConfig, now, actorName);
    res.setHeader('X-Profit-Share-Updated-At', String(now));
    res.json({
      profitShare: nextConfig,
      profitShareUpdatedAt: now,
    });
  });

  app.post('/api/sync-profit-share', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (req: AuthRequest, res) => {
    const b = req.body || {};
    const incomingTs = Number(b.updatedAt || 0);
    const check = validateAndNormalizeProfitShare(b.config);
    const db = readDB();
    const currentTs = Number(db.profitShareUpdatedAt || 0);
    if (!check.ok || !Number.isFinite(incomingTs) || incomingTs <= currentTs + 1000) {
      res.json({
        applied: false,
        profitShare: db.profitShare || { ...DEFAULT_PROFIT_SHARE },
        profitShareUpdatedAt: currentTs,
      });
      return;
    }
    const actorName =
      typeof b.config?.updatedBy === 'string' && b.config.updatedBy.trim()
        ? b.config.updatedBy.trim().slice(0, 120)
        : req.user?.name || 'Direksi';
    const nextConfig: StoredProfitShare = {
      ...check.value,
      updatedAt: Math.round(incomingTs),
      updatedBy: actorName,
    };
    db.profitShare = nextConfig;
    db.profitShareUpdatedAt = Math.round(incomingTs);
    addAudit(
      db,
      req.user!,
      'Sinkronisasi Pembagian Hasil',
      `Skema tersinkron: Komisaris ${nextConfig.komisarisPct}% · Direksi ${nextConfig.direksiPct}% · Kas ${nextConfig.kasPerusahaanPct}% · Operasional ${nextConfig.operasionalPct}%`,
      'Profit Sharing'
    );
    writeDB(db);
    writeProfitSharePersist(nextConfig, Math.round(incomingTs), actorName);
    res.json({
      applied: true,
      profitShare: nextConfig,
      profitShareUpdatedAt: Math.round(incomingTs),
    });
  });

  app.post('/api/profit-share/withdrawals', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (req: AuthRequest, res) => {
    const b = req.body || {};
    const recipient = b.recipient === 'Komisaris' ? 'Komisaris' : b.recipient === 'Direksi' ? 'Direksi' : null;
    if (!recipient) {
      res.status(400).json({ error: 'Pilih penerima pengambilan: Komisaris atau Direksi.' });
      return;
    }
    const amount = Math.round(sanitizeNumber(b.amount, 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Nominal pengambilan harus lebih dari Rp 0.' });
      return;
    }
    const recipientName = String(b.recipientName || recipient).trim().slice(0, 120);
    if (!recipientName) {
      res.status(400).json({ error: 'Nama penerima pengambilan wajib diisi.' });
      return;
    }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))
      ? String(b.date)
      : new Date().toISOString().slice(0, 10);
    const method = String(b.method || 'Transfer Bank BCA').trim().slice(0, 60) || 'Transfer Bank BCA';
    const referenceNo = String(b.referenceNo || '').trim().slice(0, 80);
    const notes = String(b.notes || '').trim().slice(0, 240);

    const db = readDB();
    const targetYear = date.slice(0, 4);
    const balances = computeProfitShareBankBalances(db, targetYear);
    const available = recipient === 'Komisaris' ? balances.komisarisBalance : balances.direksiBalance;
    if (amount > available) {
      res.status(400).json({
        error: `Nominal melebihi sisa saldo ${recipient} Tahun ${targetYear} (tersedia Rp ${Math.round(available).toLocaleString('id-ID')}).`,
      });
      return;
    }

    const now = Date.now();
    const dateCompact = date.replaceAll('-', '');
    const id = `WD-${dateCompact}-${String(now).slice(-5)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const withdrawal: StoredProfitShareWithdrawal = {
      id,
      date,
      recipient,
      recipientName,
      amount,
      method,
      ...(referenceNo ? { referenceNo } : {}),
      ...(notes ? { notes } : {}),
      createdBy: req.user?.name || req.user?.email || 'Direksi',
      createdAt: now,
    };

    db.profitShareWithdrawals = [withdrawal, ...(db.profitShareWithdrawals || [])].slice(0, 1000);
    db.deletedProfitShareWithdrawalIds = (db.deletedProfitShareWithdrawalIds || []).filter((x) => x !== id);
    db.profitShareWithdrawalsUpdatedAt = now;
    addAudit(
      db,
      req.user!,
      'Ambil Profit Sharing',
      `${recipient} (${recipientName}) mengambil Rp ${amount.toLocaleString('id-ID')} via ${method}${referenceNo ? ` · Ref: ${referenceNo}` : ''}`
    );
    writeDB(db);
    writeProfitShareWithdrawalsPersist(db.profitShareWithdrawals, db.deletedProfitShareWithdrawalIds, now);
    res.status(201).json({
      withdrawal,
      withdrawals: db.profitShareWithdrawals,
      deletedProfitShareWithdrawalIds: db.deletedProfitShareWithdrawalIds,
      profitShareWithdrawalsUpdatedAt: now,
    });
  });

  app.delete('/api/profit-share/withdrawals/:id', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (req: AuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    const db = readDB();
    const existing = (db.profitShareWithdrawals || []).find((w) => w.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Catatan pengambilan tidak ditemukan.' });
      return;
    }
    const now = Date.now();
    db.profitShareWithdrawals = (db.profitShareWithdrawals || []).filter((w) => w.id !== id);
    db.deletedProfitShareWithdrawalIds = Array.from(
      new Set([...(db.deletedProfitShareWithdrawalIds || []), id])
    ).slice(-500);
    db.profitShareWithdrawalsUpdatedAt = now;
    addAudit(
      db,
      req.user!,
      'Hapus Pengambilan Profit Sharing',
      `Menghapus pengambilan ${existing.recipient} (${existing.recipientName}) Rp ${existing.amount.toLocaleString('id-ID')}`
    );
    writeDB(db);
    writeProfitShareWithdrawalsPersist(db.profitShareWithdrawals, db.deletedProfitShareWithdrawalIds, now);
    res.json({
      ok: true,
      withdrawals: db.profitShareWithdrawals,
      deletedProfitShareWithdrawalIds: db.deletedProfitShareWithdrawalIds,
      profitShareWithdrawalsUpdatedAt: now,
    });
  });

  app.post('/api/sync-profit-share-withdrawals', authMiddleware, requireRole('Komisaris', 'Direktur Utama'), (req: AuthRequest, res) => {
    const b = req.body || {};
    const incomingTs = Number(b.updatedAt || 0);
    const db = readDB();
    const currentTs = Number(db.profitShareWithdrawalsUpdatedAt || 0);
    if (!Array.isArray(b.withdrawals) || !Number.isFinite(incomingTs) || incomingTs <= currentTs + 1000) {
      res.json({
        applied: false,
        withdrawals: db.profitShareWithdrawals || [],
        deletedProfitShareWithdrawalIds: db.deletedProfitShareWithdrawalIds || [],
        profitShareWithdrawalsUpdatedAt: currentTs,
      });
      return;
    }
    const deletedSet = new Set<string>(
      Array.isArray(b.deletedIds) ? b.deletedIds.map((x: unknown) => String(x || '').trim()).filter(Boolean) : []
    );
    const nextList = sanitizeProfitShareWithdrawals(b.withdrawals).filter((w) => !deletedSet.has(w.id));
    db.profitShareWithdrawals = nextList;
    db.deletedProfitShareWithdrawalIds = Array.from(deletedSet).slice(-500);
    db.profitShareWithdrawalsUpdatedAt = Math.round(incomingTs);
    addAudit(
      db,
      req.user!,
      'Sinkronisasi Pengambilan Profit Sharing',
      `Riwayat pengambilan tersinkron (${nextList.length} transaksi).`,
      'Profit Sharing'
    );
    writeDB(db);
    writeProfitShareWithdrawalsPersist(nextList, db.deletedProfitShareWithdrawalIds, Math.round(incomingTs));
    res.json({
      applied: true,
      withdrawals: nextList,
      deletedProfitShareWithdrawalIds: db.deletedProfitShareWithdrawalIds,
      profitShareWithdrawalsUpdatedAt: Math.round(incomingTs),
    });
  });

  // --- Vite Middleware (Dev) or Static Dist (Prod / Publish) ---
  const distPath = path.resolve(__dirname, 'dist');
  const indexHtmlPath = path.resolve(distPath, 'index.html');
  const isRunningViaTsx = process.execArgv.some((arg) => arg.includes('tsx'));
  const isDevLifecycle = process.env.npm_lifecycle_event === 'dev';
  const useStaticProd =
    process.env.NODE_ENV === 'production' ||
    (fs.existsSync(indexHtmlPath) && !isRunningViaTsx && !isDevLifecycle);

  if (!useStaticProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const gzipAssetCache = new Map<string, Buffer>();
    // Serve gzipped hashed JS/CSS assets with long-term immutable caching for fast repeat loads
    app.get(/^\/assets\/[^/]+\.(js|css)$/, (req, res, next) => {
      const accept = String(req.headers['accept-encoding'] || '');
      const cleanRel = req.path.replace(/^\/+/, '');
      const fullPath = path.resolve(distPath, cleanRel);
      if (!fullPath.startsWith(distPath + path.sep) || !fs.existsSync(fullPath)) {
        res.status(404).type('text/plain').send('Asset not found');
        return;
      }
      const ext = path.extname(fullPath);
      res.setHeader('Content-Type', ext === '.css' ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Vary', 'Accept-Encoding');
      if (accept.includes('gzip')) {
        try {
          let gz = gzipAssetCache.get(fullPath);
          if (!gz) {
            gz = zlib.gzipSync(fs.readFileSync(fullPath), { level: 6 });
            gzipAssetCache.set(fullPath, gz);
          }
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Content-Length', String(gz.length));
          res.end(gz);
          return;
        } catch {
          // Fall through to express.static
        }
      }
      next();
    });
    // index: false ensures "/" always goes through app.get('*') with no-store so updates take effect immediately
    app.use(express.static(distPath, { maxAge: '1d', index: false }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
        return;
      }
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Aplikasi sedang menyiapkan build terbaru. Silakan muat ulang sebentar lagi.');
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.sendFile(indexHtmlPath);
    });
  }

  // Safe JSON error handler (prevents HTML stack traces on malformed JSON or oversized payloads)
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Format data JSON tidak valid.' });
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Ukuran data melebihi batas maksimal 25MB.' });
      return;
    }
    if (err) {
      console.error('Server error:', err.message);
      res.status(err.status || 500).json({ error: 'Terjadi kesalahan pada server.' });
      return;
    }
    next();
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Perusahaan berjalan pada http://0.0.0.0:${PORT} (${useStaticProd ? 'production' : 'development'})`);
  });

  const gracefulShutdown = () => {
    for (const client of liveSseClients) {
      try {
        client.end();
      } catch {
        // Ignore already closed SSE streams
      }
    }
    liveSseClients.clear();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
