import { DEFAULT_PROFIT_SHARE, ProfitShareConfig, ProfitShareWithdrawal } from '../types';

const DURABLE_PROFIT_SHARE_KEY = 'csc_profit_share_durable_v1';
const DURABLE_PROFIT_SHARE_WD_KEY = 'csc_profit_share_withdrawals_durable_v1';

export interface DurableProfitShareMirror {
  config: ProfitShareConfig;
  updatedAt: number;
}

export interface DurableProfitShareWithdrawalsMirror {
  withdrawals: ProfitShareWithdrawal[];
  deletedIds: string[];
  updatedAt: number;
}

function roundPct(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(Math.min(100, num) * 100) / 100;
}

export function normalizeProfitShareConfig(
  raw?: Partial<ProfitShareConfig> | null
): ProfitShareConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PROFIT_SHARE };
  }
  const candidate: ProfitShareConfig = {
    komisarisPct: roundPct(raw.komisarisPct, DEFAULT_PROFIT_SHARE.komisarisPct),
    direksiPct: roundPct(raw.direksiPct, DEFAULT_PROFIT_SHARE.direksiPct),
    kasPerusahaanPct: roundPct(raw.kasPerusahaanPct, DEFAULT_PROFIT_SHARE.kasPerusahaanPct),
    operasionalPct: roundPct(raw.operasionalPct, DEFAULT_PROFIT_SHARE.operasionalPct),
    ...(typeof raw.updatedAt === 'number' && raw.updatedAt > 0 ? { updatedAt: raw.updatedAt } : {}),
    ...(typeof raw.updatedBy === 'string' && raw.updatedBy.trim()
      ? { updatedBy: raw.updatedBy.trim() }
      : {}),
  };
  const total =
    candidate.komisarisPct +
    candidate.direksiPct +
    candidate.kasPerusahaanPct +
    candidate.operasionalPct;
  if (Math.abs(total - 100) > 0.01) {
    return { ...DEFAULT_PROFIT_SHARE };
  }
  return candidate;
}

export function loadProfitShareDurableMirror(): DurableProfitShareMirror | null {
  try {
    const raw = window.localStorage.getItem(DURABLE_PROFIT_SHARE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DurableProfitShareMirror>;
    if (!parsed || typeof parsed !== 'object' || !parsed.config) return null;
    const config = normalizeProfitShareConfig(parsed.config);
    const updatedAt =
      typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) && parsed.updatedAt > 0
        ? Math.round(parsed.updatedAt)
        : 0;
    return { config, updatedAt };
  } catch {
    return null;
  }
}

export function saveProfitShareDurableMirror(
  config: ProfitShareConfig,
  updatedAt = Date.now()
): DurableProfitShareMirror {
  const cleanTs = Math.max(0, Math.round(updatedAt));
  const clean: DurableProfitShareMirror = {
    config: {
      ...normalizeProfitShareConfig(config),
      ...(cleanTs > 0 ? { updatedAt: cleanTs } : {}),
    },
    updatedAt: cleanTs,
  };
  try {
    window.localStorage.setItem(DURABLE_PROFIT_SHARE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return clean;
}

function normalizeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item || '').trim();
    if (!id || id.length > 128 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.slice(-500);
}

function sanitizeWithdrawals(raw: unknown): ProfitShareWithdrawal[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (w): w is ProfitShareWithdrawal =>
        Boolean(w && typeof w === 'object' && typeof (w as ProfitShareWithdrawal).id === 'string')
    )
    .map((w): ProfitShareWithdrawal => ({
      id: String(w.id).trim(),
      date: String(w.date || '').trim(),
      recipient: w.recipient === 'Komisaris' ? 'Komisaris' : 'Direksi',
      recipientName: String(w.recipientName || '').trim(),
      amount: Math.max(0, Math.round(Number(w.amount || 0))),
      method: String(w.method || 'Transfer Bank BCA').trim(),
      ...(w.referenceNo ? { referenceNo: String(w.referenceNo).trim() } : {}),
      ...(w.notes ? { notes: String(w.notes).trim() } : {}),
      createdBy: String(w.createdBy || '').trim(),
      createdAt:
        typeof w.createdAt === 'number' && Number.isFinite(w.createdAt) ? Math.round(w.createdAt) : 0,
    }))
    .filter((w) => w.id.length > 0 && w.amount > 0);
}

export function loadProfitShareWithdrawalsMirror(): DurableProfitShareWithdrawalsMirror | null {
  try {
    const raw = window.localStorage.getItem(DURABLE_PROFIT_SHARE_WD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DurableProfitShareWithdrawalsMirror>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.withdrawals)) {
      return null;
    }
    return {
      withdrawals: sanitizeWithdrawals(parsed.withdrawals),
      deletedIds: normalizeIds(parsed.deletedIds),
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) && parsed.updatedAt > 0
          ? Math.round(parsed.updatedAt)
          : 0,
    };
  } catch {
    return null;
  }
}

export function saveProfitShareWithdrawalsMirror(
  withdrawals: ProfitShareWithdrawal[],
  deletedIds: string[] = [],
  updatedAt = Date.now()
): DurableProfitShareWithdrawalsMirror {
  const clean: DurableProfitShareWithdrawalsMirror = {
    withdrawals: sanitizeWithdrawals(withdrawals),
    deletedIds: normalizeIds(deletedIds),
    updatedAt: Math.max(0, Math.round(updatedAt)),
  };
  try {
    window.localStorage.setItem(DURABLE_PROFIT_SHARE_WD_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return clean;
}
