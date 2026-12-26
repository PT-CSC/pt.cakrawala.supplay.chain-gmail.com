import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ComposedChart,
  Line,
  Legend,
} from 'recharts';
import {
  Crown,
  Briefcase,
  Landmark,
  Wrench,
  TrendingUp,
  TrendingDown,
  Wallet,
  Receipt,
  Save,
  RotateCcw,
  Download,
  AlertCircle,
  CheckCircle2,
  SlidersHorizontal,
  Scale,
  Undo2,
  ShieldCheck,
  Building2,
  ArrowUpRight,
  Plus,
  Trash2,
  X,
  BarChart3,
  ArrowRight,
} from 'lucide-react';
import {
  CompanySettings,
  DEFAULT_PROFIT_SHARE,
  Employee,
  Expense,
  Order,
  ProfitShareConfig,
  ProfitShareRecipient,
  ProfitShareWithdrawal,
} from '../types';
import {
  MONTH_FULL,
  MONTH_SHORT,
  formatDateId,
  formatRp,
  formatRpCompact,
  getPeriodLabel,
} from '../utils/format';
import { exportProfitSharePDF } from '../utils/pdfDocuments';
import {
  AnimatedCounter,
  MOTION_EASE,
  MOTION_SPRING,
  fadeUpItem,
  staggerContainer,
} from './MotionPrimitives';

type PctFieldKey =
  | 'komisarisPct'
  | 'direksiPct'
  | 'kasPerusahaanPct'
  | 'operasionalPct';

type SubTabKey = 'overview' | 'bank' | 'scheme';

export interface WithdrawalFormPayload {
  recipient: ProfitShareRecipient;
  recipientName: string;
  date: string;
  amount: number;
  method: string;
  referenceNo?: string;
  notes?: string;
}

interface AllocationMeta {
  key: PctFieldKey;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  barClass: string;
  iconBg: string;
  iconText: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ALLOCATION_ITEMS: AllocationMeta[] = [
  {
    key: 'komisarisPct',
    label: 'Komisaris',
    shortLabel: 'Komisaris',
    description: 'Bagian hasil untuk Dewan Komisaris perusahaan',
    color: '#04244F',
    barClass: 'bg-[#04244F]',
    iconBg: 'bg-[#E8EEF5]',
    iconText: 'text-[#04244F]',
    icon: Crown,
  },
  {
    key: 'direksiPct',
    label: 'Direksi',
    shortLabel: 'Direksi',
    description: 'Bagian hasil untuk Jajaran Direksi pelaksana',
    color: '#008FA8',
    barClass: 'bg-[#008FA8]',
    iconBg: 'bg-[#E6F7FA]',
    iconText: 'text-[#008FA8]',
    icon: Briefcase,
  },
  {
    key: 'kasPerusahaanPct',
    label: 'Kas Perusahaan',
    shortLabel: 'Kas',
    description: 'Cadangan modal kerja, tabungan & ekspansi usaha',
    color: '#059669',
    barClass: 'bg-emerald-600',
    iconBg: 'bg-emerald-50',
    iconText: 'text-emerald-700',
    icon: Landmark,
  },
  {
    key: 'operasionalPct',
    label: 'Biaya Operasional Perusahaan',
    shortLabel: 'Operasional',
    description: 'Alokasi cadangan operasional & pemeliharaan',
    color: '#D97706',
    barClass: 'bg-amber-600',
    iconBg: 'bg-amber-50',
    iconText: 'text-amber-700',
    icon: Wrench,
  },
];

interface ProfitShareViewProps {
  settings: CompanySettings;
  allOrders: Order[];
  allExpenses: Expense[];
  filteredOrders: Order[];
  filteredExpenses: Expense[];
  employees: Employee[];
  month: string;
  year: string;
  config: ProfitShareConfig;
  withdrawals: ProfitShareWithdrawal[];
  onSaveConfig: (next: ProfitShareConfig) => Promise<void>;
  onCreateWithdrawal: (payload: WithdrawalFormPayload) => Promise<void>;
  onDeleteWithdrawal: (withdrawal: ProfitShareWithdrawal) => void;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatUpdatedTimestamp(ts?: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return 'Default 30/30/30/10';
  try {
    return new Date(ts).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Tersimpan';
  }
}

export default function ProfitShareView({
  settings,
  allOrders,
  allExpenses,
  filteredOrders,
  filteredExpenses,
  employees,
  month,
  year,
  config,
  withdrawals,
  onSaveConfig,
  onCreateWithdrawal,
  onDeleteWithdrawal,
}: ProfitShareViewProps) {
  const periodLabel = getPeriodLabel(month, year);

  const [subTab, setSubTab] = useState<SubTabKey>('overview');
  const [wdFilter, setWdFilter] = useState<'ALL' | ProfitShareRecipient>('ALL');
  const [showWithdrawalModal, setShowWithdrawalModal] = useState(false);
  const [modalInitialRecipient, setModalInitialRecipient] =
    useState<ProfitShareRecipient>('Komisaris');

  const [draft, setDraft] = useState<ProfitShareConfig>({
    komisarisPct: config.komisarisPct,
    direksiPct: config.direksiPct,
    kasPerusahaanPct: config.kasPerusahaanPct,
    operasionalPct: config.operasionalPct,
  });
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Sync draft cleanly when saved config updates externally (e.g. from Settings)
  useEffect(() => {
    setDraft({
      komisarisPct: config.komisarisPct,
      direksiPct: config.direksiPct,
      kasPerusahaanPct: config.kasPerusahaanPct,
      operasionalPct: config.operasionalPct,
    });
  }, [
    config.komisarisPct,
    config.direksiPct,
    config.kasPerusahaanPct,
    config.operasionalPct,
  ]);

  const totalPct = useMemo(
    () =>
      roundTwo(
        Number(draft.komisarisPct || 0) +
          Number(draft.direksiPct || 0) +
          Number(draft.kasPerusahaanPct || 0) +
          Number(draft.operasionalPct || 0)
      ),
    [draft]
  );

  const isTotalValid = Math.abs(totalPct - 100) < 0.01;
  const pctDiff = roundTwo(totalPct - 100);
  const effectiveConfig = isTotalValid ? draft : config;

  const isDirty = useMemo(
    () =>
      Math.abs(draft.komisarisPct - config.komisarisPct) > 0.001 ||
      Math.abs(draft.direksiPct - config.direksiPct) > 0.001 ||
      Math.abs(draft.kasPerusahaanPct - config.kasPerusahaanPct) > 0.001 ||
      Math.abs(draft.operasionalPct - config.operasionalPct) > 0.001,
    [draft, config]
  );

  // Filtered period metrics (for Ringkasan & Grafik)
  const metrics = useMemo(() => {
    const totalIncome = filteredOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
    const totalExpense = filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const netProfit = totalIncome - totalExpense;
    const distributable = Math.max(0, netProfit);
    const marginPct = totalIncome > 0 ? roundTwo((netProfit / totalIncome) * 100) : 0;
    return { totalIncome, totalExpense, netProfit, distributable, marginPct };
  }, [filteredOrders, filteredExpenses]);

  // Bank BCA separation balances synced strictly with selected year's Summary & Charts (TOTAL ${year})
  const yearWithdrawals = useMemo(
    () => withdrawals.filter((w) => (w.date || '').startsWith(`${year}-`)),
    [withdrawals, year]
  );

  const bankBalances = useMemo(() => {
    const yearOrders = allOrders.filter((o) => (o.date || '').startsWith(`${year}-`));
    const yearExpenses = allExpenses.filter((e) => (e.date || '').startsWith(`${year}-`));
    const totalCashIn = yearOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
    const totalCashOut = yearExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const grossBankBalance = totalCashIn - totalCashOut;
    const distributableBase = Math.max(0, grossBankBalance);

    const komisarisAlloc = Math.round(
      (distributableBase * Number(config.komisarisPct || 0)) / 100
    );
    const direksiAlloc = Math.round(
      (distributableBase * Number(config.direksiPct || 0)) / 100
    );
    const cashOpsAlloc =
      grossBankBalance > 0
        ? Math.max(0, grossBankBalance - komisarisAlloc - direksiAlloc)
        : grossBankBalance;

    const komisarisWithdrawn = yearWithdrawals
      .filter((w) => w.recipient === 'Komisaris')
      .reduce((s, w) => s + Number(w.amount || 0), 0);
    const direksiWithdrawn = yearWithdrawals
      .filter((w) => w.recipient === 'Direksi')
      .reduce((s, w) => s + Number(w.amount || 0), 0);
    const totalWithdrawn = komisarisWithdrawn + direksiWithdrawn;

    const komisarisBalance = Math.max(0, komisarisAlloc - komisarisWithdrawn);
    const direksiBalance = Math.max(0, direksiAlloc - direksiWithdrawn);
    const totalBcaBalance = grossBankBalance - totalWithdrawn;
    const cashOpsPct = roundTwo(
      Number(config.kasPerusahaanPct || 0) + Number(config.operasionalPct || 0)
    );

    return {
      totalCashIn,
      totalCashOut,
      grossBankBalance,
      cashOpsAlloc,
      cashOpsPct,
      komisarisAlloc,
      direksiAlloc,
      komisarisWithdrawn,
      direksiWithdrawn,
      totalWithdrawn,
      komisarisBalance,
      direksiBalance,
      totalBcaBalance,
    };
  }, [allOrders, allExpenses, config, yearWithdrawals, year]);

  const activeKomisaris = useMemo(
    () => employees.filter((e) => e.status === 'Aktif' && e.role === 'Komisaris'),
    [employees]
  );

  const activeDireksi = useMemo(
    () => employees.filter((e) => e.status === 'Aktif' && e.role === 'Direktur Utama'),
    [employees]
  );

  const allocationRows = useMemo(() => {
    return ALLOCATION_ITEMS.map((item) => {
      const pct = Number(draft[item.key] || 0);
      const amount = Math.round((metrics.distributable * pct) / 100);
      let recipients: Employee[] = [];
      if (item.key === 'komisarisPct') recipients = activeKomisaris;
      else if (item.key === 'direksiPct') recipients = activeDireksi;
      const perPerson = recipients.length > 0 ? Math.round(amount / recipients.length) : 0;
      return {
        ...item,
        pct,
        amount,
        recipients,
        perPerson,
      };
    });
  }, [draft, metrics.distributable, activeKomisaris, activeDireksi]);

  const donutData = useMemo(
    () =>
      allocationRows.map((row) => ({
        name: row.shortLabel,
        fullName: row.label,
        pct: row.pct,
        value: Math.max(0, row.pct),
        amount: row.amount,
        color: row.color,
      })),
    [allocationRows]
  );

  const barData = useMemo(
    () =>
      allocationRows.map((row) => ({
        name: row.shortLabel,
        fullName: row.label,
        nominal: row.amount,
        pct: row.pct,
        color: row.color,
      })),
    [allocationRows]
  );

  const bankComparisonData = useMemo(
    () => [
      {
        name: 'Cash & Ops',
        Hak: Math.max(0, bankBalances.cashOpsAlloc),
        Diambil: 0,
        Sisa: Math.max(0, bankBalances.cashOpsAlloc),
      },
      {
        name: 'Komisaris',
        Hak: bankBalances.komisarisAlloc,
        Diambil: bankBalances.komisarisWithdrawn,
        Sisa: bankBalances.komisarisBalance,
      },
      {
        name: 'Direksi',
        Hak: bankBalances.direksiAlloc,
        Diambil: bankBalances.direksiWithdrawn,
        Sisa: bankBalances.direksiBalance,
      },
    ],
    [bankBalances]
  );

  const bankDonutData = useMemo(
    () => [
      {
        name: 'Cash & Operasional',
        value: Math.max(0, bankBalances.cashOpsAlloc),
        color: '#059669',
      },
      {
        name: 'Saldo Komisaris',
        value: Math.max(0, bankBalances.komisarisBalance),
        color: '#04244F',
      },
      {
        name: 'Saldo Direksi',
        value: Math.max(0, bankBalances.direksiBalance),
        color: '#008FA8',
      },
    ],
    [bankBalances]
  );

  const monthlyData = useMemo(() => {
    const rev = Array(12).fill(0);
    const exp = Array(12).fill(0);

    allOrders.forEach((o) => {
      const [y, m] = (o.date || '').split('-');
      if (y === year) {
        const idx = parseInt(m, 10) - 1;
        if (idx >= 0 && idx < 12) rev[idx] += Number(o.paidAmount || 0);
      }
    });

    allExpenses.forEach((e) => {
      const [y, m] = (e.date || '').split('-');
      if (y === year) {
        const idx = parseInt(m, 10) - 1;
        if (idx >= 0 && idx < 12) exp[idx] += Number(e.amount || 0);
      }
    });

    return MONTH_SHORT.map((short, idx) => {
      const income = rev[idx];
      const expense = exp[idx];
      const net = income - expense;
      const dist = Math.max(0, net);
      return {
        bulan: short,
        fullBulan: MONTH_FULL[idx] || short,
        income,
        expense,
        netProfit: net,
        Komisaris: Math.round((dist * Number(draft.komisarisPct || 0)) / 100),
        Direksi: Math.round((dist * Number(draft.direksiPct || 0)) / 100),
        Kas: Math.round((dist * Number(draft.kasPerusahaanPct || 0)) / 100),
        Operasional: Math.round((dist * Number(draft.operasionalPct || 0)) / 100),
      };
    });
  }, [allOrders, allExpenses, year, draft]);

  const annualTotals = useMemo(
    () =>
      monthlyData.reduce(
        (acc, r) => ({
          income: acc.income + r.income,
          expense: acc.expense + r.expense,
          netProfit: acc.netProfit + r.netProfit,
          Komisaris: acc.Komisaris + r.Komisaris,
          Direksi: acc.Direksi + r.Direksi,
          Kas: acc.Kas + r.Kas,
          Operasional: acc.Operasional + r.Operasional,
        }),
        { income: 0, expense: 0, netProfit: 0, Komisaris: 0, Direksi: 0, Kas: 0, Operasional: 0 }
      ),
    [monthlyData]
  );

  const filteredWithdrawals = useMemo(() => {
    const sorted = [...yearWithdrawals].sort((a, b) => {
      const dateDiff = (b.date || '').localeCompare(a.date || '');
      if (dateDiff !== 0) return dateDiff;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    if (wdFilter === 'ALL') return sorted;
    return sorted.filter((w) => w.recipient === wdFilter);
  }, [yearWithdrawals, wdFilter]);

  const filteredWdTotal = useMemo(
    () => filteredWithdrawals.reduce((s, w) => s + Number(w.amount || 0), 0),
    [filteredWithdrawals]
  );

  const handleFieldChange = (key: PctFieldKey, rawValue: string) => {
    const parsed = rawValue === '' ? 0 : parseFloat(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clamped = roundTwo(Math.min(100, Math.max(0, parsed)));
    setDraft((prev) => ({ ...prev, [key]: clamped }));
  };

  const handleNormalize = () => {
    if (totalPct <= 0) {
      setDraft({ ...DEFAULT_PROFIT_SHARE });
      return;
    }
    const factor = 100 / totalPct;
    const k = roundTwo(draft.komisarisPct * factor);
    const d = roundTwo(draft.direksiPct * factor);
    const kas = roundTwo(draft.kasPerusahaanPct * factor);
    const ops = roundTwo(Math.max(0, 100 - k - d - kas));
    setDraft({
      komisarisPct: k,
      direksiPct: d,
      kasPerusahaanPct: kas,
      operasionalPct: ops,
    });
  };

  const handleResetDefault = () => setDraft({ ...DEFAULT_PROFIT_SHARE });

  const handleDiscard = () => {
    setDraft({
      komisarisPct: config.komisarisPct,
      direksiPct: config.direksiPct,
      kasPerusahaanPct: config.kasPerusahaanPct,
      operasionalPct: config.operasionalPct,
    });
  };

  const handleSave = async () => {
    if (!isTotalValid || saving) return;
    setSaving(true);
    try {
      await onSaveConfig({
        komisarisPct: roundTwo(draft.komisarisPct),
        direksiPct: roundTwo(draft.direksiPct),
        kasPerusahaanPct: roundTwo(draft.kasPerusahaanPct),
        operasionalPct: roundTwo(draft.operasionalPct),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportProfitSharePDF(
        settings,
        {
          ...effectiveConfig,
          updatedAt: config.updatedAt,
          updatedBy: config.updatedBy,
        },
        allOrders,
        allExpenses,
        filteredOrders,
        filteredExpenses,
        employees,
        periodLabel,
        year,
        month,
        withdrawals
      );
    } finally {
      setExporting(false);
    }
  };

  const openWithdrawal = (recipient: ProfitShareRecipient = 'Komisaris') => {
    setModalInitialRecipient(recipient);
    setShowWithdrawalModal(true);
  };

  const subTabs: Array<{
    id: SubTabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Ringkasan & Grafik', icon: BarChart3 },
    { id: 'bank', label: 'Saldo Bank & Pengambilan', icon: Building2 },
    { id: 'scheme', label: 'Skema Persentase', icon: SlidersHorizontal },
  ];

  const totalBankPiePositive =
    bankBalances.cashOpsAlloc > 0 ||
    bankBalances.komisarisBalance > 0 ||
    bankBalances.direksiBalance > 0;

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      {/* Executive Header */}
      <motion.section
        variants={fadeUpItem}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-[#008FA8]" />
            <span>Khusus Jajaran Direksi</span>
            <span aria-hidden="true">·</span>
            <span>{periodLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              Diperbarui {formatUpdatedTimestamp(config.updatedAt)}
              {config.updatedBy ? ` oleh ${config.updatedBy}` : ''}
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-[28px] font-bold text-[#04244F] tracking-tight leading-tight">
            {settings.menus.profitShare || 'Pembagian Hasil'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Distribusi laba bersih, pemisahan saldo Bank BCA, serta pencatatan pengambilan profit sharing Komisaris & Direksi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <motion.button
            type="button"
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => openWithdrawal('Komisaris')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#008FA8] hover:bg-[#00778D] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Pengambilan</span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={handleExportPdf}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Download className="w-4 h-4 text-[#5CE1F0]" />
            <span>{exporting ? 'Menyiapkan PDF...' : 'Unduh PDF'}</span>
          </motion.button>
        </div>
      </motion.section>

      {/* Clean 3-Tab Segmented Navigation */}
      <motion.div variants={fadeUpItem} className="overflow-x-auto">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#DCE6F0] rounded-2xl">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-white'
                    : 'text-slate-600 hover:text-[#04244F] hover:bg-[#F3F7FB]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="ps-subtab-pill"
                    transition={MOTION_SPRING}
                    className="absolute inset-0 bg-[#04244F] rounded-xl"
                  />
                )}
                <Icon className={`relative z-10 w-3.5 h-3.5 ${active ? 'text-[#5CE1F0]' : ''}`} />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </motion.div>

      <AnimatePresence mode="wait">
        {/* ================= TAB 1: RINGKASAN & GRAFIK ================= */}
        {subTab === 'overview' && (
          <motion.div
            key="tab-overview"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: MOTION_EASE }}
            className="space-y-5"
          >
            {/* Top Executive KPI Strip */}
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="csc-card-navy rounded-2xl p-5 text-white flex flex-col justify-between min-h-[132px]">
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-sky-100/90">
                    {metrics.netProfit >= 0 ? 'Net Profit (Laba Bersih)' : 'Rugi Bersih'}
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    {metrics.netProfit >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-[#5CE1F0]" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-300" />
                    )}
                  </div>
                </div>
                <div className="relative z-10 mt-3">
                  <div className="font-mono tabular-nums text-2xl font-bold tracking-tight">
                    <AnimatedCounter value={metrics.netProfit} formatter={(n) => formatRp(n)} />
                  </div>
                  <div className="mt-1 text-[11.5px] text-sky-100/80 tabular-nums">
                    Margin {metrics.marginPct}% · {periodLabel}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#DCE6F0] p-5 flex flex-col justify-between min-h-[132px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-600">Total Pemasukan Kas</span>
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-emerald-700" />
                  </div>
                </div>
                <div className="mt-3">
                  <div className="font-mono tabular-nums text-2xl font-bold text-[#04244F] tracking-tight">
                    <AnimatedCounter value={metrics.totalIncome} formatter={(n) => formatRp(n)} />
                  </div>
                  <div className="mt-1 text-[11.5px] text-slate-500 tabular-nums">
                    {filteredOrders.length} transaksi invoice
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#DCE6F0] p-5 flex flex-col justify-between min-h-[132px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-600">Total Pengeluaran</span>
                  <div className="w-9 h-9 rounded-xl bg-rose-50 flex items-center justify-center shrink-0">
                    <Receipt className="w-4 h-4 text-rose-700" />
                  </div>
                </div>
                <div className="mt-3">
                  <div className="font-mono tabular-nums text-2xl font-bold text-[#04244F] tracking-tight">
                    <AnimatedCounter value={metrics.totalExpense} formatter={(n) => formatRp(n)} />
                  </div>
                  <div className="mt-1 text-[11.5px] text-slate-500 tabular-nums">
                    {filteredExpenses.length} catatan pengeluaran
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#DCE6F0] p-5 flex flex-col justify-between min-h-[132px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-600">Dana Siap Dibagikan</span>
                  <div className="w-9 h-9 rounded-xl bg-[#E6F7FA] flex items-center justify-center shrink-0">
                    <Scale className="w-4 h-4 text-[#008FA8]" />
                  </div>
                </div>
                <div className="mt-3">
                  <div className="font-mono tabular-nums text-2xl font-bold text-[#008FA8] tracking-tight">
                    <AnimatedCounter value={metrics.distributable} formatter={(n) => formatRp(n)} />
                  </div>
                  <div className="mt-1 text-[11.5px] text-slate-500">
                    {metrics.netProfit > 0 ? 'Siap didistribusikan' : 'Menunggu laba positif'}
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Bank BCA Separation Banner */}
            <section className="bg-white rounded-2xl border border-[#DCE6F0] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5 text-emerald-700" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-500 truncate">
                    Total Saldo di Bank BCA · Total {year} · {settings.bankAccount || 'Bank BCA'}
                  </div>
                  <div className="font-mono tabular-nums text-xl font-bold text-[#04244F] mt-0.5">
                    {formatRp(bankBalances.totalBcaBalance)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <div>
                  <span className="text-slate-500">Cash & Ops</span>
                  <div className="font-mono tabular-nums font-bold text-emerald-700">
                    {formatRp(bankBalances.cashOpsAlloc)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Komisaris</span>
                  <div className="font-mono tabular-nums font-bold text-[#04244F]">
                    {formatRp(bankBalances.komisarisBalance)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Direksi</span>
                  <div className="font-mono tabular-nums font-bold text-[#008FA8]">
                    {formatRp(bankBalances.direksiBalance)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('bank')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3F7FB] hover:bg-[#E6F7FA] text-[#04244F] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Kelola Saldo & Pengambilan</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#008FA8]" />
                </button>
              </div>
            </section>

            {metrics.netProfit <= 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 flex items-start gap-3 text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div className="text-xs leading-relaxed">
                  <span className="font-semibold">
                    Belum ada laba bersih positif pada {periodLabel}.
                  </span>{' '}
                  Nominal pembagian periode ini ditampilkan Rp 0 hingga terdapat pemasukan melebihi pengeluaran.
                </div>
              </div>
            )}

            {/* 4 Stakeholder Allocation Cards */}
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {allocationRows.map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.key}
                    className="bg-white rounded-2xl border border-[#DCE6F0] p-5 flex flex-col justify-between transition-colors hover:border-[#A8D8E6]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl ${row.iconBg} flex items-center justify-center shrink-0`}
                        >
                          <Icon className={`w-5 h-5 ${row.iconText}`} />
                        </div>
                        <div className="text-right font-mono tabular-nums text-xl font-bold text-[#04244F]">
                          {row.pct}%
                        </div>
                      </div>

                      <h2 className="mt-4 text-sm font-bold text-[#04244F] leading-snug">
                        {row.label}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                        {row.description}
                      </p>

                      <div className="mt-4 font-mono tabular-nums text-xl font-bold text-[#04244F] tracking-tight">
                        {formatRp(row.amount)}
                      </div>

                      <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <motion.div
                          initial={false}
                          animate={{ scaleX: Math.min(1, Math.max(0, row.pct / 100)) }}
                          transition={{ duration: 0.35, ease: MOTION_EASE }}
                          style={{ transformOrigin: '0% 50%' }}
                          className={`h-full w-full rounded-full ${row.barClass}`}
                        />
                      </div>
                    </div>

                    <div className="mt-3.5 pt-3 border-t border-slate-100 text-[11.5px] text-slate-600 min-h-[34px]">
                      {row.key === 'komisarisPct' || row.key === 'direksiPct' ? (
                        row.recipients.length > 0 ? (
                          <div className="space-y-0.5">
                            <div
                              className="truncate font-medium text-slate-700"
                              title={row.recipients.map((r) => r.name).join(', ')}
                            >
                              {row.recipients.map((r) => r.name).join(', ')}
                            </div>
                            {row.recipients.length > 1 && (
                              <div className="font-mono tabular-nums text-[11px] text-slate-500">
                                {formatRp(row.perPerson)} / orang ({row.recipients.length} pejabat)
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum ada pejabat aktif tercatat</span>
                        )
                      ) : (
                        <span className="text-slate-500">
                          {row.key === 'kasPerusahaanPct'
                            ? 'Digabung ke saldo Cash & Operasional'
                            : 'Digabung ke saldo Cash & Operasional'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Charts Grid */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Donut Chart */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-[#DCE6F0] p-5 sm:p-6 flex flex-col">
                <div className="pb-3 border-b border-slate-100">
                  <h2 className="text-base font-bold text-[#04244F]">
                    Komposisi Pembagian Net Profit
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Proporsi distribusi · {periodLabel}
                  </p>
                </div>
                <div className="relative flex-1 min-h-[250px] mt-2">
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={
                          totalPct > 0
                            ? donutData
                            : [
                                {
                                  name: 'Kosong',
                                  fullName: 'Kosong',
                                  pct: 100,
                                  value: 100,
                                  amount: 0,
                                  color: '#E2E8F0',
                                },
                              ]
                        }
                        dataKey="value"
                        nameKey="fullName"
                        cx="50%"
                        cy="50%"
                        innerRadius={68}
                        outerRadius={98}
                        paddingAngle={2}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        {(totalPct > 0 ? donutData : [{ color: '#E2E8F0' }]).map((entry, idx) => (
                          <Cell key={`slice-${idx}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(_value, _name, item) => {
                          const p = item?.payload as { pct?: number; amount?: number } | undefined;
                          if (!p || p.pct === undefined) return ['-', ''];
                          return [`${p.pct}% (${formatRp(p.amount || 0)})`, 'Alokasi'];
                        }}
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #DCE6F0',
                          boxShadow: '0 8px 24px -8px rgba(4, 36, 79, 0.16)',
                          fontSize: 12,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    <span className="text-[11px] font-medium text-slate-500">Net Profit</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#04244F] mt-0.5">
                      {formatRpCompact(metrics.distributable)}
                    </span>
                    <span className="text-[10.5px] text-slate-400 tabular-nums mt-0.5">
                      Total {totalPct}%
                    </span>
                  </div>
                </div>
                <div className="mt-2 pt-3 border-t border-slate-100 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  {allocationRows.map((row) => (
                    <div key={row.key} className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="text-slate-700 truncate">{row.shortLabel}</span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-[#04244F] shrink-0">
                        {row.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bar Comparison */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-[#DCE6F0] p-5 sm:p-6">
                <div className="pb-3 border-b border-slate-100 mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#04244F]">
                      Perbandingan Nominal per Pos
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Nilai pembagian aktual dalam Rupiah · {periodLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubTab('scheme')}
                    className="text-xs font-semibold text-[#008FA8] hover:text-[#04244F] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Ubah Persentase
                  </button>
                </div>
                <div className="h-[270px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF3" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: '#475569', fontSize: 12, fontWeight: 500 }}
                        axisLine={{ stroke: '#DCE6F0' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) => formatRpCompact(Number(v))}
                        tick={{ fill: '#64748B', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        width={54}
                      />
                      <Tooltip
                        cursor={{ fill: '#F3F7FB' }}
                        formatter={(val) => [formatRp(Number(val)), 'Nominal']}
                        labelFormatter={(label) => {
                          const match = barData.find((d) => d.name === label);
                          return match ? `${match.fullName} (${match.pct}%)` : String(label);
                        }}
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #DCE6F0',
                          boxShadow: '0 8px 24px -8px rgba(4, 36, 79, 0.16)',
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="nominal" radius={[8, 8, 0, 0]} maxBarSize={64}>
                        {barData.map((entry, idx) => (
                          <Cell key={`bar-${idx}`} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Annual Stacked Trend */}
            <section className="bg-white rounded-2xl border border-[#DCE6F0] p-5 sm:p-6">
              <div className="pb-3 border-b border-slate-100 mb-4">
                <h2 className="text-base font-bold text-[#04244F]">
                  Tren Pembagian Hasil Tahun {year}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Distribusi bulanan Komisaris, Direksi, Kas & Operasional terhadap Net Profit
                </p>
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={monthlyData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF3" vertical={false} />
                    <XAxis
                      dataKey="bulan"
                      tick={{ fill: '#475569', fontSize: 11.5 }}
                      axisLine={{ stroke: '#DCE6F0' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatRpCompact(Number(v))}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={54}
                    />
                    <Tooltip
                      formatter={(value, name) => [formatRp(Number(value)), String(name)]}
                      labelFormatter={(label) => {
                        const row = monthlyData.find((d) => d.bulan === label);
                        return row ? `${row.fullBulan} ${year}` : `${label} ${year}`;
                      }}
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid #DCE6F0',
                        boxShadow: '0 8px 24px -8px rgba(4, 36, 79, 0.16)',
                        fontSize: 12,
                      }}
                    />
                    <Legend iconType="square" wrapperStyle={{ fontSize: 11.5, paddingTop: 6 }} />
                    <Bar dataKey="Komisaris" stackId="dist" fill="#04244F" maxBarSize={32} />
                    <Bar dataKey="Direksi" stackId="dist" fill="#008FA8" maxBarSize={32} />
                    <Bar dataKey="Kas" stackId="dist" fill="#059669" maxBarSize={32} />
                    <Bar
                      dataKey="Operasional"
                      stackId="dist"
                      fill="#D97706"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={32}
                    />
                    <Line
                      type="monotone"
                      dataKey="netProfit"
                      name="Net Profit"
                      stroke="#021836"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#00B8D4', stroke: '#021836', strokeWidth: 1.5 }}
                      activeDot={{ r: 5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Monthly Recap Table */}
            <section className="bg-white rounded-2xl border border-[#DCE6F0] overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#04244F]">
                    Rekapitulasi Distribusi Bulanan {year}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Menggunakan persentase aktif · Bulan rugi bersih otomatis dihitung Rp 0
                  </p>
                </div>
                <div className="font-mono tabular-nums text-xs font-semibold text-slate-600">
                  Total Laba {year}:{' '}
                  <span className={annualTotals.netProfit >= 0 ? 'text-[#04244F]' : 'text-rose-700'}>
                    {formatRp(annualTotals.netProfit)}
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F3F7FB] border-b border-[#DCE6F0] text-slate-600 font-semibold">
                      <th className="text-left px-4 py-3 whitespace-nowrap">Bulan</th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">Pemasukan</th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">Pengeluaran</th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">Net Profit</th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">
                        Komisaris ({draft.komisarisPct}%)
                      </th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">
                        Direksi ({draft.direksiPct}%)
                      </th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">
                        Kas ({draft.kasPerusahaanPct}%)
                      </th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">
                        Operasional ({draft.operasionalPct}%)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyData.map((r, idx) => {
                      const isSelectedMonth = month !== 'ALL' && parseInt(month, 10) - 1 === idx;
                      return (
                        <tr
                          key={r.bulan}
                          className={`transition-colors hover:bg-[#F7FAFC] ${
                            isSelectedMonth ? 'bg-[#E6F7FA]/55 font-medium' : ''
                          }`}
                        >
                          <td className="px-4 py-2.5 text-[#04244F] font-semibold whitespace-nowrap">
                            {r.fullBulan}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatRp(r.income)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatRp(r.expense)}
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              r.netProfit < 0
                                ? 'text-rose-700'
                                : r.netProfit > 0
                                ? 'text-[#04244F]'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatRp(r.netProfit)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#04244F] whitespace-nowrap">
                            {formatRp(r.Komisaris)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#008FA8] whitespace-nowrap">
                            {formatRp(r.Direksi)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {formatRp(r.Kas)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                            {formatRp(r.Operasional)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#04244F] text-white font-semibold">
                      <td className="px-4 py-3 whitespace-nowrap">TOTAL {year}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRp(annualTotals.income)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRp(annualTotals.expense)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRp(annualTotals.netProfit)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#7DE8F5] whitespace-nowrap">
                        {formatRp(annualTotals.Komisaris)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#7DE8F5] whitespace-nowrap">
                        {formatRp(annualTotals.Direksi)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                        {formatRp(annualTotals.Kas)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-300 whitespace-nowrap">
                        {formatRp(annualTotals.Operasional)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </motion.div>
        )}

        {/* ================= TAB 2: SALDO BANK & PENGAMBILAN ================= */}
        {subTab === 'bank' && (
          <motion.div
            key="tab-bank"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: MOTION_EASE }}
            className="space-y-5"
          >
            {/* Hero Total Saldo Bank BCA + 3 Separated Bank Pockets */}
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
              <div className="xl:col-span-5 csc-card-navy rounded-2xl p-6 text-white flex flex-col justify-between">
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-sky-100/90">
                      Total Keseluruhan Saldo di Bank BCA · Tahun {year}
                    </span>
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5 text-[#5CE1F0]" />
                    </div>
                  </div>
                  <div className="mt-4 font-mono tabular-nums text-3xl sm:text-[34px] font-bold tracking-tight leading-none">
                    <AnimatedCounter
                      value={bankBalances.totalBcaBalance}
                      formatter={(n) => formatRp(n)}
                    />
                  </div>
                  <div className="mt-2.5 text-xs text-sky-100/80">
                    {settings.bankAccount || 'Rekening Resmi Bank BCA'} · Otomatis dari Summary & Charts Total {year}
                  </div>
                </div>

                <div className="relative z-10 mt-6 pt-4 border-t border-white/15 grid grid-cols-3 gap-3 text-[11px]">
                  <div>
                    <div className="text-sky-200/75">Total Masuk</div>
                    <div className="font-mono tabular-nums font-semibold text-white mt-0.5">
                      {formatRpCompact(bankBalances.totalCashIn)}
                    </div>
                  </div>
                  <div>
                    <div className="text-sky-200/75">Pengeluaran</div>
                    <div className="font-mono tabular-nums font-semibold text-rose-200 mt-0.5">
                      −{formatRpCompact(bankBalances.totalCashOut)}
                    </div>
                  </div>
                  <div>
                    <div className="text-sky-200/75">Diambil</div>
                    <div className="font-mono tabular-nums font-semibold text-[#7DE8F5] mt-0.5">
                      −{formatRpCompact(bankBalances.totalWithdrawn)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Pocket 1: Cash Perusahaan + Operasional */}
                <div className="bg-white rounded-2xl border border-[#DCE6F0] p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                        <Landmark className="w-4 h-4 text-emerald-700" />
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold text-emerald-700">
                        {bankBalances.cashOpsPct}%
                      </span>
                    </div>
                    <h2 className="mt-3.5 text-sm font-bold text-[#04244F] leading-snug">
                      Cash Perusahaan + Operasional
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-slate-500">
                      Kas ({config.kasPerusahaanPct}%) + Operasional ({config.operasionalPct}%) · Basis Total {year}
                    </p>
                    <div className="mt-3.5 font-mono tabular-nums text-xl font-bold text-emerald-700">
                      {formatRp(bankBalances.cashOpsAlloc)}
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                    Dana operasional tetap utuh saat pembagian profit diambil.
                  </div>
                </div>

                {/* Pocket 2: Profit Sharing Komisaris */}
                <div className="bg-white rounded-2xl border border-[#DCE6F0] p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-9 h-9 rounded-xl bg-[#E8EEF5] flex items-center justify-center shrink-0">
                        <Crown className="w-4 h-4 text-[#04244F]" />
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#04244F]">
                        {config.komisarisPct}%
                      </span>
                    </div>
                    <h2 className="mt-3.5 text-sm font-bold text-[#04244F] leading-snug">
                      Profit Sharing Komisaris
                    </h2>
                    <div className="mt-1 space-y-0.5 text-[11px] text-slate-500 tabular-nums font-mono">
                      <div>Hak: {formatRp(bankBalances.komisarisAlloc)}</div>
                      <div>Diambil: −{formatRp(bankBalances.komisarisWithdrawn)}</div>
                    </div>
                    <div className="mt-3 font-mono tabular-nums text-xl font-bold text-[#04244F]">
                      {formatRp(bankBalances.komisarisBalance)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openWithdrawal('Komisaris')}
                    className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#5CE1F0]" />
                    <span>Ambil Saldo</span>
                  </button>
                </div>

                {/* Pocket 3: Profit Sharing Direksi */}
                <div className="bg-white rounded-2xl border border-[#DCE6F0] p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-9 h-9 rounded-xl bg-[#E6F7FA] flex items-center justify-center shrink-0">
                        <Briefcase className="w-4 h-4 text-[#008FA8]" />
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#008FA8]">
                        {config.direksiPct}%
                      </span>
                    </div>
                    <h2 className="mt-3.5 text-sm font-bold text-[#04244F] leading-snug">
                      Profit Sharing Direksi
                    </h2>
                    <div className="mt-1 space-y-0.5 text-[11px] text-slate-500 tabular-nums font-mono">
                      <div>Hak: {formatRp(bankBalances.direksiAlloc)}</div>
                      <div>Diambil: −{formatRp(bankBalances.direksiWithdrawn)}</div>
                    </div>
                    <div className="mt-3 font-mono tabular-nums text-xl font-bold text-[#008FA8]">
                      {formatRp(bankBalances.direksiBalance)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openWithdrawal('Direksi')}
                    className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#008FA8] hover:bg-[#00778D] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Ambil Saldo</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Bank Separation Charts */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 bg-white rounded-2xl border border-[#DCE6F0] p-5 sm:p-6 flex flex-col">
                <div className="pb-3 border-b border-slate-100">
                  <h2 className="text-base font-bold text-[#04244F]">
                    Komposisi Saldo Bank BCA
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Pemisahan dana aktual dari Summary & Charts Total {year}
                  </p>
                </div>
                <div className="relative flex-1 min-h-[240px] mt-2">
                  <ResponsiveContainer width="100%" height={245}>
                    <PieChart>
                      <Pie
                        data={
                          totalBankPiePositive
                            ? bankDonutData
                            : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]
                        }
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={64}
                        outerRadius={94}
                        paddingAngle={2}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        {(totalBankPiePositive
                          ? bankDonutData
                          : [{ color: '#E2E8F0' }]
                        ).map((entry, idx) => (
                          <Cell key={`bank-slice-${idx}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => [formatRp(Number(val)), 'Saldo']}
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #DCE6F0',
                          boxShadow: '0 8px 24px -8px rgba(4, 36, 79, 0.16)',
                          fontSize: 12,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    <span className="text-[11px] font-medium text-slate-500">Saldo BCA</span>
                    <span className="font-mono tabular-nums text-base font-bold text-[#04244F] mt-0.5">
                      {formatRpCompact(bankBalances.totalBcaBalance)}
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                  {bankDonutData.map((d) => (
                    <div key={d.name} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: d.color }}
                        />
                        <span className="text-slate-700">{d.name}</span>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-[#04244F]">
                        {formatRp(d.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 bg-white rounded-2xl border border-[#DCE6F0] p-5 sm:p-6">
                <div className="pb-3 border-b border-slate-100 mb-4">
                  <h2 className="text-base font-bold text-[#04244F]">
                    Hak Akumulasi vs Pengambilan vs Sisa Saldo
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Monitoring pencairan saldo profit sharing terhadap total hak tahun {year}
                  </p>
                </div>
                <div className="h-[275px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={bankComparisonData}
                      margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF3" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: '#475569', fontSize: 12, fontWeight: 500 }}
                        axisLine={{ stroke: '#DCE6F0' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) => formatRpCompact(Number(v))}
                        tick={{ fill: '#64748B', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        width={54}
                      />
                      <Tooltip
                        formatter={(val, name) => [formatRp(Number(val)), String(name)]}
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #DCE6F0',
                          boxShadow: '0 8px 24px -8px rgba(4, 36, 79, 0.16)',
                          fontSize: 12,
                        }}
                      />
                      <Legend iconType="square" wrapperStyle={{ fontSize: 11.5, paddingTop: 6 }} />
                      <Bar dataKey="Hak" name="Hak Akumulasi" fill="#04244F" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Bar dataKey="Diambil" name="Sudah Diambil" fill="#D97706" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Bar dataKey="Sisa" name="Sisa di Bank" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Riwayat Pengambilan Profit Sharing */}
            <section className="bg-white rounded-2xl border border-[#DCE6F0] overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#04244F]">
                    Riwayat Pengambilan Profit Sharing ({year})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {filteredWithdrawals.length} transaksi · Total {formatRp(filteredWdTotal)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 p-1 bg-[#F3F7FB] rounded-xl">
                    {(
                      [
                        { id: 'ALL', label: 'Semua' },
                        { id: 'Komisaris', label: 'Komisaris' },
                        { id: 'Direksi', label: 'Direksi' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setWdFilter(f.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          wdFilter === f.id
                            ? 'bg-white text-[#04244F] shadow-xs'
                            : 'text-slate-600 hover:text-[#04244F]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openWithdrawal(wdFilter === 'Direksi' ? 'Direksi' : 'Komisaris')
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#5CE1F0]" />
                    <span>Input Pengambilan</span>
                  </button>
                </div>
              </div>

              {filteredWithdrawals.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#F3F7FB] flex items-center justify-center mx-auto mb-3">
                    <Wallet className="w-6 h-6 text-slate-400" />
                  </div>
                  <div className="text-sm font-semibold text-[#04244F]">
                    Belum ada catatan pengambilan profit sharing
                  </div>
                  <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                    Catat setiap pencairan saldo Komisaris atau Direksi agar pemisahan saldo di Bank BCA selalu akurat.
                  </p>
                  <button
                    type="button"
                    onClick={() => openWithdrawal('Komisaris')}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#008FA8] hover:bg-[#00778D] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Catat Pengambilan Pertama</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#F3F7FB] border-b border-[#DCE6F0] text-slate-600 font-semibold">
                        <th className="text-left px-4 py-3 whitespace-nowrap">Tanggal</th>
                        <th className="text-left px-4 py-3 whitespace-nowrap">Pos</th>
                        <th className="text-left px-4 py-3 whitespace-nowrap">Nama Pejabat</th>
                        <th className="text-left px-4 py-3 whitespace-nowrap">Metode & Referensi</th>
                        <th className="text-left px-4 py-3 whitespace-nowrap">Catatan</th>
                        <th className="text-right px-4 py-3 whitespace-nowrap">Nominal</th>
                        <th className="text-center px-4 py-3 whitespace-nowrap w-16">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredWithdrawals.map((w) => (
                        <tr key={w.id} className="hover:bg-[#F7FAFC] transition-colors">
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap tabular-nums">
                            {formatDateId(w.date)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                w.recipient === 'Komisaris'
                                  ? 'text-[#04244F]'
                                  : 'text-[#008FA8]'
                              }`}
                            >
                              {w.recipient}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-[#04244F] whitespace-nowrap">
                            {w.recipientName}
                          </td>
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                            {w.method}
                            {w.referenceNo ? (
                              <span className="text-slate-400 font-mono"> · {w.referenceNo}</span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-slate-500 max-w-[220px] truncate">
                            {w.notes || '-'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#04244F] whitespace-nowrap">
                            {formatRp(w.amount)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => onDeleteWithdrawal(w)}
                              title="Hapus catatan pengambilan"
                              aria-label="Hapus catatan pengambilan"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </motion.div>
        )}

        {/* ================= TAB 3: SKEMA PERSENTASE ================= */}
        {subTab === 'scheme' && (
          <motion.div
            key="tab-scheme"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: MOTION_EASE }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
          >
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#DCE6F0] p-5 sm:p-6 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-[#008FA8]" />
                      <h2 className="text-base font-bold text-[#04244F]">
                        Atur Persentase Pembagian Hasil
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Perubahan di sini juga otomatis tersinkron dengan menu{' '}
                      <span className="font-semibold text-slate-700">
                        {settings.menus.settings}
                      </span>
                      . Total wajib tepat 100%.
                    </p>
                  </div>
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      isTotalValid ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {isTotalValid ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <AlertCircle className="w-4 h-4" />
                    )}
                    <span>
                      Total {totalPct}%
                      {!isTotalValid ? ` (${pctDiff > 0 ? '+' : ''}${pctDiff}%)` : ''}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 mt-1">
                  {allocationRows.map((row) => (
                    <div key={row.key} className="py-4">
                      <div className="flex items-center justify-between gap-4 mb-2">
                        <div className="min-w-0">
                          <label
                            htmlFor={`ps-${row.key}`}
                            className="text-sm font-semibold text-[#04244F] block truncate"
                          >
                            {row.label}
                          </label>
                          <span className="font-mono tabular-nums text-xs text-slate-500">
                            {formatRp(row.amount)} ({periodLabel})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            id={`ps-${row.key}`}
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            value={draft[row.key]}
                            onChange={(e) => handleFieldChange(row.key, e.target.value)}
                            className="w-20 px-2.5 py-1.5 text-right font-mono tabular-nums text-sm font-bold text-[#04244F] bg-[#F3F7FB] border border-[#DCE6F0] rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 focus:border-[#00B8D4]"
                          />
                          <span className="text-sm font-semibold text-slate-500 w-4">%</span>
                        </div>
                      </div>
                      <input
                        aria-label={`Persentase ${row.label}`}
                        type="range"
                        min={0}
                        max={100}
                        step={0.5}
                        value={draft[row.key]}
                        onChange={(e) => handleFieldChange(row.key, e.target.value)}
                        style={{ accentColor: row.color }}
                        className="w-full h-2 rounded-lg appearance-none bg-slate-100 cursor-pointer"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 mt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Default 30/30/30/10</span>
                  </button>
                  {!isTotalValid && (
                    <button
                      type="button"
                      onClick={handleNormalize}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#008FA8] bg-[#E6F7FA] hover:bg-[#D2EFF5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>Normalisasi ke 100%</span>
                    </button>
                  )}
                  {isDirty && (
                    <button
                      type="button"
                      onClick={handleDiscard}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-[#04244F] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Batalkan</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {isDirty && (
                    <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
                      Belum disimpan
                    </span>
                  )}
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    transition={MOTION_SPRING}
                    onClick={handleSave}
                    disabled={!isTotalValid || saving || !isDirty}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Save className="w-3.5 h-3.5 text-[#5CE1F0]" />
                    <span>{saving ? 'Menyimpan...' : 'Simpan Skema'}</span>
                  </motion.button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#DCE6F0] p-5 sm:p-6 flex flex-col justify-between">
              <div>
                <div className="pb-3 border-b border-slate-100">
                  <h2 className="text-base font-bold text-[#04244F]">
                    Simulasi Komposisi
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Pratinjau langsung porsi Cash & Operasional vs Komisaris vs Direksi
                  </p>
                </div>
                <div className="relative min-h-[240px] mt-2">
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie
                        data={
                          totalPct > 0
                            ? donutData
                            : [
                                {
                                  name: 'Kosong',
                                  fullName: 'Kosong',
                                  pct: 100,
                                  value: 100,
                                  amount: 0,
                                  color: '#E2E8F0',
                                },
                              ]
                        }
                        dataKey="value"
                        nameKey="fullName"
                        cx="50%"
                        cy="50%"
                        innerRadius={64}
                        outerRadius={94}
                        paddingAngle={2}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        {(totalPct > 0 ? donutData : [{ color: '#E2E8F0' }]).map((entry, idx) => (
                          <Cell key={`sim-slice-${idx}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(_v, _n, item) => {
                          const p = item?.payload as { pct?: number; amount?: number } | undefined;
                          if (!p || p.pct === undefined) return ['-', ''];
                          return [`${p.pct}% (${formatRp(p.amount || 0)})`, 'Simulasi'];
                        }}
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #DCE6F0',
                          fontSize: 12,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[11px] text-slate-500">Total</span>
                    <span
                      className={`font-mono tabular-nums text-xl font-bold ${
                        isTotalValid ? 'text-[#04244F]' : 'text-rose-700'
                      }`}
                    >
                      {totalPct}%
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-4 border-t border-slate-100 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Cash Perusahaan + Operasional</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700">
                    {roundTwo(Number(draft.kasPerusahaanPct) + Number(draft.operasionalPct))}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Profit Sharing Komisaris</span>
                  <span className="font-mono tabular-nums font-bold text-[#04244F]">
                    {draft.komisarisPct}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Profit Sharing Direksi</span>
                  <span className="font-mono tabular-nums font-bold text-[#008FA8]">
                    {draft.direksiPct}%
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Withdrawal Input Modal */}
      {showWithdrawalModal && (
        <WithdrawalModal
          initialRecipient={modalInitialRecipient}
          selectedYear={year}
          komisarisBalance={bankBalances.komisarisBalance}
          direksiBalance={bankBalances.direksiBalance}
          activeKomisaris={activeKomisaris}
          activeDireksi={activeDireksi}
          bankAccount={settings.bankAccount}
          onClose={() => setShowWithdrawalModal(false)}
          onSubmit={async (payload) => {
            await onCreateWithdrawal(payload);
            setShowWithdrawalModal(false);
            setSubTab('bank');
          }}
        />
      )}
    </motion.div>
  );
}

interface WithdrawalModalProps {
  initialRecipient: ProfitShareRecipient;
  selectedYear: string;
  komisarisBalance: number;
  direksiBalance: number;
  activeKomisaris: Employee[];
  activeDireksi: Employee[];
  bankAccount: string;
  onClose: () => void;
  onSubmit: (payload: WithdrawalFormPayload) => Promise<void>;
}

function WithdrawalModal({
  initialRecipient,
  selectedYear,
  komisarisBalance,
  direksiBalance,
  activeKomisaris,
  activeDireksi,
  bankAccount,
  onClose,
  onSubmit,
}: WithdrawalModalProps) {
  const [recipient, setRecipient] = useState<ProfitShareRecipient>(initialRecipient);
  const candidates = recipient === 'Komisaris' ? activeKomisaris : activeDireksi;
  const availableBalance = recipient === 'Komisaris' ? komisarisBalance : direksiBalance;

  const [recipientName, setRecipientName] = useState<string>(
    (initialRecipient === 'Komisaris' ? activeKomisaris : activeDireksi)[0]?.name || ''
  );
  const [date, setDate] = useState<string>(() => {
    const today = new Date().toISOString().slice(0, 10);
    return today.startsWith(`${selectedYear}-`) ? today : `${selectedYear}-12-31`;
  });
  const [amountStr, setAmountStr] = useState<string>('');
  const [method, setMethod] = useState<string>('Transfer Bank BCA');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const handleSelectRecipient = (next: ProfitShareRecipient) => {
    setRecipient(next);
    setError('');
    const list = next === 'Komisaris' ? activeKomisaris : activeDireksi;
    if (list.length > 0) setRecipientName(list[0].name);
    else setRecipientName('');
  };

  const amountNum = Math.round(Number(amountStr || 0));
  const remainingAfter = availableBalance - (Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0);

  const handleQuickPct = (ratio: number) => {
    setError('');
    setAmountStr(String(Math.floor(availableBalance * ratio)));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Masukkan nominal pengambilan lebih dari Rp 0.');
      return;
    }
    if (amountNum > availableBalance) {
      setError(
        `Nominal melebihi sisa saldo ${recipient} (${formatRp(availableBalance)}).`
      );
      return;
    }
    if (!recipientName.trim()) {
      setError('Nama pejabat penerima wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        recipient,
        recipientName: recipientName.trim(),
        date,
        amount: amountNum,
        method,
        ...(referenceNo.trim() ? { referenceNo: referenceNo.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengambilan profit sharing.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/60 backdrop-blur-[2px] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: MOTION_EASE }}
        className="w-full max-w-lg bg-white rounded-2xl border border-[#DCE6F0] shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#04244F] text-white flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Input Pengambilan Profit Sharing</h2>
            <p className="text-[11.5px] text-sky-100/80 mt-0.5 truncate">
              {bankAccount || 'Rekening Bank BCA'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-1.5 rounded-lg text-sky-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs">
          {/* Recipient Selector */}
          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">
              Pilih Sumber Saldo Profit Sharing
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'Komisaris' as const, bal: komisarisBalance, icon: Crown, activeCls: 'border-[#04244F] bg-[#E8EEF5] text-[#04244F]' },
                  { id: 'Direksi' as const, bal: direksiBalance, icon: Briefcase, activeCls: 'border-[#008FA8] bg-[#E6F7FA] text-[#008FA8]' },
                ] as const
              ).map(({ id, bal, icon: Icon, activeCls }) => {
                const selected = recipient === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectRecipient(id)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? activeCls
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      <Icon className="w-3.5 h-3.5" />
                      <span>{id}</span>
                    </div>
                    <div className="font-mono tabular-nums text-[11px] mt-1 font-semibold">
                      Sisa {formatRp(bal)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recipient Name + Quick Picks */}
          <div>
            <label className="font-semibold text-slate-700 block mb-1">
              Nama Penerima ({recipient})
            </label>
            <input
              type="text"
              required
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder={`Nama ${recipient} penerima pencairan`}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 focus:border-[#00B8D4]"
            />
            {candidates.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {candidates.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setRecipientName(emp.name)}
                    className="px-2.5 py-1 rounded-lg bg-[#F3F7FB] hover:bg-[#E6F7FA] text-[#04244F] text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    {emp.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Amount + Quick Ratio Buttons */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700">Nominal Pengambilan (Rp)</label>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                Maks {formatRp(availableBalance)}
              </span>
            </div>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={amountStr}
              onChange={(e) => {
                setAmountStr(e.target.value);
                setError('');
              }}
              placeholder="Contoh: 5000000"
              className="w-full px-3 py-2.5 font-mono tabular-nums text-sm font-bold text-[#04244F] border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 focus:border-[#00B8D4]"
            />
            {availableBalance > 0 && (
              <div className="flex items-center gap-1.5 mt-1.5">
                {[
                  { label: '25%', r: 0.25 },
                  { label: '50%', r: 0.5 },
                  { label: '75%', r: 0.75 },
                  { label: 'Ambil Semua', r: 1 },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => handleQuickPct(q.r)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-2 flex items-center justify-between text-[11.5px] px-3 py-2 rounded-xl bg-[#F3F7FB] text-slate-600">
              <span>Sisa saldo {recipient} setelah pengambilan</span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  remainingAfter < 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatRp(remainingAfter)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Tanggal</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Metode Pencairan</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30"
              >
                <option value="Transfer Bank BCA">Transfer Bank BCA</option>
                <option value="Tunai">Tunai</option>
                <option value="Cek / Giro">Cek / Giro</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                No. Referensi (Opsional)
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="No. bukti transfer BCA"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Catatan (Opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Keterangan pengambilan"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || availableBalance <= 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#5CE1F0]" />
              <span>{submitting ? 'Menyimpan...' : 'Simpan Pengambilan'}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
