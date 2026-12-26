import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isCloudServiceBlocked,
  isCloudServiceDeniedError,
  isTransientCloudError,
  markCloudServiceBlocked,
  retryOnceWhenOnline,
  upsertDocFast,
  withCloudTimeout,
} from '../firebase';
import {
  AuditLog,
  CompanySettings,
  Employee,
  Expense,
  Order,
  ProfitShareConfig,
  ProfitShareWithdrawal,
  Receipt,
} from '../types';
import { ASSET_FIELDS, AssetField } from './cloudSettings';

const EMPLOYEES_COLLECTION = 'company_employees';
const PROFIT_SHARE_COLLECTION = 'company_profit_share';
const PROFIT_SHARE_DOC_ID = 'main';
const WITHDRAWALS_COLLECTION = 'company_withdrawals';
const AUDIT_LOGS_COLLECTION = 'company_audit_logs';
const SETTINGS_COLLECTION = 'company_settings';
const SETTINGS_DOC_ID = 'main';
const ASSETS_COLLECTION = 'company_assets';
const ORDERS_COLLECTION = 'company_orders';
const RECEIPTS_COLLECTION = 'company_receipts';
const EXPENSES_COLLECTION = 'company_expenses';
const META_COLLECTION = 'company_meta';
const META_DOC_ID = 'registry';
const MAX_LIST_LIMIT = 200;

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const s = String(value ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampId(raw: unknown, fallbackPrefix = 'REC'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

export async function upsertEmployeeInCloud(emp: Employee, ts = Date.now()): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = clampId(emp.id, 'EMP');
  const path = `${EMPLOYEES_COLLECTION}/${id}`;
  const ref = doc(db, EMPLOYEES_COLLECTION, id);
  const validRole = ['Akun Server', 'Komisaris', 'Direktur Utama', 'Admin', 'Karyawan'].includes(
    emp.role
  )
    ? emp.role
    : 'Karyawan';
  const fields = {
    name: clampStr(emp.name, 160, 'Karyawan'),
    email: clampStr(emp.email, 160, 'user@company.local').toLowerCase(),
    role: validRole,
    position: clampStr(emp.position, 160, 'Staf'),
    department: clampStr(emp.department, 120, ''),
    parentId: clampStr(emp.parentId, 128, ''),
    isServerAccount: Boolean(emp.isServerAccount),
    phone: clampStr(emp.phone, 80, ''),
    status: emp.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
    clientUpdatedAt: Math.max(0, Math.round(ts)),
  };
  try {
    await withCloudTimeout(
      retryOnceWhenOnline(() => upsertDocFast(ref, uid, { id }, fields)),
      'menyimpan data karyawan'
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEmployeeInCloud(employeeId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = clampId(employeeId, 'EMP');
  const path = `${EMPLOYEES_COLLECTION}/${id}`;
  try {
    await withCloudTimeout(
      retryOnceWhenOnline(() => deleteDoc(doc(db, EMPLOYEES_COLLECTION, id))),
      'menghapus data karyawan'
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveProfitShareInCloud(
  cfg: ProfitShareConfig,
  ts = Date.now()
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const path = `${PROFIT_SHARE_COLLECTION}/${PROFIT_SHARE_DOC_ID}`;
  const ref = doc(db, PROFIT_SHARE_COLLECTION, PROFIT_SHARE_DOC_ID);
  const clampPct = (v: unknown) => Math.max(0, Math.min(100, Number(v) || 0));
  const fields = {
    komisarisPct: clampPct(cfg.komisarisPct),
    direksiPct: clampPct(cfg.direksiPct),
    kasPerusahaanPct: clampPct(cfg.kasPerusahaanPct),
    operasionalPct: clampPct(cfg.operasionalPct),
    updatedBy: clampStr(cfg.updatedBy, 160, auth.currentUser?.email || ''),
    clientUpdatedAt: Math.max(0, Math.round(ts)),
  };
  try {
    await withCloudTimeout(
      retryOnceWhenOnline(() => upsertDocFast(ref, uid, {}, fields)),
      'menyimpan pengaturan bagi hasil'
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertWithdrawalInCloud(
  w: ProfitShareWithdrawal,
  ts = Date.now()
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = clampId(w.id, 'WD');
  const path = `${WITHDRAWALS_COLLECTION}/${id}`;
  const ref = doc(db, WITHDRAWALS_COLLECTION, id);
  const fields = {
    date: clampStr(w.date, 32, new Date().toISOString().slice(0, 10)),
    recipient: w.recipient === 'Direksi' ? 'Direksi' : 'Komisaris',
    recipientName: clampStr(w.recipientName, 160, w.recipient),
    amount: Math.max(1, Number(w.amount) || 0),
    method: clampStr(w.method, 120, 'Transfer Bank'),
    referenceNo: clampStr(w.referenceNo, 120, ''),
    notes: clampStr(w.notes, 500, ''),
    createdBy: clampStr(w.createdBy, 120, ''),
    clientUpdatedAt: Math.max(0, Math.round(ts)),
  };
  try {
    await withCloudTimeout(
      retryOnceWhenOnline(() => upsertDocFast(ref, uid, { id }, fields)),
      'menyimpan pencairan bagi hasil'
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteWithdrawalInCloud(withdrawalId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = clampId(withdrawalId, 'WD');
  const path = `${WITHDRAWALS_COLLECTION}/${id}`;
  try {
    await withCloudTimeout(
      retryOnceWhenOnline(() => deleteDoc(doc(db, WITHDRAWALS_COLLECTION, id))),
      'menghapus pencairan bagi hasil'
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function appendAuditLogInCloud(log: AuditLog, ts = Date.now()): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = clampId(log.id, 'LOG');
  const path = `${AUDIT_LOGS_COLLECTION}/${id}`;
  const ref = doc(db, AUDIT_LOGS_COLLECTION, id);
  try {
    await withCloudTimeout(
      retryOnceWhenOnline(() =>
        setDoc(ref, {
          ownerId: uid,
          id,
          timestamp: clampStr(log.timestamp, 64, new Date().toISOString()),
          user: clampStr(log.user, 160, 'Sistem'),
          role: clampStr(log.role, 80, 'Karyawan'),
          action: clampStr(log.action, 120, 'Aktivitas'),
          detail: clampStr(log.detail, 600, ''),
          category: clampStr(log.category, 80, 'Umum'),
          clientCreatedAt: Math.max(0, Math.round(ts)),
          createdAt: serverTimestamp(),
        })
      ),
      'menyimpan riwayat aktivitas'
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) return;
    // Audit log write failures must never break primary user actions
  }
}

export interface WorkspaceLiveCallbacks {
  isExecutive: boolean;
  onSettingsMain?: (patch: Partial<CompanySettings>, updatedAt: number) => void;
  onAsset?: (field: AssetField, dataUrl: string, updatedAt: number) => void;
  onOrders?: (orders: Order[]) => void;
  onReceipts?: (receipts: Receipt[]) => void;
  onExpenses?: (expenses: Expense[]) => void;
  onRegistry?: (registry: {
    deletedOrderIds: string[];
    deletedReceiptIds: string[];
    deletedExpenseIds: string[];
    usedInvoiceNumbers: string[];
    usedReceiptNumbers: string[];
  }) => void;
  onEmployees?: (employees: Employee[]) => void;
  onProfitShare?: (cfg: ProfitShareConfig, updatedAt: number) => void;
  onWithdrawals?: (withdrawals: ProfitShareWithdrawal[]) => void;
  onAuditLogs?: (logs: AuditLog[]) => void;
}

const LEGACY_INV_RE = /^INV\/2026\//i;
const LEGACY_KWT_RE = /^KWT\/2026\//i;

function handleListenerError(error: unknown, path: string): void {
  if (isCloudServiceDeniedError(error)) {
    markCloudServiceBlocked(error);
    return;
  }
  if (isTransientCloudError(error)) return;
  try {
    handleFirestoreError(error, OperationType.LIST, path);
  } catch {
    // Keep app operational using local/server mirror if listener is denied
  }
}

/**
 * Attaches real-time Firestore listeners across every company menu.
 * Never writes back inside snapshot callbacks.
 */
export function subscribeWorkspaceCloud(cb: WorkspaceLiveCallbacks): () => void {
  if (!auth.currentUser?.uid || isCloudServiceBlocked()) return () => {};
  const unsubs: Array<() => void> = [];

  if (cb.onSettingsMain) {
    const path = `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`;
    unsubs.push(
      onSnapshot(
        doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data() as Record<string, unknown>;
          cb.onSettingsMain?.(
            {
              companyName: String(d.companyName || ''),
              tagline: String(d.tagline ?? ''),
              address: String(d.address ?? ''),
              phone: String(d.phone ?? ''),
              email: String(d.email ?? ''),
              npwp: String(d.npwp ?? ''),
              bankAccount: String(d.bankAccount ?? ''),
              city: String(d.city ?? 'Jakarta'),
              authorizedSigner: String(d.authorizedSigner ?? ''),
              authorizedTitle: String(d.authorizedTitle ?? ''),
              invoicePrefix: String(d.invoicePrefix ?? 'INV'),
              receiptPrefix: String(d.receiptPrefix ?? 'KWT'),
              monthlyTarget: Number(d.monthlyTarget ?? 150_000_000),
              taxRateDefault: Number(d.taxRateDefault ?? 11),
              menus: {
                dashboard: String(d.menuDashboard || 'Dashboard'),
                orders: String(d.menuOrders || 'Pesanan & Invoice'),
                finance: String(d.menuFinance || 'Buku Besar & Laba'),
                profitShare: String(d.menuProfitShare || 'Pembagian Hasil'),
                employees: String(d.menuEmployees || 'Data Karyawan'),
                audit: String(d.menuAudit || 'Riwayat Data'),
                settings: String(d.menuSettings || 'Pengaturan'),
              },
            },
            Number(d.clientUpdatedAt || 0)
          );
        },
        (err) => handleListenerError(err, path)
      )
    );
  }

  if (cb.onAsset) {
    for (const field of ASSET_FIELDS) {
      const path = `${ASSETS_COLLECTION}/${field}`;
      unsubs.push(
        onSnapshot(
          doc(db, ASSETS_COLLECTION, field),
          (snap) => {
            if (!snap.exists()) return;
            const d = snap.data() as Record<string, unknown>;
            cb.onAsset?.(
              field,
              typeof d.dataUrl === 'string' ? d.dataUrl : '',
              Number(d.clientUpdatedAt || 0)
            );
          },
          (err) => handleListenerError(err, path)
        )
      );
    }
  }

  if (cb.onOrders) {
    const q = query(collection(db, ORDERS_COLLECTION), limit(MAX_LIST_LIMIT));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          if (snap.empty) return;
          const items: Order[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            const payload = (d.payload || {}) as Order;
            if (!payload || !payload.id) return;
            if (LEGACY_INV_RE.test(String(payload.invoiceNumber || ''))) return;
            items.push(payload);
          });
          items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          cb.onOrders?.(items);
        },
        (err) => handleListenerError(err, ORDERS_COLLECTION)
      )
    );
  }

  if (cb.onReceipts) {
    const q = query(collection(db, RECEIPTS_COLLECTION), limit(MAX_LIST_LIMIT));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          if (snap.empty) return;
          const items: Receipt[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            const payload = (d.payload || {}) as Receipt;
            if (!payload || !payload.id) return;
            if (
              LEGACY_KWT_RE.test(String(payload.receiptNumber || '')) ||
              LEGACY_INV_RE.test(String(payload.invoiceRef || ''))
            ) {
              return;
            }
            items.push(payload);
          });
          items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          cb.onReceipts?.(items);
        },
        (err) => handleListenerError(err, RECEIPTS_COLLECTION)
      )
    );
  }

  if (cb.onExpenses) {
    const q = query(collection(db, EXPENSES_COLLECTION), limit(MAX_LIST_LIMIT));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          if (snap.empty) return;
          const items: Expense[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            if (typeof d.id !== 'string') return;
            items.push({
              id: d.id,
              date: String(d.date || ''),
              category: String(d.category || ''),
              desc: String(d.desc || ''),
              amount: Number(d.amount || 0),
              createdBy: String(d.createdBy || ''),
              ...(d.proofImage ? { proofImage: String(d.proofImage) } : {}),
              ...(d.proofName ? { proofName: String(d.proofName) } : {}),
              ...(d.proofMimeType ? { proofMimeType: String(d.proofMimeType) } : {}),
            });
          });
          items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          cb.onExpenses?.(items);
        },
        (err) => handleListenerError(err, EXPENSES_COLLECTION)
      )
    );
  }

  if (cb.onRegistry) {
    const path = `${META_COLLECTION}/${META_DOC_ID}`;
    unsubs.push(
      onSnapshot(
        doc(db, META_COLLECTION, META_DOC_ID),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data() as Record<string, unknown>;
          const arr = (x: unknown) =>
            Array.isArray(x) ? x.map((v) => String(v || '').trim()).filter(Boolean) : [];
          cb.onRegistry?.({
            deletedOrderIds: arr(d.deletedOrderIds),
            deletedReceiptIds: arr(d.deletedReceiptIds),
            deletedExpenseIds: arr(d.deletedExpenseIds),
            usedInvoiceNumbers: arr(d.usedInvoiceNumbers).filter((n) => !LEGACY_INV_RE.test(n)),
            usedReceiptNumbers: arr(d.usedReceiptNumbers).filter((n) => !LEGACY_KWT_RE.test(n)),
          });
        },
        (err) => handleListenerError(err, path)
      )
    );
  }

  if (cb.onEmployees) {
    const q = query(collection(db, EMPLOYEES_COLLECTION), limit(MAX_LIST_LIMIT));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          if (snap.empty) return;
          const items: Employee[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            if (typeof d.id !== 'string') return;
            items.push({
              id: d.id,
              name: String(d.name || ''),
              email: String(d.email || ''),
              role: (d.role as Employee['role']) || 'Karyawan',
              position: String(d.position || ''),
              department: String(d.department || ''),
              parentId: String(d.parentId || ''),
              isServerAccount: Boolean(d.isServerAccount),
              phone: String(d.phone || ''),
              status: d.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
            });
          });
          cb.onEmployees?.(items);
        },
        (err) => handleListenerError(err, EMPLOYEES_COLLECTION)
      )
    );
  }

  if (cb.isExecutive && cb.onProfitShare) {
    const path = `${PROFIT_SHARE_COLLECTION}/${PROFIT_SHARE_DOC_ID}`;
    unsubs.push(
      onSnapshot(
        doc(db, PROFIT_SHARE_COLLECTION, PROFIT_SHARE_DOC_ID),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data() as Record<string, unknown>;
          cb.onProfitShare?.(
            {
              komisarisPct: Number(d.komisarisPct ?? 30),
              direksiPct: Number(d.direksiPct ?? 30),
              kasPerusahaanPct: Number(d.kasPerusahaanPct ?? 30),
              operasionalPct: Number(d.operasionalPct ?? 10),
              updatedAt: Number(d.clientUpdatedAt || 0),
              updatedBy: String(d.updatedBy || ''),
            },
            Number(d.clientUpdatedAt || 0)
          );
        },
        (err) => handleListenerError(err, path)
      )
    );
  }

  if (cb.isExecutive && cb.onWithdrawals) {
    const q = query(collection(db, WITHDRAWALS_COLLECTION), limit(MAX_LIST_LIMIT));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          if (snap.empty) return;
          const items: ProfitShareWithdrawal[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            if (typeof d.id !== 'string') return;
            items.push({
              id: d.id,
              date: String(d.date || ''),
              recipient: d.recipient === 'Direksi' ? 'Direksi' : 'Komisaris',
              recipientName: String(d.recipientName || ''),
              amount: Number(d.amount || 0),
              method: String(d.method || ''),
              referenceNo: String(d.referenceNo || ''),
              notes: String(d.notes || ''),
              createdBy: String(d.createdBy || ''),
              createdAt: Number(d.clientUpdatedAt || 0),
            });
          });
          items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          cb.onWithdrawals?.(items);
        },
        (err) => handleListenerError(err, WITHDRAWALS_COLLECTION)
      )
    );
  }

  if (cb.isExecutive && cb.onAuditLogs) {
    const q = query(collection(db, AUDIT_LOGS_COLLECTION), limit(MAX_LIST_LIMIT));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          if (snap.empty) return;
          const items: AuditLog[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            if (typeof d.id !== 'string') return;
            items.push({
              id: d.id,
              timestamp: String(d.timestamp || ''),
              user: String(d.user || ''),
              role: String(d.role || ''),
              action: String(d.action || ''),
              detail: String(d.detail || ''),
              category: String(d.category || ''),
            });
          });
          items.sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
          cb.onAuditLogs?.(items);
        },
        (err) => handleListenerError(err, AUDIT_LOGS_COLLECTION)
      )
    );
  }

  return () => {
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // Ignore unsubscribe cleanup failures
      }
    }
  };
}
