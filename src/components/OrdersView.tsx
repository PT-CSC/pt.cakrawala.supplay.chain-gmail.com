import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Plus,
  Download,
  FileText,
  Receipt as ReceiptIcon,
  CreditCard,
  Trash2,
  X,
  Eye,
} from 'lucide-react';
import { CompanySettings, Expense, Order, OrderStatus, Receipt } from '../types';
import {
  exportOrdersExcel,
  formatDateId,
  formatRp,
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

interface OrdersViewProps {
  settings: CompanySettings;
  orders: Order[];
  receipts: Receipt[];
  expenses: Expense[];
  month: string;
  year: string;
  isManager: boolean;
  onOpenNewInvoice: () => void;
  onOpenNewReceipt: () => void;
  onOpenQuickTx: () => void;
  onOpenPayment: (order: Order) => void;
  onPreviewInvoice: (order: Order) => void;
  onPreviewReceipt: (receipt: Receipt) => void;
  onDownloadInvoicePDF: (order: Order) => void;
  onDownloadReceiptPDF: (receipt: Receipt) => void;
  onDeleteOrder: (order: Order) => void;
  onDeleteReceipt: (receipt: Receipt) => void;
}

const STATUS_FILTERS: Array<'ALL' | OrderStatus> = [
  'ALL',
  'Lunas',
  'Sebagian',
  'Menunggu',
  'Jatuh Tempo',
  'Draft',
];

function getReceiptStatusClass(status: Receipt['status']): string {
  if (status === 'Lunas') return 'text-emerald-700';
  if (status === 'Sebagian') return 'text-[#008FA8]';
  return 'text-amber-600';
}

export default function OrdersView({
  settings,
  orders,
  receipts,
  expenses,
  month,
  year,
  isManager,
  onOpenNewInvoice,
  onOpenNewReceipt,
  onOpenQuickTx,
  onOpenPayment,
  onPreviewInvoice,
  onPreviewReceipt,
  onDownloadInvoicePDF,
  onDownloadReceiptPDF,
  onDeleteOrder,
  onDeleteReceipt,
}: OrdersViewProps) {
  const [subTab, setSubTab] = useState<'invoices' | 'receipts'>('invoices');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const periodLabel = getPeriodLabel(month, year);

  const visibleOrders = useMemo(() => {
    if (statusFilter === 'ALL') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const invoiceTotals = useMemo(() => {
    const billed = visibleOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    const paid = visibleOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
    return { billed, paid, receivable: Math.max(0, billed - paid) };
  }, [visibleOrders]);

  const receiptTotals = useMemo(() => {
    const totalReceived = receipts.reduce((s, r) => s + Number(r.amount || 0), 0);
    const lunasCount = receipts.filter((r) => r.status === 'Lunas').length;
    return { totalReceived, count: receipts.length, lunasCount };
  }, [receipts]);

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      {/* Header & 3 Separated Action Buttons */}
      <motion.div variants={fadeUpItem} className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#04244F] tracking-tight">
            {settings.menus.orders} · {periodLabel}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pembuatan Invoice dan Kwitansi terpisah dengan format PDF resmi perusahaan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => void exportOrdersExcel(visibleOrders, expenses, 'Pesanan', year, month, settings)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-[#E6F7FA] hover:border-[#B2E6F0] rounded-xl text-xs font-semibold text-[#04244F] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </motion.button>
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={onOpenNewInvoice}
            className="px-3.5 py-2 bg-[#04244F] hover:bg-[#0B3B73] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
          >
            <FileText className="w-3.5 h-3.5 text-[#5CE1F0]" />
            <span>Buat Invoice</span>
          </motion.button>
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={onOpenNewReceipt}
            className="px-3.5 py-2 bg-[#008FA8] hover:bg-[#00778D] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
          >
            <ReceiptIcon className="w-3.5 h-3.5" />
            <span>Kwitansi</span>
          </motion.button>
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={onOpenQuickTx}
            className="px-3.5 py-2 bg-white border border-[#04244F]/30 hover:bg-[#F3F7FB] text-[#04244F] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Transaksi</span>
          </motion.button>
        </div>
      </motion.div>

      {/* Segmented Sub-tabs: Daftar Invoice vs Daftar Kwitansi */}
      <motion.div variants={fadeUpItem} className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            onClick={() => setSubTab('invoices')}
            className={`relative px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'invoices'
                ? 'text-[#04244F]'
                : 'text-slate-600 hover:text-[#04244F]'
            }`}
          >
            {subTab === 'invoices' && (
              <motion.span
                layoutId="orders-subtab-pill"
                transition={MOTION_SPRING}
                className="absolute inset-0 bg-white rounded-lg shadow-sm"
              />
            )}
            <FileText className="relative z-10 w-3.5 h-3.5" />
            <span className="relative z-10">Daftar Invoice ({orders.length})</span>
          </button>
          <button
            onClick={() => setSubTab('receipts')}
            className={`relative px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'receipts'
                ? 'text-[#04244F]'
                : 'text-slate-600 hover:text-[#04244F]'
            }`}
          >
            {subTab === 'receipts' && (
              <motion.span
                layoutId="orders-subtab-pill"
                transition={MOTION_SPRING}
                className="absolute inset-0 bg-white rounded-lg shadow-sm"
              />
            )}
            <ReceiptIcon className="relative z-10 w-3.5 h-3.5" />
            <span className="relative z-10">Daftar Kwitansi ({receipts.length})</span>
          </button>
        </div>

        {subTab === 'invoices' && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/50 rounded-xl">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`relative px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'text-white'
                    : 'text-slate-600 hover:text-[#04244F]'
                }`}
              >
                {statusFilter === st && (
                  <motion.span
                    layoutId="orders-status-pill"
                    transition={MOTION_SPRING}
                    className="absolute inset-0 bg-[#04244F] rounded-lg shadow-xs"
                  />
                )}
                <span className="relative z-10">{st === 'ALL' ? 'Semua' : st}</span>
              </button>
            ))}
          </div>
        )}
      </motion.div>

      <AnimatePresence mode="wait">
      {subTab === 'invoices' ? (
        <motion.div
          key="invoices-panel"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.24, ease: MOTION_EASE }}
          className="space-y-5"
        >
          {/* Invoice Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <motion.div
              whileHover={{ y: -3 }}
              transition={MOTION_SPRING}
              className="bg-white rounded-2xl border border-slate-200 hover:border-[#B2E6F0] p-4 transition-colors"
            >
              <div className="text-xs text-slate-500">Total Tagihan</div>
              <div className="text-lg font-bold text-[#04244F] mt-1 tabular-nums">
                <AnimatedCounter value={invoiceTotals.billed} formatter={formatRp} />
              </div>
            </motion.div>
            <motion.div
              whileHover={{ y: -3 }}
              transition={MOTION_SPRING}
              className="bg-white rounded-2xl border border-slate-200 hover:border-emerald-200 p-4 transition-colors"
            >
              <div className="text-xs text-slate-500">Telah Dibayar</div>
              <div className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">
                <AnimatedCounter value={invoiceTotals.paid} formatter={formatRp} />
              </div>
            </motion.div>
            <motion.div
              whileHover={{ y: -3 }}
              transition={MOTION_SPRING}
              className="bg-white rounded-2xl border border-slate-200 hover:border-[#8DD9E6] p-4 transition-colors"
            >
              <div className="text-xs text-slate-500">Sisa Piutang</div>
              <div className="text-lg font-bold text-[#008FA8] mt-1 tabular-nums">
                <AnimatedCounter value={invoiceTotals.receivable} formatter={formatRp} />
              </div>
            </motion.div>
          </div>

          {/* Orders / Invoices Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                    <th className="py-3 px-4 font-medium">No. Invoice</th>
                    <th className="py-3 px-3 font-medium">Tanggal</th>
                    <th className="py-3 px-3 font-medium">Customer</th>
                    <th className="py-3 px-3 font-medium text-right">Grand Total</th>
                    <th className="py-3 px-3 font-medium text-right">Terbayar</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Dokumen & Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Tidak ada invoice pada filter {periodLabel}.
                      </td>
                    </tr>
                  ) : (
                    visibleOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#F3F7FB] transition">
                        <td className="py-3 px-4">
                          <div className="font-mono text-[11px] font-semibold text-[#04244F] whitespace-nowrap">
                            {o.invoiceNumber}
                          </div>
                          {o.workId && (
                            <div className="font-mono text-[10px] text-slate-400 whitespace-nowrap mt-0.5">
                              Ref: {o.workId}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateId(o.date)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">{o.customerName}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[180px]">
                            {o.customerEmail || o.customerPhone || '-'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-[#04244F] tabular-nums whitespace-nowrap">
                          {formatRp(o.total)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatRp(o.paidAmount)}
                        </td>
                        <td className={`py-3 px-3 font-semibold whitespace-nowrap ${getStatusClass(o.status)}`}>
                          {o.status}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => onPreviewInvoice(o)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#04244F] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Pratinjau Invoice"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Invoice</span>
                            </button>
                            <button
                              onClick={() => onDownloadInvoicePDF(o)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#E6F7FA] hover:bg-[#CCEBF2] text-[#04244F] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Unduh Invoice PDF"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF</span>
                            </button>
                            <button
                              onClick={() => onOpenPayment(o)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Catat Pembayaran"
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>Bayar</span>
                            </button>
                            {isManager && (
                              <button
                                onClick={() => onDeleteOrder(o)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Hapus Invoice"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="receipts-panel"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.24, ease: MOTION_EASE }}
          className="space-y-5"
        >
          {/* Receipts Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <motion.div
              whileHover={{ y: -3 }}
              transition={MOTION_SPRING}
              className="bg-white rounded-2xl border border-slate-200 hover:border-emerald-200 p-4 transition-colors"
            >
              <div className="text-xs text-slate-500">Total Nominal Kwitansi</div>
              <div className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">
                <AnimatedCounter value={receiptTotals.totalReceived} formatter={formatRp} />
              </div>
            </motion.div>
            <motion.div
              whileHover={{ y: -3 }}
              transition={MOTION_SPRING}
              className="bg-white rounded-2xl border border-slate-200 hover:border-[#B2E6F0] p-4 transition-colors"
            >
              <div className="text-xs text-slate-500">Jumlah Kwitansi</div>
              <div className="text-lg font-bold text-[#04244F] mt-1 tabular-nums">
                <AnimatedCounter value={receiptTotals.count} formatter={(n) => `${n} Dokumen`} />
              </div>
            </motion.div>
            <motion.div
              whileHover={{ y: -3 }}
              transition={MOTION_SPRING}
              className="bg-white rounded-2xl border border-slate-200 hover:border-[#8DD9E6] p-4 transition-colors"
            >
              <div className="text-xs text-slate-500">Status Lunas</div>
              <div className="text-lg font-bold text-[#008FA8] mt-1 tabular-nums">
                <AnimatedCounter value={receiptTotals.lunasCount} formatter={(n) => `${n} Kwitansi`} />
              </div>
            </motion.div>
          </div>

          {/* Standalone Receipts Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                    <th className="py-3 px-4 font-medium">No. Kwitansi</th>
                    <th className="py-3 px-3 font-medium">Tanggal</th>
                    <th className="py-3 px-3 font-medium">Sudah Terima Dari</th>
                    <th className="py-3 px-3 font-medium">Untuk Pembayaran</th>
                    <th className="py-3 px-3 font-medium">Ref. Invoice</th>
                    <th className="py-3 px-3 font-medium">Metode</th>
                    <th className="py-3 px-3 font-medium text-right">Jumlah</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipts.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        Belum ada kwitansi pada periode {periodLabel}. Klik tombol <strong>Kwitansi</strong> untuk membuat baru.
                      </td>
                    </tr>
                  ) : (
                    receipts.map((r) => (
                      <tr key={r.id} className="hover:bg-[#F3F7FB] transition">
                        <td className="py-3 px-4 font-mono text-[11px] font-semibold text-[#04244F] whitespace-nowrap">
                          {r.receiptNumber}
                        </td>
                        <td className="py-3 px-3 text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateId(r.date)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">{r.receivedFrom}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[160px]">
                            {r.customerName}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 max-w-[220px]">
                          <div className="line-clamp-2">{r.purpose}</div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[10px] text-slate-500 whitespace-nowrap">
                          {r.invoiceRef || '-'}
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          {r.paymentMethod}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatRp(r.amount)}
                        </td>
                        <td className={`py-3 px-3 font-semibold whitespace-nowrap ${getReceiptStatusClass(r.status)}`}>
                          {r.status}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => onPreviewReceipt(r)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#04244F] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Lihat Kwitansi"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Lihat</span>
                            </button>
                            <button
                              onClick={() => onDownloadReceiptPDF(r)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#E6F7FA] hover:bg-[#CCEBF2] text-[#04244F] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Unduh Kwitansi PDF"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF</span>
                            </button>
                            {isManager && (
                              <button
                                onClick={() => onDeleteReceipt(r)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Hapus Kwitansi"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ---- MODAL: Catat Pembayaran Invoice ---- */
interface PaymentModalProps {
  order: Order;
  onClose: () => void;
  onSubmit: (payload: { paidAmount: number; status: OrderStatus; paymentMethod: string }) => Promise<void>;
}

export function PaymentModal({ order, onClose, onSubmit }: PaymentModalProps) {
  const [paidAmount, setPaidAmount] = useState(order.total);
  const [status, setStatus] = useState<OrderStatus>('Lunas');
  const [paymentMethod, setPaymentMethod] = useState(order.paymentMethod || 'Transfer Bank');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSubmit({ paidAmount, status, paymentMethod });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-[#04244F]">Catat Pembayaran</h2>
            <p className="text-xs text-slate-500 font-mono">
              {order.invoiceNumber} · {order.customerName}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 p-3 rounded-xl bg-[#F3F7FB] text-xs flex justify-between tabular-nums">
          <span>
            Total: <strong>{formatRp(order.total)}</strong>
          </span>
          <span>
            Terbayar: <strong className="text-emerald-700">{formatRp(order.paidAmount)}</strong>
          </span>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700">Total Sudah Dibayar (Rp)</label>
            <input
              type="number"
              min={0}
              max={order.total}
              required
              value={paidAmount}
              onChange={(e) => {
                const val = Number(e.target.value);
                setPaidAmount(val);
                if (val >= order.total) setStatus('Lunas');
                else if (val > 0) setStatus('Sebagian');
                else setStatus('Menunggu');
              }}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl tabular-nums font-semibold"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700">Status Pembayaran</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option value="Lunas">Lunas</option>
              <option value="Sebagian">Sebagian</option>
              <option value="Menunggu">Menunggu</option>
              <option value="Jatuh Tempo">Jatuh Tempo</option>
              <option value="Draft">Draft</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-700">Metode Pembayaran</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option>Transfer Bank</option>
              <option>Transfer BCA</option>
              <option>Transfer Mandiri</option>
              <option>Transfer BRI</option>
              <option>Tunai</option>
              <option>QRIS</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-60 text-white font-semibold cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pembayaran'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
