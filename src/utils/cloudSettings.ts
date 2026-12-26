import { doc, getDoc } from 'firebase/firestore';
import {
  CLOUD_SERVICE_BLOCKED_MESSAGE,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isBootstrappedAdminUser,
  isCloudServiceBlocked,
  isCloudServiceDeniedError,
  isFirestoreOfflineError,
  isTransientCloudError,
  markCloudServiceBlocked,
  retryOnceWhenOnline,
  upsertDocFast,
  withCloudTimeout,
} from '../firebase';
import { CompanySettings } from '../types';
import {
  compressImageForCloud,
  getMimeTypeFromDataUrl,
  normalizeDataUrlMimeAndPayload,
} from './imageTransparency';

export type AssetField = 'logo' | 'stampImage' | 'signatureImage' | 'materaiImage';

export const ASSET_FIELDS: readonly AssetField[] = [
  'logo',
  'stampImage',
  'signatureImage',
  'materaiImage',
] as const;

const SETTINGS_COLLECTION = 'company_settings';
const SETTINGS_DOC_ID = 'main';
const ASSETS_COLLECTION = 'company_assets';
const ADMINS_COLLECTION = 'admins';
const DURABLE_MIRROR_KEY = 'csc_settings_durable_v1';

// Blueprint-synchronized limits (must match firebase-blueprint.json & firestore.rules verbatim)
const MAX_LEN = {
  companyName: 160,
  tagline: 240,
  address: 500,
  phone: 80,
  email: 160,
  npwp: 80,
  bankAccount: 240,
  city: 120,
  authorizedSigner: 160,
  authorizedTitle: 160,
  invoicePrefix: 40,
  receiptPrefix: 40,
  menuLabel: 80,
  assetDataUrl: 650000,
} as const;

export { isFirestoreOfflineError };

export interface DurableSettingsSnapshot {
  settings: CompanySettings;
  updatedAt: number;
}

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const s = String(value ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampRequiredStr(value: unknown, maxLen: number, fallback: string): string {
  const s = clampStr(value, maxLen, fallback);
  return s.length > 0 ? s : fallback.slice(0, maxLen);
}

function normalizePrefix(val: unknown, fallback: string): string {
  const cleaned = String(val ?? fallback)
    .toUpperCase()
    .replace(/[^A-Z0-9\-/]/g, '')
    .replace(/^\/+|\/+$/g, '')
    .trim();
  return (cleaned || fallback).slice(0, MAX_LEN.invoicePrefix);
}

export function saveSettingsDurableMirror(settings: CompanySettings, updatedAt = Date.now()): void {
  try {
    const payload: DurableSettingsSnapshot = {
      settings: {
        ...settings,
        menus: { ...settings.menus },
      },
      updatedAt,
    };
    window.localStorage.setItem(DURABLE_MIRROR_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully — cloud sync remains authoritative.
  }
}

export function loadSettingsDurableMirror(): DurableSettingsSnapshot | null {
  try {
    const raw = window.localStorage.getItem(DURABLE_MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DurableSettingsSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.settings || typeof parsed.updatedAt !== 'number') {
      return null;
    }
    return {
      settings: parsed.settings,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

export async function checkCurrentUserIsCloudAdmin(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  if (isBootstrappedAdminUser(user)) return true;

  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function buildSettingsCloudPayload(settings: CompanySettings, clientUpdatedAt: number) {
  const monthlyTargetRaw = Number(settings.monthlyTarget);
  const monthlyTarget =
    Number.isFinite(monthlyTargetRaw) && monthlyTargetRaw >= 1
      ? Math.min(1_000_000_000_000_000, Math.round(monthlyTargetRaw))
      : 150_000_000;
  const taxRaw = Number(settings.taxRateDefault);
  const taxRateDefault =
    Number.isFinite(taxRaw) ? Math.max(0, Math.min(100, taxRaw)) : 11;

  return {
    companyName: clampRequiredStr(settings.companyName, MAX_LEN.companyName, 'PT. CAKRAWALA SUPPLAY CHAIN'),
    tagline: clampStr(settings.tagline, MAX_LEN.tagline, ''),
    address: clampStr(settings.address, MAX_LEN.address, ''),
    phone: clampStr(settings.phone, MAX_LEN.phone, ''),
    email: clampStr(settings.email, MAX_LEN.email, ''),
    npwp: clampStr(settings.npwp, MAX_LEN.npwp, ''),
    bankAccount: clampStr(settings.bankAccount, MAX_LEN.bankAccount, ''),
    city: clampStr(settings.city, MAX_LEN.city, 'Jakarta'),
    authorizedSigner: clampStr(settings.authorizedSigner, MAX_LEN.authorizedSigner, 'Keuangan / Otorisasi'),
    authorizedTitle: clampStr(settings.authorizedTitle, MAX_LEN.authorizedTitle, 'Direktur Utama'),
    invoicePrefix: normalizePrefix(settings.invoicePrefix, 'INV'),
    receiptPrefix: normalizePrefix(settings.receiptPrefix, 'KWT'),
    monthlyTarget,
    taxRateDefault,
    menuDashboard: clampRequiredStr(settings.menus?.dashboard, MAX_LEN.menuLabel, 'Dashboard'),
    menuOrders: clampRequiredStr(settings.menus?.orders, MAX_LEN.menuLabel, 'Pesanan & Invoice'),
    menuFinance: clampRequiredStr(settings.menus?.finance, MAX_LEN.menuLabel, 'Buku Besar & Laba'),
    menuProfitShare: clampRequiredStr(settings.menus?.profitShare, MAX_LEN.menuLabel, 'Pembagian Hasil'),
    menuEmployees: clampRequiredStr(settings.menus?.employees, MAX_LEN.menuLabel, 'Data Karyawan'),
    menuAudit: clampRequiredStr(settings.menus?.audit, MAX_LEN.menuLabel, 'Riwayat Data'),
    menuSettings: clampRequiredStr(settings.menus?.settings, MAX_LEN.menuLabel, 'Pengaturan'),
    clientUpdatedAt: Math.max(0, Math.round(clientUpdatedAt)),
  };
}

export type CloudSettingsLoadStatus = 'ok' | 'empty' | 'offline' | 'blocked';

export interface CloudSettingsLoadResult {
  status: CloudSettingsLoadStatus;
  snapshot: DurableSettingsSnapshot | null;
}

export async function loadSettingsFromCloudWithStatus(): Promise<CloudSettingsLoadResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) return { status: 'offline', snapshot: null };
  if (isCloudServiceBlocked()) {
    return { status: 'blocked', snapshot: loadSettingsDurableMirror() };
  }

  const settingsPath = `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`;
  let mainData: Record<string, unknown> | null = null;
  try {
    const mainSnap = await withCloudTimeout(
      retryOnceWhenOnline(() => getDoc(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID))),
      'membaca pengaturan utama'
    );
    if (mainSnap.exists()) {
      mainData = mainSnap.data() as Record<string, unknown>;
    }
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return { status: 'blocked', snapshot: loadSettingsDurableMirror() };
    }
    if (isTransientCloudError(error)) {
      console.warn('Firestore sedang offline sementara — menggunakan pengaturan tersimpan lokal.');
      return { status: 'offline', snapshot: loadSettingsDurableMirror() };
    }
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }

  const assets: Partial<Record<AssetField, string>> = {};
  let maxUpdatedAt = typeof mainData?.clientUpdatedAt === 'number' ? mainData.clientUpdatedAt : 0;

  let anyAssetFound = false;
  for (const field of ASSET_FIELDS) {
    const assetPath = `${ASSETS_COLLECTION}/${field}`;
    try {
      const snap = await withCloudTimeout(
        retryOnceWhenOnline(() => getDoc(doc(db, ASSETS_COLLECTION, field))),
        `membaca ${field}`
      );
      if (snap.exists()) {
        anyAssetFound = true;
        const d = snap.data() as Record<string, unknown>;
        assets[field] = typeof d.dataUrl === 'string' ? d.dataUrl : '';
        if (typeof d.clientUpdatedAt === 'number' && d.clientUpdatedAt > maxUpdatedAt) {
          maxUpdatedAt = d.clientUpdatedAt;
        }
      }
    } catch (error) {
      if (isCloudServiceDeniedError(error)) {
        markCloudServiceBlocked(error);
        return { status: 'blocked', snapshot: loadSettingsDurableMirror() };
      }
      if (isTransientCloudError(error)) {
        console.warn(`Firestore sedang offline sementara saat memuat ${field} — menggunakan salinan lokal.`);
        return { status: 'offline', snapshot: loadSettingsDurableMirror() };
      }
      handleFirestoreError(error, OperationType.GET, assetPath);
    }
  }

  if (!mainData && !anyAssetFound) {
    return { status: 'empty', snapshot: null };
  }

  const settings: CompanySettings = {
    companyName: String(mainData?.companyName || 'PT. CAKRAWALA SUPPLAY CHAIN'),
    tagline: String(mainData?.tagline ?? ''),
    address: String(mainData?.address ?? ''),
    phone: String(mainData?.phone ?? ''),
    email: String(mainData?.email ?? ''),
    npwp: String(mainData?.npwp ?? ''),
    bankAccount: String(mainData?.bankAccount ?? ''),
    city: String(mainData?.city ?? 'Jakarta'),
    authorizedSigner: String(mainData?.authorizedSigner ?? 'Keuangan / Otorisasi'),
    authorizedTitle: String(mainData?.authorizedTitle ?? 'Direktur Utama'),
    invoicePrefix: String(mainData?.invoicePrefix ?? 'INV'),
    receiptPrefix: String(mainData?.receiptPrefix ?? 'KWT'),
    logo: assets.logo ?? '',
    stampImage: assets.stampImage ?? '',
    signatureImage: assets.signatureImage ?? '',
    materaiImage: assets.materaiImage ?? '',
    monthlyTarget: Number(mainData?.monthlyTarget ?? 150_000_000),
    taxRateDefault: Number(mainData?.taxRateDefault ?? 11),
    menus: {
      dashboard: String(mainData?.menuDashboard || 'Dashboard'),
      orders: String(mainData?.menuOrders || 'Pesanan & Invoice'),
      finance: String(mainData?.menuFinance || 'Buku Besar & Laba'),
      profitShare: String(mainData?.menuProfitShare || 'Pembagian Hasil'),
      employees: String(mainData?.menuEmployees || 'Data Karyawan'),
      audit: String(mainData?.menuAudit || 'Riwayat Data'),
      settings: String(mainData?.menuSettings || 'Pengaturan'),
    },
  };

  return {
    status: 'ok',
    snapshot: {
      settings,
      updatedAt: maxUpdatedAt || Date.now(),
    },
  };
}

export async function loadSettingsFromCloud(): Promise<DurableSettingsSnapshot | null> {
  const result = await loadSettingsFromCloudWithStatus();
  return result.snapshot;
}

export async function saveSingleAssetToCloud(
  assetKey: AssetField,
  rawDataUrl: string,
  clientUpdatedAt = Date.now()
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) return rawDataUrl;
  if (isCloudServiceBlocked()) {
    throw new Error(CLOUD_SERVICE_BLOCKED_MESSAGE);
  }

  let dataUrl = '';
  if (rawDataUrl) {
    const normalized = normalizeDataUrlMimeAndPayload(rawDataUrl);
    if (normalized && normalized.length <= 580_000) {
      // Already compressed & validated — avoid redundant canvas re-compression
      dataUrl = normalized;
    } else {
      const keepAlpha = assetKey === 'stampImage' || assetKey === 'signatureImage';
      const compressed = await compressImageForCloud(rawDataUrl, {
        keepAlpha,
        removeWhiteBg: false,
        maxDimension: 720,
        maxChars: 580_000,
      });
      dataUrl = normalizeDataUrlMimeAndPayload(compressed);
    }
    if (dataUrl.length > MAX_LEN.assetDataUrl) {
      throw new Error('Ukuran gambar masih melebihi batas penyimpanan cloud (650 KB). Gunakan file yang lebih kecil.');
    }
  }

  const mimeType = dataUrl ? getMimeTypeFromDataUrl(dataUrl) : '';
  if (dataUrl && !mimeType) {
    throw new Error('Format gambar harus PNG, JPG/JPEG, atau WebP.');
  }

  const assetPath = `${ASSETS_COLLECTION}/${assetKey}`;
  const assetRef = doc(db, ASSETS_COLLECTION, assetKey);
  const safeUpdatedAt = Math.max(0, Math.round(clientUpdatedAt));

  try {
    await withCloudTimeout(
      retryOnceWhenOnline(() =>
        upsertDocFast(
          assetRef,
          uid,
          { assetKey },
          { dataUrl, mimeType, clientUpdatedAt: safeUpdatedAt }
        )
      ),
      `menyimpan ${assetKey}`
    );
    return dataUrl;
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      throw new Error(CLOUD_SERVICE_BLOCKED_MESSAGE);
    }
    if (isTransientCloudError(error)) {
      console.warn(`Sinkronisasi cloud tertunda (${assetKey}) — data tetap tersimpan lokal.`);
      throw new Error(`Koneksi Cloud Firestore sedang offline/timeout saat menyimpan ${assetKey}.`);
    }
    handleFirestoreError(error, OperationType.WRITE, assetPath);
  }
}

export async function saveSettingsToCloud(
  settings: CompanySettings,
  clientUpdatedAt = Date.now(),
  assetsToSync: boolean | AssetField[] = true
): Promise<CompanySettings> {
  const uid = auth.currentUser?.uid;
  if (!uid) return settings;
  if (isCloudServiceBlocked()) {
    throw new Error(CLOUD_SERVICE_BLOCKED_MESSAGE);
  }

  const safeUpdatedAt = Math.max(0, Math.round(clientUpdatedAt));
  const mainPath = `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`;
  const mainRef = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
  const payload = buildSettingsCloudPayload(settings, safeUpdatedAt);

  const assetKeys: AssetField[] = Array.isArray(assetsToSync)
    ? assetsToSync
    : assetsToSync
    ? [...ASSET_FIELDS]
    : [];

  const updatedSettings: CompanySettings = {
    ...settings,
    menus: { ...settings.menus },
  };

  // Run main settings write AND changed asset writes in parallel for maximum speed
  const mainWrite = (async () => {
    try {
      await withCloudTimeout(
        retryOnceWhenOnline(() => upsertDocFast(mainRef, uid, {}, payload)),
        'menyimpan pengaturan utama'
      );
    } catch (error) {
      if (isCloudServiceDeniedError(error)) {
        markCloudServiceBlocked(error);
        throw new Error(CLOUD_SERVICE_BLOCKED_MESSAGE);
      }
      if (isTransientCloudError(error)) {
        console.warn('Sinkronisasi pengaturan utama ke cloud tertunda — data tetap tersimpan lokal.');
        throw new Error('Koneksi Cloud Firestore sedang offline/timeout saat menyimpan pengaturan utama.');
      }
      handleFirestoreError(error, OperationType.WRITE, mainPath);
    }
  })();

  const assetWrites = assetKeys.map(async (field) => {
    const savedUrl = await saveSingleAssetToCloud(field, settings[field] || '', safeUpdatedAt);
    updatedSettings[field] = savedUrl;
  });

  await Promise.all([mainWrite, ...assetWrites]);

  return updatedSettings;
}
