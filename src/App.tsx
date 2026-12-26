import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  LayoutDashboard,
  FileText,
  Receipt as ReceiptIcon,
  BarChart3,
  Users,
  History,
  Settings,
  LogOut,
  Search,
  Plus,
  Menu,
  X,
  Building2,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Globe,
  PieChart as PieChartIcon,
  RefreshCw,
  Check,
} from 'lucide-react';
import {
  AuditLog,
  BootstrapData,
  CompanySettings,
  DEFAULT_PROFIT_SHARE,
  Employee,
  Expense,
  Order,
  OrderStatus,
  ProfitShareConfig,
  ProfitShareWithdrawal,
  PublicInfo,
  Receipt,
  TabKey,
  UserRole,
} from './types';
import { MONTH_FULL, getSafeLogoSrc, matchesPeriod } from './utils/format';
import { generateInvoicePDF, generateReceiptPDF } from './utils/pdfDocuments';
import LoginView from './components/LoginView';
import OrdersView, { PaymentModal } from './components/OrdersView';
import {
  InvoiceBuilderModal,
  InvoiceFormPayload,
  InvoicePreviewModal,
} from './components/InvoiceModals';
import {
  ReceiptBuilderModal,
  ReceiptFormPayload,
  ReceiptPreviewModal,
} from './components/ReceiptModals';
import QuickTransactionModal from './components/QuickTransactionModal';
import FinanceView, { NewExpenseModal } from './components/FinanceView';
import type { WithdrawalFormPayload } from './components/ProfitShareView';
import EmployeesView, { EmployeeModal } from './components/EmployeesView';
import type { CloudSyncState } from './components/SettingsView';

const DashboardView = lazy(() => import('./components/DashboardView'));
const ProfitShareView = lazy(() => import('./components/ProfitShareView'));
const AuditView = lazy(() => import('./components/AuditView'));
const SettingsView = lazy(() => import('./components/SettingsView'));
import {
  MOTION_EASE,
  MOTION_SPRING,
  SectionWelcomeOverlay,
  useGlobalIconClickMotion,
} from './components/MotionPrimitives';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  CLOUD_SERVICE_BLOCKED_MESSAGE,
  isAuthorizedCloudExecutive,
  isCloudServiceBlocked,
  isCloudServiceDeniedError,
  resetCloudServiceBlock,
  signInCloudWithGoogle,
  signOutCloud,
  subscribeCloudAuth,
} from './firebase';
import {
  ASSET_FIELDS,
  AssetField,
  checkCurrentUserIsCloudAdmin,
  loadSettingsDurableMirror,
  loadSettingsFromCloudWithStatus,
  saveSettingsDurableMirror,
  saveSettingsToCloud,
  saveSingleAssetToCloud,
} from './utils/cloudSettings';
import { compressImageForCloud } from './utils/imageTransparency';
import {
  ReconciledRecordsResult,
  RecordsRegistry,
  deleteExpenseInCloud,
  deleteOrderInCloud,
  deleteReceiptInCloud,
  loadRecordsDurableMirror,
  loadRecordsFromCloud,
  mirrorDeleteExpense,
  mirrorDeleteOrder,
  mirrorDeleteReceipt,
  mirrorReplaceFromRestore,
  mirrorUpsertExpense,
  mirrorUpsertOrder,
  mirrorUpsertReceipt,
  reconcileRecords,
  saveRegistryInCloud,
  seedRecordsToCloud,
  upsertExpenseInCloud,
  upsertOrderInCloud,
  upsertReceiptInCloud,
} from './utils/cloudRecords';
import {
  loadEmployeesDurableMirror,
  mirrorDeleteEmployee,
  mirrorUpsertEmployee,
  saveEmployeesDurableMirror,
} from './utils/employeesMirror';
import {
  loadProfitShareDurableMirror,
  loadProfitShareWithdrawalsMirror,
  saveProfitShareDurableMirror,
  saveProfitShareWithdrawalsMirror,
} from './utils/profitShareMirror';
import {
  appendAuditLogInCloud,
  deleteEmployeeInCloud,
  deleteWithdrawalInCloud,
  saveProfitShareInCloud,
  subscribeWorkspaceCloud,
  upsertEmployeeInCloud,
  upsertWithdrawalInCloud,
} from './utils/cloudWorkspace';
import { WORLD_LANGUAGES, getLanguageOption, getSavedLanguage, saveLanguage } from './utils/languages';
import { useLiveWebsiteTranslation } from './utils/liveTranslator';

const AUTH_TOKEN_STORAGE_KEY = 'csc_auth_token_v1';

function readStoredAuthToken(): string {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writeStoredAuthToken(nextToken: string): void {
  try {
    if (nextToken) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, nextToken);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota/privacy failures
  }
}

function settingsDiffer(a: CompanySettings, b: CompanySettings): boolean {
  return (
    a.companyName !== b.companyName ||
    a.tagline !== b.tagline ||
    a.address !== b.address ||
    a.phone !== b.phone ||
    a.email !== b.email ||
    a.npwp !== b.npwp ||
    a.bankAccount !== b.bankAccount ||
    (a.city || '') !== (b.city || '') ||
    (a.authorizedSigner || '') !== (b.authorizedSigner || '') ||
    (a.authorizedTitle || '') !== (b.authorizedTitle || '') ||
    (a.invoicePrefix || 'INV') !== (b.invoicePrefix || 'INV') ||
    (a.receiptPrefix || 'KWT') !== (b.receiptPrefix || 'KWT') ||
    a.logo !== b.logo ||
    (a.stampImage || '') !== (b.stampImage || '') ||
    (a.signatureImage || '') !== (b.signatureImage || '') ||
    (a.materaiImage || '') !== (b.materaiImage || '') ||
    a.monthlyTarget !== b.monthlyTarget ||
    a.taxRateDefault !== b.taxRateDefault ||
    a.menus.dashboard !== b.menus.dashboard ||
    a.menus.orders !== b.menus.orders ||
    a.menus.finance !== b.menus.finance ||
    (a.menus.profitShare || 'Pembagian Hasil') !== (b.menus.profitShare || 'Pembagian Hasil') ||
    a.menus.employees !== b.menus.employees ||
    a.menus.audit !== b.menus.audit ||
    a.menus.settings !== b.menus.settings
  );
}

interface ToastMessage {
  type: 'success' | 'error';
  text: string;
}

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export default function App() {
  useGlobalIconClickMotion();
  const [publicInfo, setPublicInfo] = useState<PublicInfo | null>(null);
  const [publicInfoError, setPublicInfoError] = useState<string>('');
  const [token, setToken] = useState<string>('');
  const [data, setData] = useState<BootstrapData | null>(null);
  const [bootLoading, setBootLoading] = useState<boolean>(true);

  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState('');

  // Global Month & Year selector connected to all views & exports
  const [month, setMonth] = useState<string>('12');
  const [year, setYear] = useState<string>('2026');

  // Modals
  const [showInvoiceBuilder, setShowInvoiceBuilder] = useState(false);
  const [showReceiptBuilder, setShowReceiptBuilder] = useState(false);
  const [showQuickTx, setShowQuickTx] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Order | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<Receipt | null>(null);
  const [showNewExpense, setShowNewExpense] = useState(false);
  const [employeeModal, setEmployeeModal] = useState<{ open: boolean; employee?: Employee }>({ open: false });
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [welcomeVisible, setWelcomeVisible] = useState(false);
  const [welcomeTrigger, setWelcomeTrigger] = useState(0);
  const welcomeTimerRef = useRef<number | null>(null);

  // Firebase Cloud Firestore permanent persistence state
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>('disconnected');
  const [cloudError, setCloudError] = useState<string>('');
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<string>('');
  const [settingsSyncVersion, setSettingsSyncVersion] = useState<number>(0);
  const [syncingFromServer, setSyncingFromServer] = useState<boolean>(false);
  const [lastServerSyncAt, setLastServerSyncAt] = useState<string>('');
  const tokenRef = useRef<string>('');
  const dataRef = useRef<BootstrapData | null>(null);
  const cloudAuthorizedRef = useRef<boolean>(false);
  const syncInFlightRef = useRef<Promise<CompanySettings | null> | null>(null);
  const syncSnapshotInFlightRef = useRef<Promise<void> | null>(null);

  // Global world-language live translation state
  const [language, setLanguage] = useState<string>(() => getSavedLanguage());
  const [langMenuOpen, setLangMenuOpen] = useState<boolean>(false);
  const [langQuery, setLangQuery] = useState<string>('');
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const { isTranslating } = useLiveWebsiteTranslation(language);
  const activeLanguageOption = useMemo(() => getLanguageOption(language), [language]);
  const filteredLanguages = useMemo(() => {
    const q = langQuery.trim().toLowerCase();
    if (!q) return WORLD_LANGUAGES;
    return WORLD_LANGUAGES.filter((opt) =>
      `${opt.code} ${opt.name} ${opt.nativeName}`.toLowerCase().includes(q)
    );
  }, [langQuery]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
        setLangQuery('');
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
        setLangQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [langMenuOpen]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const dismissWelcome = useCallback(() => {
    if (welcomeTimerRef.current !== null) {
      window.clearTimeout(welcomeTimerRef.current);
      welcomeTimerRef.current = null;
    }
    setWelcomeVisible(false);
  }, []);

  const triggerWelcome = useCallback((tab: TabKey) => {
    const user = dataRef.current?.user;
    const userIsServer = Boolean(user && (user.isServerAccount || user.role === 'Akun Server'));
    const userIsExecutive = Boolean(
      user && (userIsServer || user.role === 'Komisaris' || user.role === 'Direktur Utama')
    );
    const targetTab: TabKey =
      tab === 'settings' && !userIsServer
        ? 'dashboard'
        : (tab === 'profit-share' || tab === 'audit') && !userIsExecutive
        ? 'dashboard'
        : tab;
    setActiveTab(targetTab);
    setWelcomeTrigger((n) => n + 1);
    setWelcomeVisible(true);
    if (welcomeTimerRef.current !== null) {
      window.clearTimeout(welcomeTimerRef.current);
    }
    welcomeTimerRef.current = window.setTimeout(() => {
      setWelcomeVisible(false);
      welcomeTimerRef.current = null;
    }, 920);
  }, []);

  useEffect(() => {
    return () => {
      if (welcomeTimerRef.current !== null) {
        window.clearTimeout(welcomeTimerRef.current);
      }
    };
  }, []);

  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  }, []);

  const handleChangeLanguage = useCallback(
    (code: string) => {
      setLanguage(code);
      saveLanguage(code);
      const opt = getLanguageOption(code);
      notify(
        code === 'id'
          ? 'Bahasa dikembalikan ke Bahasa Indonesia.'
          : `Bahasa website diubah ke ${opt.nativeName} (${opt.name}).`
      );
    },
    [notify]
  );

  const formatCloudErrorMessage = useCallback((err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (isCloudServiceDeniedError(err) || raw.includes('permission-denied-on-the-service')) {
      return CLOUD_SERVICE_BLOCKED_MESSAGE;
    }
    if (raw.includes('Quota exceeded')) {
      return 'Kuota harian Cloud Firestore sedang penuh. Perubahan tetap aman di browser & server lokal.';
    }
    if (raw.includes('permission') || raw.includes('PERMISSION_DENIED') || raw.includes('Missing or insufficient')) {
      return `Izin Cloud ditolak. Pastikan menggunakan akun admin ${BOOTSTRAPPED_ADMIN_EMAIL}.`;
    }
    if (raw.includes('popup-closed-by-user')) {
      return 'Jendela masuk Google ditutup sebelum selesai.';
    }
    if (raw.includes('popup-blocked')) {
      return 'Browser memblokir jendela login Google. Izinkan pop-up lalu coba lagi.';
    }
    return raw && !raw.startsWith('{')
      ? raw
      : 'Gagal terhubung ke Cloud Firestore. Perubahan tetap disimpan di browser & server lokal.';
  }, []);

  const loadPublicInfo = useCallback(async () => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 6_000);
    try {
      setPublicInfoError('');
      const res = await fetch('/api/public-info', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Respons server bukan JSON.');
      }
      const json = (await res.json()) as PublicInfo;
      const forceFreshFromLink = (() => {
        try {
          const qs = new URLSearchParams(window.location.search);
          return qs.get('sync') === '1' || qs.has('v');
        } catch {
          return false;
        }
      })();
      const serverTs = Number(json.settingsUpdatedAt || 0);
      const mirror = loadSettingsDurableMirror();
      if (!forceFreshFromLink && mirror?.settings && mirror.updatedAt > serverTs + 1000) {
        setPublicInfo({
          ...json,
          companyName: mirror.settings.companyName || json.companyName,
          tagline: mirror.settings.tagline ?? json.tagline,
          logo: mirror.settings.logo !== undefined ? mirror.settings.logo : json.logo,
          settingsUpdatedAt: mirror.updatedAt,
        });
      } else {
        setPublicInfo(json);
      }
    } catch {
      const mirror = loadSettingsDurableMirror();
      if (mirror?.settings) {
        setPublicInfo({
          companyName: mirror.settings.companyName || 'PT. CAKRAWALA SUPPLY CHAIN',
          tagline: mirror.settings.tagline || 'Sistem Manajemen Perusahaan Terpadu',
          logo: mirror.settings.logo || '',
          needsSetup: false,
          defaultServerEmail: mirror.settings.email || '',
          settingsUpdatedAt: mirror.updatedAt,
        });
        notify('Koneksi server sedang lambat. Silakan coba muat ulang jika login gagal.', 'error');
      } else {
        setPublicInfoError('Tidak dapat terhubung ke server perusahaan. Pastikan server aktif lalu coba lagi.');
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, [notify]);

  const reconcileAndHydrateBoot = useCallback(
    (boot: BootstrapData, activeToken?: string) => {
      const bootIsServerUser = Boolean(
        boot.user && (boot.user.isServerAccount || boot.user.role === 'Akun Server')
      );
      const serverSettingsTs = Number(boot.settingsUpdatedAt || 0);
      const settingsMirror = loadSettingsDurableMirror();
      const useMirrorSettings = Boolean(
        bootIsServerUser && settingsMirror?.settings && settingsMirror.updatedAt > serverSettingsTs + 1000
      );
      const effectiveSettings = useMirrorSettings ? settingsMirror!.settings : boot.settings;
      const effectiveSettingsTs = useMirrorSettings ? settingsMirror!.updatedAt : serverSettingsTs;
      if (!useMirrorSettings) {
        saveSettingsDurableMirror(boot.settings, serverSettingsTs);
      }

      const serverEmpTs = Number(boot.employeesUpdatedAt || 0);
      const empMirror = loadEmployeesDurableMirror();
      const useMirrorEmps = Boolean(
        bootIsServerUser && empMirror?.employees?.length && empMirror.updatedAt > serverEmpTs + 1000
      );
      const effectiveEmployees = useMirrorEmps
        ? empMirror!.employees.filter((e) => !empMirror!.deletedEmployeeIds.includes(e.id) || e.isServerAccount)
        : boot.employees;
      const effectiveDeletedEmpIds = useMirrorEmps
        ? empMirror!.deletedEmployeeIds
        : (boot.deletedEmployeeIds || []);
      const effectiveEmpTs = useMirrorEmps ? empMirror!.updatedAt : serverEmpTs;
      if (!useMirrorEmps) {
        saveEmployeesDurableMirror(boot.employees, boot.deletedEmployeeIds || [], serverEmpTs);
      }
      const effectiveUser =
        effectiveEmployees.find((e) => e.id === boot.user.id) || boot.user;

      const isServerUser = Boolean(
        effectiveUser.isServerAccount || effectiveUser.role === 'Akun Server'
      );
      const isPrivilegedUser =
        isServerUser ||
        effectiveUser.role === 'Komisaris' ||
        effectiveUser.role === 'Direktur Utama' ||
        effectiveUser.role === 'Admin';

      // If container reverted db.json to an older snapshot, silently re-hydrate server
      if (activeToken && useMirrorSettings && isServerUser) {
        void fetch('/api/settings', {
          method: 'PUT',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify(effectiveSettings),
        })
          .then(async (res) => {
            if (!res.ok) return;
            const saved = (await res.json()) as CompanySettings;
            const headerTs = Number(res.headers.get('X-Settings-Updated-At') || 0) || Date.now();
            saveSettingsDurableMirror(saved, headerTs);
            setData((prev) =>
              prev ? { ...prev, settings: saved, settingsUpdatedAt: headerTs } : prev
            );
          })
          .catch(() => {});
      }

      if (activeToken && useMirrorEmps && isPrivilegedUser) {
        void fetch('/api/sync-employees', {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify({
            employees: effectiveEmployees,
            deletedEmployeeIds: effectiveDeletedEmpIds,
            updatedAt: effectiveEmpTs,
          }),
        })
          .then(async (res) => {
            if (!res.ok) return;
            const json = (await res.json()) as {
              applied?: boolean;
              employees?: Employee[];
              deletedEmployeeIds?: string[];
              employeesUpdatedAt?: number;
            };
            if (Array.isArray(json.employees) && json.employees.length > 0) {
              const nextTs = Number(json.employeesUpdatedAt || effectiveEmpTs);
              saveEmployeesDurableMirror(
                json.employees,
                json.deletedEmployeeIds || [],
                nextTs
              );
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      employees: json.employees!,
                      deletedEmployeeIds: json.deletedEmployeeIds || [],
                      employeesUpdatedAt: nextTs,
                      user: json.employees!.find((e) => e.id === prev.user.id) || prev.user,
                    }
                  : prev
              );
            }
          })
          .catch(() => {});
      }

      const isExecutiveUser =
        isServerUser ||
        effectiveUser.role === 'Komisaris' ||
        effectiveUser.role === 'Direktur Utama';
      const serverPSTs = Number(boot.profitShareUpdatedAt || 0);
      const serverPSConfig: ProfitShareConfig = boot.profitShare
        ? { ...boot.profitShare }
        : { ...DEFAULT_PROFIT_SHARE };
      let effectiveProfitShare: ProfitShareConfig | undefined = isExecutiveUser
        ? serverPSConfig
        : undefined;
      let effectivePSTs = serverPSTs;
      if (isExecutiveUser) {
        const psMirror = loadProfitShareDurableMirror();
        const useMirrorPS = Boolean(
          isServerUser && psMirror && psMirror.updatedAt > serverPSTs + 1000
        );
        if (useMirrorPS && psMirror) {
          effectiveProfitShare = psMirror.config;
          effectivePSTs = psMirror.updatedAt;
          if (activeToken) {
            void fetch('/api/sync-profit-share', {
              method: 'POST',
              cache: 'no-store',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${activeToken}`,
              },
              body: JSON.stringify({
                config: psMirror.config,
                updatedAt: psMirror.updatedAt,
              }),
            })
              .then(async (res) => {
                if (!res.ok) return;
                const json = (await res.json()) as {
                  profitShare?: ProfitShareConfig;
                  profitShareUpdatedAt?: number;
                };
                if (json.profitShare) {
                  const nextTs = Number(json.profitShareUpdatedAt || psMirror.updatedAt);
                  saveProfitShareDurableMirror(json.profitShare, nextTs);
                  setData((prev) =>
                    prev
                      ? {
                          ...prev,
                          profitShare: json.profitShare,
                          profitShareUpdatedAt: nextTs,
                        }
                      : prev
                  );
                }
              })
              .catch(() => {});
          }
        } else if (boot.profitShare) {
          saveProfitShareDurableMirror(serverPSConfig, serverPSTs);
        }
      }

      const serverWdTs = Number(boot.profitShareWithdrawalsUpdatedAt || 0);
      const serverWdList = Array.isArray(boot.profitShareWithdrawals)
        ? boot.profitShareWithdrawals
        : [];
      const serverWdDeleted = Array.isArray(boot.deletedProfitShareWithdrawalIds)
        ? boot.deletedProfitShareWithdrawalIds
        : [];
      let effectiveWithdrawals: ProfitShareWithdrawal[] = isExecutiveUser ? serverWdList : [];
      let effectiveWdDeleted: string[] = isExecutiveUser ? serverWdDeleted : [];
      let effectiveWdTs = serverWdTs;
      if (isExecutiveUser) {
        const wdMirror = loadProfitShareWithdrawalsMirror();
        const useMirrorWd = Boolean(
          isServerUser && wdMirror && wdMirror.updatedAt > serverWdTs + 1000
        );
        if (useMirrorWd && wdMirror) {
          effectiveWithdrawals = wdMirror.withdrawals;
          effectiveWdDeleted = wdMirror.deletedIds;
          effectiveWdTs = wdMirror.updatedAt;
          if (activeToken) {
            void fetch('/api/sync-profit-share-withdrawals', {
              method: 'POST',
              cache: 'no-store',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${activeToken}`,
              },
              body: JSON.stringify({
                withdrawals: wdMirror.withdrawals,
                deletedIds: wdMirror.deletedIds,
                updatedAt: wdMirror.updatedAt,
              }),
            })
              .then(async (res) => {
                if (!res.ok) return;
                const json = (await res.json()) as {
                  withdrawals?: ProfitShareWithdrawal[];
                  deletedProfitShareWithdrawalIds?: string[];
                  profitShareWithdrawalsUpdatedAt?: number;
                };
                if (Array.isArray(json.withdrawals)) {
                  const nextTs = Number(json.profitShareWithdrawalsUpdatedAt || wdMirror.updatedAt);
                  saveProfitShareWithdrawalsMirror(
                    json.withdrawals,
                    json.deletedProfitShareWithdrawalIds || [],
                    nextTs
                  );
                  setData((prev) =>
                    prev
                      ? {
                          ...prev,
                          profitShareWithdrawals: json.withdrawals,
                          deletedProfitShareWithdrawalIds: json.deletedProfitShareWithdrawalIds || [],
                          profitShareWithdrawalsUpdatedAt: nextTs,
                        }
                      : prev
                  );
                }
              })
              .catch(() => {});
          }
        } else {
          saveProfitShareWithdrawalsMirror(serverWdList, serverWdDeleted, serverWdTs);
        }
      }

      return {
        user: effectiveUser,
        settings: effectiveSettings,
        settingsUpdatedAt: effectiveSettingsTs,
        employees: effectiveEmployees,
        deletedEmployeeIds: effectiveDeletedEmpIds,
        employeesUpdatedAt: effectiveEmpTs,
        profitShare: effectiveProfitShare,
        profitShareUpdatedAt: effectivePSTs,
        profitShareWithdrawals: effectiveWithdrawals,
        profitShareWithdrawalsUpdatedAt: effectiveWdTs,
        deletedProfitShareWithdrawalIds: effectiveWdDeleted,
      };
    },
    []
  );

  const apiFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}, overrideToken?: string): Promise<T> => {
      const authToken = overrideToken ?? tokenRef.current;
      const shouldTimeout = !options.signal;
      const controller = shouldTimeout ? new AbortController() : null;
      const timeoutId = controller ? window.setTimeout(() => controller.abort(), 15_000) : null;
      let res: Response;
      try {
        res = await fetch(url, {
          cache: 'no-store',
          ...options,
          signal: options.signal ?? controller?.signal,
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            ...(options.headers || {}),
          },
        });
      } finally {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
      }
      if (res.status === 401 && !url.includes('/api/login') && !url.includes('/api/setup')) {
        // Only clear session if the failing token is still the active token (prevents stale race logouts)
        if (authToken && authToken === tokenRef.current && url.includes('/api/bootstrap')) {
          writeStoredAuthToken('');
          tokenRef.current = '';
          setToken('');
          setData(null);
        }
        throw new Error('Sesi berakhir. Silakan masuk kembali.');
      }
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Permintaan gagal diproses.');
      }
      return json as T;
    },
    []
  );

  // Restore saved session silently in parallel with public info so startup is instant
  useEffect(() => {
    let active = true;
    const init = async () => {
      const savedToken = readStoredAuthToken();
      const publicInfoPromise = loadPublicInfo();

      if (!savedToken) {
        await publicInfoPromise;
        if (active) setBootLoading(false);
        return;
      }

      tokenRef.current = savedToken;
      const bootController = new AbortController();
      const bootTimeoutId = window.setTimeout(() => bootController.abort(), 10_000);
      const bootstrapPromise = fetch('/api/bootstrap', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${savedToken}` },
        signal: bootController.signal,
      })
        .catch(() => null)
        .finally(() => window.clearTimeout(bootTimeoutId));

      const [, res] = await Promise.all([publicInfoPromise, bootstrapPromise]);
      if (!active) return;

      if (res) {
        try {
          if (res.ok) {
            const boot = (await res.json()) as BootstrapData;
            if (!active) return;
            setToken(savedToken);
            const reconciledSE = reconcileAndHydrateBoot(boot, savedToken);
            const effectiveSettings = reconciledSE.settings;
            const nextOrders = boot.orders;
            const nextReceipts = boot.receipts || [];
            const nextExpenses = boot.expenses;
            const nextUsedInvoices = boot.usedInvoiceNumbers || [];
            const nextUsedReceipts = boot.usedReceiptNumbers || [];
            mirrorReplaceFromRestore(
              nextOrders,
              nextReceipts,
              nextExpenses,
              nextUsedInvoices,
              nextUsedReceipts,
              Number(boot.recordsUpdatedAt || Date.now()),
              {
                deletedOrderIds: boot.deletedOrderIds || [],
                deletedReceiptIds: boot.deletedReceiptIds || [],
                deletedExpenseIds: boot.deletedExpenseIds || [],
              }
            );
            setData({
              ...boot,
              user: reconciledSE.user,
              settings: effectiveSettings,
              settingsUpdatedAt: reconciledSE.settingsUpdatedAt,
              employees: reconciledSE.employees,
              employeesUpdatedAt: reconciledSE.employeesUpdatedAt,
              deletedEmployeeIds: reconciledSE.deletedEmployeeIds,
              profitShare: reconciledSE.profitShare,
              profitShareUpdatedAt: reconciledSE.profitShareUpdatedAt,
              profitShareWithdrawals: reconciledSE.profitShareWithdrawals,
              profitShareWithdrawalsUpdatedAt: reconciledSE.profitShareWithdrawalsUpdatedAt,
              deletedProfitShareWithdrawalIds: reconciledSE.deletedProfitShareWithdrawalIds,
              orders: nextOrders,
              receipts: nextReceipts,
              expenses: nextExpenses,
              usedInvoiceNumbers: nextUsedInvoices,
              usedReceiptNumbers: nextUsedReceipts,
            });
            setLastServerSyncAt(
              new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
            );
            document.title = `${effectiveSettings.companyName} · ${effectiveSettings.tagline}`;
            setPublicInfo((prev) =>
              prev
                ? {
                    ...prev,
                    companyName: effectiveSettings.companyName,
                    tagline: effectiveSettings.tagline,
                    logo: effectiveSettings.logo,
                    needsSetup: false,
                  }
                : prev
            );
            try {
              const url = new URL(window.location.href);
              if (url.searchParams.has('sync') || url.searchParams.has('v')) {
                url.searchParams.delete('sync');
                url.searchParams.delete('v');
                window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
              }
            } catch {
              // Ignore history API restrictions
            }
          } else if (res.status === 401) {
            writeStoredAuthToken('');
            tokenRef.current = '';
          }
        } catch {
          // Transient network error on boot — keep saved token for retry instead of kicking user out
        }
      }
      if (active) setBootLoading(false);
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadPublicInfo]);

  const applySavedSettings = useCallback(
    (saved: CompanySettings, bumpSyncVersion = false, updatedAt?: number) => {
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: saved,
              settingsUpdatedAt: updatedAt !== undefined ? updatedAt : prev.settingsUpdatedAt,
            }
          : prev
      );
      document.title = `${saved.companyName} · ${saved.tagline}`;
      setPublicInfo((prev) =>
        prev
          ? {
              ...prev,
              companyName: saved.companyName,
              tagline: saved.tagline,
              logo: saved.logo,
              needsSetup: false,
              ...(updatedAt !== undefined ? { settingsUpdatedAt: updatedAt } : {}),
            }
          : prev
      );
      if (bumpSyncVersion) {
        setSettingsSyncVersion((v) => v + 1);
      }
    },
    []
  );

  const formatNowTime = () =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  const toRegistry = (mirror: RecordsRegistry): RecordsRegistry => ({
    deletedOrderIds: mirror.deletedOrderIds,
    deletedReceiptIds: mirror.deletedReceiptIds,
    deletedExpenseIds: mirror.deletedExpenseIds,
    usedInvoiceNumbers: mirror.usedInvoiceNumbers,
    usedReceiptNumbers: mirror.usedReceiptNumbers,
    usedWorkIds: mirror.usedWorkIds,
  });

  const pushReconciledToServer = useCallback(
    async (reconciled: ReconciledRecordsResult, overrideToken?: string) => {
      const activeToken = overrideToken ?? tokenRef.current;
      if (!activeToken) return;
      try {
        await apiFetch(
          '/api/sync-records',
          {
            method: 'POST',
            body: JSON.stringify({
              orders: reconciled.orders,
              receipts: reconciled.receipts,
              expenses: reconciled.expenses,
              deletedOrderIds: reconciled.deletedOrderIds,
              deletedReceiptIds: reconciled.deletedReceiptIds,
              deletedExpenseIds: reconciled.deletedExpenseIds,
              usedInvoiceNumbers: reconciled.usedInvoiceNumbers,
              usedReceiptNumbers: reconciled.usedReceiptNumbers,
            }),
          },
          activeToken
        );
      } catch {
        // Ignore transient sync-records failure — UI & durable mirror remain authoritative
      }
    },
    [apiFetch]
  );

  const syncWithCloud = useCallback(
    async (
      seedCandidate?: CompanySettings,
      overrideToken?: string,
      showToast = false
    ): Promise<CompanySettings | null> => {
      if (syncInFlightRef.current) {
        return syncInFlightRef.current;
      }

      const task = (async (): Promise<CompanySettings | null> => {
        if (showToast) {
          await resetCloudServiceBlock();
        } else if (isCloudServiceBlocked()) {
          setCloudSyncState('error');
          setCloudError(CLOUD_SERVICE_BLOCKED_MESSAGE);
          return null;
        }

        const isAdmin = await checkCurrentUserIsCloudAdmin();
        cloudAuthorizedRef.current = isAdmin;
        if (!isAdmin) {
          setCloudSyncState('unauthorized');
          setCloudError(
            `Akun Google yang masuk tidak memiliki izin admin. Gunakan ${BOOTSTRAPPED_ADMIN_EMAIL}.`
          );
          return null;
        }

        setCloudSyncState('syncing');
        setCloudError('');
        try {
          let resolvedSettings: CompanySettings | null = null;
          let cloudDegradedReason = '';
          const activeToken = overrideToken ?? tokenRef.current;
          const settingsResult = await loadSettingsFromCloudWithStatus();
          if (settingsResult.status === 'blocked') {
            cloudDegradedReason = CLOUD_SERVICE_BLOCKED_MESSAGE;
          } else if (settingsResult.status === 'offline') {
            cloudDegradedReason = 'Koneksi Cloud Firestore sedang offline/timeout. Data tetap aman tersimpan di server & browser.';
          } else if (settingsResult.status === 'ok' && settingsResult.snapshot?.settings) {
            const cloudSnap = settingsResult.snapshot;
            const currentUser = dataRef.current?.user;
            const isServerSession = Boolean(
              currentUser && (currentUser.isServerAccount || currentUser.role === 'Akun Server')
            );
            const serverTs = Number(dataRef.current?.settingsUpdatedAt || 0);
            const currentServer = seedCandidate ?? dataRef.current?.settings;

            // Only adopt Cloud settings when Cloud is genuinely newer than server
            // so stale Cloud data never overwrites changes saved by the Server Account.
            if (cloudSnap.updatedAt > serverTs + 1000) {
              if (activeToken && isServerSession && (!currentServer || settingsDiffer(currentServer, cloudSnap.settings))) {
                try {
                  const pushed = await apiFetch<CompanySettings>(
                    '/api/settings',
                    { method: 'PUT', body: JSON.stringify(cloudSnap.settings) },
                    activeToken
                  );
                  saveSettingsDurableMirror(pushed, cloudSnap.updatedAt);
                  applySavedSettings(pushed, true, cloudSnap.updatedAt);
                  resolvedSettings = pushed;
                } catch {
                  // Server rejected — keep server settings intact
                  resolvedSettings = currentServer || null;
                }
              } else {
                // Non-server accounts never overwrite server settings automatically
                resolvedSettings = currentServer || cloudSnap.settings;
              }
            } else if (currentServer) {
              // Server is newer or equal — push server settings up to Cloud only from Server Account
              resolvedSettings = currentServer;
              if (isServerSession && serverTs > cloudSnap.updatedAt + 1000) {
                const savedCloud = await saveSettingsToCloud(currentServer, serverTs, true);
                saveSettingsDurableMirror(savedCloud, serverTs);
              } else {
                saveSettingsDurableMirror(currentServer, serverTs || Date.now());
              }
            }
          } else if (settingsResult.status === 'empty') {
            // Firestore genuinely empty: push current authoritative server settings up only from Server Account
            const currentUser = dataRef.current?.user;
            const isServerSession = Boolean(
              currentUser && (currentUser.isServerAccount || currentUser.role === 'Akun Server')
            );
            const source = seedCandidate || dataRef.current?.settings;
            const serverTs = Number(dataRef.current?.settingsUpdatedAt || Date.now());
            if (source && isServerSession) {
              const savedCloud = await saveSettingsToCloud(source, serverTs, true);
              saveSettingsDurableMirror(savedCloud, serverTs);
              resolvedSettings = savedCloud;
            }
          }

          // Reconcile invoices, receipts, expenses & permanent deletion tombstones with Cloud Firestore
          const currentData = dataRef.current;
          if (currentData) {
            const cloudRecords = isCloudServiceBlocked() ? null : await loadRecordsFromCloud();
            const recordsMirror = loadRecordsDurableMirror();
            const reconciled = reconcileRecords(
              currentData.orders,
              currentData.receipts || [],
              currentData.expenses,
              currentData.usedInvoiceNumbers || [],
              currentData.usedReceiptNumbers || [],
              cloudRecords,
              recordsMirror,
              {
                deletedOrderIds: currentData.deletedOrderIds || [],
                deletedReceiptIds: currentData.deletedReceiptIds || [],
                deletedExpenseIds: currentData.deletedExpenseIds || [],
              }
            );

            setData((prev) =>
              prev
                ? {
                    ...prev,
                    orders: reconciled.orders,
                    receipts: reconciled.receipts,
                    expenses: reconciled.expenses,
                    usedInvoiceNumbers: reconciled.usedInvoiceNumbers,
                    usedReceiptNumbers: reconciled.usedReceiptNumbers,
                  }
                : prev
            );

            if (reconciled.differsFromBase) {
              await pushReconciledToServer(reconciled, activeToken);
            }

            if (cloudRecords === null) {
              if (!cloudDegradedReason) {
                cloudDegradedReason = isCloudServiceBlocked()
                  ? CLOUD_SERVICE_BLOCKED_MESSAGE
                  : 'Koneksi Cloud Firestore sedang offline/timeout. Data tetap aman tersimpan di server & browser.';
              }
            } else {
              const ts = Date.now();
              if (!cloudRecords.hasAnyCloudData) {
                await seedRecordsToCloud(
                  reconciled.orders,
                  reconciled.receipts,
                  reconciled.expenses,
                  reconciled,
                  ts
                );
              } else {
                // Ensure any locally-created records or tombstones made offline are pushed to Firestore
                const cloudOrderIds = new Set(cloudRecords.orders.map((o) => o.id));
                const cloudReceiptIds = new Set(cloudRecords.receipts.map((r) => r.id));
                const cloudExpenseIds = new Set(cloudRecords.expenses.map((e) => e.id));
                const deletedOrderSet = new Set(reconciled.deletedOrderIds);
                const deletedReceiptSet = new Set(reconciled.deletedReceiptIds);
                const deletedExpenseSet = new Set(reconciled.deletedExpenseIds);

                for (const [id, order] of Object.entries(recordsMirror.upsertedOrders)) {
                  if (deletedOrderSet.has(id) || isCloudServiceBlocked()) continue;
                  const localTs = recordsMirror.orderUpdatedAt[id] ?? 0;
                  const cloudTs = cloudRecords.orderUpdatedAt[id] ?? -1;
                  if (!cloudOrderIds.has(id) || localTs > cloudTs) {
                    await upsertOrderInCloud(order, localTs || ts);
                  }
                }
                for (const [id, receipt] of Object.entries(recordsMirror.upsertedReceipts)) {
                  if (deletedReceiptSet.has(id) || isCloudServiceBlocked()) continue;
                  const localTs = recordsMirror.receiptUpdatedAt[id] ?? 0;
                  const cloudTs = cloudRecords.receiptUpdatedAt[id] ?? -1;
                  if (!cloudReceiptIds.has(id) || localTs > cloudTs) {
                    await upsertReceiptInCloud(receipt, localTs || ts);
                  }
                }
                for (const [id, expense] of Object.entries(recordsMirror.upsertedExpenses)) {
                  if (deletedExpenseSet.has(id) || isCloudServiceBlocked()) continue;
                  const localTs = recordsMirror.expenseUpdatedAt[id] ?? 0;
                  const cloudTs = cloudRecords.expenseUpdatedAt[id] ?? -1;
                  if (!cloudExpenseIds.has(id) || localTs > cloudTs) {
                    await upsertExpenseInCloud(expense, localTs || ts);
                  }
                }
                for (const id of recordsMirror.deletedOrderIds) {
                  if (cloudOrderIds.has(id) && !isCloudServiceBlocked()) await deleteOrderInCloud(id);
                }
                for (const id of recordsMirror.deletedReceiptIds) {
                  if (cloudReceiptIds.has(id) && !isCloudServiceBlocked()) await deleteReceiptInCloud(id);
                }
                for (const id of recordsMirror.deletedExpenseIds) {
                  if (cloudExpenseIds.has(id) && !isCloudServiceBlocked()) await deleteExpenseInCloud(id);
                }
                const cloudReg = cloudRecords.registry;
                const regNeedsPush =
                  !cloudReg ||
                  reconciled.deletedOrderIds.length !== cloudReg.deletedOrderIds.length ||
                  reconciled.deletedReceiptIds.length !== cloudReg.deletedReceiptIds.length ||
                  reconciled.deletedExpenseIds.length !== cloudReg.deletedExpenseIds.length ||
                  reconciled.usedInvoiceNumbers.length !== cloudReg.usedInvoiceNumbers.length ||
                  reconciled.usedReceiptNumbers.length !== cloudReg.usedReceiptNumbers.length ||
                  reconciled.usedWorkIds.length !== cloudReg.usedWorkIds.length;
                if (regNeedsPush && !isCloudServiceBlocked()) {
                  await saveRegistryInCloud(reconciled, ts);
                }
              }
            }
          }

          if (cloudDegradedReason || isCloudServiceBlocked()) {
            const msg = cloudDegradedReason || CLOUD_SERVICE_BLOCKED_MESSAGE;
            setCloudSyncState('error');
            setCloudError(msg);
            if (showToast) notify(msg, 'error');
            return resolvedSettings;
          }

          setCloudSyncState('synced');
          setCloudLastSyncedAt(formatNowTime());
          if (showToast) {
            notify('Pengaturan, invoice, kwitansi, dan data penghapusan berhasil disinkronkan dengan Cloud.');
          }
          return resolvedSettings;
        } catch (err) {
          const msg = formatCloudErrorMessage(err);
          setCloudSyncState('error');
          setCloudError(msg);
          if (showToast) notify(msg, 'error');
          return null;
        }
      })();

      syncInFlightRef.current = task;
      try {
        return await task;
      } finally {
        syncInFlightRef.current = null;
      }
    },
    [apiFetch, applySavedSettings, formatCloudErrorMessage, notify, pushReconciledToServer]
  );

  // Persistent Firebase Auth listener — stays active across company portal logout/login & restarts
  // and subscribes to real-time updates across ALL menus/collections for authorized executives.
  useEffect(() => {
    let unsubWorkspace: (() => void) | null = null;
    const stopWorkspace = () => {
      if (unsubWorkspace) {
        unsubWorkspace();
        unsubWorkspace = null;
      }
    };
    const unsubscribe = subscribeCloudAuth((user) => {
      stopWorkspace();
      if (!user) {
        cloudAuthorizedRef.current = false;
        setCloudUserEmail(null);
        setCloudSyncState('disconnected');
        setCloudError('');
        return;
      }
      setCloudUserEmail(user.email || null);
      const isExec = isAuthorizedCloudExecutive(user);
      if (isExec) {
        cloudAuthorizedRef.current = true;
      }
      void syncWithCloud(dataRef.current?.settings, tokenRef.current, false);
      if (isExec && !isCloudServiceBlocked()) {
        unsubWorkspace = subscribeWorkspaceCloud({
          isExecutive: true,
          onSettingsMain: (patch, updatedAt) => {
            setData((prev) => {
              if (!prev || updatedAt <= Number(prev.settingsUpdatedAt || 0)) return prev;
              const nextSettings: CompanySettings = {
                ...prev.settings,
                ...patch,
                menus: { ...prev.settings.menus, ...(patch.menus || {}) },
              };
              saveSettingsDurableMirror(nextSettings, updatedAt);
              return { ...prev, settings: nextSettings, settingsUpdatedAt: updatedAt };
            });
          },
          onAsset: (field, dataUrl, updatedAt) => {
            setData((prev) => {
              if (!prev || !dataUrl || prev.settings[field] === dataUrl) return prev;
              const nextSettings: CompanySettings = { ...prev.settings, [field]: dataUrl };
              const nextTs = Math.max(Number(prev.settingsUpdatedAt || 0), updatedAt);
              saveSettingsDurableMirror(nextSettings, nextTs);
              return { ...prev, settings: nextSettings, settingsUpdatedAt: nextTs };
            });
          },
          onOrders: (orders) => {
            setData((prev) => {
              if (!prev) return prev;
              const tombSet = new Set(prev.deletedOrderIds || []);
              const filtered = orders.filter((o) => !tombSet.has(o.id));
              return { ...prev, orders: filtered };
            });
          },
          onReceipts: (receipts) => {
            setData((prev) => {
              if (!prev) return prev;
              const tombSet = new Set(prev.deletedReceiptIds || []);
              const filtered = receipts.filter((r) => !tombSet.has(r.id));
              return { ...prev, receipts: filtered };
            });
          },
          onExpenses: (expenses) => {
            setData((prev) => {
              if (!prev) return prev;
              const tombSet = new Set(prev.deletedExpenseIds || []);
              const filtered = expenses.filter((e) => !tombSet.has(e.id));
              return { ...prev, expenses: filtered };
            });
          },
          onRegistry: (reg) => {
            setData((prev) => {
              if (!prev) return prev;
              const dO = new Set([...(prev.deletedOrderIds || []), ...reg.deletedOrderIds]);
              const dR = new Set([...(prev.deletedReceiptIds || []), ...reg.deletedReceiptIds]);
              const dE = new Set([...(prev.deletedExpenseIds || []), ...reg.deletedExpenseIds]);
              return {
                ...prev,
                orders: prev.orders.filter((o) => !dO.has(o.id)),
                receipts: (prev.receipts || []).filter((r) => !dR.has(r.id)),
                expenses: prev.expenses.filter((e) => !dE.has(e.id)),
                deletedOrderIds: Array.from(dO),
                deletedReceiptIds: Array.from(dR),
                deletedExpenseIds: Array.from(dE),
                usedInvoiceNumbers: Array.from(
                  new Set([...(prev.usedInvoiceNumbers || []), ...reg.usedInvoiceNumbers])
                ),
                usedReceiptNumbers: Array.from(
                  new Set([...(prev.usedReceiptNumbers || []), ...reg.usedReceiptNumbers])
                ),
              };
            });
          },
          onEmployees: (employees) => {
            setData((prev) => {
              if (!prev) return prev;
              const tombSet = new Set(prev.deletedEmployeeIds || []);
              const filtered = employees.filter((e) => !tombSet.has(e.id));
              return filtered.length > 0 ? { ...prev, employees: filtered } : prev;
            });
          },
          onProfitShare: (cfg, updatedAt) => {
            setData((prev) => {
              if (!prev || updatedAt <= Number(prev.profitShareUpdatedAt || 0)) return prev;
              saveProfitShareDurableMirror(cfg, updatedAt);
              return { ...prev, profitShare: cfg, profitShareUpdatedAt: updatedAt };
            });
          },
          onWithdrawals: (withdrawals) => {
            setData((prev) => {
              if (!prev) return prev;
              const tombSet = new Set(prev.deletedProfitShareWithdrawalIds || []);
              const filtered = withdrawals.filter((w) => !tombSet.has(w.id));
              return { ...prev, profitShareWithdrawals: filtered };
            });
          },
          onAuditLogs: (logs) => {
            setData((prev) => (prev && logs.length > 0 ? { ...prev, auditLogs: logs } : prev));
          },
        });
      }
    });
    return () => {
      stopWorkspace();
      unsubscribe();
    };
  }, [syncWithCloud]);

  const loadBootstrap = useCallback(
    async (overrideToken?: string): Promise<BootstrapData> => {
      const activeToken = overrideToken ?? tokenRef.current;
      const boot = await apiFetch<BootstrapData>('/api/bootstrap', {}, activeToken);
      const reconciledSE = reconcileAndHydrateBoot(boot, activeToken);
      const nextOrders = boot.orders;
      const nextReceipts = boot.receipts || [];
      const nextExpenses = boot.expenses;
      const nextUsedInvoices = boot.usedInvoiceNumbers || [];
      const nextUsedReceipts = boot.usedReceiptNumbers || [];
      mirrorReplaceFromRestore(
        nextOrders,
        nextReceipts,
        nextExpenses,
        nextUsedInvoices,
        nextUsedReceipts,
        Number(boot.recordsUpdatedAt || Date.now()),
        {
          deletedOrderIds: boot.deletedOrderIds || [],
          deletedReceiptIds: boot.deletedReceiptIds || [],
          deletedExpenseIds: boot.deletedExpenseIds || [],
        }
      );
      const hydrated: BootstrapData = {
        ...boot,
        user: reconciledSE.user,
        settings: reconciledSE.settings,
        settingsUpdatedAt: reconciledSE.settingsUpdatedAt,
        employees: reconciledSE.employees,
        employeesUpdatedAt: reconciledSE.employeesUpdatedAt,
        deletedEmployeeIds: reconciledSE.deletedEmployeeIds,
        profitShare: reconciledSE.profitShare,
        profitShareUpdatedAt: reconciledSE.profitShareUpdatedAt,
        profitShareWithdrawals: reconciledSE.profitShareWithdrawals,
        profitShareWithdrawalsUpdatedAt: reconciledSE.profitShareWithdrawalsUpdatedAt,
        deletedProfitShareWithdrawalIds: reconciledSE.deletedProfitShareWithdrawalIds,
        orders: nextOrders,
        receipts: nextReceipts,
        expenses: nextExpenses,
        usedInvoiceNumbers: nextUsedInvoices,
        usedReceiptNumbers: nextUsedReceipts,
      };
      setData(hydrated);
      setLastServerSyncAt(formatNowTime());
      document.title = `${reconciledSE.settings.companyName} · ${reconciledSE.settings.tagline}`;
      setPublicInfo((prev) =>
        prev
          ? {
              ...prev,
              companyName: reconciledSE.settings.companyName,
              tagline: reconciledSE.settings.tagline,
              logo: reconciledSE.settings.logo,
              needsSetup: false,
              settingsUpdatedAt: reconciledSE.settingsUpdatedAt,
            }
          : prev
      );
      return hydrated;
    },
    [apiFetch, reconcileAndHydrateBoot]
  );

  const handleAuthenticated = async (newToken: string) => {
    const openedFromSyncLink = (() => {
      try {
        const qs = new URLSearchParams(window.location.search);
        return qs.get('sync') === '1' || qs.has('v');
      } catch {
        return false;
      }
    })();
    writeStoredAuthToken(newToken);
    tokenRef.current = newToken;
    setToken(newToken);
    const boot = await loadBootstrap(newToken);
    const isServerLogin = Boolean(
      boot.user.isServerAccount || boot.user.role === 'Akun Server'
    );

    if (isServerLogin && cloudAuthorizedRef.current) {
      await syncWithCloud(boot.settings, newToken, false);
    }

    applySavedSettings(boot.settings, true, Number(boot.settingsUpdatedAt || 0));

    if (openedFromSyncLink) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('sync');
        url.searchParams.delete('v');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
      } catch {
        // Ignore history API restrictions
      }
    }

    triggerWelcome('dashboard');
    notify(
      openedFromSyncLink
        ? 'Berhasil masuk & seluruh data otomatis tersinkron ke versi terbaru.'
        : 'Berhasil masuk ke sistem perusahaan.'
    );
  };

  const handleLogout = () => {
    const authToken = tokenRef.current;
    if (authToken) {
      void fetch('/api/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    dismissWelcome();
    writeStoredAuthToken('');
    tokenRef.current = '';
    setToken('');
    setData(null);
    setSearch('');
    setActiveTab('dashboard');
    // Intentionally keep Firebase Cloud session, durable mirror, and chosen language intact on logout
    loadPublicInfo();
  };

  const isServer = Boolean(
    data?.user && (data.user.isServerAccount || data.user.role === 'Akun Server')
  );
  const isDirector = Boolean(
    data?.user &&
      (data.user.role === 'Direktur Utama' || data.user.role === 'Komisaris')
  );
  const isManager = Boolean(
    data?.user && (isServer || isDirector || data.user.role === 'Admin')
  );
  const isExecutive = isDirector || isServer;

  const refreshAuditLogs = useCallback(async () => {
    const authToken = tokenRef.current;
    const user = dataRef.current?.user;
    const userIsExecutive = Boolean(
      user && (user.isServerAccount || user.role === 'Akun Server' || user.role === 'Komisaris' || user.role === 'Direktur Utama')
    );
    if (!authToken || !userIsExecutive) return;
    try {
      const res = await fetch('/api/audit-logs', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { auditLogs?: AuditLog[] };
      if (Array.isArray(json.auditLogs)) {
        setData((prev) => (prev ? { ...prev, auditLogs: json.auditLogs! } : prev));
      }
    } catch {
      // Silent retry on next poll
    }
  }, []);

  const logAuditEvent = useCallback(
    (action: string, detail: string) => {
      const authToken = tokenRef.current;
      if (!authToken) return;
      if (cloudAuthorizedRef.current && dataRef.current?.user) {
        const ts = Date.now();
        void appendAuditLogInCloud(
          {
            id: `LOG-${ts}`,
            timestamp: new Date(ts).toISOString(),
            user: dataRef.current.user.name,
            role: dataRef.current.user.role,
            action,
            detail,
            category: 'Aktivitas',
          },
          ts
        ).catch(() => {});
      }
      void fetch('/api/audit-events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ action, detail }),
      })
        .then(() => refreshAuditLogs())
        .catch(() => {});
    },
    [refreshAuditLogs]
  );

  const syncFromServer = useCallback(
    async (showToast = false): Promise<number> => {
      const authToken = tokenRef.current;
      if (!authToken) return 0;
      const computeDataVer = (d?: BootstrapData | null) =>
        d
          ? Math.max(
              Number(d.settingsUpdatedAt || 0),
              Number(d.employeesUpdatedAt || 0),
              Number(d.recordsUpdatedAt || 0),
              Number(d.profitShareUpdatedAt || 0),
              Number(d.profitShareWithdrawalsUpdatedAt || 0)
            )
          : 0;
      if (syncSnapshotInFlightRef.current) {
        if (showToast) {
          await syncSnapshotInFlightRef.current;
        }
        return computeDataVer(dataRef.current);
      }

      let resolvedVersion = computeDataVer(dataRef.current);
      const task = (async () => {
        if (showToast) setSyncingFromServer(true);
        try {
          const prev = dataRef.current;
          let url = '/api/sync-snapshot';
          if (prev) {
            const params = new URLSearchParams({
              sTs: String(Number(prev.settingsUpdatedAt || 0)),
              sSig: String(prev.settingsSig || ''),
              eTs: String(Number(prev.employeesUpdatedAt || 0)),
              eSig: String(prev.employeesSig || ''),
              emLen: String(prev.employees.length),
              rTs: String(Number(prev.recordsUpdatedAt || 0)),
              rSig: String(prev.recordsSig || ''),
              oLen: String(prev.orders.length),
              rcLen: String((prev.receipts || []).length),
              exLen: String(prev.expenses.length),
              doLen: String((prev.deletedOrderIds || []).length),
              drLen: String((prev.deletedReceiptIds || []).length),
              deLen: String((prev.deletedExpenseIds || []).length),
              pTs: String(Number(prev.profitShareUpdatedAt || 0)),
              pSig: String(prev.profitShareSig || ''),
              wTs: String(Number(prev.profitShareWithdrawalsUpdatedAt || 0)),
              wLen: String((prev.profitShareWithdrawals || []).length),
              lLen: String((prev.auditLogs || []).length),
              lId: String(prev.auditLogs?.[0]?.id || ''),
            });
            url = `/api/sync-snapshot?${params.toString()}`;
          }
          const res = await fetch(url, {
            cache: 'no-store',
            headers: { Authorization: `Bearer ${authToken}` },
          });
          if (res.status === 401) {
            if (authToken === tokenRef.current) {
              writeStoredAuthToken('');
              tokenRef.current = '';
              setToken('');
              setData(null);
              notify('Sesi Anda berakhir atau akun dinonaktifkan. Silakan masuk kembali.', 'error');
            }
            return;
          }
          if (!res.ok) {
            if (showToast) notify('Gagal menyinkronkan data dari server.', 'error');
            return;
          }
          const raw = (await res.json()) as BootstrapData | { unchanged?: boolean };
          if (!tokenRef.current || tokenRef.current !== authToken) return;
          if ('unchanged' in raw && raw.unchanged) {
            resolvedVersion = computeDataVer(prev);
            setLastServerSyncAt(formatNowTime());
            if (showToast) {
              const isSrv = Boolean(
                prev?.user?.isServerAccount || prev?.user?.role === 'Akun Server'
              );
              if (isSrv && cloudAuthorizedRef.current && prev?.settings) {
                await syncWithCloud(prev.settings, authToken, true);
              } else {
                notify('Semua data sudah paling baru dan tersinkron.');
              }
            }
            return;
          }
          const snap = raw as BootstrapData;
          resolvedVersion = computeDataVer(snap);
          const nextIsExec = Boolean(
            snap.user &&
              (snap.user.isServerAccount ||
                snap.user.role === 'Akun Server' ||
                snap.user.role === 'Komisaris' ||
                snap.user.role === 'Direktur Utama')
          );

          const settingsChanged =
            !prev ||
            Number(snap.settingsUpdatedAt || 0) !== Number(prev.settingsUpdatedAt || 0) ||
            String(snap.settingsSig || '') !== String(prev.settingsSig || '') ||
            snap.settings.companyName !== prev.settings.companyName ||
            snap.settings.tagline !== prev.settings.tagline ||
            snap.settings.logo !== prev.settings.logo;
          const employeesChanged =
            !prev ||
            Number(snap.employeesUpdatedAt || 0) !== Number(prev.employeesUpdatedAt || 0) ||
            String(snap.employeesSig || '') !== String(prev.employeesSig || '') ||
            snap.employees.length !== prev.employees.length;
          const recordsChanged =
            !prev ||
            Number(snap.recordsUpdatedAt || 0) !== Number(prev.recordsUpdatedAt || 0) ||
            String(snap.recordsSig || '') !== String(prev.recordsSig || '') ||
            snap.orders.length !== prev.orders.length ||
            (snap.receipts || []).length !== (prev.receipts || []).length ||
            snap.expenses.length !== prev.expenses.length ||
            (snap.deletedOrderIds || []).length !== (prev.deletedOrderIds || []).length ||
            (snap.deletedReceiptIds || []).length !== (prev.deletedReceiptIds || []).length ||
            (snap.deletedExpenseIds || []).length !== (prev.deletedExpenseIds || []).length;
          const psChanged =
            nextIsExec &&
            (!prev ||
              Number(snap.profitShareUpdatedAt || 0) !== Number(prev.profitShareUpdatedAt || 0) ||
              String(snap.profitShareSig || '') !== String(prev.profitShareSig || '') ||
              Number(snap.profitShareWithdrawalsUpdatedAt || 0) !==
                Number(prev.profitShareWithdrawalsUpdatedAt || 0) ||
              (snap.profitShareWithdrawals || []).length !==
                (prev.profitShareWithdrawals || []).length);
          const logsChanged =
            nextIsExec &&
            (!prev ||
              (snap.auditLogs || []).length !== (prev.auditLogs || []).length ||
              snap.auditLogs?.[0]?.id !== prev.auditLogs?.[0]?.id);

          if (settingsChanged || employeesChanged || recordsChanged || psChanged || logsChanged) {
            saveSettingsDurableMirror(snap.settings, Number(snap.settingsUpdatedAt || 0));
            saveEmployeesDurableMirror(
              snap.employees,
              snap.deletedEmployeeIds || [],
              Number(snap.employeesUpdatedAt || 0)
            );
            mirrorReplaceFromRestore(
              snap.orders,
              snap.receipts || [],
              snap.expenses,
              snap.usedInvoiceNumbers || [],
              snap.usedReceiptNumbers || [],
              Number(snap.recordsUpdatedAt || Date.now()),
              {
                deletedOrderIds: snap.deletedOrderIds || [],
                deletedReceiptIds: snap.deletedReceiptIds || [],
                deletedExpenseIds: snap.deletedExpenseIds || [],
              }
            );
            if (nextIsExec && snap.profitShare) {
              saveProfitShareDurableMirror(
                snap.profitShare,
                Number(snap.profitShareUpdatedAt || 0)
              );
            }
            if (nextIsExec && Array.isArray(snap.profitShareWithdrawals)) {
              saveProfitShareWithdrawalsMirror(
                snap.profitShareWithdrawals,
                snap.deletedProfitShareWithdrawalIds || [],
                Number(snap.profitShareWithdrawalsUpdatedAt || 0)
              );
            }
            setData(snap);
            if (settingsChanged) {
              document.title = `${snap.settings.companyName} · ${snap.settings.tagline}`;
              setPublicInfo((curr) =>
                curr
                  ? {
                      ...curr,
                      companyName: snap.settings.companyName,
                      tagline: snap.settings.tagline,
                      logo: snap.settings.logo,
                      needsSetup: false,
                      settingsUpdatedAt: Number(snap.settingsUpdatedAt || 0),
                      dataVersion: resolvedVersion,
                    }
                  : curr
              );
            }
          }

          setLastServerSyncAt(formatNowTime());

          if (showToast) {
            const isSrv = Boolean(
              snap.user?.isServerAccount || snap.user?.role === 'Akun Server'
            );
            if (isSrv && cloudAuthorizedRef.current) {
              await syncWithCloud(snap.settings, authToken, true);
            } else {
              notify('Semua data berhasil disinkronkan dengan server.');
            }
          }
        } catch {
          if (showToast) {
            notify('Koneksi ke server sedang terganggu. Coba lagi sebentar.', 'error');
          }
        } finally {
          if (showToast) setSyncingFromServer(false);
        }
      })();

      syncSnapshotInFlightRef.current = task;
      try {
        await task;
      } finally {
        syncSnapshotInFlightRef.current = null;
      }
      return resolvedVersion;
    },
    [notify, syncWithCloud]
  );

  // Real-time SSE live push stream + 15s lightweight fallback poll + tab focus refresh
  // so Server, Komisaris, Direksi, Admin & Staff always stay instantaneously in sync.
  const hasActiveUser = Boolean(token && data?.user?.id);
  useEffect(() => {
    if (!hasActiveUser) return;
    let disposed = false;
    let activeAbort: AbortController | null = null;
    let reconnectTimer: number | null = null;
    let retryDelayMs = 1500;

    const connectLiveStream = async () => {
      if (disposed) return;
      const authToken = tokenRef.current;
      if (!authToken) return;
      const controller = new AbortController();
      activeAbort = controller;
      try {
        const res = await fetch('/api/events', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });
        if (res.status === 401 || !res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        retryDelayMs = 1500;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!disposed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((line) => line.startsWith('data:'));
            if (!dataLine) continue;
            try {
              const evt = JSON.parse(dataLine.slice(5).trim()) as { type?: string };
              if (evt?.type === 'sync') {
                void syncFromServer(false);
              }
            } catch {
              // Ignore malformed heartbeat/comment lines
            }
          }
        }
      } catch {
        // Reconnect with gentle backoff unless unmounted
      }
      if (!disposed) {
        reconnectTimer = window.setTimeout(() => {
          void connectLiveStream();
        }, retryDelayMs);
        retryDelayMs = Math.min(15_000, retryDelayMs * 1.5);
      }
    };

    void connectLiveStream();

    const poll = () => {
      if (document.visibilityState === 'visible') {
        void syncFromServer(false);
      }
    };
    const intervalId = window.setInterval(poll, 1_500);
    window.addEventListener('focus', poll);
    window.addEventListener('online', poll);
    document.addEventListener('visibilitychange', poll);
    return () => {
      disposed = true;
      activeAbort?.abort();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', poll);
      window.removeEventListener('online', poll);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [hasActiveUser, syncFromServer]);

  useEffect(() => {
    if (!data) return;
    if (activeTab === 'settings' && !isServer) {
      setActiveTab('dashboard');
    } else if ((activeTab === 'profit-share' || activeTab === 'audit') && !isExecutive) {
      setActiveTab('dashboard');
    }
  }, [data, activeTab, isExecutive, isServer]);

  const availableYears = useMemo(() => {
    const set = new Set<string>(['2024', '2025', '2026', '2027']);
    data?.orders.forEach((o) => {
      const y = (o.date || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    data?.receipts?.forEach((r) => {
      const y = (r.date || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    data?.expenses.forEach((e) => {
      const y = (e.date || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data]);

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.orders.filter((o) => {
      if (!matchesPeriod(o.date, month, year)) return false;
      if (!q) return true;
      return `${o.invoiceNumber} ${o.receiptNumber} ${o.customerName} ${o.status} ${o.paymentMethod}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, month, year, search]);

  const filteredReceipts = useMemo(() => {
    if (!data?.receipts) return [];
    const q = search.trim().toLowerCase();
    return data.receipts.filter((r) => {
      if (!matchesPeriod(r.date, month, year)) return false;
      if (!q) return true;
      return `${r.receiptNumber} ${r.receivedFrom} ${r.customerName} ${r.purpose} ${r.invoiceRef || ''} ${r.paymentMethod} ${r.status}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, month, year, search]);

  const filteredExpenses = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.expenses.filter((e) => {
      if (!matchesPeriod(e.date, month, year)) return false;
      if (!q) return true;
      return `${e.category} ${e.desc} ${e.createdBy}`.toLowerCase().includes(q);
    });
  }, [data, month, year, search]);

  // --- CRUD Handlers ---
  const handleCreateInvoice = async (payload: InvoiceFormPayload, downloadPdf = false) => {
    try {
      const created = await apiFetch<Order>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const ts = Date.now();
      const mirror = mirrorUpsertOrder(created, ts);
      if (cloudAuthorizedRef.current) {
        void upsertOrderInCloud(created, ts)
          .then(() => saveRegistryInCloud(toRegistry(mirror), ts))
          .catch(() => {});
      }
      await loadBootstrap();
      setShowInvoiceBuilder(false);
      const [oy, om] = created.date.split('-');
      if (oy && om) {
        setYear(oy);
        setMonth(om);
      }
      if (downloadPdf && data?.settings) {
        generateInvoicePDF(data.settings, created);
        logAuditEvent('Ekspor PDF Invoice', `Mengunduh PDF invoice ${created.invoiceNumber} (${created.customerName}).`);
      }
      notify(`Invoice ${created.invoiceNumber} berhasil disimpan.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan invoice.', 'error');
      throw err;
    }
  };

  const handleCreateReceipt = async (payload: ReceiptFormPayload, downloadPdf = false) => {
    try {
      const created = await apiFetch<Receipt>('/api/receipts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const ts = Date.now();
      const mirror = mirrorUpsertReceipt(created, ts);
      const refreshed = await loadBootstrap();
      const linkedOrder = created.invoiceRef
        ? refreshed.orders.find((o) => o.invoiceNumber === created.invoiceRef)
        : undefined;
      const latestMirror = linkedOrder ? mirrorUpsertOrder(linkedOrder, ts) : mirror;
      if (cloudAuthorizedRef.current) {
        void upsertReceiptInCloud(created, ts)
          .then(() => (linkedOrder ? upsertOrderInCloud(linkedOrder, ts) : Promise.resolve()))
          .then(() => saveRegistryInCloud(toRegistry(latestMirror), ts))
          .catch(() => {});
      }
      setShowReceiptBuilder(false);
      const [ry, rm] = created.date.split('-');
      if (ry && rm) {
        setYear(ry);
        setMonth(rm);
      }
      if (downloadPdf && data?.settings) {
        generateReceiptPDF(data.settings, created);
        logAuditEvent('Ekspor PDF Kwitansi', `Mengunduh PDF kwitansi ${created.receiptNumber} (${created.receivedFrom}).`);
      }
      notify(`Kwitansi ${created.receiptNumber} berhasil dibuat.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan kwitansi.', 'error');
      throw err;
    }
  };

  const handleDeleteReceipt = (receipt: Receipt) => {
    setConfirmState({
      title: 'Hapus Kwitansi',
      message: `Hapus kwitansi ${receipt.receiptNumber} dari ${receipt.receivedFrom}? Tindakan ini dicatat di riwayat data.`,
      confirmLabel: 'Hapus Kwitansi',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/receipts/${receipt.id}`, { method: 'DELETE' });
        } catch (err) {
          // If server snapshot didn't have this record, still record permanent tombstone
          if (!(err instanceof Error && err.message.toLowerCase().includes('tidak ditemukan'))) {
            throw err;
          }
        }
        const ts = Date.now();
        const mirror = mirrorDeleteReceipt(receipt, ts);
        setData((prev) =>
          prev
            ? {
                ...prev,
                receipts: prev.receipts.filter((r) => r.id !== receipt.id),
                deletedReceiptIds: Array.from(
                  new Set([...(prev.deletedReceiptIds || []), receipt.id])
                ),
              }
            : prev
        );
        if (cloudAuthorizedRef.current) {
          void deleteReceiptInCloud(receipt.id)
            .then(() => saveRegistryInCloud(toRegistry(mirror), ts))
            .catch(() => {});
        }
        void syncFromServer(false);
        void refreshAuditLogs();
        notify(`Kwitansi ${receipt.receiptNumber} berhasil dihapus permanen.`);
      },
    });
  };

  const handleUpdatePayment = async (payload: {
    paidAmount: number;
    status: OrderStatus;
    paymentMethod: string;
  }) => {
    if (!paymentOrder) return;
    try {
      const updated = await apiFetch<Order>(`/api/orders/${paymentOrder.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const ts = Date.now();
      const mirror = mirrorUpsertOrder(updated, ts);
      if (cloudAuthorizedRef.current) {
        void upsertOrderInCloud(updated, ts)
          .then(() => saveRegistryInCloud(toRegistry(mirror), ts))
          .catch(() => {});
      }
      await loadBootstrap();
      setPaymentOrder(null);
      notify(
        updated.receiptNumber
          ? `Pembayaran diperbarui · Kwitansi ${updated.receiptNumber} siap dicetak.`
          : 'Pembayaran pesanan diperbarui.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui pembayaran.', 'error');
    }
  };

  const handleDeleteOrder = (order: Order) => {
    setConfirmState({
      title: 'Hapus Pesanan',
      message: `Hapus invoice ${order.invoiceNumber} atas nama ${order.customerName}? Tindakan ini dicatat di riwayat data.`,
      confirmLabel: 'Hapus Pesanan',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/orders/${order.id}`, { method: 'DELETE' });
        } catch (err) {
          if (!(err instanceof Error && err.message.toLowerCase().includes('tidak ditemukan'))) {
            throw err;
          }
        }
        const ts = Date.now();
        const mirror = mirrorDeleteOrder(order, ts);
        setData((prev) =>
          prev
            ? {
                ...prev,
                orders: prev.orders.filter((o) => o.id !== order.id),
                deletedOrderIds: Array.from(
                  new Set([...(prev.deletedOrderIds || []), order.id])
                ),
              }
            : prev
        );
        if (cloudAuthorizedRef.current) {
          void deleteOrderInCloud(order.id)
            .then(() => saveRegistryInCloud(toRegistry(mirror), ts))
            .catch(() => {});
        }
        void syncFromServer(false);
        void refreshAuditLogs();
        notify(`Invoice ${order.invoiceNumber} berhasil dihapus permanen.`);
      },
    });
  };

  const handleCreateExpense = async (payload: {
    date: string;
    category: string;
    desc: string;
    amount: number;
    proofImage?: string;
    proofName?: string;
    proofMimeType?: string;
  }) => {
    try {
      const created = await apiFetch<Expense>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const ts = Date.now();
      mirrorUpsertExpense(created, ts);
      if (cloudAuthorizedRef.current) {
        void upsertExpenseInCloud(created, ts).catch(() => {});
      }
      await loadBootstrap();
      setShowNewExpense(false);
      notify('Pengeluaran perusahaan berhasil dicatat.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.', 'error');
    }
  };

  const handleDeleteExpense = (exp: Expense) => {
    setConfirmState({
      title: 'Hapus Catatan Pengeluaran',
      message: `Hapus pengeluaran "${exp.desc}"?`,
      confirmLabel: 'Hapus',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/expenses/${exp.id}`, { method: 'DELETE' });
        } catch (err) {
          if (!(err instanceof Error && err.message.toLowerCase().includes('tidak ditemukan'))) {
            throw err;
          }
        }
        const ts = Date.now();
        const mirror = mirrorDeleteExpense(exp.id, ts);
        setData((prev) =>
          prev
            ? {
                ...prev,
                expenses: prev.expenses.filter((e) => e.id !== exp.id),
                deletedExpenseIds: Array.from(
                  new Set([...(prev.deletedExpenseIds || []), exp.id])
                ),
              }
            : prev
        );
        if (cloudAuthorizedRef.current) {
          void deleteExpenseInCloud(exp.id)
            .then(() => saveRegistryInCloud(toRegistry(mirror), ts))
            .catch(() => {});
        }
        void syncFromServer(false);
        void refreshAuditLogs();
        notify('Catatan pengeluaran berhasil dihapus permanen.');
      },
    });
  };

  const handleSaveEmployee = async (payload: {
    id?: string;
    name: string;
    email: string;
    position: string;
    department: string;
    role: UserRole;
    parentId: string;
    phone: string;
    status: 'Aktif' | 'Nonaktif';
    isServerAccount: boolean;
    password?: string;
  }) => {
    try {
      const url = payload.id ? `/api/employees/${payload.id}` : '/api/employees';
      const method = payload.id ? 'PUT' : 'POST';
      const authToken = tokenRef.current;
      const res = await fetch(url, {
        method,
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal menyimpan data karyawan.');
      }
      const savedEmp = json as Employee;
      const empTs = Number(res.headers.get('X-Employees-Updated-At') || 0) || Date.now();
      const updatedMirror = mirrorUpsertEmployee(dataRef.current?.employees || [], savedEmp, empTs);
      setData((prev) => {
        if (!prev) return prev;
        const nextUser = prev.user.id === savedEmp.id ? savedEmp : prev.user;
        const nextSettings =
          savedEmp.isServerAccount &&
          prev.user.id === savedEmp.id &&
          prev.settings.email.trim().toLowerCase() === prev.user.email.trim().toLowerCase()
            ? { ...prev.settings, email: savedEmp.email }
            : prev.settings;
        if (nextSettings !== prev.settings) {
          saveSettingsDurableMirror(nextSettings, empTs);
        }
        return {
          ...prev,
          user: nextUser,
          settings: nextSettings,
          settingsUpdatedAt: nextSettings !== prev.settings ? empTs : prev.settingsUpdatedAt,
          employees: updatedMirror.employees,
          deletedEmployeeIds: updatedMirror.deletedEmployeeIds,
          employeesUpdatedAt: empTs,
        };
      });
      if (cloudAuthorizedRef.current) {
        void upsertEmployeeInCloud(savedEmp, empTs).catch(() => {});
      }
      void refreshAuditLogs();
      void syncFromServer(false);
      const isReadyAutoSync = savedEmp.status === 'Aktif' && savedEmp.hasPassword;
      notify(
        isReadyAutoSync
          ? `Data ${savedEmp.name} disimpan — status Siap login & link otomatis tersinkron.`
          : payload.id
          ? `Data ${savedEmp.name} berhasil diperbarui & tersimpan permanen.`
          : `${savedEmp.name} berhasil ditambahkan & tersimpan permanen.`
      );
      setEmployeeModal({ open: false });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan data karyawan.', 'error');
    }
  };

  const handleDeleteEmployee = (emp: Employee) => {
    setConfirmState({
      title: 'Hapus Karyawan',
      message: `Hapus akun karyawan ${emp.name} (${emp.email}) dari struktur organisasi?`,
      confirmLabel: 'Hapus Karyawan',
      onConfirm: async () => {
        const authToken = tokenRef.current;
        const res = await fetch(`/api/employees/${emp.id}`, {
          method: 'DELETE',
          cache: 'no-store',
          headers: {
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || 'Gagal menghapus karyawan.');
        }
        const empTs = Number(res.headers.get('X-Employees-Updated-At') || 0) || Date.now();
        const updatedMirror = mirrorDeleteEmployee(dataRef.current?.employees || [], emp.id, empTs);
        setData((prev) =>
          prev
            ? {
                ...prev,
                employees: updatedMirror.employees,
                deletedEmployeeIds: updatedMirror.deletedEmployeeIds,
                employeesUpdatedAt: empTs,
              }
            : prev
        );
        if (cloudAuthorizedRef.current) {
          void deleteEmployeeInCloud(emp.id).catch(() => {});
        }
        void refreshAuditLogs();
        notify(`Karyawan ${emp.name} berhasil dihapus permanen.`);
      },
    });
  };

  const handleConnectCloud = async () => {
    setCloudError('');
    setCloudSyncState('syncing');
    try {
      await resetCloudServiceBlock();
      const user = await signInCloudWithGoogle();
      setCloudUserEmail(user.email || null);
      await syncWithCloud(dataRef.current?.settings, tokenRef.current, true);
    } catch (err) {
      const msg = formatCloudErrorMessage(err);
      setCloudSyncState('error');
      setCloudError(msg);
      notify(msg, 'error');
    }
  };

  const handleDisconnectCloud = async () => {
    try {
      await signOutCloud();
      cloudAuthorizedRef.current = false;
      setCloudUserEmail(null);
      setCloudSyncState('disconnected');
      setCloudError('');
      notify('Koneksi Google Cloud diputus. Data di Cloud tetap aman.');
    } catch (err) {
      notify(formatCloudErrorMessage(err), 'error');
    }
  };

  const handleSyncCloudNow = async () => {
    await syncWithCloud(dataRef.current?.settings, tokenRef.current, true);
  };

  const putSettingsToServer = async (
    patch: Partial<CompanySettings>
  ): Promise<{ settings: CompanySettings; updatedAt: number }> => {
    const authToken = tokenRef.current;
    const res = await fetch('/api/settings', {
      method: 'PUT',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(patch),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error || 'Gagal menyimpan pengaturan perusahaan.');
    }
    const headerTs = Number(res.headers.get('X-Settings-Updated-At') || 0);
    return {
      settings: json as CompanySettings,
      updatedAt: Number.isFinite(headerTs) && headerTs > 0 ? headerTs : Date.now(),
    };
  };

  const handleSaveSettings = async (next: CompanySettings) => {
    if (!isServer) {
      const lockMsg = 'Pengaturan perusahaan terkunci. Hanya Akun Server Pusat yang dapat mengubah data Settings.';
      notify(lockMsg, 'error');
      throw new Error(lockMsg);
    }

    const prevSettings = dataRef.current?.settings;
    const changedAssets: AssetField[] = [];
    const serverPatch: Partial<CompanySettings> = {
      companyName: next.companyName,
      tagline: next.tagline,
      address: next.address,
      phone: next.phone,
      email: next.email,
      npwp: next.npwp,
      bankAccount: next.bankAccount,
      city: next.city,
      authorizedSigner: next.authorizedSigner,
      authorizedTitle: next.authorizedTitle,
      invoicePrefix: next.invoicePrefix,
      receiptPrefix: next.receiptPrefix,
      monthlyTarget: next.monthlyTarget,
      taxRateDefault: next.taxRateDefault,
      menus: { ...next.menus },
    };

    try {
      for (const field of ASSET_FIELDS) {
        const nextVal = next[field] || '';
        const prevVal = prevSettings?.[field] || '';
        if (nextVal !== prevVal) {
          changedAssets.push(field);
          if (nextVal && nextVal.length > 580_000) {
            serverPatch[field] = await compressImageForCloud(nextVal, {
              keepAlpha: field === 'stampImage' || field === 'signatureImage',
              removeWhiteBg: false,
              maxDimension: 720,
              maxChars: 580_000,
            });
          } else {
            serverPatch[field] = nextVal;
          }
        }
      }

      const { settings: saved, updatedAt: ts } = await putSettingsToServer(serverPatch);
      saveSettingsDurableMirror(saved, ts);
      applySavedSettings(saved, true, ts);
      void refreshAuditLogs();

      if (cloudAuthorizedRef.current && !isCloudServiceBlocked()) {
        setCloudSyncState('syncing');
        setCloudError('');
        try {
          const cloudSaved = await saveSettingsToCloud(saved, ts, changedAssets);
          if (changedAssets.length > 0) {
            saveSettingsDurableMirror(cloudSaved, ts);
            applySavedSettings(cloudSaved, false, ts);
          }
          setCloudSyncState('synced');
          setCloudLastSyncedAt(formatNowTime());
          notify('Pengaturan perusahaan berhasil disimpan permanen & dikunci di Server & Cloud.');
        } catch (cloudErr) {
          const cMsg = formatCloudErrorMessage(cloudErr);
          const isTransient = /offline|timeout|unavailable|tidak terhubung|permission-denied-on-the-service/i.test(cMsg);
          setCloudSyncState('error');
          setCloudError(cMsg);
          if (isTransient) {
            notify('Pengaturan berhasil disimpan & dikunci di Server. Sinkronisasi Cloud sedang dijeda sementara.');
          } else {
            notify(`Tersimpan di server, namun gagal sinkron ke Cloud: ${cMsg}`, 'error');
          }
        }
      } else if (isCloudServiceBlocked()) {
        setCloudSyncState('error');
        setCloudError(CLOUD_SERVICE_BLOCKED_MESSAGE);
        notify('Pengaturan berhasil disimpan permanen & dikunci di Server.');
      } else {
        notify('Pengaturan berhasil disimpan permanen & dikunci di Server.');
      }
    } catch (err) {
      const msg = formatCloudErrorMessage(err);
      notify(msg, 'error');
      throw err;
    }
  };

  const handleSaveSettingPatch = async (
    patch: Partial<CompanySettings>,
    successMessage?: string
  ) => {
    if (!isServer) {
      const lockMsg = 'Pengaturan perusahaan terkunci. Hanya Akun Server Pusat yang dapat mengubah data Settings.';
      notify(lockMsg, 'error');
      throw new Error(lockMsg);
    }

    try {
      const normalizedPatch: Partial<CompanySettings> = { ...patch };
      const updatedAssets: AssetField[] = [];
      for (const field of ASSET_FIELDS) {
        if (normalizedPatch[field] !== undefined) {
          updatedAssets.push(field);
          const rawVal = normalizedPatch[field] || '';
          if (rawVal && rawVal.length > 580_000) {
            normalizedPatch[field] = await compressImageForCloud(rawVal, {
              keepAlpha: field === 'stampImage' || field === 'signatureImage',
              removeWhiteBg: false,
              maxDimension: 720,
              maxChars: 580_000,
            });
          } else {
            normalizedPatch[field] = rawVal;
          }
        }
      }

      const { settings: saved, updatedAt: ts } = await putSettingsToServer(normalizedPatch);
      saveSettingsDurableMirror(saved, ts);
      applySavedSettings(saved, false, ts);
      void refreshAuditLogs();

      if (cloudAuthorizedRef.current && !isCloudServiceBlocked()) {
        setCloudSyncState('syncing');
        setCloudError('');
        try {
          const hasNonAssetKeys = Object.keys(normalizedPatch).some(
            (k) => !(ASSET_FIELDS as readonly string[]).includes(k)
          );
          const writes: Promise<unknown>[] = updatedAssets.map((field) =>
            saveSingleAssetToCloud(field, saved[field] || '', ts)
          );
          if (hasNonAssetKeys || updatedAssets.length === 0) {
            writes.push(saveSettingsToCloud(saved, ts, false));
          }
          await Promise.all(writes);
          setCloudSyncState('synced');
          setCloudLastSyncedAt(formatNowTime());
          notify(successMessage || 'Perubahan berhasil disimpan permanen & dikunci di Server & Cloud.');
        } catch (cloudErr) {
          const cMsg = formatCloudErrorMessage(cloudErr);
          const isTransient = /offline|timeout|unavailable|tidak terhubung|permission-denied-on-the-service/i.test(cMsg);
          setCloudSyncState('error');
          setCloudError(cMsg);
          if (isTransient) {
            notify(successMessage || 'Tersimpan permanen di Server. Sinkronisasi Cloud sedang dijeda sementara.');
          } else {
            notify(`Tersimpan di server, namun gagal sinkron ke Cloud: ${cMsg}`, 'error');
          }
        }
      } else if (isCloudServiceBlocked()) {
        setCloudSyncState('error');
        setCloudError(CLOUD_SERVICE_BLOCKED_MESSAGE);
        notify(successMessage || 'Perubahan berhasil disimpan permanen & dikunci di Server.');
      } else {
        notify(
          successMessage || 'Perubahan berhasil disimpan permanen & dikunci di Server.'
        );
      }
    } catch (err) {
      const msg = formatCloudErrorMessage(err);
      notify(msg, 'error');
      throw err;
    }
  };

  const handleSaveProfitShare = async (next: ProfitShareConfig) => {
    try {
      const json = await apiFetch<{
        profitShare: ProfitShareConfig;
        profitShareUpdatedAt: number;
      }>('/api/profit-share', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      const updatedTs = Number(json.profitShareUpdatedAt || Date.now());
      saveProfitShareDurableMirror(json.profitShare, updatedTs);
      setData((prev) =>
        prev
          ? {
              ...prev,
              profitShare: json.profitShare,
              profitShareUpdatedAt: updatedTs,
            }
          : prev
      );
      if (cloudAuthorizedRef.current) {
        void saveProfitShareInCloud(json.profitShare, updatedTs).catch(() => {});
      }
      void refreshAuditLogs();
      notify('Skema pembagian hasil berhasil disimpan permanen.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan skema pembagian hasil.';
      notify(msg, 'error');
      throw err;
    }
  };

  const handleCreateProfitShareWithdrawal = async (payload: WithdrawalFormPayload) => {
    try {
      const json = await apiFetch<{
        withdrawal: ProfitShareWithdrawal;
        withdrawals: ProfitShareWithdrawal[];
        deletedProfitShareWithdrawalIds: string[];
        profitShareWithdrawalsUpdatedAt: number;
      }>('/api/profit-share/withdrawals', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const updatedTs = Number(json.profitShareWithdrawalsUpdatedAt || Date.now());
      saveProfitShareWithdrawalsMirror(
        json.withdrawals,
        json.deletedProfitShareWithdrawalIds || [],
        updatedTs
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              profitShareWithdrawals: json.withdrawals,
              deletedProfitShareWithdrawalIds: json.deletedProfitShareWithdrawalIds || [],
              profitShareWithdrawalsUpdatedAt: updatedTs,
            }
          : prev
      );
      if (cloudAuthorizedRef.current && json.withdrawal) {
        void upsertWithdrawalInCloud(json.withdrawal, updatedTs).catch(() => {});
      }
      void refreshAuditLogs();
      notify(`Pengambilan ${payload.recipient} berhasil dicatat & saldo Bank BCA diperbarui.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mencatat pengambilan profit sharing.';
      notify(msg, 'error');
      throw err;
    }
  };

  const handleDeleteProfitShareWithdrawal = (withdrawal: ProfitShareWithdrawal) => {
    setConfirmState({
      title: 'Hapus Pengambilan Profit Sharing',
      message: `Hapus catatan pengambilan ${withdrawal.recipient} (${withdrawal.recipientName}) senilai Rp ${withdrawal.amount.toLocaleString('id-ID')}? Saldo Bank BCA akan otomatis dikembalikan.`,
      confirmLabel: 'Ya, Hapus',
      onConfirm: async () => {
        const json = await apiFetch<{
          withdrawals: ProfitShareWithdrawal[];
          deletedProfitShareWithdrawalIds: string[];
          profitShareWithdrawalsUpdatedAt: number;
        }>(`/api/profit-share/withdrawals/${encodeURIComponent(withdrawal.id)}`, {
          method: 'DELETE',
        });
        const updatedTs = Number(json.profitShareWithdrawalsUpdatedAt || Date.now());
        saveProfitShareWithdrawalsMirror(
          json.withdrawals,
          json.deletedProfitShareWithdrawalIds || [],
          updatedTs
        );
        setData((prev) =>
          prev
            ? {
                ...prev,
                profitShareWithdrawals: json.withdrawals,
                deletedProfitShareWithdrawalIds: json.deletedProfitShareWithdrawalIds || [],
                profitShareWithdrawalsUpdatedAt: updatedTs,
              }
            : prev
        );
        if (cloudAuthorizedRef.current) {
          void deleteWithdrawalInCloud(withdrawal.id).catch(() => {});
        }
        void refreshAuditLogs();
        notify('Catatan pengambilan berhasil dihapus & saldo dipulihkan.');
      },
    });
  };

  const handleDownloadBackup = async () => {
    try {
      const res = await fetch('/api/backup', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Gagal mengunduh backup database.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-perusahaan-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await loadBootstrap();
      notify('Salinan database (.json) berhasil diunduh.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengunduh backup.', 'error');
    }
  };

  const handleRestoreBackup = async (jsonText: string) => {
    setConfirmState({
      title: 'Pulihkan Database Perusahaan',
      message: 'Seluruh data saat ini akan diganti dengan isi file backup JSON. Lanjutkan proses pemulihan?',
      confirmLabel: 'Ya, Pulihkan Data',
      onConfirm: async () => {
        await apiFetch('/api/restore', { method: 'POST', body: jsonText });
        const restored = await loadBootstrap();
        const ts = Date.now();
        saveSettingsDurableMirror(restored.settings, Number(restored.settingsUpdatedAt || ts));
        saveEmployeesDurableMirror(
          restored.employees,
          restored.deletedEmployeeIds || [],
          Number(restored.employeesUpdatedAt || ts)
        );
        const restoredMirror = mirrorReplaceFromRestore(
          restored.orders,
          restored.receipts || [],
          restored.expenses,
          restored.usedInvoiceNumbers || [],
          restored.usedReceiptNumbers || [],
          ts
        );
        applySavedSettings(restored.settings, true, Number(restored.settingsUpdatedAt || ts));
        if (cloudAuthorizedRef.current) {
          try {
            await saveSettingsToCloud(restored.settings, ts, true);
            await seedRecordsToCloud(
              restored.orders,
              restored.receipts || [],
              restored.expenses,
              toRegistry(restoredMirror),
              ts
            );
            setCloudSyncState('synced');
            setCloudLastSyncedAt(formatNowTime());
          } catch {
            // Surface smoothly without failing restore
          }
        }
        notify('Seluruh data perusahaan berhasil dipulihkan dari backup.');
      },
    });
  };

  if (bootLoading) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#021836] csc-hex-pattern flex items-center justify-center text-white text-sm font-medium">
          Menyiapkan sistem perusahaan...
        </div>
      </MotionConfig>
    );
  }

  if (!data || !token) {
    if (publicInfo) {
      return (
        <MotionConfig reducedMotion="user">
          <LoginView publicInfo={publicInfo} onAuthenticated={handleAuthenticated} />
        </MotionConfig>
      );
    }
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#021836] csc-hex-pattern flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 text-center shadow-2xl space-y-3">
            <h1 className="text-base font-bold text-[#04244F]">
              {publicInfoError ? 'Koneksi Server Terkendala' : 'Memuat Portal Perusahaan...'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {publicInfoError || 'Sedang menghubungkan ke server perusahaan, mohon tunggu sebentar.'}
            </p>
            <button
              type="button"
              onClick={() => void loadPublicInfo()}
              className="px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      </MotionConfig>
    );
  }

  const { settings, user } = data;
  const logoSrc = getSafeLogoSrc(settings.logo);

  // 3-Tier Role-Based Navigation:
  // - Manager/Admin & Karyawan: 4 features (Dashboard, Orders & Invoice, Ledger & Profit, Employees)
  // - Komisaris & Direksi: 6 features (+ Profit Sharing, Riwayat Data; Settings excluded)
  // - Akun Server: 7 features (+ Settings)
  const navItems: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: settings.menus.dashboard, icon: LayoutDashboard },
    { id: 'orders', label: settings.menus.orders, icon: FileText },
    { id: 'finance', label: settings.menus.finance, icon: BarChart3 },
    ...(isExecutive
      ? [
          {
            id: 'profit-share' as TabKey,
            label: settings.menus.profitShare || 'Pembagian Hasil',
            icon: PieChartIcon,
          },
        ]
      : []),
    { id: 'employees', label: settings.menus.employees, icon: Users },
    ...(isExecutive
      ? [{ id: 'audit' as TabKey, label: settings.menus.audit, icon: History }]
      : []),
    ...(isServer
      ? [{ id: 'settings' as TabKey, label: settings.menus.settings, icon: Settings }]
      : []),
  ];

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen csc-hex-canvas flex">
      {/* Mobile Sidebar Backdrop */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-[#021836]/50 lg:hidden no-print"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 inset-y-0 left-0 z-40 h-screen w-[272px] bg-white border-r border-[#DCE6F0] flex flex-col justify-between transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col min-h-0">
          {/* CSC Brand Lockup */}
          <div className="h-16 px-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 relative">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                {logoSrc ? (
                  <img
                    src={logoSrc}
                    alt={settings.companyName}
                    className="w-full h-full object-contain p-0.5"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Building2 className="w-4 h-4 text-[#04244F]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div
                  className="font-bold text-[11px] text-[#04244F] tracking-tight leading-tight whitespace-nowrap"
                  title={settings.companyName}
                >
                  {settings.companyName}
                </div>
                <div
                  className="text-[9.5px] text-[#008FA8] leading-tight mt-0.5 truncate"
                  title={settings.tagline}
                >
                  {settings.tagline}
                </div>
              </div>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-[#04244F] cursor-pointer"
              aria-label="Tutup menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="h-0.5 w-full csc-ribbon-line opacity-85" />

          {/* Nav Links */}
          <nav className="p-3 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <motion.button
                  key={item.id}
                  whileHover={{ x: 3 }}
                  whileTap={{ scale: 0.97 }}
                  transition={MOTION_SPRING}
                  onClick={() => {
                    triggerWelcome(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 hover:bg-[#E6F7FA] hover:text-[#04244F]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="csc-active-nav"
                      transition={MOTION_SPRING}
                      className="absolute inset-0 bg-[#04244F] rounded-xl shadow-sm"
                    />
                  )}
                  <Icon className={`relative z-10 w-4 h-4 shrink-0 ${active ? 'text-[#5CE1F0]' : ''}`} />
                  <span className="relative z-10 truncate">{item.label}</span>
                </motion.button>
              );
            })}
          </nav>
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-100 space-y-2 shrink-0">
          <div className="px-3 py-2.5 rounded-xl bg-[#F3F7FB] border border-[#E2EAF2] text-xs">
            <div className="font-bold text-[#04244F] truncate">{user.name}</div>
            <div className="text-[11px] font-medium text-[#008FA8] truncate">
              {user.isServerAccount || user.role === 'Akun Server'
                ? 'Akun Server Pusat'
                : user.role}
            </div>
            <div className="font-mono text-[10px] text-slate-400 truncate mt-0.5">{user.email}</div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Topbar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-[#DCE6F0] px-4 lg:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-[#04244F] shrink-0 cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari invoice, pelanggan, karyawan..."
                className="w-full pl-9 pr-3 py-2 bg-[#F3F7FB] border border-[#DCE6F0] rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 focus:border-[#00B8D4]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Global Month & Year Period Control */}
            <div className="flex items-center gap-1.5 bg-[#E6F7FA] border border-[#A8E0EC] rounded-xl px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#008FA8] hidden sm:block shrink-0" />
              <select
                aria-label="Pilih bulan"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#04244F] focus:outline-none cursor-pointer"
              >
                <option value="ALL">Semua</option>
                {MONTH_FULL.map((label, idx) => (
                  <option key={label} value={String(idx + 1).padStart(2, '0')}>
                    {label}
                  </option>
                ))}
              </select>
              <span className="text-[#7CC4D4]">/</span>
              <select
                aria-label="Pilih tahun"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#04244F] tabular-nums focus:outline-none cursor-pointer"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <motion.button
              type="button"
              whileHover={{ y: -1.5, scale: 1.02 }}
              whileTap={{ scale: 0.95 }}
              transition={MOTION_SPRING}
              disabled={syncingFromServer}
              onClick={() => void syncFromServer(true)}
              title={
                lastServerSyncAt
                  ? `Sinkronkan semua data dengan server (terakhir ${lastServerSyncAt})`
                  : 'Sinkronkan semua data dengan server'
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-[#DCE6F0] hover:border-[#00B8D4] hover:bg-[#E6F7FA] text-[#04244F] text-xs font-semibold cursor-pointer transition-colors shrink-0 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#008FA8] ${syncingFromServer ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">
                {syncingFromServer ? 'Sinkron...' : 'Sinkronkan'}
              </span>
            </motion.button>

            <div ref={langMenuRef} className="relative shrink-0" data-no-translate="true">
              <motion.button
                type="button"
                whileHover={{ y: -1.5, scale: 1.02 }}
                whileTap={{ scale: 0.95 }}
                transition={MOTION_SPRING}
                onClick={() => setLangMenuOpen((open) => !open)}
                title={`Pilih bahasa website — Aktif: ${activeLanguageOption.name} (${activeLanguageOption.code})`}
                aria-haspopup="listbox"
                aria-expanded={langMenuOpen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-[#DCE6F0] hover:border-[#00B8D4] hover:bg-[#E6F7FA] text-[#04244F] text-xs font-bold uppercase cursor-pointer transition-colors shrink-0"
              >
                <Globe className={`w-3.5 h-3.5 text-[#008FA8] ${isTranslating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{activeLanguageOption.code}</span>
              </motion.button>

              <AnimatePresence>
                {langMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: MOTION_EASE }}
                    role="listbox"
                    aria-label="Pilih bahasa website"
                    className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] bg-white border border-[#DCE6F0] rounded-2xl shadow-xl overflow-hidden z-50"
                  >
                    <div className="p-2.5 border-b border-slate-100 bg-[#F3F7FB]">
                      <div className="text-[11px] font-bold text-[#04244F] mb-1.5">
                        Pilih Bahasa Website
                      </div>
                      <input
                        type="text"
                        value={langQuery}
                        onChange={(e) => setLangQuery(e.target.value)}
                        placeholder="Cari bahasa (Indonesia, English, 日本語...)"
                        autoFocus
                        className="w-full px-2.5 py-1.5 bg-white border border-[#DCE6F0] rounded-lg text-xs text-[#04244F] focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 focus:border-[#00B8D4]"
                      />
                    </div>
                    <div className="max-h-72 overflow-y-auto p-1.5">
                      {filteredLanguages.length === 0 ? (
                        <div className="px-3 py-4 text-center text-xs text-slate-400">
                          Bahasa tidak ditemukan.
                        </div>
                      ) : (
                        filteredLanguages.map((opt) => {
                          const selected = opt.code === language;
                          return (
                            <button
                              key={opt.code}
                              type="button"
                              onClick={() => {
                                handleChangeLanguage(opt.code);
                                setLangMenuOpen(false);
                                setLangQuery('');
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-[#E6F7FA] text-[#04244F] font-bold'
                                  : 'text-slate-700 hover:bg-[#F3F7FB]'
                              }`}
                            >
                              <span className="min-w-0 truncate">
                                <span className="block truncate">{opt.name}</span>
                                <span className="block text-[10px] font-normal text-slate-400 truncate">
                                  {opt.nativeName} · {opt.code.toUpperCase()}
                                </span>
                              </span>
                              {selected && <Check className="w-3.5 h-3.5 text-[#008FA8] shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="hidden md:flex items-center gap-1.5">
              <motion.button
                whileHover={{ y: -1.5, scale: 1.02 }}
                whileTap={{ scale: 0.95 }}
                transition={MOTION_SPRING}
                onClick={() => setShowInvoiceBuilder(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
              >
                <FileText className="w-3.5 h-3.5 text-[#5CE1F0]" />
                <span>Buat Invoice</span>
              </motion.button>
              <motion.button
                whileHover={{ y: -1.5, scale: 1.02 }}
                whileTap={{ scale: 0.95 }}
                transition={MOTION_SPRING}
                onClick={() => setShowReceiptBuilder(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#008FA8] hover:bg-[#00778D] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
              >
                <ReceiptIcon className="w-3.5 h-3.5" />
                <span>Kwitansi</span>
              </motion.button>
              <motion.button
                whileHover={{ y: -1.5, scale: 1.02 }}
                whileTap={{ scale: 0.95 }}
                transition={MOTION_SPRING}
                onClick={() => setShowQuickTx(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#04244F]/30 hover:bg-[#F3F7FB] text-[#04244F] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Catat Transaksi</span>
              </motion.button>
            </div>
          </div>
        </header>

        {/* Viewport Body */}
        <main className="p-4 lg:p-6 flex-1 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeTab}-${welcomeTrigger}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.34, ease: MOTION_EASE }}
            >
            <Suspense
              fallback={
                <div className="bg-white/90 border border-[#DCE6F0] rounded-2xl p-8 text-center text-sm font-medium text-[#04244F]/70 shadow-xs">
                  Memuat halaman...
                </div>
              }
            >
          {activeTab === 'dashboard' && (
            <DashboardView
              settings={settings}
              orders={data.orders}
              expenses={data.expenses}
              filteredOrders={filteredOrders}
              filteredExpenses={filteredExpenses}
              auditLogs={data.auditLogs}
              month={month}
              year={year}
              isManager={isManager}
              isExecutive={isExecutive}
              onNavigate={triggerWelcome}
              onOpenNewInvoice={() => setShowInvoiceBuilder(true)}
              onOpenNewReceipt={() => setShowReceiptBuilder(true)}
              onOpenQuickTx={() => setShowQuickTx(true)}
              onPreviewInvoice={(order) => setPreviewInvoice(order)}
              onDownloadBackup={handleDownloadBackup}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              settings={settings}
              orders={filteredOrders}
              receipts={filteredReceipts}
              expenses={filteredExpenses}
              month={month}
              year={year}
              isManager={isManager}
              onOpenNewInvoice={() => setShowInvoiceBuilder(true)}
              onOpenNewReceipt={() => setShowReceiptBuilder(true)}
              onOpenQuickTx={() => setShowQuickTx(true)}
              onOpenPayment={(order) => setPaymentOrder(order)}
              onPreviewInvoice={(order) => setPreviewInvoice(order)}
              onPreviewReceipt={(receipt) => setPreviewReceipt(receipt)}
              onDownloadInvoicePDF={(order) => {
                generateInvoicePDF(settings, order);
                logAuditEvent('Ekspor PDF Invoice', `Mengunduh PDF invoice ${order.invoiceNumber} (${order.customerName}).`);
              }}
              onDownloadReceiptPDF={(receipt) => {
                generateReceiptPDF(settings, receipt);
                logAuditEvent('Ekspor PDF Kwitansi', `Mengunduh PDF kwitansi ${receipt.receiptNumber} (${receipt.receivedFrom}).`);
              }}
              onDeleteOrder={handleDeleteOrder}
              onDeleteReceipt={handleDeleteReceipt}
            />
          )}

          {activeTab === 'finance' && (
            <FinanceView
              settings={settings}
              allOrders={data.orders}
              allExpenses={data.expenses}
              filteredOrders={filteredOrders}
              filteredExpenses={filteredExpenses}
              month={month}
              year={year}
              isManager={isManager}
              onOpenNewExpense={() => setShowNewExpense(true)}
              onDeleteExpense={handleDeleteExpense}
            />
          )}

          {activeTab === 'profit-share' && isExecutive && (
            <ProfitShareView
              settings={settings}
              allOrders={data.orders}
              allExpenses={data.expenses}
              filteredOrders={filteredOrders}
              filteredExpenses={filteredExpenses}
              employees={data.employees}
              month={month}
              year={year}
              config={data.profitShare || DEFAULT_PROFIT_SHARE}
              withdrawals={data.profitShareWithdrawals || []}
              onSaveConfig={handleSaveProfitShare}
              onCreateWithdrawal={handleCreateProfitShareWithdrawal}
              onDeleteWithdrawal={handleDeleteProfitShareWithdrawal}
            />
          )}

          {activeTab === 'employees' && (
            <EmployeesView
              settings={settings}
              employees={data.employees}
              currentUser={user}
              search={search}
              isManager={isManager}
              isDirector={isDirector}
              isServer={isServer}
              shareUrl={publicInfo?.shareUrl}
              syncVersion={Math.max(
                Number(data.settingsUpdatedAt || 0),
                Number(data.employeesUpdatedAt || 0),
                Number(data.recordsUpdatedAt || 0),
                Number(data.profitShareUpdatedAt || 0),
                Number(data.profitShareWithdrawalsUpdatedAt || 0),
                Number(publicInfo?.dataVersion || 0)
              )}
              onSyncBeforeCopy={() => syncFromServer(false)}
              onNotify={notify}
              onLogShare={(detail) => logAuditEvent('Bagikan Link Akses', detail)}
              onOpenEmployeeModal={(emp) => setEmployeeModal({ open: true, employee: emp })}
              onDeleteEmployee={handleDeleteEmployee}
            />
          )}

          {activeTab === 'audit' && isExecutive && (
            <AuditView
              settings={settings}
              auditLogs={data.auditLogs}
              search={search}
              onRefresh={refreshAuditLogs}
            />
          )}

          {activeTab === 'settings' && isServer && (
            <SettingsView
              settings={settings}
              settingsSyncVersion={settingsSyncVersion}
              isDirector={isDirector || isServer}
              isServer={isServer}
              language={language}
              isTranslating={isTranslating}
              onChangeLanguage={handleChangeLanguage}
              onSaveSettings={handleSaveSettings}
              onSaveSettingPatch={handleSaveSettingPatch}
              profitShareConfig={isExecutive ? data.profitShare || DEFAULT_PROFIT_SHARE : undefined}
              onSaveProfitShare={isExecutive ? handleSaveProfitShare : undefined}
              onDownloadBackup={handleDownloadBackup}
              onRestoreBackup={handleRestoreBackup}
            />
          )}
            </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Per-Menu Welcome Transition Overlay */}
      <SectionWelcomeOverlay
        visible={welcomeVisible}
        tab={activeTab}
        triggerKey={welcomeTrigger}
        settings={settings}
        userName={user.name}
        onDismiss={dismissWelcome}
      />

      {/* Modals */}
      {showInvoiceBuilder && (
        <InvoiceBuilderModal
          settings={settings}
          usedInvoiceNumbers={data.usedInvoiceNumbers || data.orders.map((o) => o.invoiceNumber)}
          usedWorkIds={Array.from(
            new Set([
              ...data.orders.map((o) => o.workId || '').filter(Boolean),
              ...loadRecordsDurableMirror().usedWorkIds,
            ])
          )}
          onClose={() => setShowInvoiceBuilder(false)}
          onSubmit={handleCreateInvoice}
        />
      )}

      {showReceiptBuilder && (
        <ReceiptBuilderModal
          settings={settings}
          orders={data.orders}
          usedReceiptNumbers={
            data.usedReceiptNumbers || [
              ...data.orders.map((o) => o.receiptNumber),
              ...data.receipts.map((r) => r.receiptNumber),
            ]
          }
          defaultSigner={user.name}
          onClose={() => setShowReceiptBuilder(false)}
          onSubmit={handleCreateReceipt}
        />
      )}

      {showQuickTx && (
        <QuickTransactionModal
          defaultTaxRate={settings.taxRateDefault ?? 11}
          isManager={isManager}
          onClose={() => setShowQuickTx(false)}
          onCreateIncome={(payload) => handleCreateInvoice(payload, false)}
          onCreateExpense={handleCreateExpense}
        />
      )}

      {paymentOrder && (
        <PaymentModal
          order={paymentOrder}
          onClose={() => setPaymentOrder(null)}
          onSubmit={handleUpdatePayment}
        />
      )}

      {previewInvoice && (
        <InvoicePreviewModal
          settings={settings}
          order={previewInvoice}
          onClose={() => setPreviewInvoice(null)}
        />
      )}

      {previewReceipt && (
        <ReceiptPreviewModal
          settings={settings}
          receipt={previewReceipt}
          onClose={() => setPreviewReceipt(null)}
        />
      )}

      {showNewExpense && (
        <NewExpenseModal
          onClose={() => setShowNewExpense(false)}
          onSubmit={handleCreateExpense}
        />
      )}

      {employeeModal.open && (
        <EmployeeModal
          employee={employeeModal.employee}
          allEmployees={data.employees}
          isDirector={isDirector}
          isServer={isServer}
          onClose={() => setEmployeeModal({ open: false })}
          onSubmit={handleSaveEmployee}
        />
      )}

      {/* Confirmation Modal */}
      <AnimatePresence>
        {confirmState && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-[#021836]/60 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={MOTION_SPRING}
              className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-2xl space-y-4"
            >
              <div>
                <h3 className="text-base font-bold text-[#04244F]">{confirmState.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{confirmState.message}</p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setConfirmState(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  onClick={async () => {
                    try {
                      await confirmState.onConfirm();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Operasi gagal.', 'error');
                    } finally {
                      setConfirmState(null);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {confirmState.confirmLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={MOTION_SPRING}
            className="fixed bottom-5 right-5 z-50 no-print"
          >
            <div
              className={`px-4 py-3 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 border ${
                toast.type === 'success'
                  ? 'bg-[#04244F] text-white border-[#00B8D4]/40'
                  : 'bg-red-600 text-white border-red-700'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#5CE1F0] shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
