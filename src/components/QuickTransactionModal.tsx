import React, { useState } from 'react';
import { X, ArrowDownLeft, ArrowUpRight, Upload, FileText } from 'lucide-react';
import { InvoiceFormPayload } from './InvoiceModals';
import { ExpenseProofPayload, readExpenseProofFile } from './FinanceView';

interface QuickTransactionModalProps {
  defaultTaxRate: number;
  isManager: boolean;
  onClose: () => void;
  onCreateIncome: (payload: InvoiceFormPayload) => Promise<void>;
  onCreateExpense: (payload: {
    date: string;
    category: string;
    desc: string;
    amount: number;
    proofImage?: string;
    proofName?: string;
    proofMimeType?: string;
  }) => Promise<void>;
}

export default function QuickTransactionModal({
  defaultTaxRate,
  isManager,
  onClose,
  onCreateIncome,
  onCreateExpense,
}: QuickTransactionModalProps) {
  const [mode, setMode] = useState<'income' | 'expense'>('income');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [party, setParty] = useState('');
  const [category, setCategory] = useState('Operasional');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState('Transfer BCA');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (mode === 'income') {
        const netBeforeTax = defaultTaxRate > 0 ? Math.round(amount / (1 + defaultTaxRate / 100)) : amount;
        await onCreateIncome({
          customerName: party,
          customerEmail: '',
          customerPhone: '',
          customerAddress: '',
          customerNpwp: '',
          workId: '',
          date,
          dueDate: date,
          items: [{ code: 'TRX-01', desc, unit: 'Paket', qty: 1, price: netBeforeTax, discountPct: 0 }],
          serviceItems: [],
          extraDiscount: 0,
          taxRate: defaultTaxRate,
          paidAmount: amount,
          status: 'Lunas',
          paymentMethod,
          notes: 'Dicatat via Transaksi Cepat',
          includeStamp: false,
          includeSignature: false,
        });
      } else {
        await onCreateExpense({ date, category, desc, amount, ...(proof ? proof : {}) });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-[#04244F]">Catat Transaksi Cepat</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl mt-4 text-xs">
          <button
            type="button"
            onClick={() => setMode('income')}
            className={`py-2 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === 'income' ? 'bg-[#04244F] text-white shadow-sm' : 'text-slate-600'
            }`}
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            <span>Pemasukan</span>
          </button>
          <button
            type="button"
            disabled={!isManager}
            onClick={() => setMode('expense')}
            className={`py-2 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40 ${
              mode === 'expense' ? 'bg-[#008FA8] text-white shadow-sm' : 'text-slate-600'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>Pengeluaran</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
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

          {mode === 'income' ? (
            <div>
              <label className="font-semibold text-slate-700">Nama Pelanggan *</label>
              <input
                required
                value={party}
                onChange={(e) => setParty(e.target.value)}
                placeholder="Nama pelanggan / perusahaan"
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          ) : (
            <div>
              <label className="font-semibold text-slate-700">Kategori Pengeluaran</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option>Operasional</option>
                <option>Gaji Karyawan</option>
                <option>Sewa & Utilitas</option>
                <option>Logistik & Perjalanan</option>
                <option>Marketing</option>
                <option>Lain-lain</option>
              </select>
            </div>
          )}

          <div>
            <label className="font-semibold text-slate-700">Keterangan *</label>
            <input
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Ringkasan transaksi"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Nominal (Rp) *</label>
              <input
                type="number"
                min={1}
                required
                value={amount || ''}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold tabular-nums"
              />
            </div>
            {mode === 'income' && (
              <div>
                <label className="font-semibold text-slate-700">Metode Bayar</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option>Transfer BCA</option>
                  <option>Transfer Mandiri</option>
                  <option>Tunai</option>
                  <option>QRIS</option>
                </select>
              </div>
            )}
          </div>

          {mode === 'expense' && (
            <div>
              <label className="font-semibold text-slate-700">Bukti Pengeluaran (Opsional)</label>
              {!proof ? (
                <label className="mt-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-[#008FA8] bg-slate-50 hover:bg-[#E6F7FA]/40 cursor-pointer text-[11px] font-semibold text-[#04244F] transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[#008FA8]" />
                  <span>{processingProof ? 'Memproses...' : 'Unggah Nota / Struk / PDF'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={handleProofChange}
                    disabled={processingProof}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="mt-1 p-2 rounded-xl border border-[#A8E0EC] bg-[#E6F7FA]/40 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                    {proof.proofMimeType === 'application/pdf' ? (
                      <FileText className="w-4 h-4 text-red-600" />
                    ) : (
                      <img src={proof.proofImage} alt="Preview bukti" className="w-full h-full object-cover" />
                    )}
                  </div>
                  <span className="flex-1 truncate font-semibold text-[#04244F] text-[11px]">
                    {proof.proofName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setProof(null)}
                    className="text-[10.5px] font-semibold text-red-600 hover:underline cursor-pointer shrink-0"
                  >
                    Hapus
                  </button>
                </div>
              )}
              {proofError && (
                <div className="mt-1 text-[10.5px] font-medium text-red-600">{proofError}</div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || processingProof}
              className="px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-60 text-white font-semibold cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Transaksi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
