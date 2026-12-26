import React, { useEffect, useMemo, useState } from 'react';
import { X, Plus, Trash2, Download, Printer, FileText, Building2, AlertCircle, Lock, RefreshCw } from 'lucide-react';
import { CompanySettings, Order, OrderItem, OrderStatus } from '../types';
import { MONTH_FULL, formatDateId, formatRp, getSafeLogoSrc } from '../utils/format';
import {
  formatSequence,
  generateRandomWorkId,
  getDocPrefixWithDate,
  getNextSequence,
  isDocNumberUsed,
} from '../utils/docNumbers';
import { generateInvoicePDF } from '../utils/pdfDocuments';
import { terbilangRupiah } from '../utils/terbilang';

function formatIndoLongDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const mi = parseInt(m, 10) - 1;
  return `${parseInt(d, 10)} ${MONTH_FULL[mi] || m} ${y}`;
}

function calcLine(it: OrderItem): number {
  const qty = Math.max(0, Number(it.qty || 0));
  const price = Math.max(0, Number(it.price || 0));
  const disc = Math.min(100, Math.max(0, Number(it.discountPct || 0)));
  return Math.round(qty * price * (1 - disc / 100));
}

export function StampPreviewBadge({ settings }: { settings: CompanySettings }) {
  const stampSrc = getSafeLogoSrc(settings.stampImage || '');
  if (stampSrc) {
    return (
      <img
        src={stampSrc}
        alt="Stempel Perusahaan"
        className="w-[124px] h-[124px] object-contain opacity-90 mix-blend-multiply pointer-events-none select-none"
        referrerPolicy="no-referrer"
      />
    );
  }
  const shortName = settings.companyName.toUpperCase().replace(/^PT\.?\s*/, '').slice(0, 22);
  return (
    <div className="w-[118px] h-[118px] rounded-full border-[2.5px] border-[#04244F] p-1 flex items-center justify-center opacity-85 pointer-events-none select-none bg-transparent">
      <div className="w-full h-full rounded-full border border-[#04244F] flex flex-col items-center justify-center text-center px-1.5 leading-tight">
        <span className="text-[7.5px] font-bold text-[#04244F] truncate max-w-full">{shortName}</span>
        <span className="w-[74px] border-y border-[#008FA8] my-1 py-0.5 text-[10px] font-bold text-[#008FA8] tracking-widest">
          RESMI
        </span>
        <span className="text-[7.5px] font-semibold text-[#04244F]">
          {(settings.city || 'BEKASI').toUpperCase()}
        </span>
      </div>
    </div>
  );
}

export interface InvoiceFormPayload {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  customerNpwp: string;
  workId: string;
  date: string;
  dueDate: string;
  items: OrderItem[];
  serviceItems: OrderItem[];
  extraDiscount: number;
  taxRate: number;
  paidAmount: number;
  status: OrderStatus;
  paymentMethod: string;
  notes: string;
  customInvoiceNumber?: string;
  includeStamp: boolean;
  includeSignature: boolean;
}

interface InvoiceBuilderModalProps {
  settings: CompanySettings;
  usedInvoiceNumbers: string[];
  usedWorkIds?: string[];
  onClose: () => void;
  onSubmit: (payload: InvoiceFormPayload, downloadPdf: boolean) => Promise<void>;
}

export function InvoiceBuilderModal({
  settings,
  usedInvoiceNumbers,
  usedWorkIds = [],
  onClose,
  onSubmit,
}: InvoiceBuilderModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const defaultDue = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerNpwp, setCustomerNpwp] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [workId, setWorkId] = useState(() => generateRandomWorkId(usedWorkIds));
  const [date, setDate] = useState(today);
  const [dueDate, setDueDate] = useState(defaultDue);
  const [seqInput, setSeqInput] = useState(() =>
    getNextSequence(settings.invoicePrefix, 'INV', today, usedInvoiceNumbers)
  );
  const [manualSeq, setManualSeq] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Transfer Bank');
  const [status, setStatus] = useState<OrderStatus>('Menunggu');
  const [taxRate, setTaxRate] = useState<number>(settings.taxRateDefault ?? 11);
  const [extraDiscount, setExtraDiscount] = useState<number>(0);
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [includeStamp, setIncludeStamp] = useState(false);
  const [includeSignature, setIncludeSignature] = useState(false);

  const [items, setItems] = useState<OrderItem[]>([
    { code: 'BRG-01', desc: '', unit: 'Pcs', qty: 1, price: 0, discountPct: 0 },
  ]);
  const [saving, setSaving] = useState(false);

  const lockedPrefix = useMemo(
    () => getDocPrefixWithDate(settings.invoicePrefix, 'INV', date),
    [settings.invoicePrefix, date]
  );

  // Auto-update sequence number when date or prefix changes (if not manually overridden)
  useEffect(() => {
    if (!manualSeq) {
      setSeqInput(getNextSequence(settings.invoicePrefix, 'INV', date, usedInvoiceNumbers));
    }
  }, [date, manualSeq, settings.invoicePrefix, usedInvoiceNumbers]);

  const invoiceNumber = `${lockedPrefix}${formatSequence(seqInput)}`;
  const duplicateNumber = isDocNumberUsed(invoiceNumber, usedInvoiceNumbers);

  const totals = useMemo(() => {
    const goodsTotal = items.reduce((s, it) => s + (it.desc.trim() ? calcLine(it) : 0), 0);
    const subtotal = goodsTotal;
    const disc = Math.min(subtotal, Math.max(0, Number(extraDiscount || 0)));
    const dpp = Math.max(0, subtotal - disc);
    const tax = Math.round(dpp * (Math.max(0, Number(taxRate || 0)) / 100));
    const grandTotal = dpp + tax;
    return { goodsTotal, subtotal, disc, dpp, tax, grandTotal };
  }, [items, extraDiscount, taxRate]);

  const updateRow = (idx: number, field: keyof OrderItem, val: string | number) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
  };

  const handleSave = async (downloadPdf: boolean) => {
    if (duplicateNumber) return;
    setSaving(true);
    try {
      const nextPaid = status === 'Lunas' ? totals.grandTotal : Math.min(totals.grandTotal, paidAmount);
      await onSubmit(
        {
          customerName,
          customerEmail,
          customerPhone,
          customerAddress,
          customerNpwp,
          workId,
          customInvoiceNumber: invoiceNumber.trim() || undefined,
          date,
          dueDate,
          items,
          serviceItems: [],
          extraDiscount: totals.disc,
          taxRate,
          paidAmount: nextPaid,
          status,
          paymentMethod,
          notes,
          includeStamp,
          includeSignature,
        },
        downloadPdf
      );
    } finally {
      setSaving(false);
    }
  };

  const logoSrc = getSafeLogoSrc(settings.logo);

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/65 flex items-start justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-5xl shadow-2xl overflow-hidden my-auto border border-slate-200">
        {/* Header Bar mirroring Document #2 */}
        <div className="bg-[#04244F] text-white px-5 py-4 flex items-center justify-between gap-4 relative">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-xl bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
              {logoSrc ? (
                <img src={logoSrc} alt={settings.companyName} className="w-full h-full object-contain p-1" referrerPolicy="no-referrer" />
              ) : (
                <Building2 className="w-7 h-7 text-[#04244F]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#7DE8F5] tracking-wide">
                FORM PEMBUATAN INVOICE RESMI
              </div>
              <h2 className="text-base font-bold truncate">{settings.companyName}</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            aria-label="Tutup form invoice"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="h-1 csc-ribbon-line absolute bottom-0 left-0 right-0" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(false);
          }}
          className="p-5 sm:p-6 space-y-5 text-xs"
        >
          {/* Top 2-Column Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-[#04244F]">DATA CUSTOMER / KEPADA YTH.</span>
                <span className="text-[11px] text-slate-400">Wajib diisi lengkap</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700">Nama Customer / Perusahaan *</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="PT Contoh Sejahtera"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">No. Telepon / WhatsApp</label>
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0812-xxxx-xxxx"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Email Customer (Opsional)</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="finance@customer.co.id"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">NPWP Customer (Opsional)</label>
                  <input
                    value={customerNpwp}
                    onChange={(e) => setCustomerNpwp(e.target.value)}
                    placeholder="00.000.000.0-000.000"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Alamat Lengkap Customer</label>
                <textarea
                  rows={2}
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Alamat pengiriman / penagihan lengkap"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg resize-none"
                />
              </div>
            </div>

            <div className="lg:col-span-5 border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-[#04244F]">DETAIL INVOICE & PEMBAYARAN</span>
                <span className="font-bold text-[#008FA8]">PPN {taxRate}%</span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-600 font-medium">No. Invoice *</label>
                  <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" />
                    <span>Prefix terkunci · nomor urut bisa manual</span>
                  </span>
                </div>
                <div
                  className={`flex items-stretch rounded-lg border overflow-hidden ${
                    duplicateNumber
                      ? 'border-red-400 bg-red-50'
                      : 'border-[#A8E0EC] bg-white'
                  }`}
                >
                  <div
                    className="px-2.5 py-1.5 bg-slate-100 border-r border-slate-200 font-mono text-[11px] font-semibold text-slate-600 flex items-center gap-1 select-none whitespace-nowrap"
                    title="Format prefix dikunci dari menu Pengaturan dan tanggal otomatis mengikuti Tanggal Terbit"
                  >
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{lockedPrefix}</span>
                  </div>
                  <input
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={seqInput}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setManualSeq(true);
                      setSeqInput(digits);
                    }}
                    onBlur={() => setSeqInput(formatSequence(seqInput))}
                    placeholder="0001"
                    className={`w-full min-w-[64px] px-2.5 py-1.5 font-mono text-[11px] font-bold focus:outline-none ${
                      duplicateNumber
                        ? 'bg-red-50 text-red-700'
                        : 'bg-[#E6F7FA]/60 text-[#04244F] focus:bg-white'
                    }`}
                  />
                </div>
                {duplicateNumber && (
                  <div className="text-[10.5px] text-red-600 font-semibold flex items-center gap-1 justify-end">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>Nomor {invoiceNumber} sudah pernah dipakai & tidak dapat digunakan ulang.</span>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-5 text-slate-600 font-medium">Tanggal Terbit</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="col-span-7 px-2.5 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-5 text-slate-600 font-medium">Jatuh Tempo</label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="col-span-7 px-2.5 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-5 text-slate-600 font-medium">Metode Bayar</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="col-span-7 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                >
                  <option>Transfer Bank</option>
                  <option>Transfer BCA</option>
                  <option>Transfer Mandiri</option>
                  <option>Transfer BRI</option>
                  <option>Tunai</option>
                  <option>QRIS</option>
                </select>
              </div>
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-5 text-slate-600 font-medium">Order / Work ID</label>
                <div className="col-span-7 flex items-center gap-1.5">
                  <input
                    value={workId}
                    onChange={(e) => setWorkId(e.target.value.toUpperCase())}
                    placeholder="CSC000000"
                    data-no-translate="true"
                    className="w-full min-w-0 px-2.5 py-1.5 border border-[#A8E0EC] bg-[#E6F7FA]/50 focus:bg-white rounded-lg font-mono font-bold text-[#04244F] tracking-wide"
                  />
                  <button
                    type="button"
                    onClick={() => setWorkId(generateRandomWorkId([...usedWorkIds, workId]))}
                    title="Acak ulang nomor Order / Work ID (CSC + 6 angka)"
                    aria-label="Acak ulang nomor Order / Work ID"
                    className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-[#E6F7FA] hover:border-[#00B8D4] text-[#04244F] shrink-0 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-5 text-slate-600 font-medium">Status</label>
                <select
                  value={status}
                  onChange={(e) => {
                    const st = e.target.value as OrderStatus;
                    setStatus(st);
                    if (st === 'Lunas') setPaidAmount(totals.grandTotal);
                  }}
                  className="col-span-7 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-semibold"
                >
                  <option value="Menunggu">Menunggu Pembayaran</option>
                  <option value="Sebagian">Dibayar Sebagian (DP)</option>
                  <option value="Lunas">Sudah Dibayar / Lunas</option>
                  <option value="Jatuh Tempo">Jatuh Tempo</option>
                </select>
              </div>
            </div>
          </div>

          {/* Table 1: BARANG / PRODUK */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#04244F]">BARANG / PRODUK (SUPPLY)</span>
              <div className="flex items-center gap-3">
                <span className="text-slate-500 tabular-nums">
                  Subtotal Barang: <strong className="text-[#04244F]">{formatRp(totals.goodsTotal)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        code: `BRG-${String(prev.length + 1).padStart(2, '0')}`,
                        desc: '',
                        unit: 'Pcs',
                        qty: 1,
                        price: 0,
                        discountPct: 0,
                      },
                    ])
                  }
                  className="text-[#008FA8] font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Barang</span>
                </button>
              </div>
            </div>
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left min-w-[680px]">
                <thead>
                  <tr className="bg-[#04244F] text-white text-[11px]">
                    <th className="py-2 px-2.5 text-center w-10">No</th>
                    <th className="py-2 px-2 w-24">Kode</th>
                    <th className="py-2 px-2">Nama Barang / Deskripsi</th>
                    <th className="py-2 px-2 w-20 text-center">Satuan</th>
                    <th className="py-2 px-2 w-16 text-center">Qty</th>
                    <th className="py-2 px-2 w-28 text-right">Harga Satuan</th>
                    <th className="py-2 px-2 w-16 text-center">Disc %</th>
                    <th className="py-2 px-2.5 w-28 text-right">Jumlah</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-2.5 text-center text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="py-1.5 px-1.5">
                        <input
                          value={it.code || ''}
                          onChange={(e) => updateRow(idx, 'code', e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-md font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          value={it.desc}
                          onChange={(e) => updateRow(idx, 'desc', e.target.value)}
                          placeholder="Nama barang / material"
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-md"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          value={it.unit || 'Pcs'}
                          onChange={(e) => updateRow(idx, 'unit', e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-center"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          min={1}
                          value={it.qty}
                          onChange={(e) => updateRow(idx, 'qty', Number(e.target.value))}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-center tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          min={0}
                          value={it.price}
                          onChange={(e) => updateRow(idx, 'price', Number(e.target.value))}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-right tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={it.discountPct || 0}
                          onChange={(e) => updateRow(idx, 'discountPct', Number(e.target.value))}
                          className="w-full px-1.5 py-1.5 border border-slate-200 rounded-md text-center tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold text-[#04244F] tabular-nums whitespace-nowrap">
                        {formatRp(it.desc.trim() ? calcLine(it) : 0)}
                      </td>
                      <td className="pr-2">
                        <button
                          type="button"
                          disabled={items.length === 1}
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Summary mirroring Document #2 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            <div className="lg:col-span-7 space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500">TERBILANG TOTAL TAGIHAN</div>
                <div className="text-sm font-bold italic text-[#04244F] mt-1">
                  {terbilangRupiah(totals.grandTotal)}
                </div>
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                <div className="text-[10.5px] font-bold text-emerald-700 tracking-wide">REKENING PEMBAYARAN RESMI</div>
                <div className="font-mono text-xs font-bold text-emerald-950 mt-1">{settings.bankAccount}</div>
                <div className="text-[11px] text-emerald-700/85 mt-1">
                  Pembayaran melalui transfer ke rekening resmi perusahaan maksimal 14 hari kalender.
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700">Catatan Tambahan Invoice</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Syarat pembayaran, referensi pengiriman, dll."
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="lg:col-span-5 border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between">
              <div className="p-4 space-y-2 tabular-nums">
                <div className="font-bold text-[#04244F] pb-2 border-b border-slate-100">
                  RINGKASAN PENJUMLAHAN & PPN {taxRate}%
                </div>
                <div className="flex justify-between font-bold text-[#04244F]">
                  <span>Total Barang / Supply</span>
                  <span className="font-mono">{formatRp(totals.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Diskon (Rp)</span>
                  <input
                    type="number"
                    min={0}
                    value={extraDiscount}
                    onChange={(e) => setExtraDiscount(Number(e.target.value))}
                    className="w-32 px-2 py-1 border border-slate-200 rounded-lg text-right font-mono"
                  />
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Dasar Pengenaan Pajak (DPP)</span>
                  <span className="font-mono">{formatRp(totals.dpp)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 text-amber-900 font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    <span>PPN</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={taxRate}
                      onChange={(e) => setTaxRate(Number(e.target.value))}
                      className="w-12 px-1 py-0.5 bg-white border border-amber-300 rounded text-center text-[11px]"
                    />
                    <span>% (Otomatis)</span>
                  </span>
                  <span className="font-mono">{formatRp(totals.tax)}</span>
                </div>
                {status !== 'Lunas' && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-slate-600">Pembayaran Awal / DP (Rp)</span>
                    <input
                      type="number"
                      min={0}
                      max={totals.grandTotal}
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(Number(e.target.value))}
                      className="w-32 px-2 py-1 border border-slate-200 rounded-lg text-right font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="bg-[#04244F] text-white px-4 py-3.5 flex items-center justify-between relative">
                <span className="font-bold tracking-tight">GRAND TOTAL TAGIHAN</span>
                <span className="font-mono text-base font-bold text-[#7DE8F5] tabular-nums">
                  {formatRp(totals.grandTotal)}
                </span>
                <div className="h-1 csc-ribbon-line absolute bottom-0 left-0 right-0" />
              </div>
            </div>
          </div>

          {/* Checkbox Bar: Stempel & Tanda Tangan Direktur Utama (per Screenshot #2) */}
          <div className="rounded-xl bg-[#F0F7FC] border border-[#BBDDF2] px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <label className="inline-flex items-center gap-2 font-medium text-[#04244F] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeStamp}
                onChange={(e) => setIncludeStamp(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#04244F] cursor-pointer"
              />
              <span>Tambahkan Stempel Perusahaan</span>
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-[#04244F] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSignature}
                onChange={(e) => setIncludeSignature(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#04244F] cursor-pointer"
              />
              <span>Tambahkan Tanda Tangan Direktur Utama</span>
            </label>
            {includeSignature && !settings.signatureImage && (
              <span className="text-[11px] text-amber-700">
                (Unggah gambar tanda tangan di menu Pengaturan agar muncul di PDF)
              </span>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || duplicateNumber}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-[#04244F] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Invoice'}</span>
            </button>
            <button
              type="button"
              disabled={saving || duplicateNumber}
              onClick={() => handleSave(true)}
              className="px-5 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-60 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#5CE1F0]" />
              <span>{saving ? 'Memproses...' : 'Simpan & Unduh PDF'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---- PREVIEW MODAL: Mirror of Document #2 ---- */
interface InvoicePreviewModalProps {
  settings: CompanySettings;
  order: Order;
  onClose: () => void;
}

export function InvoicePreviewModal({ settings, order, onClose }: InvoicePreviewModalProps) {
  const logoSrc = getSafeLogoSrc(settings.logo);
  const sigSrc = getSafeLogoSrc(settings.signatureImage || '');
  const goods = order.items || [];
  const goodsTotal = goods.reduce((s, it) => s + calcLine(it), 0);
  const subtotal = order.goodsSubtotal ?? goodsTotal;
  const extraDiscount = Number(order.extraDiscount || 0);
  const dpp = Math.max(0, subtotal - extraDiscount);
  const isPaid = order.status === 'Lunas';

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/65 flex items-start justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto">
        <div className="relative p-5 sm:p-7 space-y-5 text-xs text-slate-800 overflow-hidden">
          {/* Transparent Centered Company Watermark */}
          <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center pt-16 z-20" aria-hidden="true">
            <img
              src="/assets/aistudio/Glossy_CSC_Shield_Emblem_watermark_d665ed74.png"
              alt=""
              className="w-[380px] sm:w-[460px] max-w-[82%] h-auto object-contain opacity-[0.065] mix-blend-multiply print:opacity-[0.075]"
            />
          </div>
          {/* Dark Navy Header */}
          <div className="bg-[#04244F] text-white rounded-xl p-5 flex flex-wrap justify-between items-center gap-4 relative z-30 overflow-hidden">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-20 h-20 rounded-xl bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                {logoSrc ? (
                  <img src={logoSrc} alt={settings.companyName} className="w-full h-full object-contain p-1.5" referrerPolicy="no-referrer" />
                ) : (
                  <Building2 className="w-10 h-10 text-[#04244F]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight">{settings.companyName.toUpperCase()}</div>
                <div className="text-[11px] text-sky-100/85 max-w-sm mt-0.5">{settings.address}</div>
                <div className="text-[11px] text-sky-200/80 mt-0.5 tabular-nums">
                  Telp. {settings.phone} · NPWP: {settings.npwp}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-semibold text-sky-200 tracking-wider">DOKUMEN PENAGIHAN RESMI</div>
              <div className="text-2xl font-bold leading-tight mt-0.5">INVOICE</div>
              <div className="font-mono text-xs font-bold text-[#7DE8F5] mt-0.5">{order.invoiceNumber}</div>
            </div>
            <div className="h-1.5 csc-ribbon-line absolute bottom-0 left-0 right-0" />
          </div>

          {/* 2-col Customer & Detail */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7 border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="font-bold text-[#04244F] border-b border-slate-100 pb-1.5">
                DATA CUSTOMER / KEPADA YTH.
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-[10px] text-slate-400">Nama Customer / Perusahaan</div>
                  <div className="font-bold text-slate-900 mt-0.5">{order.customerName}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">No. Telepon / WhatsApp</div>
                  <div className="text-slate-800 mt-0.5">{order.customerPhone || '-'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Email Customer</div>
                  <div className="text-slate-800 mt-0.5">{order.customerEmail || '-'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">NPWP Customer</div>
                  <div className="font-mono text-slate-800 mt-0.5">{order.customerNpwp || '-'}</div>
                </div>
              </div>
              <div className="pt-1">
                <div className="text-[10px] text-slate-400">Alamat Lengkap Customer</div>
                <div className="text-slate-800 mt-0.5">{order.customerAddress || '-'}</div>
              </div>
            </div>

            <div className="md:col-span-5 border border-slate-200 rounded-xl p-4 space-y-1.5 tabular-nums">
              <div className="flex justify-between font-bold text-[#04244F] border-b border-slate-100 pb-1.5">
                <span>DETAIL INVOICE</span>
                <span className="text-[#008FA8]">PPN {order.taxRate}%</span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-slate-500">No. Invoice</span>
                <span className="font-mono font-bold text-[#04244F]">{order.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tanggal Terbit</span>
                <span>{formatDateId(order.date)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Jatuh Tempo</span>
                <span>{formatDateId(order.dueDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Metode Bayar</span>
                <span>{order.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Order / Work ID</span>
                <span className="font-mono">{order.workId || order.id}</span>
              </div>
            </div>
          </div>

          {/* Status Strip */}
          <div className="border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap justify-between items-center gap-2">
            <div className="flex items-center gap-2">
              <span className="text-slate-600">Status Pembayaran:</span>
              <span
                className={`font-bold ${
                  isPaid
                    ? 'text-emerald-700'
                    : order.status === 'Jatuh Tempo'
                    ? 'text-red-700'
                    : 'text-[#008FA8]'
                }`}
              >
                {isPaid ? 'SUDAH DIBAYAR / LUNAS' : order.status.toUpperCase()}
              </span>
            </div>
            <div className="text-slate-500 tabular-nums">
              Telah Dibayar: <strong className="text-[#04244F]">{formatRp(order.paidAmount)}</strong>
            </div>
          </div>

          {/* Table 1: Barang */}
          <div className="space-y-1.5">
            <div className="flex justify-between font-bold text-[#04244F]">
              <span>BARANG / PRODUK (SUPPLY)</span>
              <span className="font-normal text-slate-500 tabular-nums">
                Subtotal Barang: {formatRp(goodsTotal)}
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#04244F] text-white text-[11px]">
                    <th className="py-2 px-3 text-center">No</th>
                    <th className="py-2 px-3">Kode</th>
                    <th className="py-2 px-3">Nama Barang / Deskripsi</th>
                    <th className="py-2 px-3 text-center">Satuan</th>
                    <th className="py-2 px-3 text-center">Qty</th>
                    <th className="py-2 px-3 text-right">Harga Satuan</th>
                    <th className="py-2 px-3 text-center">Disc %</th>
                    <th className="py-2 px-3 text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {goods.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-3 text-center text-slate-400">
                        Tidak ada item barang
                      </td>
                    </tr>
                  ) : (
                    goods.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 text-center">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono text-[11px]">{it.code || `BRG-${String(idx + 1).padStart(2, '0')}`}</td>
                        <td className="py-2 px-3 font-medium">{it.desc}</td>
                        <td className="py-2 px-3 text-center">{it.unit || 'Pcs'}</td>
                        <td className="py-2 px-3 text-center">{it.qty}</td>
                        <td className="py-2 px-3 text-right">{formatRp(it.price)}</td>
                        <td className="py-2 px-3 text-center">{it.discountPct || 0}%</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatRp(calcLine(it))}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 font-bold text-[#04244F] tabular-nums">
                    <td colSpan={7} className="py-2.5 px-3 text-right">
                      TOTAL TAGIHAN
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                      {formatRp(goodsTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Summary Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7 space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[10px] font-bold text-slate-500">TERBILANG TOTAL TAGIHAN</div>
                <div className="font-bold italic text-[#04244F] mt-1">{terbilangRupiah(order.total)}</div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                <div className="text-[10px] font-bold text-emerald-700 tracking-wide">REKENING PEMBAYARAN RESMI</div>
                <div className="font-mono font-bold text-emerald-950 mt-1">{settings.bankAccount}</div>
                <div className="text-[11px] text-emerald-700/85 mt-1">
                  Pembayaran melalui transfer ke rekening resmi perusahaan maksimal 14 hari kalender.
                </div>
              </div>
            </div>

            <div className="md:col-span-5 border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between tabular-nums">
              <div className="p-4 space-y-1.5">
                <div className="font-bold text-[#04244F] border-b border-slate-100 pb-1">
                  RINGKASAN PENJUMLAHAN & PPN {order.taxRate}%
                </div>
                <div className="flex justify-between font-bold text-[#04244F]">
                  <span>Total Barang</span>
                  <span className="font-mono">{formatRp(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Diskon (Rp)</span>
                  <span className="font-mono">{formatRp(extraDiscount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>DPP</span>
                  <span className="font-mono">{formatRp(dpp)}</span>
                </div>
                <div className="flex justify-between bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 font-bold text-amber-900">
                  <span>PPN {order.taxRate}%</span>
                  <span className="font-mono">{formatRp(order.tax)}</span>
                </div>
              </div>
              <div className="bg-[#04244F] text-white px-4 py-3 flex justify-between items-center relative">
                <span className="font-bold">GRAND TOTAL</span>
                <span className="font-mono text-sm font-bold text-[#7DE8F5]">{formatRp(order.total)}</span>
                <div className="h-1 csc-ribbon-line absolute bottom-0 left-0 right-0" />
              </div>
            </div>
          </div>

          {/* Authorization Footer */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap justify-between items-end gap-4">
            <div className="text-[11px] text-slate-500">
              <div className="font-semibold text-slate-800">Dibuat oleh: {order.createdBy}</div>
              <div>Terima kasih atas kepercayaan Anda bersama {settings.companyName}.</div>
            </div>
            <div className="text-center min-w-[200px]">
              <div className="text-[11px] text-slate-600">
                {settings.city || 'Jakarta'}, {formatIndoLongDate(order.date)}
              </div>
              <div className="font-bold text-[#04244F] mt-0.5">{settings.companyName.toUpperCase()}</div>
              <div className="text-[10px] font-semibold text-slate-500 mt-0.5">KEUANGAN / OTORISASI</div>
              <div className="relative h-28 mt-2 flex items-end justify-center">
                {/* Layer 1 (BOTTOM): Tanda Tangan Direktur Utama */}
                {order.includeSignature && sigSrc && (
                  <img
                    src={sigSrc}
                    alt="Tanda Tangan Direktur Utama"
                    className="h-16 max-w-[145px] object-contain relative z-10 mix-blend-multiply pointer-events-none select-none mb-0.5"
                    referrerPolicy="no-referrer"
                  />
                )}
                {/* Layer 2 (TOP, ABOVE SIGNATURE): Stempel Perusahaan */}
                {order.includeStamp && (
                  <div className="absolute -left-2 -bottom-2 z-20 pointer-events-none">
                    <StampPreviewBadge settings={settings} />
                  </div>
                )}
              </div>
              <div className="font-bold text-[#04244F] pb-1 border-b border-[#04244F]">
                {(settings.authorizedSigner || 'KEUANGAN').toUpperCase()}
              </div>
              <div className="text-[10.5px] text-slate-500 font-medium pt-1">
                {settings.authorizedTitle || 'Direktur Utama'}
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-2 no-print">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Tutup
          </button>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-xs font-semibold text-[#04244F] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak</span>
          </button>
          <button
            onClick={() => generateInvoicePDF(settings, order)}
            className="px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#5CE1F0]" />
            <span>Unduh Invoice PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
