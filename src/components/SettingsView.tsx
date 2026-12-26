import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  HardDriveDownload,
  Upload,
  Building2,
  Save,
  AlertCircle,
  Loader2,
  Globe,
  Search,
  Lock,
  PieChart,
  RotateCcw,
  Scale,
} from 'lucide-react';
import { CompanySettings, DEFAULT_PROFIT_SHARE, ProfitShareConfig } from '../types';
import { getSafeLogoSrc } from '../utils/format';
import { getDocPrefixWithDate } from '../utils/docNumbers';
import { compressImageForCloud, removeWhiteBackground } from '../utils/imageTransparency';
import { WORLD_LANGUAGES, getLanguageOption } from '../utils/languages';
import {
  MOTION_SPRING,
  fadeUpItem,
  staggerContainer,
} from './MotionPrimitives';

export type CloudSyncState =
  | 'disconnected'
  | 'syncing'
  | 'synced'
  | 'unauthorized'
  | 'error';

type AssetField = 'logo' | 'stampImage' | 'signatureImage' | 'materaiImage';

const ASSET_LABELS: Record<AssetField, string> = {
  logo: 'Logo perusahaan',
  stampImage: 'Stempel perusahaan',
  signatureImage: 'Tanda tangan Direktur Utama',
  materaiImage: 'Gambar materai kwitansi',
};

interface SettingsViewProps {
  settings: CompanySettings;
  settingsSyncVersion: number;
  isDirector: boolean;
  isServer: boolean;
  language: string;
  isTranslating: boolean;
  onChangeLanguage: (langCode: string) => void;
  onSaveSettings: (next: CompanySettings) => Promise<void>;
  onSaveSettingPatch: (patch: Partial<CompanySettings>, successMessage?: string) => Promise<void>;
  profitShareConfig?: ProfitShareConfig;
  onSaveProfitShare?: (next: ProfitShareConfig) => Promise<void>;
  onDownloadBackup: () => void;
  onRestoreBackup: (jsonText: string) => Promise<void>;
}

export default function SettingsView({
  settings,
  settingsSyncVersion,
  isDirector,
  isServer,
  language,
  isTranslating,
  onChangeLanguage,
  onSaveSettings,
  onSaveSettingPatch,
  profitShareConfig,
  onSaveProfitShare,
  onDownloadBackup,
  onRestoreBackup,
}: SettingsViewProps) {
  const [form, setForm] = useState<CompanySettings>({
    ...settings,
    menus: { ...settings.menus },
  });
  const [saving, setSaving] = useState(false);
  const [savingAsset, setSavingAsset] = useState<AssetField | null>(null);
  const [assetError, setAssetError] = useState<string>('');
  const [savedAt, setSavedAt] = useState<string>('');
  const [langSearch, setLangSearch] = useState<string>('');
  const [psDraft, setPsDraft] = useState<ProfitShareConfig>(() => ({
    komisarisPct: profitShareConfig?.komisarisPct ?? DEFAULT_PROFIT_SHARE.komisarisPct,
    direksiPct: profitShareConfig?.direksiPct ?? DEFAULT_PROFIT_SHARE.direksiPct,
    kasPerusahaanPct: profitShareConfig?.kasPerusahaanPct ?? DEFAULT_PROFIT_SHARE.kasPerusahaanPct,
    operasionalPct: profitShareConfig?.operasionalPct ?? DEFAULT_PROFIT_SHARE.operasionalPct,
  }));
  const [savingPs, setSavingPs] = useState(false);

  useEffect(() => {
    if (!profitShareConfig) return;
    setPsDraft({
      komisarisPct: profitShareConfig.komisarisPct,
      direksiPct: profitShareConfig.direksiPct,
      kasPerusahaanPct: profitShareConfig.kasPerusahaanPct,
      operasionalPct: profitShareConfig.operasionalPct,
    });
  }, [
    profitShareConfig?.komisarisPct,
    profitShareConfig?.direksiPct,
    profitShareConfig?.kasPerusahaanPct,
    profitShareConfig?.operasionalPct,
  ]);

  const roundPs = (n: number) => Math.round(n * 100) / 100;
  const psTotal = roundPs(
    Number(psDraft.komisarisPct || 0) +
      Number(psDraft.direksiPct || 0) +
      Number(psDraft.kasPerusahaanPct || 0) +
      Number(psDraft.operasionalPct || 0)
  );
  const psValid = Math.abs(psTotal - 100) < 0.01;
  const psActive = profitShareConfig || DEFAULT_PROFIT_SHARE;
  const psDirty =
    Math.abs(psDraft.komisarisPct - psActive.komisarisPct) > 0.001 ||
    Math.abs(psDraft.direksiPct - psActive.direksiPct) > 0.001 ||
    Math.abs(psDraft.kasPerusahaanPct - psActive.kasPerusahaanPct) > 0.001 ||
    Math.abs(psDraft.operasionalPct - psActive.operasionalPct) > 0.001;

  const handlePsField = (
    key: 'komisarisPct' | 'direksiPct' | 'kasPerusahaanPct' | 'operasionalPct',
    raw: string
  ) => {
    const parsed = raw === '' ? 0 : parseFloat(raw);
    if (!Number.isFinite(parsed)) return;
    setPsDraft((prev) => ({
      ...prev,
      [key]: roundPs(Math.min(100, Math.max(0, parsed))),
    }));
  };

  const handlePsNormalize = () => {
    if (psTotal <= 0) {
      setPsDraft({ ...DEFAULT_PROFIT_SHARE });
      return;
    }
    const factor = 100 / psTotal;
    const k = roundPs(psDraft.komisarisPct * factor);
    const d = roundPs(psDraft.direksiPct * factor);
    const kas = roundPs(psDraft.kasPerusahaanPct * factor);
    const ops = roundPs(Math.max(0, 100 - k - d - kas));
    setPsDraft({
      komisarisPct: k,
      direksiPct: d,
      kasPerusahaanPct: kas,
      operasionalPct: ops,
    });
  };

  const handlePsSave = async () => {
    if (!onSaveProfitShare || !psValid || !isDirector || savingPs) return;
    setSavingPs(true);
    try {
      await onSaveProfitShare({
        komisarisPct: roundPs(psDraft.komisarisPct),
        direksiPct: roundPs(psDraft.direksiPct),
        kasPerusahaanPct: roundPs(psDraft.kasPerusahaanPct),
        operasionalPct: roundPs(psDraft.operasionalPct),
      });
    } finally {
      setSavingPs(false);
    }
  };

  const currentLang = getLanguageOption(language);
  const filteredLanguages = WORLD_LANGUAGES.filter((l) => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return true;
    return `${l.name} ${l.nativeName} ${l.code}`.toLowerCase().includes(q);
  });

  // Keep uploaded assets strictly synced with latest values without wiping unsaved text edits
  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      logo: settings.logo,
      stampImage: settings.stampImage || '',
      signatureImage: settings.signatureImage || '',
      materaiImage: settings.materaiImage || '',
    }));
  }, [settings.logo, settings.stampImage, settings.signatureImage, settings.materaiImage]);

  // Refresh full form when a cloud/backup sync pull updates settings externally
  useEffect(() => {
    if (settingsSyncVersion === 0) return;
    setForm({
      ...settings,
      menus: { ...settings.menus },
    });
  }, [settingsSyncVersion]);

  const logoSrc = getSafeLogoSrc(form.logo);
  const stampSrc = getSafeLogoSrc(form.stampImage || '');
  const signatureSrc = getSafeLogoSrc(form.signatureImage || '');
  const materaiSrc = getSafeLogoSrc(form.materaiImage || '');

  const persistAsset = async (field: AssetField, value: string, actionLabel: string) => {
    if (!isServer) {
      setAssetError('Pengaturan perusahaan terkunci. Hanya Akun Server Pusat yang dapat mengubah aset ini.');
      return;
    }
    setAssetError('');
    setSavingAsset(field);
    setForm((prev) => ({ ...prev, [field]: value }));
    try {
      await onSaveSettingPatch(
        { [field]: value } as Partial<CompanySettings>,
        `${ASSET_LABELS[field]} berhasil ${actionLabel} & tersimpan permanen.`
      );
      setSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      // Revert visual preview if save failed
      setForm((prev) => ({ ...prev, [field]: settings[field] || '' }));
      setAssetError(
        err instanceof Error
          ? err.message
          : `Gagal menyimpan ${ASSET_LABELS[field].toLowerCase()}.`
      );
    } finally {
      setSavingAsset(null);
    }
  };

  const handleImageChange = (field: AssetField) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isServer) {
      setAssetError('Pengaturan perusahaan terkunci. Hanya Akun Server Pusat yang dapat mengubah gambar.');
      return;
    }
    setAssetError('');
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setAssetError('Format file harus PNG, JPG, JPEG, atau WebP.');
      return;
    }
    if (file.size > 10_000_000) {
      setAssetError('Ukuran file maksimal 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      setAssetError('Gagal membaca file gambar dari perangkat.');
    };
    reader.onload = async (ev) => {
      const result = String(ev.target?.result || '');
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(result)) {
        setAssetError('Format gambar tidak didukung.');
        return;
      }
      setSavingAsset(field);
      try {
        const processed =
          field === 'signatureImage' || field === 'stampImage'
            ? await removeWhiteBackground(result, field === 'signatureImage' ? 224 : 228)
            : await compressImageForCloud(result, {
                keepAlpha: false,
                removeWhiteBg: false,
                maxDimension: 720,
                maxChars: 580_000,
              });
        await persistAsset(field, processed, 'diunggah');
      } catch (err) {
        setAssetError(
          err instanceof Error ? err.message : `Gagal memproses ${ASSET_LABELS[field].toLowerCase()}.`
        );
        setSavingAsset(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = (field: AssetField) => {
    void persistAsset(field, '', 'dihapus');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const text = String(ev.target?.result || '');
      if (text) await onRestoreBackup(text);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isServer) {
      setAssetError('Pengaturan perusahaan terkunci. Hanya Akun Server Pusat yang dapat mengubah data Settings.');
      return;
    }
    setSaving(true);
    setAssetError('');
    try {
      await onSaveSettings(form);
      setSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
    } catch {
      // Error toast is already surfaced by App.tsx
    } finally {
      setSaving(false);
    }
  };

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
            {settings.menus.settings} Perusahaan
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Logo, stempel, tanda tangan, dan materai otomatis tersimpan permanen begitu diunggah. Data tetap sama walau keluar akun, muat ulang, atau aplikasi diperbarui.
          </p>
        </div>
        {(savingAsset || saving) && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full border bg-sky-50 border-sky-200 text-[#04244F]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Menyimpan...</span>
          </div>
        )}
      </motion.div>

      {/* World Languages Selector Card */}
      <motion.div
        variants={fadeUpItem}
        className="bg-white rounded-2xl border border-[#DCE6F0] p-4 sm:p-5 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#04244F] text-[#5CE1F0] flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-[#04244F] text-sm flex items-center gap-2 flex-wrap">
                <span>Pengaturan Bahasa Website</span>
                <span
                  data-no-translate="true"
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#E6F7FA] text-[#008FA8] border border-[#A8E0EC]"
                >
                  {currentLang.nativeName} ({currentLang.code})
                </span>
                {isTranslating && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008FA8]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Menerjemahkan...</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pilih salah satu dari {WORLD_LANGUAGES.length} bahasa di dunia. Seluruh menu, tombol, tabel, dan halaman website langsung berubah otomatis mengikuti bahasa yang dipilih.
              </p>
            </div>
          </div>

          {language !== 'id' && (
            <button
              type="button"
              onClick={() => onChangeLanguage('id')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#04244F] font-semibold cursor-pointer shrink-0 transition-colors"
            >
              Kembali ke Bahasa Indonesia
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={langSearch}
              onChange={(e) => setLangSearch(e.target.value)}
              placeholder="Cari bahasa (contoh: Inggris, Arab, Jepang, Jawa)..."
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 focus:border-[#00B8D4]"
            />
          </div>
          <div className="md:col-span-7">
            <select
              aria-label="Pilih bahasa website"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value)}
              data-no-translate="true"
              className="w-full px-3 py-2 border border-[#A8E0EC] rounded-xl bg-[#F0F9FC] font-semibold text-[#04244F] focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 cursor-pointer"
            >
              {WORLD_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} — {l.nativeName} ({l.code}){l.dir === 'rtl' ? ' · RTL' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Scrollable Quick Picker for All World Languages */}
        <div
          data-no-translate="true"
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-1.5 max-h-44 overflow-y-auto pr-1 pt-1"
        >
          {filteredLanguages.map((l) => {
            const active = l.code === language;
            return (
              <button
                key={l.code}
                type="button"
                onClick={() => onChangeLanguage(l.code)}
                className={`text-left px-2.5 py-2 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#04244F] border-[#04244F] text-white shadow-xs'
                    : 'bg-slate-50 hover:bg-[#E6F7FA] border-slate-200 hover:border-[#00B8D4]/60 text-slate-700'
                }`}
              >
                <div className={`font-bold text-[11px] truncate ${active ? 'text-[#5CE1F0]' : 'text-[#04244F]'}`}>
                  {l.nativeName}
                </div>
                <div className={`text-[10px] truncate ${active ? 'text-sky-100/85' : 'text-slate-500'}`}>
                  {l.name} ({l.code})
                </div>
              </button>
            );
          })}
          {filteredLanguages.length === 0 && (
            <div className="col-span-full py-4 text-center text-slate-400">
              Bahasa tidak ditemukan.
            </div>
          )}
        </div>
      </motion.div>

      {assetError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{assetError}</span>
        </div>
      )}

      {!isServer && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <div className="font-bold">Pengaturan Perusahaan Terkunci Permanen</div>
            <div className="text-[11px] text-amber-800 mt-0.5">
              Seluruh identitas, nomor rekening, NPWP, prefix dokumen, logo, stempel, tanda tangan, materai, target, dan nama menu hanya dapat diubah oleh <strong>Akun Server Pusat</strong>.
            </div>
          </div>
        </div>
      )}

      <motion.form variants={fadeUpItem} onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        {/* Identitas & Logo */}
        <fieldset disabled={!isServer} className={`bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 ${!isServer ? 'opacity-90' : ''}`}>
          <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
            <span>Identitas & Logo Perusahaan</span>
            {!isServer && (
              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                <Lock className="w-3 h-3" />
                <span>Terkunci</span>
              </span>
            )}
          </h2>

          <div className="flex items-center gap-4 pb-2">
            <div className="w-16 h-16 rounded-2xl bg-[#E6F7FA] flex items-center justify-center overflow-hidden shrink-0 border border-slate-200">
              {logoSrc ? (
                <img src={logoSrc} alt="Logo" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <Building2 className="w-7 h-7 text-[#04244F]" />
              )}
            </div>
            {isServer && (
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer">
                  {savingAsset === 'logo' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{savingAsset === 'logo' ? 'Menyimpan...' : 'Unggah Logo'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageChange('logo')} className="hidden" />
                </label>
                {form.logo && (
                  <button
                    type="button"
                    onClick={() => handleRemoveImage('logo')}
                    disabled={savingAsset === 'logo'}
                    className="block text-[11px] text-red-600 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Hapus logo
                  </button>
                )}
                <div className="text-[11px] text-slate-400">PNG, JPG, atau WebP (maks. 10 MB · otomatis disimpan)</div>
              </div>
            )}
          </div>

          <div>
            <label className="font-semibold text-slate-700">Nama Perusahaan</label>
            <input
              required
              value={form.companyName}
              onChange={(e) => setForm((prev) => ({ ...prev, companyName: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700">Tagline</label>
            <input
              value={form.tagline}
              onChange={(e) => setForm((prev) => ({ ...prev, tagline: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700">Alamat Perusahaan</label>
            <input
              value={form.address}
              onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Telepon</label>
              <input
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">NPWP</label>
              <input
                value={form.npwp}
                onChange={(e) => setForm((prev) => ({ ...prev, npwp: e.target.value }))}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-700">Rekening Bank untuk Invoice & Kwitansi</label>
            <input
              value={form.bankAccount}
              onChange={(e) => setForm((prev) => ({ ...prev, bankAccount: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Kota Penandatanganan</label>
              <input
                value={form.city || ''}
                onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                placeholder="Bekasi"
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Nama Pejabat / Otorisasi</label>
              <input
                value={form.authorizedSigner || ''}
                onChange={(e) => setForm((prev) => ({ ...prev, authorizedSigner: e.target.value }))}
                placeholder="Nama penanda tangan invoice & kwitansi"
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700">Jabatan di Bawah Nama Tanda Tangan</label>
              <input
                value={form.authorizedTitle ?? 'Direktur Utama'}
                onChange={(e) => setForm((prev) => ({ ...prev, authorizedTitle: e.target.value }))}
                placeholder="Direktur Utama"
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          {/* Pengaturan Format Nomor Invoice & Kwitansi (Terkunci di Form) */}
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div>
              <div className="font-semibold text-[#04244F]">Format Nomor Invoice & Kwitansi (Terkunci)</div>
              <div className="text-[11px] text-slate-500">
                Kode prefix di sini terkunci dan tidak dapat diubah di form pembuatan. Tanggal (YYYY/MM) mengikuti tanggal dokumen, dan nomor urut (0001) otomatis atau dapat diisi manual tanpa duplikasi.
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700">Prefix Nomor Invoice</label>
                <input
                  value={form.invoicePrefix ?? 'INV'}
                  onChange={(e) => setForm((prev) => ({ ...prev, invoicePrefix: e.target.value.toUpperCase() }))}
                  placeholder="INV"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl font-mono font-semibold text-[#04244F]"
                />
                <div className="text-[10.5px] text-slate-500 mt-1 font-mono">
                  Contoh: <strong className="text-[#008FA8]">{getDocPrefixWithDate(form.invoicePrefix, 'INV', new Date().toISOString().slice(0, 10))}0001</strong>
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Prefix Nomor Kwitansi</label>
                <input
                  value={form.receiptPrefix ?? 'KWT'}
                  onChange={(e) => setForm((prev) => ({ ...prev, receiptPrefix: e.target.value.toUpperCase() }))}
                  placeholder="KWT"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl font-mono font-semibold text-[#04244F]"
                />
                <div className="text-[10.5px] text-slate-500 mt-1 font-mono">
                  Contoh: <strong className="text-[#008FA8]">{getDocPrefixWithDate(form.receiptPrefix, 'KWT', new Date().toISOString().slice(0, 10))}0001</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Stempel, Tanda Tangan Direktur Utama & Materai (Khusus Kwitansi) */}
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="border border-slate-200 rounded-xl p-3 space-y-2 bg-slate-50/60">
              <div className="font-semibold text-[#04244F] text-[11px]">Stempel Perusahaan</div>
              <div className="h-20 rounded-lg bg-white border border-dashed border-slate-300 flex items-center justify-center overflow-hidden p-1.5">
                {stampSrc ? (
                  <img src={stampSrc} alt="Stempel Perusahaan" className="max-h-full max-w-full object-contain" referrerPolicy="no-referrer" />
                ) : (
                  <span className="text-[10px] text-slate-400 text-center px-1">Belum diunggah</span>
                )}
              </div>
              {isServer && (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E6F7FA] hover:bg-[#CCEBF2] text-[#04244F] font-semibold cursor-pointer text-[11px]">
                    {savingAsset === 'stampImage' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    <span>{savingAsset === 'stampImage' ? 'Simpan...' : 'Unggah'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageChange('stampImage')} className="hidden" />
                  </label>
                  {form.stampImage && (
                    <button
                      type="button"
                      onClick={() => handleRemoveImage('stampImage')}
                      disabled={savingAsset === 'stampImage'}
                      className="text-[11px] text-red-600 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl p-3 space-y-2 bg-slate-50/60">
              <div className="font-semibold text-[#04244F] text-[11px]">Tanda Tangan Direktur Utama</div>
              <div className="h-20 rounded-lg bg-white border border-dashed border-slate-300 flex items-center justify-center overflow-hidden p-1.5">
                {signatureSrc ? (
                  <img src={signatureSrc} alt="Tanda Tangan Direktur Utama" className="max-h-full max-w-full object-contain" referrerPolicy="no-referrer" />
                ) : (
                  <span className="text-[10px] text-slate-400 text-center px-1">Belum diunggah</span>
                )}
              </div>
              {isServer && (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E6F7FA] hover:bg-[#CCEBF2] text-[#04244F] font-semibold cursor-pointer text-[11px]">
                    {savingAsset === 'signatureImage' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    <span>{savingAsset === 'signatureImage' ? 'Simpan...' : 'Unggah'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageChange('signatureImage')} className="hidden" />
                  </label>
                  {form.signatureImage && (
                    <button
                      type="button"
                      onClick={() => handleRemoveImage('signatureImage')}
                      disabled={savingAsset === 'signatureImage'}
                      className="text-[11px] text-red-600 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="border border-emerald-200 rounded-xl p-3 space-y-2 bg-emerald-50/40">
              <div className="font-semibold text-[#04244F] text-[11px]">Materai (Khusus Kwitansi)</div>
              <div className="h-20 rounded-lg bg-white border border-dashed border-emerald-300 flex items-center justify-center overflow-hidden p-1.5">
                {materaiSrc ? (
                  <img src={materaiSrc} alt="Materai Kwitansi" className="max-h-full max-w-full object-contain" referrerPolicy="no-referrer" />
                ) : (
                  <span className="text-[10px] text-slate-400 text-center px-1">Belum diunggah</span>
                )}
              </div>
              {isServer && (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-semibold cursor-pointer text-[11px]">
                    {savingAsset === 'materaiImage' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    <span>{savingAsset === 'materaiImage' ? 'Simpan...' : 'Unggah'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageChange('materaiImage')} className="hidden" />
                  </label>
                  {form.materaiImage && (
                    <button
                      type="button"
                      onClick={() => handleRemoveImage('materaiImage')}
                      disabled={savingAsset === 'materaiImage'}
                      className="text-[11px] text-red-600 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </fieldset>

        {/* Target, Menu Labels & Backup */}
        <div className="space-y-5">
          <fieldset disabled={!isServer} className={`bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 ${!isServer ? 'opacity-90' : ''}`}>
            <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
              <span>Target Pendapatan & Nama Menu</span>
              {!isServer && (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  <Lock className="w-3 h-3" />
                  <span>Terkunci</span>
                </span>
              )}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700">Target Bulanan (Rp)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.monthlyTarget}
                  onChange={(e) => setForm((prev) => ({ ...prev, monthlyTarget: Number(e.target.value) }))}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl tabular-nums font-bold text-[#04244F]"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">PPN Default (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.taxRateDefault}
                  onChange={(e) => setForm((prev) => ({ ...prev, taxRateDefault: Number(e.target.value) }))}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {(
                [
                  { key: 'dashboard', label: 'Label Menu Dashboard' },
                  { key: 'orders', label: 'Label Menu Pesanan' },
                  { key: 'finance', label: 'Label Menu Buku Besar' },
                  { key: 'profitShare', label: 'Label Menu Pembagian Hasil' },
                  { key: 'employees', label: 'Label Menu Karyawan' },
                  { key: 'audit', label: 'Label Menu Riwayat' },
                  { key: 'settings', label: 'Label Menu Pengaturan' },
                ] as const
              ).map(({ key, label }) => (
                <div key={key}>
                  <label className="font-semibold text-slate-700">{label}</label>
                  <input
                    value={form.menus[key] ?? (key === 'profitShare' ? 'Pembagian Hasil' : '')}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        menus: { ...prev.menus, [key]: e.target.value },
                      }))
                    }
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              ))}
            </div>

            {isServer ? (
              <motion.button
                whileHover={{ y: -1.5, scale: 1.01 }}
                whileTap={{ scale: 0.97 }}
                transition={MOTION_SPRING}
                type="submit"
                disabled={saving}
                className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-60 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan & Kunci Pengaturan Perusahaan'}</span>
              </motion.button>
            ) : (
              <div className="w-full mt-2 py-2.5 px-4 rounded-xl bg-slate-100 text-slate-500 font-semibold inline-flex items-center justify-center gap-2">
                <Lock className="w-4 h-4" />
                <span>Terkunci — Hanya Akun Server Pusat yang Dapat Menyimpan</span>
              </div>
            )}
          </fieldset>

          {/* Profit Sharing % Configuration Card (Synchronized with Profit Sharing Results) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 text-[#008FA8]" />
                <h2 className="text-sm font-bold text-slate-900">
                  Skema Pembagian Hasil ({settings.menus.profitShare || 'Pembagian Hasil'})
                </h2>
              </div>
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  psValid ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                Total {psTotal}%{!psValid ? ` (${psTotal > 100 ? '+' : ''}${roundPs(psTotal - 100)}%)` : ''}
              </span>
            </div>

            <p className="text-xs text-slate-500">
              Atur persentase distribusi Net Profit untuk Komisaris, Direksi, Kas Perusahaan, dan Biaya Operasional. Total wajib tepat 100%.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {(
                [
                  { key: 'komisarisPct', label: 'Komisaris (%)', color: '#04244F' },
                  { key: 'direksiPct', label: 'Direksi (%)', color: '#008FA8' },
                  { key: 'kasPerusahaanPct', label: 'Kas Perusahaan (%)', color: '#059669' },
                  { key: 'operasionalPct', label: 'Biaya Operasional (%)', color: '#D97706' },
                ] as const
              ).map(({ key, label, color }) => (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-semibold text-slate-700">{label}</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      disabled={!isDirector || !onSaveProfitShare}
                      value={psDraft[key]}
                      onChange={(e) => handlePsField(key, e.target.value)}
                      className="w-20 px-2.5 py-1 text-right font-mono tabular-nums text-xs font-bold text-[#04244F] bg-[#F3F7FB] border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/30 disabled:opacity-60"
                    />
                  </div>
                  <input
                    aria-label={label}
                    type="range"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={!isDirector || !onSaveProfitShare}
                    value={psDraft[key]}
                    onChange={(e) => handlePsField(key, e.target.value)}
                    style={{ accentColor: color }}
                    className="w-full h-1.5 rounded-lg appearance-none bg-slate-100 cursor-pointer disabled:opacity-60"
                  />
                </div>
              ))}
            </div>

            {isDirector && onSaveProfitShare ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPsDraft({ ...DEFAULT_PROFIT_SHARE })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11.5px] font-semibold transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Default 30/30/30/10</span>
                  </button>
                  {!psValid && (
                    <button
                      type="button"
                      onClick={handlePsNormalize}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E6F7FA] hover:bg-[#D2EFF5] text-[#008FA8] text-[11.5px] font-semibold transition-colors cursor-pointer"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>Normalisasi 100%</span>
                    </button>
                  )}
                </div>
                <motion.button
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  transition={MOTION_SPRING}
                  type="button"
                  onClick={handlePsSave}
                  disabled={!psValid || !psDirty || savingPs}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#008FA8] hover:bg-[#00778D] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingPs ? 'Menyimpan...' : 'Simpan Skema Pembagian'}</span>
                </motion.button>
              </div>
            ) : (
              <div className="w-full mt-1 py-2 px-3 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold inline-flex items-center justify-center gap-2">
                <Lock className="w-3.5 h-3.5" />
                <span>Khusus Jajaran Direksi (Komisaris, Direktur Utama, atau Akun Server)</span>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
              Backup & Pemulihan Database Terpusat
            </h2>
            <p className="text-xs text-slate-500">
              Unduh cadangan penuh seluruh pesanan, pengeluaran, karyawan, dan pengaturan secara berkala dalam format JSON.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <motion.button
                whileHover={{ y: -1.5, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                transition={MOTION_SPRING}
                type="button"
                onClick={onDownloadBackup}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <HardDriveDownload className="w-3.5 h-3.5" />
                <span>Download Backup (.json)</span>
              </motion.button>
              {isDirector && (
                <motion.label
                  whileHover={{ y: -1.5, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  transition={MOTION_SPRING}
                  className="px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Pulihkan Data (Restore)</span>
                  <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
                </motion.label>
              )}
            </div>
          </div>
        </div>
      </motion.form>
    </motion.div>
  );
}
