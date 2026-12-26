import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Wallet,
  ShoppingBag,
  Clock,
  Target,
  TrendingUp,
  Download,
  FileText,
  Receipt as ReceiptIcon,
  Plus,
  BookOpen,
  HardDriveDownload,
  ArrowUpRight,
} from 'lucide-react';
import { AuditLog, CompanySettings, Expense, Order, TabKey } from '../types';
import {
  MONTH_SHORT,
  exportFinancialPDF,
  exportOrdersExcel,
  formatDateId,
  formatRp,
  formatRpCompact,
  getPeriodLabel,
  getStatusClass,
} from '../utils/format';
import {
  AnimatedCounter,
  MOTION_EASE,
  MOTION_SPRING,
  fadeUpItem,
  staggerContainer,
} from './MotionPrimitives';

interface DashboardViewProps {
  settings: CompanySettings;
  orders: Order[];
  expenses: Expense[];
  filteredOrders: Order[];
  filteredExpenses: Expense[];
  auditLogs: AuditLog[];
  month: string;
  year: string;
  isManager: boolean;
  isExecutive: boolean;
  onNavigate: (tab: TabKey) => void;
  onOpenNewInvoice: () => void;
  onOpenNewReceipt: () => void;
  onOpenQuickTx: () => void;
  onPreviewInvoice: (order: Order) => void;
  onDownloadBackup: () => void;
}

export default function DashboardView({
  settings,
  orders,
  expenses,
  filteredOrders,
  filteredExpenses,
  auditLogs,
  month,
  year,
  isExecutive,
  onNavigate,
  onOpenNewInvoice,
  onOpenNewReceipt,
  onOpenQuickTx,
  onPreviewInvoice,
  onDownloadBackup,
}: DashboardViewProps) {
  const periodLabel = getPeriodLabel(month, year);

  const metrics = useMemo(() => {
    const totalIncome = filteredOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
    const totalOrders = filteredOrders.length;
    const paidOrders = filteredOrders.filter((o) => o.status === 'Lunas').length;
    const totalReceivables = filteredOrders.reduce(
      (s, o) => s + Math.max(0, Number(o.total || 0) - Number(o.paidAmount || 0)),
      0
    );
    const totalExpense = filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const netProfit = totalIncome - totalExpense;
    const targetBase = Number(settings.monthlyTarget || 150000000) * (month === 'ALL' ? 12 : 1);
    const targetPct = targetBase > 0 ? Math.round((totalIncome / targetBase) * 100) : 0;
    return {
      totalIncome,
      totalOrders,
      paidOrders,
      totalReceivables,
      totalExpense,
      netProfit,
      targetBase,
      targetPct,
    };
  }, [filteredOrders, filteredExpenses, settings.monthlyTarget, month]);

  const chartData = useMemo(() => {
    const rev = Array(12).fill(0);
    const exp = Array(12).fill(0);

    orders.forEach((o) => {
      const [y, m] = (o.date || '').split('-');
      if (y === year) {
        const idx = parseInt(m, 10) - 1;
        if (idx >= 0 && idx < 12) rev[idx] += Number(o.paidAmount || 0);
      }
    });

    expenses.forEach((e) => {
      const [y, m] = (e.date || '').split('-');
      if (y === year) {
        const idx = parseInt(m, 10) - 1;
        if (idx >= 0 && idx < 12) exp[idx] += Number(e.amount || 0);
      }
    });

    return MONTH_SHORT.map((name, idx) => ({
      bulan: name,
      Pemasukan: rev[idx],
      Pengeluaran: exp[idx],
    }));
  }, [orders, expenses, year]);

  const kpis = [
    {
      label: 'Total Pemasukan',
      raw: metrics.totalIncome,
      formatter: (n: number) => formatRp(n),
      sub: periodLabel,
      icon: Wallet,
    },
    {
      label: 'Jumlah Pesanan',
      raw: metrics.totalOrders,
      formatter: (n: number) => `${n} Order`,
      sub: `${metrics.paidOrders} Lunas`,
      icon: ShoppingBag,
    },
    {
      label: 'Total Piutang',
      raw: metrics.totalReceivables,
      formatter: (n: number) => formatRp(n),
      sub: 'Belum terbayar',
      icon: Clock,
    },
    {
      label: 'Pencapaian Target',
      raw: metrics.targetPct,
      formatter: (n: number) => `${n}%`,
      sub: `Target ${formatRpCompact(metrics.targetBase)}`,
      icon: Target,
    },
    {
      label: 'Keuntungan Bersih',
      raw: metrics.netProfit,
      formatter: (n: number) => formatRp(n),
      sub: `Beban ${formatRpCompact(metrics.totalExpense)}`,
      icon: TrendingUp,
    },
  ];

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      {/* Header Row */}
      <motion.div variants={fadeUpItem} className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#04244F] tracking-tight">
            {settings.menus.dashboard} · {periodLabel}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ringkasan pemasukan, pesanan, piutang, pengeluaran, dan pencapaian target perusahaan.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => void exportOrdersExcel(filteredOrders, filteredExpenses, 'Dashboard', year, month, settings)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-[#E6F7FA] hover:border-[#B2E6F0] rounded-xl text-xs font-semibold text-[#04244F] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </motion.button>
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => void exportFinancialPDF(settings, filteredOrders, filteredExpenses, periodLabel, year, month)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-[#E6F7FA] hover:border-[#B2E6F0] rounded-xl text-xs font-semibold text-[#04244F] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </motion.button>
        </div>
      </motion.div>

      {/* 5 CSC Deep Navy KPI Cards with Hexagon Texture & Cyan Ribbon Accent */}
      <motion.div
        variants={fadeUpItem}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4"
      >
        {kpis.map((card) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              whileHover={{ y: -5, scale: 1.018 }}
              whileTap={{ scale: 0.975 }}
              transition={MOTION_SPRING}
              className="group csc-card-navy rounded-2xl p-4 text-white flex flex-col justify-between min-h-[136px] cursor-pointer"
            >
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-xs text-sky-100/90 font-medium">{card.label}</span>
                <div className="w-9 h-9 csc-hex-icon bg-[#00B8D4]/20 flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                  <Icon className="w-4 h-4 text-[#5CE1F0]" />
                </div>
              </div>
              <div className="relative z-10 mt-3 pb-1">
                <div className="text-lg font-bold tracking-tight tabular-nums leading-tight">
                  <AnimatedCounter value={card.raw} formatter={card.formatter} />
                </div>
                <div className="text-[11px] text-[#7DE8F5]/85 mt-1 tabular-nums">{card.sub}</div>
              </div>
            </motion.div>
          );
        })}
      </motion.div>

      {/* Target Progress Bar */}
      <motion.div
        variants={fadeUpItem}
        className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#B2E6F0] transition-colors"
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#04244F]">
            Realisasi Target Pendapatan ({periodLabel})
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {formatRp(metrics.totalIncome)} dari target {formatRp(metrics.targetBase)}
          </div>
        </div>
        <div className="flex-1 max-w-md flex items-center gap-3">
          <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: Math.min(1, Math.max(0, metrics.targetPct / 100)) }}
              transition={{ duration: 0.85, ease: MOTION_EASE }}
              style={{ transformOrigin: '0% 50%' }}
              className="h-full w-full csc-ribbon-line rounded-full"
            />
          </div>
          <span className="text-xs font-bold text-[#04244F] tabular-nums w-11 text-right">
            <AnimatedCounter value={metrics.targetPct} formatter={(n) => `${n}%`} />
          </span>
        </div>
      </motion.div>

      {/* Chart + Recent Activity */}
      <motion.div variants={fadeUpItem} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className={`${isExecutive ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-sm transition-shadow`}>
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#04244F]">
                Grafik Pendapatan & Pengeluaran ({year})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan arus kas masuk (Navy) dan keluar (Cyan) selama 12 bulan.
              </p>
            </div>
            <span className="text-xs text-[#008FA8] font-semibold tabular-nums shrink-0">Tahun {year}</span>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 6, left: -6, bottom: 0 }} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2EAF2" vertical={false} />
                <XAxis dataKey="bulan" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => formatRpCompact(Number(v))}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => formatRp(Number(value))}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #CCE5F0',
                    fontSize: '12px',
                    boxShadow: '0 4px 16px rgba(4, 36, 79, 0.08)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  dataKey="Pemasukan"
                  fill="#04244F"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={true}
                  animationDuration={750}
                />
                <Bar
                  dataKey="Pengeluaran"
                  fill="#00B8D4"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={true}
                  animationDuration={750}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {isExecutive && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#04244F]">Aktivitas Terbaru</h2>
              <button
                onClick={() => onNavigate('audit')}
                className="text-xs font-semibold text-[#008FA8] hover:underline cursor-pointer"
              >
                Semua
              </button>
            </div>
            <div className="divide-y divide-slate-100 overflow-y-auto max-h-[280px] pr-1">
              {auditLogs.slice(0, 7).map((log) => (
                <div key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[#04244F] truncate">{log.action}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {new Date(log.timestamp).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{log.detail}</p>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {log.user} · {log.role}
                  </div>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="text-xs text-slate-400 py-8 text-center">Belum ada aktivitas tercatat.</p>
              )}
            </div>
          </div>
        )}
      </motion.div>

      {/* Recent Orders + Quick Actions */}
      <motion.div variants={fadeUpItem} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#04244F]">
              Pesanan & Invoice ({periodLabel})
            </h2>
            <button
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-[#008FA8] hover:underline flex items-center gap-0.5 cursor-pointer"
            >
              <span>Lihat Semua</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="pb-2.5 font-medium">No. Invoice</th>
                  <th className="pb-2.5 font-medium">Pelanggan</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 font-medium">Tanggal</th>
                  <th className="pb-2.5 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Belum ada pesanan pada periode {periodLabel}.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.slice(0, 6).map((o) => (
                    <tr
                      key={o.id}
                      onClick={() => onPreviewInvoice(o)}
                      className="hover:bg-[#F3F7FB] cursor-pointer transition"
                    >
                      <td className="py-3 font-mono text-[11px] font-medium text-[#04244F] whitespace-nowrap">
                        {o.invoiceNumber}
                      </td>
                      <td className="py-3 text-slate-800 font-medium">{o.customerName}</td>
                      <td className={`py-3 font-semibold whitespace-nowrap ${getStatusClass(o.status)}`}>
                        {o.status}
                      </td>
                      <td className="py-3 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateId(o.date)}
                      </td>
                      <td className="py-3 text-right font-semibold text-[#04244F] tabular-nums whitespace-nowrap">
                        {formatRp(o.total)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-2.5">
          <h2 className="text-sm font-bold text-[#04244F] mb-1">Aksi Cepat</h2>
          <motion.button
            whileHover={{ x: 4, scale: 1.01 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={onOpenNewInvoice}
            className="w-full py-2.5 px-4 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#5CE1F0]" />
            <span>Buat Invoice</span>
          </motion.button>
          <motion.button
            whileHover={{ x: 4, scale: 1.01 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={onOpenNewReceipt}
            className="w-full py-2.5 px-4 rounded-xl bg-[#008FA8] hover:bg-[#00778D] text-white text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <ReceiptIcon className="w-4 h-4" />
            <span>Buat Kwitansi</span>
          </motion.button>
          <motion.button
            whileHover={{ x: 4, scale: 1.01 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={onOpenQuickTx}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#F3F7FB] border border-[#04244F]/25 text-[#04244F] text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#008FA8]" />
            <span>Catat Transaksi</span>
          </motion.button>
          <motion.button
            whileHover={{ x: 4, scale: 1.01 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => onNavigate('finance')}
            className="w-full py-2.5 px-4 rounded-xl bg-[#F3F7FB] hover:bg-[#E6F7FA] border border-slate-200 text-[#04244F] text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-[#008FA8]" />
            <span>Buka Buku Besar & Rekap</span>
          </motion.button>
          {isExecutive && (
            <motion.button
              whileHover={{ x: 4, scale: 1.01 }}
              whileTap={{ scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={onDownloadBackup}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F3F7FB] hover:bg-[#E6F7FA] border border-slate-200 text-[#04244F] text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <HardDriveDownload className="w-4 h-4 text-[#008FA8]" />
              <span>Download Backup Database</span>
            </motion.button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
