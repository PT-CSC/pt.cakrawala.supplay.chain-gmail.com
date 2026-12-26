import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Download, Eye, FileText, Image as ImageIcon, Plus, Trash2, Upload, X } from 'lucide-react';
import { CompanySettings, Expense, Order } from '../types';
import {
  MONTH_FULL,
  exportFinancialPDF,
  exportOrdersExcel,
  formatDateId,
  formatRp,
  getPeriodLabel,
} from '../utils/format';
import { processImageDataUrl } from '../utils/imageTransparency';
import {
  AnimatedCounter,
  MOTION_SPRING,
  fadeUpItem,
  staggerContainer,
} from './MotionPrimitives';

export interface ExpenseProofPayload {
  proofImage: string;
  proofName: string;
  proofMimeType: string;
}

export async function readExpenseProofFile(
  file: File
): Promise<{ data: ExpenseProofPayload | null; error: string }> {
  const isImage = /^image\/(png|jpeg|jpg|webp)$/i.test(file.type);
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isImage && !isPdf) {
    return { data: null, error: 'Format file harus PNG, JPG, WebP, atau PDF.' };
  }
  const maxBytes = isPdf ? 3_500_000 : 10_000_000;
  if (file.size > maxBytes) {
    return {
      data: null,
      error: isPdf
        ? 'Ukuran file PDF maksimal 3,5 MB.'
        : 'Ukuran gambar maksimal 10 MB.',
    };
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve({ data: null, error: 'Gagal membaca file bukti pengeluaran.' });
    reader.onload = async (ev) => {
      const raw = String(ev.target?.result || '');
      if (isPdf) {
        if (!/^data:application\/pdf;base64,/.test(raw)) {
          resolve({ data: null, error: 'File PDF tidak valid.' });
          return;
        }
        resolve({
          data: {
            proofImage: raw,
            proofName: file.name || 'bukti-pengeluaran.pdf',
            proofMimeType: 'application/pdf',
          },
          error: '',
        });
        return;
      }
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(raw)) {
        resolve({ data: null, error: 'File gambar tidak valid.' });
        return;
      }
      const optimized = await processImageDataUrl(raw, {
        maxDimension: 1200,
        removeWhiteBg: false,
        outputFormat: 'image/jpeg',
        quality: 0.82,
      });
      const mimeMatch = optimized.match(/^data:(image\/(?:png|jpeg|webp));base64,/i);
      const proofMimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/jpeg';
      resolve({
        data: {
          proofImage: optimized,
          proofName: file.name || 'bukti-pengeluaran.jpg',
          proofMimeType,
        },
        error: '',
      });
    };
    reader.readAsDataURL(file);
  });
}

interface FinanceViewProps {
  settings: CompanySettings;
  allOrders: Order[];
  allExpenses: Expense[];
  filteredOrders: Order[];
  filteredExpenses: Expense[];
  month: string;
  year: string;
  isManager: boolean;
  onOpenNewExpense: () => void;
  onDeleteExpense: (exp: Expense) => void;
}

export default function FinanceView({
  settings,
  allOrders,
  allExpenses,
  filteredOrders,
  filteredExpenses,
  month,
  year,
  isManager,
  onOpenNewExpense,
  onDeleteExpense,
}: FinanceViewProps) {
  const [recapTab, setRecapTab] = useState<'harian' | 'bulanan' | 'tahunan'>('harian');
  const [previewExpense, setPreviewExpense] = useState<Expense | null>(null);
  const periodLabel = getPeriodLabel(month, year);

  const incomeEntries = useMemo(
    () => filteredOrders.filter((o) => Number(o.paidAmount || 0) > 0),
    [filteredOrders]
  );

  const totals = useMemo(() => {
    const income = incomeEntries.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
    const expense = filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    return { income, expense, profit: income - expense };
  }, [incomeEntries, filteredExpenses]);

  // Daily recap for selected period
  const dailyRows = useMemo(() => {
    const map: Record<string, { income: number; expense: number }> = {};
    incomeEntries.forEach((o) => {
      if (!map[o.date]) map[o.date] = { income: 0, expense: 0 };
      map[o.date].income += Number(o.paidAmount || 0);
    });
    filteredExpenses.forEach((e) => {
      if (!map[e.date]) map[e.date] = { income: 0, expense: 0 };
      map[e.date].expense += Number(e.amount || 0);
    });
    return Object.entries(map).sort((a, b) => b[0].localeCompare(a[0]));
  }, [incomeEntries, filteredExpenses]);

  // Monthly recap for selected year
  const monthlyRows = useMemo(() => {
    const rows = MONTH_FULL.map((label, idx) => ({
      key: String(idx + 1).padStart(2, '0'),
      label: `${label} ${year}`,
      income: 0,
      expense: 0,
    }));
    allOrders.forEach((o) => {
      const [y, m] = (o.date || '').split('-');
      if (y === year) {
        const idx = parseInt(m, 10) - 1;
        if (idx >= 0 && idx < 12) rows[idx].income += Number(o.paidAmount || 0);
      }
    });
    allExpenses.forEach((e) => {
      const [y, m] = (e.date || '').split('-');
      if (y === year) {
        const idx = parseInt(m, 10) - 1;
        if (idx >= 0 && idx < 12) rows[idx].expense += Number(e.amount || 0);
      }
    });
    return rows;
  }, [allOrders, allExpenses, year]);

  // Yearly recap across all stored years
  const yearlyRows = useMemo(() => {
    const map: Record<string, { income: number; expense: number }> = {};
    allOrders.forEach((o) => {
      const y = (o.date || '').slice(0, 4);
      if (!y) return;
      if (!map[y]) map[y] = { income: 0, expense: 0 };
      map[y].income += Number(o.paidAmount || 0);
    });
    allExpenses.forEach((e) => {
      const y = (e.date || '').slice(0, 4);
      if (!y) return;
      if (!map[y]) map[y] = { income: 0, expense: 0 };
      map[y].expense += Number(e.amount || 0);
    });
    return Object.entries(map).sort((a, b) => b[0].localeCompare(a[0]));
  }, [allOrders, allExpenses]);

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      <motion.div variants={fadeUpItem} className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {settings.menus.finance} · {periodLabel}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Buku besar pemasukan, monitoring pengeluaran, laba bersih, serta rekap harian, bulanan, dan tahunan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => void exportOrdersExcel(filteredOrders, filteredExpenses, 'Keuangan', year, month, settings)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </motion.button>
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => void exportFinancialPDF(settings, filteredOrders, filteredExpenses, periodLabel, year, month)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </motion.button>
          {isManager && (
            <motion.button
              whileHover={{ y: -1.5, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={onOpenNewExpense}
              className="px-4 py-2 bg-[#00A8C6] hover:bg-[#008FA8] text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Pengeluaran</span>
            </motion.button>
          )}
        </div>
      </motion.div>

      {/* Profit Summary */}
      <motion.div variants={fadeUpItem} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <motion.div
          whileHover={{ y: -4, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          transition={MOTION_SPRING}
          className="bg-white rounded-2xl border border-slate-200 hover:border-emerald-200 p-4 transition-colors"
        >
          <div className="text-xs text-slate-500">Total Pemasukan Kas ({periodLabel})</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            <AnimatedCounter value={totals.income} formatter={formatRp} />
          </div>
        </motion.div>
        <motion.div
          whileHover={{ y: -4, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          transition={MOTION_SPRING}
          className="bg-white rounded-2xl border border-slate-200 hover:border-[#8DD9E6] p-4 transition-colors"
        >
          <div className="text-xs text-slate-500">Total Pengeluaran ({periodLabel})</div>
          <div className="text-xl font-bold text-[#00A8C6] mt-1 tabular-nums">
            <AnimatedCounter value={totals.expense} formatter={formatRp} />
          </div>
        </motion.div>
        <motion.div
          whileHover={{ y: -4, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          transition={MOTION_SPRING}
          className="csc-card-navy text-white rounded-2xl p-4"
        >
          <div className="relative z-10 text-xs text-sky-100/90">Keuntungan Bersih</div>
          <div className="relative z-10 text-xl font-bold mt-1 tabular-nums">
            <AnimatedCounter value={totals.profit} formatter={formatRp} />
          </div>
        </motion.div>
      </motion.div>

      {/* Ledger & Expenses Side by Side */}
      <motion.div variants={fadeUpItem} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Buku Besar Pemasukan</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                  <th className="py-2.5 px-4 font-medium">Tanggal</th>
                  <th className="py-2.5 px-3 font-medium">Referensi</th>
                  <th className="py-2.5 px-3 font-medium">Pelanggan</th>
                  <th className="py-2.5 px-4 font-medium text-right">Nominal Masuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incomeEntries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Belum ada pemasukan pada periode ini.
                    </td>
                  </tr>
                ) : (
                  incomeEntries.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateId(o.date)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] font-medium text-slate-800 whitespace-nowrap">
                        {o.receiptNumber || o.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{o.customerName}</td>
                      <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatRp(o.paidAmount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Monitoring Pengeluaran</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                  <th className="py-2.5 px-4 font-medium">Tanggal</th>
                  <th className="py-2.5 px-3 font-medium">Kategori</th>
                  <th className="py-2.5 px-3 font-medium">Keterangan</th>
                  <th className="py-2.5 px-3 font-medium text-center">Bukti</th>
                  <th className="py-2.5 px-3 font-medium text-right">Nominal</th>
                  {isManager && <th className="py-2.5 px-3 font-medium text-right" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={isManager ? 6 : 5} className="py-8 text-center text-slate-400">
                      Belum ada pengeluaran pada periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((e) => {
                    const hasProof = Boolean(e.proofImage && e.proofImage.startsWith('data:'));
                    const isPdfProof = e.proofMimeType === 'application/pdf' || Boolean(e.proofImage?.startsWith('data:application/pdf'));
                    return (
                    <tr key={e.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateId(e.date)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                        {e.category}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{e.desc}</td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {hasProof ? (
                          <button
                            type="button"
                            onClick={() => setPreviewExpense(e)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E6F7FA] hover:bg-[#CFF0F6] text-[#04244F] border border-[#A8E0EC] text-[11px] font-semibold cursor-pointer transition-colors"
                            title={e.proofName || 'Lihat bukti pengeluaran'}
                          >
                            {isPdfProof ? (
                              <FileText className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-[#008FA8] shrink-0" />
                            )}
                            <span>{isPdfProof ? 'PDF' : 'Lihat'}</span>
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[#00A8C6] tabular-nums whitespace-nowrap">
                        {formatRp(e.amount)}
                      </td>
                      {isManager && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => onDeleteExpense(e)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                            title="Hapus Pengeluaran"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </motion.div>

      {/* Recap Harian / Bulanan / Tahunan */}
      <motion.div variants={fadeUpItem} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900">Rekapitulasi Pendapatan & Laba</h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([
              { id: 'harian', label: 'Harian' },
              { id: 'bulanan', label: `Bulanan (${year})` },
              { id: 'tahunan', label: 'Tahunan' },
            ] as const).map((t) => (
              <button
                key={t.id}
                onClick={() => setRecapTab(t.id)}
                className={`relative px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  recapTab === t.id ? 'text-[#04244F]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {recapTab === t.id && (
                  <motion.span
                    layoutId="finance-recap-pill"
                    transition={MOTION_SPRING}
                    className="absolute inset-0 bg-white rounded-md shadow-sm"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                <th className="py-2.5 px-5 font-medium">Periode</th>
                <th className="py-2.5 px-4 font-medium text-right">Pemasukan</th>
                <th className="py-2.5 px-4 font-medium text-right">Pengeluaran</th>
                <th className="py-2.5 px-5 font-medium text-right">Laba Bersih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {recapTab === 'harian' &&
                (dailyRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Tidak ada transaksi harian pada periode {periodLabel}.
                    </td>
                  </tr>
                ) : (
                  dailyRows.map(([date, val]) => (
                    <tr key={date} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-5 font-medium text-slate-800">{formatDateId(date)}</td>
                      <td className="py-2.5 px-4 text-right text-emerald-700 font-semibold">{formatRp(val.income)}</td>
                      <td className="py-2.5 px-4 text-right text-[#00A8C6] font-semibold">{formatRp(val.expense)}</td>
                      <td className="py-2.5 px-5 text-right font-bold text-[#04244F]">
                        {formatRp(val.income - val.expense)}
                      </td>
                    </tr>
                  ))
                ))}

              {recapTab === 'bulanan' &&
                monthlyRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 font-medium text-slate-800">{row.label}</td>
                    <td className="py-2.5 px-4 text-right text-emerald-700 font-semibold">{formatRp(row.income)}</td>
                    <td className="py-2.5 px-4 text-right text-[#00A8C6] font-semibold">{formatRp(row.expense)}</td>
                    <td className="py-2.5 px-5 text-right font-bold text-[#04244F]">
                      {formatRp(row.income - row.expense)}
                    </td>
                  </tr>
                ))}

              {recapTab === 'tahunan' &&
                yearlyRows.map(([y, val]) => (
                  <tr key={y} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 font-medium text-slate-800">Tahun {y}</td>
                    <td className="py-2.5 px-4 text-right text-emerald-700 font-semibold">{formatRp(val.income)}</td>
                    <td className="py-2.5 px-4 text-right text-[#00A8C6] font-semibold">{formatRp(val.expense)}</td>
                    <td className="py-2.5 px-5 text-right font-bold text-[#04244F]">
                      {formatRp(val.income - val.expense)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </motion.div>

      {previewExpense && (
        <ExpenseProofPreviewModal
          expense={previewExpense}
          onClose={() => setPreviewExpense(null)}
        />
      )}
    </motion.div>
  );
}

/* ---- MODAL: Pratinjau Bukti Pengeluaran ---- */
function ExpenseProofPreviewModal({
  expense,
  onClose,
}: {
  expense: Expense;
  onClose: () => void;
}) {
  const proofSrc = expense.proofImage || '';
  const isPdf =
    expense.proofMimeType === 'application/pdf' ||
    proofSrc.startsWith('data:application/pdf');
  const fileName =
    expense.proofName || (isPdf ? `bukti-${expense.id}.pdf` : `bukti-${expense.id}.jpg`);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string>('');

  useEffect(() => {
    if (!isPdf || !proofSrc) {
      setPdfBlobUrl('');
      return;
    }
    let createdUrl = '';
    try {
      const base64 = proofSrc.split(',')[1] || '';
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      createdUrl = URL.createObjectURL(blob);
      setPdfBlobUrl(createdUrl);
    } catch {
      setPdfBlobUrl('');
    }
    return () => {
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [isPdf, proofSrc]);

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/70 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
        <div className="px-5 py-3.5 bg-[#04244F] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#7DE8F5] tracking-wide">
              BUKTI PENGELUARAN · {expense.category.toUpperCase()}
            </div>
            <h2 className="text-sm font-bold truncate">{expense.desc}</h2>
            <div className="text-[11px] text-sky-100/80 tabular-nums">
              {formatDateId(expense.date)} · {formatRp(expense.amount)} · {fileName}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            aria-label="Tutup pratinjau bukti"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[260px]">
          {!proofSrc ? (
            <div className="text-xs text-slate-500">Bukti pengeluaran tidak tersedia.</div>
          ) : isPdf ? (
            pdfBlobUrl ? (
              <iframe
                src={pdfBlobUrl}
                title={fileName}
                className="w-full h-[65vh] rounded-xl bg-white border border-slate-200"
              />
            ) : (
              <div className="text-xs text-slate-600 text-center space-y-2 py-10">
                <FileText className="w-10 h-10 text-red-500 mx-auto" />
                <div>Pratinjau PDF tidak didukung di browser ini. Silakan klik tombol <strong>Unduh Bukti</strong> di bawah.</div>
              </div>
            )
          ) : (
            <img
              src={proofSrc}
              alt={fileName}
              className="max-w-full max-h-[68vh] object-contain rounded-xl shadow-md bg-white"
            />
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Tutup
          </button>
          {proofSrc && (
            <a
              href={proofSrc}
              download={fileName}
              className="px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#5CE1F0]" />
              <span>Unduh Bukti</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---- MODAL: Catat Pengeluaran ---- */
interface NewExpenseModalProps {
  onClose: () => void;
  onSubmit: (payload: {
    date: string;
    category: string;
    desc: string;
    amount: number;
    proofImage?: string;
    proofName?: string;
    proofMimeType?: string;
  }) => Promise<void>;
}

export function NewExpenseModal({ onClose, onSubmit }: NewExpenseModalProps) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState('Gaji Karyawan');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState(0);
  const [proof, setProof] = useState<ExpenseProofPayload | null>(null);
  const [proofError, setProofError] = useState('');
  const [processingProof, setProcessingProof] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleProofChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProofError('');
    setProcessingProof(true);
    try {
      const res = await readExpenseProofFile(file);
      if (res.error || !res.data) {
        setProofError(res.error || 'Gagal memproses file.');
      } else {
        setProof(res.data);
      }
    } finally {
      setProcessingProof(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSubmit({
        date,
        category,
        desc,
        amount,
        ...(proof ? proof : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  const isPdfProof = proof?.proofMimeType === 'application/pdf';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Catat Pengeluaran Perusahaan</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700">Tanggal</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700">Kategori</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option>Gaji Karyawan</option>
              <option>Operasional Server</option>
              <option>Sewa & Utilitas</option>
              <option>Marketing</option>
              <option>Logistik & Perjalanan</option>
              <option>Lain-lain</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-700">Keterangan Pengeluaran</label>
            <input
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Contoh: Pembayaran internet kantor"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700">Nominal (Rp)</label>
            <input
              type="number"
              min={1}
              required
              value={amount || ''}
              onChange={(e) => setAmount(Number(e.target.value))}
              placeholder="0"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl tabular-nums font-semibold"
            />
          </div>

          {/* Unggah Bukti Pengeluaran */}
          <div className="pt-1">
            <label className="font-semibold text-slate-700">Bukti Pengeluaran (Nota / Struk / PDF)</label>
            {!proof ? (
              <label className="mt-1.5 flex flex-col items-center justify-center gap-1.5 px-4 py-4 rounded-xl border-2 border-dashed border-slate-200 hover:border-[#00A8C6] bg-slate-50/70 hover:bg-[#E6F7FA]/40 transition-colors cursor-pointer text-center">
                <Upload className="w-5 h-5 text-[#008FA8]" />
                <span className="font-semibold text-[#04244F]">
                  {processingProof ? 'Memproses file...' : 'Unggah Bukti Pengeluaran'}
                </span>
                <span className="text-[10.5px] text-slate-500">
                  PNG, JPG, WebP (maks. 10 MB) atau PDF (maks. 3,5 MB)
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleProofChange}
                  disabled={processingProof}
                  className="hidden"
                />
              </label>
            ) : (
              <div className="mt-1.5 p-2.5 rounded-xl border border-[#A8E0EC] bg-[#E6F7FA]/40 flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                  {isPdfProof ? (
                    <FileText className="w-6 h-6 text-red-600" />
                  ) : (
                    <img
                      src={proof.proofImage}
                      alt="Preview bukti"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[#04244F] truncate" title={proof.proofName}>
                    {proof.proofName}
                  </div>
                  <div className="text-[10.5px] text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>{isPdfProof ? 'Dokumen PDF' : 'Gambar siap simpan'}</span>
                    <span className="text-emerald-700 font-semibold inline-flex items-center gap-0.5">
                      <Eye className="w-3 h-3" />
                      Siap
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <label className="text-[10.5px] font-semibold text-[#008FA8] hover:underline cursor-pointer">
                    Ganti
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      onChange={handleProofChange}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setProof(null)}
                    className="text-[10.5px] font-semibold text-red-600 hover:underline cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            )}
            {proofError && (
              <div className="mt-1 text-[11px] font-medium text-red-600">{proofError}</div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || processingProof}
              className="px-4 py-2 rounded-xl bg-[#00A8C6] hover:bg-[#008FA8] disabled:opacity-60 text-white font-semibold cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengeluaran'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
