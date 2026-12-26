import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Download, Printer, Receipt as ReceiptIcon, Building2, Search, AlertCircle, Lock, Upload } from 'lucide-react';
import { CompanySettings, Order, Receipt, ReceiptStatus } from '../types';
import { MONTH_FULL, formatDateId, formatRp, getSafeLogoSrc } from '../utils/format';
import { formatSequence, getDocPrefixWithDate, getNextSequence, isDocNumberUsed } from '../utils/docNumbers';
import { generateReceiptPDF } from '../utils/pdfDocuments';
import { terbilangRupiah } from '../utils/terbilang';
import { processImageDataUrl } from '../utils/imageTransparency';
import { StampPreviewBadge } from './InvoiceModals';

function formatIndoLongDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const mi = parseInt(m, 10) - 1;
  return `${parseInt(d, 10)} ${MONTH_FULL[mi] || m} ${y}`;
}

export interface ReceiptFormPayload {
  customReceiptNumber?: string;
  date: string;
  paidDate: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  receivedFrom: string;
  purpose: string;
  notes: string;
  amount: number;
  paymentMethod: string;
  invoiceRef: string;
  status: ReceiptStatus;
  receivedBy: string;
  includeStamp: boolean;
  includeSignature: boolean;
  includeMaterai: boolean;
  materaiImage: string;
}

interface ReceiptBuilderModalProps {
  settings: CompanySettings;
  orders: Order[];
  usedReceiptNumbers: string[];
  defaultSigner: string;
  onClose: () => void;
  onSubmit: (payload: ReceiptFormPayload, downloadPdf: boolean) => Promise<void>;
}

export function ReceiptBuilderModal({
  settings,
  orders,
  usedReceiptNumbers,
  defaultSigner,
  onClose,
  onSubmit,
}: ReceiptBuilderModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [date, setDate] = useState(today);
  const [paidDate, setPaidDate] = useState(today);
  const [seqInput, setSeqInput] = useState(() =>
    getNextSequence(settings.receiptPrefix, 'KWT', today, usedReceiptNumbers)
  );
  const [manualSeq, setManualSeq] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Transfer Bank');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [showInvoiceDropdown, setShowInvoiceDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [amount, setAmount] = useState<number>(0);
  const [receivedFrom, setReceivedFrom] = useState('');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<ReceiptStatus>('Lunas');
  const [receivedBy, setReceivedBy] = useState(settings.authorizedSigner || defaultSigner);
  const [includeStamp, setIncludeStamp] = useState(false);
  const [includeSignature, setIncludeSignature] = useState(false);
  const [includeMaterai, setIncludeMaterai] = useState(false);
  const [materaiImage, setMateraiImage] = useState(settings.materaiImage || '');
  const [saving, setSaving] = useState(false);

  const logoSrc = getSafeLogoSrc(settings.logo);
  const materaiPreviewSrc = getSafeLogoSrc(materaiImage);

  const handleMateraiUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) return;
    if (file.size > 10_000_000) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const result = String(ev.target?.result || '');
      if (/^data:image\/(png|jpeg|jpg|webp);base64,/.test(result)) {
        const optimized = await processImageDataUrl(result, {
          maxDimension: 960,
          removeWhiteBg: false,
          outputFormat: 'image/png',
        });
        setMateraiImage(optimized);
        setIncludeMaterai(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const lockedPrefix = useMemo(
    () => getDocPrefixWithDate(settings.receiptPrefix, 'KWT', date),
    [settings.receiptPrefix, date]
  );

  useEffect(() => {
    if (!manualSeq) {
      setSeqInput(getNextSequence(settings.receiptPrefix, 'KWT', date, usedReceiptNumbers));
    }
  }, [date, manualSeq, settings.receiptPrefix, usedReceiptNumbers]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(ev.target as Node)) {
        setShowInvoiceDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const receiptNumber = `${lockedPrefix}${formatSequence(seqInput)}`;
  const duplicateNumber = isDocNumberUsed(receiptNumber, usedReceiptNumbers);

  const matchingInvoices = useMemo(() => {
    const q = invoiceQuery.trim().toLowerCase();
    if (!q) return orders.slice(0, 8);
    return orders
      .filter((o) =>
        `${o.invoiceNumber} ${o.customerName} ${o.customerPhone || ''} ${o.workId || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 10);
  }, [orders, invoiceQuery]);

  const handlePickInvoice = (ord: Order) => {
    setInvoiceRef(ord.invoiceNumber);
    setInvoiceQuery(`${ord.invoiceNumber} — ${ord.customerName}`);
    setShowInvoiceDropdown(false);
    setCustomerName(ord.customerName);
    setCustomerPhone(ord.customerPhone || '');
    setCustomerEmail(ord.customerEmail || '');
    setCustomerAddress(ord.customerAddress || '');
    setReceivedFrom(ord.customerName);
    setAmount(Number(ord.total || 0));
    const descList = (ord.items || []).map((i) => i.desc).filter(Boolean).join(', ');
    setPurpose(`Pembayaran untuk ${ord.invoiceNumber}${descList ? ` — ${descList}` : ''}`);
    setPaymentMethod(ord.paymentMethod || 'Transfer Bank');
    setStatus('Lunas');
  };

  const handleClearInvoice = () => {
    setInvoiceRef('');
    setInvoiceQuery('');
  };

  const handleSave = async (downloadPdf: boolean) => {
    if (duplicateNumber) return;
    setSaving(true);
    try {
      await onSubmit(
        {
          customReceiptNumber: receiptNumber.trim() || undefined,
          date,
          paidDate,
          customerName,
          customerPhone,
          customerEmail,
          customerAddress,
          receivedFrom: receivedFrom.trim() || customerName,
          purpose,
          notes,
          amount,
          paymentMethod,
          invoiceRef,
          status,
          receivedBy,
          includeStamp,
          includeSignature,
          includeMaterai,
          materaiImage,
        },
        downloadPdf
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/65 flex items-start justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto border border-slate-200">
        {/* Header Bar mirroring Document #3 */}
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
                FORM KWITANSI
              </div>
              <h2 className="text-base font-bold truncate">{settings.companyName}</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            aria-label="Tutup form kwitansi"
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
          className="p-5 sm:p-6 space-y-4 text-xs"
        >
          {/* Searchable No. Referensi / Invoice Combobox */}
          <div ref={dropdownRef} className="bg-[#E6F7FA] border border-[#A8E0EC] rounded-xl p-3.5 space-y-2 relative">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-bold text-[#04244F]">No. Referensi / Invoice (Cari & Klik Otomatis)</label>
              <span className="text-[11px] text-[#00778D]">
                Nominal kwitansi tidak digandakan ke Buku Besar
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#008FA8] absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={invoiceQuery}
                onFocus={() => setShowInvoiceDropdown(true)}
                onChange={(e) => {
                  setInvoiceQuery(e.target.value);
                  setShowInvoiceDropdown(true);
                  if (!e.target.value.trim()) setInvoiceRef('');
                }}
                placeholder="Ketik No. Invoice atau nama customer lalu klik untuk isi otomatis..."
                className="w-full pl-9 pr-8 py-2 border border-[#A8E0EC] rounded-lg bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40"
              />
              {(invoiceQuery || invoiceRef) && (
                <button
                  type="button"
                  onClick={handleClearInvoice}
                  className="absolute right-2.5 top-2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Hapus referensi invoice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {showInvoiceDropdown && (
                <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {matchingInvoices.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-400 text-center">
                      Tidak ada invoice yang cocok. Anda tetap bisa mengisi data secara manual.
                    </div>
                  ) : (
                    matchingInvoices.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => handlePickInvoice(o)}
                        className="w-full text-left px-3 py-2.5 hover:bg-[#E6F7FA] transition flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-[#04244F] text-[11px] truncate">
                            {o.invoiceNumber}
                          </div>
                          <div className="text-slate-600 text-[11px] truncate">
                            {o.customerName} · {formatDateId(o.date)}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-mono font-bold text-[#04244F] text-[11px]">
                            {formatRp(o.total)}
                          </div>
                          <div className="text-[10px] font-semibold text-[#008FA8]">{o.status}</div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            {invoiceRef && (
              <div className="text-[11px] font-semibold text-[#04244F]">
                Terhubung ke Invoice: <span className="font-mono text-[#008FA8]">{invoiceRef}</span> (data customer & nominal terisi otomatis)
              </div>
            )}
          </div>

          {/* 2-Column Top Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-[#04244F]">DATA CUSTOMER / SUDAH TERIMA DARI</span>
                <span className="text-[11px] text-slate-400">Wajib diisi lengkap</span>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Nama Customer / Perusahaan *</label>
                <input
                  required
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (!receivedFrom) setReceivedFrom(e.target.value);
                  }}
                  placeholder="PT / CV / Nama Perorangan"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700">No. Telepon / WhatsApp</label>
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Email / NPWP (Opsional)</label>
                  <input
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Alamat Customer</label>
                <input
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="lg:col-span-5 border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-[#04244F]">NOMOR & PEMBAYARAN</span>
                <span className="font-bold text-emerald-700">{status.toUpperCase()}</span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-slate-700">Nomor Kwitansi *</label>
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
                    className="px-2.5 py-2 bg-slate-100 border-r border-slate-200 font-mono text-[11px] font-semibold text-slate-600 flex items-center gap-1 select-none whitespace-nowrap"
                    title="Format prefix dikunci dari menu Pengaturan dan tanggal otomatis mengikuti Tanggal Kwitansi"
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
                    className={`w-full min-w-[64px] px-2.5 py-2 font-mono text-[11px] font-bold focus:outline-none ${
                      duplicateNumber
                        ? 'bg-red-50 text-red-700'
                        : 'bg-[#E6F7FA]/60 text-[#04244F] focus:bg-white'
                    }`}
                  />
                </div>
                {duplicateNumber && (
                  <div className="text-[10.5px] text-red-600 font-semibold flex items-center gap-1 mt-1">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>Nomor {receiptNumber} sudah pernah dipakai & tidak dapat digunakan ulang.</span>
                  </div>
                )}
              </div>
              <div>
                <label className="font-semibold text-slate-700">NPWP Perusahaan</label>
                <input
                  readOnly
                  value={settings.npwp || '-'}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-[11px] bg-slate-50 text-slate-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700">Tanggal Kwitansi</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full mt-1 px-2.5 py-2 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Metode Bayar</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full mt-1 px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option>Transfer Bank</option>
                    <option>Transfer BCA</option>
                    <option>Transfer Mandiri</option>
                    <option>Tunai</option>
                    <option>QRIS</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Nominal Pembayaran (Banyaknya Uang) */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="font-bold text-[#04244F]">NOMINAL PEMBAYARAN (BANYAKNYA UANG)</div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              <div className="md:col-span-5">
                <label className="text-[11px] text-slate-500 font-medium">Jumlah Uang (Rp) *</label>
                <div className="flex mt-1">
                  <span className="px-3 py-2.5 bg-[#04244F] text-white font-bold rounded-l-lg">Rp</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={amount || ''}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    placeholder="0"
                    className="w-full px-3 py-2 border border-l-0 border-slate-200 rounded-r-lg font-mono text-sm font-bold text-[#04244F] tabular-nums"
                  />
                </div>
              </div>
              <div className="md:col-span-7">
                <label className="text-[11px] text-slate-500 font-medium">Terbilang (Otomatis)</label>
                <div className="mt-1 px-3.5 py-2.5 rounded-lg bg-[#E6F7FA] border border-[#A8E0EC] font-bold italic text-[#04244F] min-h-[42px] flex items-center">
                  {terbilangRupiah(amount)}
                </div>
              </div>
            </div>
          </div>

          {/* Keterangan Kegiatan / Untuk Pembayaran */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-[#04244F] text-white px-4 py-2.5 flex justify-between items-center">
              <span className="font-bold">KETERANGAN KEGIATAN / UNTUK PEMBAYARAN</span>
              <span className="text-[11px] text-sky-200">Detail transaksi & kegiatan</span>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="font-semibold text-slate-700">Sudah Diterima Dari *</label>
                <input
                  required
                  value={receivedFrom}
                  onChange={(e) => setReceivedFrom(e.target.value)}
                  placeholder="Nama orang / perusahaan pembayar"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Untuk Pembayaran (Utama) *</label>
                <textarea
                  required
                  rows={3}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Contoh: Pembayaran lunas pembelian barang / jasa pengiriman..."
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg resize-none"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Catatan Tambahan (Opsional)</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Kolom Status Pembayaran */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2.5">
            <div className="font-bold text-emerald-800">
              KOLOM STATUS PEMBAYARAN — {status.toUpperCase()} ({formatRp(amount)})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-700">Status Pembayaran</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ReceiptStatus)}
                  className="w-full mt-1 px-3 py-2 bg-white border border-emerald-200 rounded-lg font-bold text-emerald-800"
                >
                  <option value="Lunas">SUDAH DIBAYARKAN (LUNAS)</option>
                  <option value="Sebagian">PEMBAYARAN SEBAGIAN (DP)</option>
                  <option value="Menunggu Verifikasi">MENUNGGU VERIFIKASI</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-700">Tanggal Dibayarkan</label>
                <input
                  type="date"
                  required
                  value={paidDate}
                  onChange={(e) => setPaidDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 bg-white border border-emerald-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-700">Diterima Oleh</label>
                <input
                  required
                  value={receivedBy}
                  onChange={(e) => setReceivedBy(e.target.value)}
                  className="w-full mt-1 px-3 py-2 bg-white border border-emerald-200 rounded-lg font-semibold"
                />
              </div>
            </div>
          </div>

          {/* Checkbox Bar: Materai (Khusus Kwitansi), Stempel & Tanda Tangan Direktur Utama */}
          <div className="rounded-xl bg-[#F0F7FC] border border-[#BBDDF2] px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="inline-flex items-center gap-2 font-medium text-[#04244F] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeMaterai}
                  onChange={(e) => setIncludeMaterai(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-emerald-600 cursor-pointer"
                />
                <span>Tambahkan Materai</span>
              </label>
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
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#D2E7F5]">
              <div className="w-12 h-12 rounded-lg bg-white border border-dashed border-emerald-300 flex items-center justify-center overflow-hidden p-0.5 shrink-0">
                {materaiPreviewSrc ? (
                  <img
                    src={materaiPreviewSrc}
                    alt="Preview Materai"
                    className="max-h-full max-w-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-[9px] text-slate-400 text-center leading-tight">Materai</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer text-[11px]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{materaiPreviewSrc ? 'Ganti Gambar Materai' : 'Upload Materai'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleMateraiUpload}
                    className="hidden"
                  />
                </label>
                {materaiImage && (
                  <button
                    type="button"
                    onClick={() => {
                      setMateraiImage('');
                      setIncludeMaterai(false);
                    }}
                    className="text-[11px] text-red-600 hover:underline font-medium cursor-pointer"
                  >
                    Hapus Materai
                  </button>
                )}
                <span className="text-[10.5px] text-slate-500">
                  Urutan lapisan: Materai (bawah) → Tanda Tangan (tengah) → Stempel (atas).
                </span>
              </div>
            </div>

            {includeSignature && !settings.signatureImage && (
              <div className="text-[11px] text-amber-700">
                (Unggah gambar tanda tangan di menu Pengaturan agar muncul di PDF)
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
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
              <ReceiptIcon className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Kwitansi'}</span>
            </button>
            <button
              type="button"
              disabled={saving || duplicateNumber}
              onClick={() => handleSave(true)}
              className="px-5 py-2 rounded-xl bg-[#008FA8] hover:bg-[#007388] disabled:opacity-60 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{saving ? 'Memproses...' : 'Simpan & Unduh PDF'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---- PREVIEW MODAL: Mirror of Document #3 ---- */
interface ReceiptPreviewModalProps {
  settings: CompanySettings;
  receipt: Receipt;
  onClose: () => void;
}

export function ReceiptPreviewModal({ settings, receipt, onClose }: ReceiptPreviewModalProps) {
  const logoSrc = getSafeLogoSrc(settings.logo);
  const sigSrc = getSafeLogoSrc(settings.signatureImage || '');
  const materaiSrc = getSafeLogoSrc(receipt.materaiImage || settings.materaiImage || '');
  const isPaid = receipt.status === 'Lunas';

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/65 flex items-start justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden my-auto">
        <div className="relative p-5 sm:p-7 space-y-4 text-xs text-slate-800 overflow-hidden">
          {/* Transparent Centered Company Watermark */}
          <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center pt-14 z-20" aria-hidden="true">
            <img
              src="/assets/aistudio/Glossy_CSC_Shield_Emblem_watermark_d665ed74.png"
              alt=""
              className="w-[340px] sm:w-[420px] max-w-[82%] h-auto object-contain opacity-[0.065] mix-blend-multiply print:opacity-[0.075]"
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
                <div className="text-sm font-bold">{settings.companyName.toUpperCase()}</div>
                <div className="text-[11px] text-sky-100/85 max-w-xs mt-0.5">{settings.address}</div>
                <div className="text-[11px] text-sky-200/80 mt-0.5 tabular-nums">Telp. {settings.phone}</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] font-semibold text-sky-200 tracking-wider">BUKTI PEMBAYARAN RESMI</div>
              <div className="text-2xl font-bold leading-tight mt-0.5">KWITANSI</div>
              <div className="font-mono text-xs font-bold text-[#7DE8F5] mt-0.5">{receipt.receiptNumber}</div>
            </div>
            <div className="h-1.5 csc-ribbon-line absolute bottom-0 left-0 right-0" />
          </div>

          {/* 2-Column Info */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7 border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="font-bold text-[#04244F] border-b border-slate-100 pb-1">
                DATA CUSTOMER / SUDAH TERIMA DARI
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Nama Customer / Perusahaan</div>
                <div className="font-bold text-slate-900 mt-0.5">{receipt.customerName}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] text-slate-400">Telepon</div>
                  <div>{receipt.customerPhone || '-'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Email / NPWP</div>
                  <div>{receipt.customerEmail || '-'}</div>
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Alamat</div>
                <div>{receipt.customerAddress || '-'}</div>
              </div>
            </div>

            <div className="md:col-span-5 border border-slate-200 rounded-xl p-4 space-y-1.5">
              <div className="flex justify-between font-bold text-[#04244F] border-b border-slate-100 pb-1">
                <span>NOMOR & PEMBAYARAN</span>
                <span className={isPaid ? 'text-emerald-700' : 'text-[#008FA8]'}>
                  {receipt.status.toUpperCase()}
                </span>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Nomor Kwitansi</div>
                <div className="font-mono font-bold text-[#04244F]">{receipt.receiptNumber}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">NPWP Perusahaan</div>
                <div className="font-mono">{settings.npwp || '-'}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] text-slate-400">Tanggal</div>
                  <div className="tabular-nums">{formatDateId(receipt.date)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Metode Bayar</div>
                  <div>{receipt.paymentMethod}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Keterangan */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-[#04244F] text-white px-4 py-2 font-bold flex justify-between">
              <span>KETERANGAN KEGIATAN / UNTUK PEMBAYARAN</span>
              {receipt.invoiceRef && <span className="font-mono text-[11px] text-[#7DE8F5]">Ref: {receipt.invoiceRef}</span>}
            </div>
            <div className="p-4 space-y-2.5">
              <div>
                <div className="text-[10px] text-slate-400">Sudah Diterima Dari</div>
                <div className="font-bold text-slate-900">{receipt.receivedFrom}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Untuk Pembayaran</div>
                <div className="text-slate-800 whitespace-pre-line leading-relaxed">{receipt.purpose}</div>
              </div>
              {receipt.notes && (
                <div>
                  <div className="text-[10px] text-slate-400">Catatan Tambahan</div>
                  <div className="text-slate-600">{receipt.notes}</div>
                </div>
              )}
            </div>
          </div>

          {/* Nominal + Terbilang — Positioned directly ABOVE Rekening */}
          <div className="border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-5">
              <div className="text-[10px] font-bold text-slate-500">NOMINAL PEMBAYARAN (RP)</div>
              <div className="flex items-center mt-1 border border-slate-200 rounded-lg overflow-hidden">
                <span className="bg-[#04244F] text-white font-bold px-3 py-2">Rp</span>
                <span className="font-mono text-base font-bold text-[#04244F] px-3 tabular-nums">
                  {Math.round(receipt.amount).toLocaleString('id-ID')}
                </span>
              </div>
            </div>
            <div className="sm:col-span-7">
              <div className="text-[10px] font-bold text-slate-500">TERBILANG (OTOMATIS)</div>
              <div className="mt-1 px-3 py-2 rounded-lg bg-[#E6F7FA] border border-[#A8E0EC] font-bold italic text-[#04244F]">
                {terbilangRupiah(receipt.amount)}
              </div>
            </div>
          </div>

          {/* Rekening — Styled GREEN */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
            <div className="text-[10px] font-bold text-emerald-700">REKENING PEMBAYARAN RESMI</div>
            <div className="font-mono font-bold text-emerald-950 mt-0.5">{settings.bankAccount}</div>
          </div>

          {/* Stamp, Signature & Materai (Layer 1: Materai -> Layer 2: Tanda Tangan -> Layer 3: Stempel) */}
          <div className="pt-3 flex flex-wrap justify-between items-end gap-4">
            <div className="space-y-2 max-w-xs">
              <div className="flex items-stretch gap-2">
                <div className="border-2 border-[#04244F] rounded-xl px-3.5 py-2">
                  <div className="text-[9px] font-bold text-slate-500">JUMLAH DITERIMA</div>
                  <div className="font-mono text-sm font-bold text-[#04244F] tabular-nums">
                    {formatRp(receipt.amount)}
                  </div>
                </div>
                <div
                  className={`rounded-xl px-3.5 py-2 text-white font-bold text-[11px] flex flex-col justify-center items-center leading-tight ${
                    isPaid ? 'bg-emerald-600' : 'bg-[#008FA8]'
                  }`}
                >
                  <span>{isPaid ? 'SUDAH' : 'STATUS'}</span>
                  <span>{isPaid ? 'DIBAYARKAN' : receipt.status.toUpperCase().split(' ')[0]}</span>
                </div>
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                Kwitansi ini merupakan bukti pembayaran resmi yang sah apabila telah ditandatangani dan/atau dibubuhi stempel perusahaan.
              </p>
            </div>

            <div className="text-center min-w-[205px]">
              <div className="text-slate-600">
                {settings.city || 'Jakarta'}, {formatIndoLongDate(receipt.paidDate || receipt.date)}
              </div>
              <div className="font-bold text-[#04244F] mt-0.5">{settings.companyName.toUpperCase()}</div>
              <div className="text-[10px] text-slate-500">KEUANGAN / OTORISASI</div>
              <div className="relative h-28 mt-2 flex items-end justify-center">
                {/* Layer 1 (PALING BAWAH): Materai */}
                {receipt.includeMaterai && materaiSrc && (
                  <img
                    src={materaiSrc}
                    alt="Materai Kwitansi"
                    className="h-[70px] w-auto max-w-[78px] object-contain absolute left-5 bottom-1 z-10 pointer-events-none select-none rounded-sm shadow-xs"
                    referrerPolicy="no-referrer"
                  />
                )}
                {/* Layer 2 (TENGAH): Tanda Tangan Direktur Utama */}
                {receipt.includeSignature && sigSrc && (
                  <img
                    src={sigSrc}
                    alt="Tanda Tangan Direktur Utama"
                    className="h-16 max-w-[145px] object-contain relative z-20 mix-blend-multiply pointer-events-none select-none mb-0.5"
                    referrerPolicy="no-referrer"
                  />
                )}
                {/* Layer 3 (PALING ATAS): Stempel Perusahaan */}
                {receipt.includeStamp && (
                  <div className="absolute -left-2 -bottom-2 z-30 pointer-events-none">
                    <StampPreviewBadge settings={settings} />
                  </div>
                )}
              </div>
              <div className="font-bold text-[#04244F] pb-1 border-b border-[#04244F]">
                {(receipt.receivedBy || settings.authorizedSigner || 'KEUANGAN').toUpperCase()}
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
            onClick={() => generateReceiptPDF(settings, receipt)}
            className="px-4 py-2 rounded-xl bg-[#008FA8] hover:bg-[#007388] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Kwitansi PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
