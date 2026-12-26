import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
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
import { Expense, Order, Receipt } from '../types';

const ORDERS_COLLECTION = 'company_orders';
const RECEIPTS_COLLECTION = 'company_receipts';
const EXPENSES_COLLECTION = 'company_expenses';
const META_COLLECTION = 'company_meta';
const REGISTRY_DOC_ID = 'registry';
const DURABLE_RECORDS_KEY = 'csc_records_durable_v1';
const MAX_REGISTRY_ARRAY = 500;
const MAX_QUERY_LIMIT = 250;
const MAX_RECEIPT_IMAGE_CHARS = 380_000;
const MAX_EXPENSE_PROOF_CHARS = 380_000;

export interface RecordsRegistry {
  deletedOrderIds: string[];
  deletedReceiptIds: string[];
  deletedExpenseIds: string[];
  usedInvoiceNumbers: string[];
  usedReceiptNumbers: string[];
  usedWorkIds: string[];
}

export interface DurableRecordsMirror extends RecordsRegistry {
  upsertedOrders: Record<string, Order>;
  orderUpdatedAt: Record<string, number>;
  upsertedReceipts: Record<string, Receipt>;
  receiptUpdatedAt: Record<string, number>;
  upsertedExpenses: Record<string, Expense>;
  expenseUpdatedAt: Record<string, number>;
  updatedAt: number;
}

export interface CloudRecordsSnapshot {
  orders: Order[];
  orderUpdatedAt: Record<string, number>;
  receipts: Receipt[];
  receiptUpdatedAt: Record<string, number>;
  expenses: Expense[];
  expenseUpdatedAt: Record<string, number>;
  registry: RecordsRegistry | null;
  hasAnyCloudData: boolean;
}

export interface ReconciledRecordsResult {
  orders: Order[];
  receipts: Receipt[];
  expenses: Expense[];
  usedInvoiceNumbers: string[];
  usedReceiptNumbers: string[];
  usedWorkIds: string[];
  deletedOrderIds: string[];
  deletedReceiptIds: string[];
  deletedExpenseIds: string[];
  differsFromBase: boolean;
}

export function createEmptyMirror(): DurableRecordsMirror {
  return {
    upsertedOrders: {},
    orderUpdatedAt: {},
    deletedOrderIds: [],
    upsertedReceipts: {},
    receiptUpdatedAt: {},
    deletedReceiptIds: [],
    upsertedExpenses: {},
    expenseUpdatedAt: {},
    deletedExpenseIds: [],
    usedInvoiceNumbers: [],
    usedReceiptNumbers: [],
    usedWorkIds: [],
    updatedAt: 0,
  };
}

function normalizeIdList(list: unknown, maxLen = MAX_REGISTRY_ARRAY): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = String(raw || '').trim();
    if (!clean || clean.length > 128) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.length > maxLen ? out.slice(out.length - maxLen) : out;
}

function normalizeUpperList(list: unknown, maxLen = MAX_REGISTRY_ARRAY): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = String(raw || '').trim().toUpperCase();
    if (!clean || clean.length > 128) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.length > maxLen ? out.slice(out.length - maxLen) : out;
}

function unionLists(a: string[], b: string[], upper = false): string[] {
  const fn = upper ? normalizeUpperList : normalizeIdList;
  return fn([...a, ...b], MAX_REGISTRY_ARRAY);
}

function safeDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.slice(0, 128) || `REC_${Date.now()}`;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeReceiptForCloud(receipt: Receipt): Receipt {
  const copy = stripUndefinedDeep({ ...receipt });
  // Keep Firestore documents comfortably under 1 MB by omitting oversized inline materai dataURLs
  if (copy.materaiImage && copy.materaiImage.length > MAX_RECEIPT_IMAGE_CHARS) {
    copy.materaiImage = '';
  }
  return copy;
}

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const s = String(value ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampRequiredStr(value: unknown, maxLen: number, fallback: string): string {
  const s = clampStr(value, maxLen, fallback);
  return s.length > 0 ? s : fallback.slice(0, maxLen);
}

function safeAmount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function safeOrderStatus(value: unknown): Order['status'] {
  const allowed: Order['status'][] = ['Lunas', 'Sebagian', 'Menunggu', 'Jatuh Tempo', 'Draft'];
  return allowed.includes(value as Order['status']) ? (value as Order['status']) : 'Menunggu';
}

function safeReceiptStatus(value: unknown): Receipt['status'] {
  const allowed: Receipt['status'][] = ['Lunas', 'Sebagian', 'Menunggu Verifikasi'];
  return allowed.includes(value as Receipt['status']) ? (value as Receipt['status']) : 'Lunas';
}

// --- Durable Browser Mirror (survives restarts/updates even before Google Cloud connects) ---
export function loadRecordsDurableMirror(): DurableRecordsMirror {
  try {
    const raw = window.localStorage.getItem(DURABLE_RECORDS_KEY);
    if (!raw) return createEmptyMirror();
    const parsed = JSON.parse(raw) as Partial<DurableRecordsMirror>;
    if (!parsed || typeof parsed !== 'object') return createEmptyMirror();
    return {
      upsertedOrders:
        parsed.upsertedOrders && typeof parsed.upsertedOrders === 'object'
          ? parsed.upsertedOrders
          : {},
      orderUpdatedAt:
        parsed.orderUpdatedAt && typeof parsed.orderUpdatedAt === 'object'
          ? parsed.orderUpdatedAt
          : {},
      deletedOrderIds: normalizeIdList(parsed.deletedOrderIds),
      upsertedReceipts:
        parsed.upsertedReceipts && typeof parsed.upsertedReceipts === 'object'
          ? parsed.upsertedReceipts
          : {},
      receiptUpdatedAt:
        parsed.receiptUpdatedAt && typeof parsed.receiptUpdatedAt === 'object'
          ? parsed.receiptUpdatedAt
          : {},
      deletedReceiptIds: normalizeIdList(parsed.deletedReceiptIds),
      upsertedExpenses:
        parsed.upsertedExpenses && typeof parsed.upsertedExpenses === 'object'
          ? parsed.upsertedExpenses
          : {},
      expenseUpdatedAt:
        parsed.expenseUpdatedAt && typeof parsed.expenseUpdatedAt === 'object'
          ? parsed.expenseUpdatedAt
          : {},
      deletedExpenseIds: normalizeIdList(parsed.deletedExpenseIds),
      usedInvoiceNumbers: normalizeUpperList(parsed.usedInvoiceNumbers),
      usedReceiptNumbers: normalizeUpperList(parsed.usedReceiptNumbers),
      usedWorkIds: normalizeUpperList(parsed.usedWorkIds),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return createEmptyMirror();
  }
}

export function saveRecordsDurableMirror(mirror: DurableRecordsMirror): void {
  try {
    const trimmed: DurableRecordsMirror = {
      ...mirror,
      deletedOrderIds: normalizeIdList(mirror.deletedOrderIds),
      deletedReceiptIds: normalizeIdList(mirror.deletedReceiptIds),
      deletedExpenseIds: normalizeIdList(mirror.deletedExpenseIds),
      usedInvoiceNumbers: normalizeUpperList(mirror.usedInvoiceNumbers),
      usedReceiptNumbers: normalizeUpperList(mirror.usedReceiptNumbers),
      usedWorkIds: normalizeUpperList(mirror.usedWorkIds),
      updatedAt: mirror.updatedAt || Date.now(),
    };
    window.localStorage.setItem(DURABLE_RECORDS_KEY, JSON.stringify(trimmed));
  } catch {
    // If localStorage is full because of inline images/PDFs, retry stripping large inline blobs
    try {
      const compactReceipts: Record<string, Receipt> = {};
      for (const [k, r] of Object.entries(mirror.upsertedReceipts)) {
        compactReceipts[k] = { ...r, materaiImage: '' };
      }
      const compactExpenses: Record<string, Expense> = {};
      for (const [k, e] of Object.entries(mirror.upsertedExpenses)) {
        compactExpenses[k] = { ...e, proofImage: '' };
      }
      window.localStorage.setItem(
        DURABLE_RECORDS_KEY,
        JSON.stringify({
          ...mirror,
          upsertedReceipts: compactReceipts,
          upsertedExpenses: compactExpenses,
          deletedOrderIds: normalizeIdList(mirror.deletedOrderIds),
          deletedReceiptIds: normalizeIdList(mirror.deletedReceiptIds),
          deletedExpenseIds: normalizeIdList(mirror.deletedExpenseIds),
          usedInvoiceNumbers: normalizeUpperList(mirror.usedInvoiceNumbers),
          usedReceiptNumbers: normalizeUpperList(mirror.usedReceiptNumbers),
          usedWorkIds: normalizeUpperList(mirror.usedWorkIds),
          updatedAt: mirror.updatedAt || Date.now(),
        })
      );
    } catch {
      // Ignore quota failures gracefully
    }
  }
}

export function mirrorUpsertOrder(order: Order, ts = Date.now()): DurableRecordsMirror {
  const m = loadRecordsDurableMirror();
  const id = order.id;
  m.upsertedOrders[id] = order;
  m.orderUpdatedAt[id] = ts;
  m.deletedOrderIds = m.deletedOrderIds.filter((x) => x !== id);
  if (order.invoiceNumber) {
    m.usedInvoiceNumbers = unionLists(m.usedInvoiceNumbers, [order.invoiceNumber], true);
  }
  if (order.receiptNumber) {
    m.usedReceiptNumbers = unionLists(m.usedReceiptNumbers, [order.receiptNumber], true);
  }
  if (order.workId) {
    m.usedWorkIds = unionLists(m.usedWorkIds, [order.workId], true);
  }
  m.updatedAt = ts;
  saveRecordsDurableMirror(m);
  return m;
}

export function mirrorDeleteOrder(order: Order, ts = Date.now()): DurableRecordsMirror {
  const m = loadRecordsDurableMirror();
  delete m.upsertedOrders[order.id];
  delete m.orderUpdatedAt[order.id];
  m.deletedOrderIds = unionLists(m.deletedOrderIds, [order.id], false);
  if (order.invoiceNumber) {
    m.usedInvoiceNumbers = unionLists(m.usedInvoiceNumbers, [order.invoiceNumber], true);
  }
  if (order.receiptNumber) {
    m.usedReceiptNumbers = unionLists(m.usedReceiptNumbers, [order.receiptNumber], true);
  }
  if (order.workId) {
    m.usedWorkIds = unionLists(m.usedWorkIds, [order.workId], true);
  }
  m.updatedAt = ts;
  saveRecordsDurableMirror(m);
  return m;
}

export function mirrorUpsertReceipt(receipt: Receipt, ts = Date.now()): DurableRecordsMirror {
  const m = loadRecordsDurableMirror();
  const id = receipt.id;
  m.upsertedReceipts[id] = receipt;
  m.receiptUpdatedAt[id] = ts;
  m.deletedReceiptIds = m.deletedReceiptIds.filter((x) => x !== id);
  if (receipt.receiptNumber) {
    m.usedReceiptNumbers = unionLists(m.usedReceiptNumbers, [receipt.receiptNumber], true);
  }
  m.updatedAt = ts;
  saveRecordsDurableMirror(m);
  return m;
}

export function mirrorDeleteReceipt(receipt: Receipt, ts = Date.now()): DurableRecordsMirror {
  const m = loadRecordsDurableMirror();
  delete m.upsertedReceipts[receipt.id];
  delete m.receiptUpdatedAt[receipt.id];
  m.deletedReceiptIds = unionLists(m.deletedReceiptIds, [receipt.id], false);
  if (receipt.receiptNumber) {
    m.usedReceiptNumbers = unionLists(m.usedReceiptNumbers, [receipt.receiptNumber], true);
  }
  m.updatedAt = ts;
  saveRecordsDurableMirror(m);
  return m;
}

export function mirrorUpsertExpense(expense: Expense, ts = Date.now()): DurableRecordsMirror {
  const m = loadRecordsDurableMirror();
  m.upsertedExpenses[expense.id] = expense;
  m.expenseUpdatedAt[expense.id] = ts;
  m.deletedExpenseIds = m.deletedExpenseIds.filter((x) => x !== expense.id);
  m.updatedAt = ts;
  saveRecordsDurableMirror(m);
  return m;
}

export function mirrorDeleteExpense(expenseId: string, ts = Date.now()): DurableRecordsMirror {
  const m = loadRecordsDurableMirror();
  delete m.upsertedExpenses[expenseId];
  delete m.expenseUpdatedAt[expenseId];
  m.deletedExpenseIds = unionLists(m.deletedExpenseIds, [expenseId], false);
  m.updatedAt = ts;
  saveRecordsDurableMirror(m);
  return m;
}

export function mirrorReplaceFromRestore(
  orders: Order[],
  receipts: Receipt[],
  expenses: Expense[],
  usedInvoiceNumbers: string[],
  usedReceiptNumbers: string[],
  ts = Date.now(),
  tombstones?: {
    deletedOrderIds?: string[];
    deletedReceiptIds?: string[];
    deletedExpenseIds?: string[];
  }
): DurableRecordsMirror {
  const m = createEmptyMirror();
  const deletedOrderSet = new Set(normalizeIdList(tombstones?.deletedOrderIds));
  const deletedReceiptSet = new Set(normalizeIdList(tombstones?.deletedReceiptIds));
  const deletedExpenseSet = new Set(normalizeIdList(tombstones?.deletedExpenseIds));
  for (const o of orders) {
    if (deletedOrderSet.has(o.id)) continue;
    m.upsertedOrders[o.id] = o;
    m.orderUpdatedAt[o.id] = ts;
  }
  for (const r of receipts) {
    if (deletedReceiptSet.has(r.id)) continue;
    m.upsertedReceipts[r.id] = r;
    m.receiptUpdatedAt[r.id] = ts;
  }
  for (const e of expenses) {
    if (deletedExpenseSet.has(e.id)) continue;
    m.upsertedExpenses[e.id] = e;
    m.expenseUpdatedAt[e.id] = ts;
  }
  m.deletedOrderIds = Array.from(deletedOrderSet);
  m.deletedReceiptIds = Array.from(deletedReceiptSet);
  m.deletedExpenseIds = Array.from(deletedExpenseSet);
  m.usedInvoiceNumbers = normalizeUpperList([
    ...usedInvoiceNumbers,
    ...orders.map((o) => o.invoiceNumber),
  ]);
  m.usedReceiptNumbers = normalizeUpperList([
    ...usedReceiptNumbers,
    ...orders.map((o) => o.receiptNumber),
    ...receipts.map((r) => r.receiptNumber),
  ]);
  m.usedWorkIds = normalizeUpperList(orders.map((o) => o.workId || ''));
  m.updatedAt = ts;
  saveRecordsDurableMirror(m);
  return m;
}

// --- Firestore Cloud Operations ---
export async function loadRecordsFromCloud(): Promise<CloudRecordsSnapshot | null> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return null;

  const orders: Order[] = [];
  const orderUpdatedAt: Record<string, number> = {};
  const receipts: Receipt[] = [];
  const receiptUpdatedAt: Record<string, number> = {};
  const expenses: Expense[] = [];
  const expenseUpdatedAt: Record<string, number> = {};
  let registry: RecordsRegistry | null = null;

  try {
    const snap = await withCloudTimeout(
      retryOnceWhenOnline(() =>
        getDocs(query(collection(db, ORDERS_COLLECTION), limit(MAX_QUERY_LIMIT)))
      ),
      'memuat pesanan'
    );
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const payload = data?.payload as Order | undefined;
      if (payload && typeof payload === 'object' && payload.id) {
        orders.push(payload);
        orderUpdatedAt[payload.id] =
          typeof data.clientUpdatedAt === 'number' ? data.clientUpdatedAt : 0;
      }
    });
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return null;
    }
    if (isTransientCloudError(error)) {
      console.warn('Firestore sedang offline sementara saat memuat pesanan — menggunakan salinan lokal.');
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, ORDERS_COLLECTION);
  }

  try {
    const snap = await withCloudTimeout(
      retryOnceWhenOnline(() =>
        getDocs(query(collection(db, RECEIPTS_COLLECTION), limit(MAX_QUERY_LIMIT)))
      ),
      'memuat kwitansi'
    );
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const payload = data?.payload as Receipt | undefined;
      if (payload && typeof payload === 'object' && payload.id) {
        receipts.push(payload);
        receiptUpdatedAt[payload.id] =
          typeof data.clientUpdatedAt === 'number' ? data.clientUpdatedAt : 0;
      }
    });
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return null;
    }
    if (isTransientCloudError(error)) {
      console.warn('Firestore sedang offline sementara saat memuat kwitansi — menggunakan salinan lokal.');
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, RECEIPTS_COLLECTION);
  }

  try {
    const snap = await withCloudTimeout(
      retryOnceWhenOnline(() =>
        getDocs(query(collection(db, EXPENSES_COLLECTION), limit(MAX_QUERY_LIMIT)))
      ),
      'memuat pengeluaran'
    );
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      if (data && typeof data.id === 'string') {
        const exp: Expense = {
          id: data.id,
          date: String(data.date || ''),
          category: String(data.category || ''),
          desc: String(data.desc || ''),
          amount: safeAmount(data.amount),
          createdBy: String(data.createdBy || ''),
          ...(typeof data.proofImage === 'string' && data.proofImage
            ? { proofImage: data.proofImage }
            : {}),
          ...(typeof data.proofName === 'string' && data.proofName
            ? { proofName: data.proofName }
            : {}),
          ...(typeof data.proofMimeType === 'string' && data.proofMimeType
            ? { proofMimeType: data.proofMimeType }
            : {}),
        };
        expenses.push(exp);
        expenseUpdatedAt[exp.id] =
          typeof data.clientUpdatedAt === 'number' ? data.clientUpdatedAt : 0;
      }
    });
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return null;
    }
    if (isTransientCloudError(error)) {
      console.warn('Firestore sedang offline sementara saat memuat pengeluaran — menggunakan salinan lokal.');
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, EXPENSES_COLLECTION);
  }

  try {
    const regSnap = await withCloudTimeout(
      retryOnceWhenOnline(() => getDoc(doc(db, META_COLLECTION, REGISTRY_DOC_ID))),
      'memuat registri nomor'
    );
    if (regSnap.exists()) {
      const data = regSnap.data() as Record<string, unknown>;
      registry = {
        deletedOrderIds: normalizeIdList(data.deletedOrderIds),
        deletedReceiptIds: normalizeIdList(data.deletedReceiptIds),
        deletedExpenseIds: normalizeIdList(data.deletedExpenseIds),
        usedInvoiceNumbers: normalizeUpperList(data.usedInvoiceNumbers),
        usedReceiptNumbers: normalizeUpperList(data.usedReceiptNumbers),
        usedWorkIds: normalizeUpperList(data.usedWorkIds),
      };
    }
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return null;
    }
    if (isTransientCloudError(error)) {
      console.warn('Firestore sedang offline sementara saat memuat registri nomor — menggunakan salinan lokal.');
      return null;
    }
    handleFirestoreError(error, OperationType.GET, `${META_COLLECTION}/${REGISTRY_DOC_ID}`);
  }

  const hasAnyCloudData =
    registry !== null || orders.length > 0 || receipts.length > 0 || expenses.length > 0;

  return {
    orders,
    orderUpdatedAt,
    receipts,
    receiptUpdatedAt,
    expenses,
    expenseUpdatedAt,
    registry,
    hasAnyCloudData,
  };
}

export async function saveRegistryInCloud(
  registry: RecordsRegistry,
  clientUpdatedAt = Date.now()
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;

  const refPath = `${META_COLLECTION}/${REGISTRY_DOC_ID}`;
  const regRef = doc(db, META_COLLECTION, REGISTRY_DOC_ID);
  const payload = {
    deletedOrderIds: normalizeIdList(registry.deletedOrderIds),
    deletedReceiptIds: normalizeIdList(registry.deletedReceiptIds),
    deletedExpenseIds: normalizeIdList(registry.deletedExpenseIds),
    usedInvoiceNumbers: normalizeUpperList(registry.usedInvoiceNumbers),
    usedReceiptNumbers: normalizeUpperList(registry.usedReceiptNumbers),
    usedWorkIds: normalizeUpperList(registry.usedWorkIds),
    clientUpdatedAt: Math.max(0, Math.round(clientUpdatedAt)),
  };

  try {
    await withCloudTimeout(
      upsertDocFast(regRef, uid, {}, payload),
      'menyimpan registri nomor'
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) {
      console.warn('Registri nomor cloud tertunda (offline/timeout) — tersimpan di server & browser.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, refPath);
  }
}

export async function upsertOrderInCloud(
  order: Order,
  clientUpdatedAt = Date.now()
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;

  const id = safeDocId(order.id);
  const refPath = `${ORDERS_COLLECTION}/${id}`;
  const docRef = doc(db, ORDERS_COLLECTION, id);
  const cleanOrder = stripUndefinedDeep({ ...order, id });
  const payload = {
    invoiceNumber: clampRequiredStr(cleanOrder.invoiceNumber, 80, id),
    workId: clampStr(cleanOrder.workId, 60, ''),
    date: clampRequiredStr(cleanOrder.date, 32, new Date().toISOString().slice(0, 10)),
    status: safeOrderStatus(cleanOrder.status),
    total: safeAmount(cleanOrder.total),
    paidAmount: safeAmount(cleanOrder.paidAmount),
    payload: cleanOrder,
    clientUpdatedAt: Math.max(0, Math.round(clientUpdatedAt)),
  };

  try {
    await withCloudTimeout(
      upsertDocFast(docRef, uid, { id }, payload),
      `menyimpan invoice ${id}`
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) {
      console.warn(`Sinkronisasi invoice ${id} ke cloud tertunda (offline/timeout) — tersimpan di server & browser.`);
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, refPath);
  }
}

export async function deleteOrderInCloud(orderId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = safeDocId(orderId);
  try {
    await withCloudTimeout(
      deleteDoc(doc(db, ORDERS_COLLECTION, id)),
      `menghapus invoice ${id}`
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) {
      console.warn(`Hapus invoice ${id} di cloud tertunda (offline/timeout).`);
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, `${ORDERS_COLLECTION}/${id}`);
  }
}

export async function upsertReceiptInCloud(
  receipt: Receipt,
  clientUpdatedAt = Date.now()
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;

  const id = safeDocId(receipt.id);
  const refPath = `${RECEIPTS_COLLECTION}/${id}`;
  const docRef = doc(db, RECEIPTS_COLLECTION, id);
  const cleanReceipt = sanitizeReceiptForCloud({ ...receipt, id });
  const payload = {
    receiptNumber: clampRequiredStr(cleanReceipt.receiptNumber, 80, id),
    date: clampRequiredStr(cleanReceipt.date, 32, new Date().toISOString().slice(0, 10)),
    status: safeReceiptStatus(cleanReceipt.status),
    amount: safeAmount(cleanReceipt.amount),
    payload: cleanReceipt,
    clientUpdatedAt: Math.max(0, Math.round(clientUpdatedAt)),
  };

  try {
    await withCloudTimeout(
      upsertDocFast(docRef, uid, { id }, payload),
      `menyimpan kwitansi ${id}`
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) {
      console.warn(`Sinkronisasi kwitansi ${id} ke cloud tertunda (offline/timeout) — tersimpan di server & browser.`);
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, refPath);
  }
}

export async function deleteReceiptInCloud(receiptId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = safeDocId(receiptId);
  try {
    await withCloudTimeout(
      deleteDoc(doc(db, RECEIPTS_COLLECTION, id)),
      `menghapus kwitansi ${id}`
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) {
      console.warn(`Hapus kwitansi ${id} di cloud tertunda (offline/timeout).`);
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, `${RECEIPTS_COLLECTION}/${id}`);
  }
}

export async function upsertExpenseInCloud(
  expense: Expense,
  clientUpdatedAt = Date.now()
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;

  const id = safeDocId(expense.id);
  const refPath = `${EXPENSES_COLLECTION}/${id}`;
  const docRef = doc(db, EXPENSES_COLLECTION, id);
  const compactProof =
    typeof expense.proofImage === 'string' &&
    expense.proofImage.length > 0 &&
    expense.proofImage.length <= MAX_EXPENSE_PROOF_CHARS
      ? expense.proofImage
      : '';
  const payload = {
    date: clampRequiredStr(expense.date, 32, new Date().toISOString().slice(0, 10)),
    category: clampRequiredStr(expense.category, 120, 'Operasional'),
    desc: clampRequiredStr(expense.desc, 500, '-'),
    amount: safeAmount(expense.amount),
    createdBy: clampStr(expense.createdBy, 120, ''),
    ...(expense.proofName ? { proofName: clampStr(expense.proofName, 160, '') } : {}),
    ...(expense.proofMimeType ? { proofMimeType: clampStr(expense.proofMimeType, 60, '') } : {}),
    ...(compactProof ? { proofImage: compactProof } : {}),
    clientUpdatedAt: Math.max(0, Math.round(clientUpdatedAt)),
  };

  try {
    await withCloudTimeout(
      upsertDocFast(docRef, uid, { id }, payload),
      `menyimpan pengeluaran ${id}`
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) {
      console.warn(`Sinkronisasi pengeluaran ${id} ke cloud tertunda (offline/timeout) — tersimpan di server & browser.`);
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, refPath);
  }
}

export async function deleteExpenseInCloud(expenseId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;
  const id = safeDocId(expenseId);
  try {
    await withCloudTimeout(
      deleteDoc(doc(db, EXPENSES_COLLECTION, id)),
      `menghapus pengeluaran ${id}`
    );
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isTransientCloudError(error)) {
      console.warn(`Hapus pengeluaran ${id} di cloud tertunda (offline/timeout).`);
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, `${EXPENSES_COLLECTION}/${id}`);
  }
}

export async function seedRecordsToCloud(
  orders: Order[],
  receipts: Receipt[],
  expenses: Expense[],
  registry: RecordsRegistry,
  clientUpdatedAt = Date.now()
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || isCloudServiceBlocked()) return;

  for (const o of orders) {
    if (isCloudServiceBlocked()) return;
    await upsertOrderInCloud(o, clientUpdatedAt);
  }
  for (const r of receipts) {
    if (isCloudServiceBlocked()) return;
    await upsertReceiptInCloud(r, clientUpdatedAt);
  }
  for (const e of expenses) {
    if (isCloudServiceBlocked()) return;
    await upsertExpenseInCloud(e, clientUpdatedAt);
  }
  if (!isCloudServiceBlocked()) {
    await saveRegistryInCloud(registry, clientUpdatedAt);
  }
}

// --- Deterministic Tombstone + Upsert Reconciliation ---
function compareByDateDesc(a: { date?: string; id: string }, b: { date?: string; id: string }): number {
  const d = String(b.date || '').localeCompare(String(a.date || ''));
  if (d !== 0) return d;
  return b.id.localeCompare(a.id);
}

function sameRecordsList<T extends { id: string }>(a: T[], b: T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id) return false;
    if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return false;
  }
  return true;
}

const PURGED_EXPENSE_2026_IDS = [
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
];

export function reconcileRecords(
  baseOrders: Order[],
  baseReceipts: Receipt[],
  baseExpenses: Expense[],
  baseUsedInvoices: string[],
  baseUsedReceipts: string[],
  cloudSnap: CloudRecordsSnapshot | null,
  mirror: DurableRecordsMirror,
  baseTombstones?: {
    deletedOrderIds?: string[];
    deletedReceiptIds?: string[];
    deletedExpenseIds?: string[];
  }
): ReconciledRecordsResult {
  const deletedOrderIds = unionLists(
    [...(baseTombstones?.deletedOrderIds || []), ...(cloudSnap?.registry?.deletedOrderIds || [])],
    mirror.deletedOrderIds,
    false
  );
  const deletedReceiptIds = unionLists(
    [...(baseTombstones?.deletedReceiptIds || []), ...(cloudSnap?.registry?.deletedReceiptIds || [])],
    mirror.deletedReceiptIds,
    false
  );
  const deletedExpenseIds = unionLists(
    [
      ...(baseTombstones?.deletedExpenseIds || []),
      ...(cloudSnap?.registry?.deletedExpenseIds || []),
      ...PURGED_EXPENSE_2026_IDS,
    ],
    mirror.deletedExpenseIds,
    false
  );

  const deletedOrderSet = new Set(deletedOrderIds);
  const deletedReceiptSet = new Set(deletedReceiptIds);
  const deletedExpenseSet = new Set(deletedExpenseIds);

  // Orders reconciliation: base -> cloud -> newer mirror, then strictly exclude tombstones
  const orderMap = new Map<string, Order>();
  for (const o of baseOrders) {
    if (!deletedOrderSet.has(o.id)) orderMap.set(o.id, o);
  }
  if (cloudSnap) {
    for (const o of cloudSnap.orders) {
      if (!deletedOrderSet.has(o.id)) orderMap.set(o.id, o);
    }
  }
  for (const [id, o] of Object.entries(mirror.upsertedOrders)) {
    if (deletedOrderSet.has(id)) continue;
    const cloudTs = cloudSnap?.orderUpdatedAt[id] ?? -1;
    const mirrorTs = mirror.orderUpdatedAt[id] ?? 0;
    if (!orderMap.has(id) || mirrorTs >= cloudTs) {
      orderMap.set(id, o);
    }
  }

  // Receipts reconciliation
  const receiptMap = new Map<string, Receipt>();
  for (const r of baseReceipts) {
    if (!deletedReceiptSet.has(r.id)) receiptMap.set(r.id, r);
  }
  if (cloudSnap) {
    for (const r of cloudSnap.receipts) {
      if (!deletedReceiptSet.has(r.id)) receiptMap.set(r.id, r);
    }
  }
  for (const [id, r] of Object.entries(mirror.upsertedReceipts)) {
    if (deletedReceiptSet.has(id)) continue;
    const cloudTs = cloudSnap?.receiptUpdatedAt[id] ?? -1;
    const mirrorTs = mirror.receiptUpdatedAt[id] ?? 0;
    const existing = receiptMap.get(id);
    if (!existing || mirrorTs >= cloudTs) {
      // Preserve local materai image if cloud version intentionally stripped oversized image
      const preservedMaterai = r.materaiImage || existing?.materaiImage || '';
      receiptMap.set(id, preservedMaterai ? { ...r, materaiImage: preservedMaterai } : r);
    } else if (existing && !existing.materaiImage && r.materaiImage) {
      receiptMap.set(id, { ...existing, materaiImage: r.materaiImage });
    }
  }

  // Expenses reconciliation
  const expenseMap = new Map<string, Expense>();
  for (const e of baseExpenses) {
    if (!deletedExpenseSet.has(e.id)) expenseMap.set(e.id, e);
  }
  if (cloudSnap) {
    for (const e of cloudSnap.expenses) {
      if (!deletedExpenseSet.has(e.id)) expenseMap.set(e.id, e);
    }
  }
  for (const [id, e] of Object.entries(mirror.upsertedExpenses)) {
    if (deletedExpenseSet.has(id)) continue;
    const cloudTs = cloudSnap?.expenseUpdatedAt[id] ?? -1;
    const mirrorTs = mirror.expenseUpdatedAt[id] ?? 0;
    const existing = expenseMap.get(id);
    if (!existing || mirrorTs >= cloudTs) {
      // Preserve local proof attachment if cloud version omitted oversized blob
      const preservedProof = e.proofImage || existing?.proofImage || '';
      expenseMap.set(
        id,
        preservedProof
          ? {
              ...e,
              proofImage: preservedProof,
              proofName: e.proofName || existing?.proofName,
              proofMimeType: e.proofMimeType || existing?.proofMimeType,
            }
          : e
      );
    } else if (existing && !existing.proofImage && e.proofImage) {
      expenseMap.set(id, {
        ...existing,
        proofImage: e.proofImage,
        proofName: existing.proofName || e.proofName,
        proofMimeType: existing.proofMimeType || e.proofMimeType,
      });
    }
  }

  const legacyInvRe = /^INV\/2026\//i;
  const legacyKwtRe = /^KWT\/2026\//i;

  const orders = Array.from(orderMap.values())
    .filter((o) => !legacyInvRe.test(String(o.invoiceNumber || '').trim()))
    .sort(compareByDateDesc);
  const receipts = Array.from(receiptMap.values())
    .filter(
      (r) =>
        !legacyKwtRe.test(String(r.receiptNumber || '').trim()) &&
        !legacyInvRe.test(String(r.invoiceRef || '').trim())
    )
    .sort(compareByDateDesc);
  const expenses = Array.from(expenseMap.values()).sort(compareByDateDesc);

  const usedInvoiceNumbers = normalizeUpperList([
    ...baseUsedInvoices,
    ...(cloudSnap?.registry?.usedInvoiceNumbers || []),
    ...mirror.usedInvoiceNumbers,
    ...orders.map((o) => o.invoiceNumber),
  ]).filter((n) => !legacyInvRe.test(n));
  const usedReceiptNumbers = normalizeUpperList([
    ...baseUsedReceipts,
    ...(cloudSnap?.registry?.usedReceiptNumbers || []),
    ...mirror.usedReceiptNumbers,
    ...orders.map((o) => o.receiptNumber),
    ...receipts.map((r) => r.receiptNumber),
  ]).filter((n) => !legacyKwtRe.test(n));
  const usedWorkIds = normalizeUpperList([
    ...(cloudSnap?.registry?.usedWorkIds || []),
    ...mirror.usedWorkIds,
    ...orders.map((o) => o.workId || ''),
  ]);

  const sortedBaseOrders = [...baseOrders].sort(compareByDateDesc);
  const sortedBaseReceipts = [...baseReceipts].sort(compareByDateDesc);
  const sortedBaseExpenses = [...baseExpenses].sort(compareByDateDesc);

  const differsFromBase =
    !sameRecordsList(orders, sortedBaseOrders) ||
    !sameRecordsList(receipts, sortedBaseReceipts) ||
    !sameRecordsList(expenses, sortedBaseExpenses);

  return {
    orders,
    receipts,
    expenses,
    usedInvoiceNumbers,
    usedReceiptNumbers,
    usedWorkIds,
    deletedOrderIds,
    deletedReceiptIds,
    deletedExpenseIds,
    differsFromBase,
  };
}
