import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, ShieldCheck, Clock } from 'lucide-react';
import { AuditLog, CompanySettings } from '../types';
import { fadeUpItem, staggerContainer } from './MotionPrimitives';

interface AuditViewProps {
  settings: CompanySettings;
  auditLogs: AuditLog[];
  search: string;
  onRefresh?: () => Promise<void> | void;
}

const CATEGORIES = [
  'Semua',
  'Login',
  'Transaksi',
  'Profit Sharing',
  'Karyawan',
  'Pengaturan',
  'Sistem',
] as const;

type AuditCategoryFilter = (typeof CATEGORIES)[number];

function resolveCategory(log: AuditLog): string {
  if (log.category) return log.category;
  const a = (log.action || '').toLowerCase();
  if (/login|logout|aktivasi akun/.test(a)) return 'Login';
  if (/invoice|kwitansi|pembayaran|pengeluaran/.test(a)) return 'Transaksi';
  if (/pembagian hasil|profit sharing/.test(a)) return 'Profit Sharing';
  if (/karyawan|struktur|link akses|undangan/.test(a)) return 'Karyawan';
  if (/pengaturan|menu|bahasa|fitur/.test(a)) return 'Pengaturan';
  return 'Sistem';
}

function getCategoryStyle(category: string): string {
  switch (category) {
    case 'Login':
      return 'text-indigo-700 bg-indigo-50';
    case 'Transaksi':
      return 'text-emerald-700 bg-emerald-50';
    case 'Profit Sharing':
      return 'text-[#04244F] bg-[#E8EEF5]';
    case 'Karyawan':
      return 'text-[#007D94] bg-[#E6F7FA]';
    case 'Pengaturan':
      return 'text-amber-800 bg-amber-50';
    default:
      return 'text-slate-700 bg-slate-100';
  }
}

export default function AuditView({ settings, auditLogs, search, onRefresh }: AuditViewProps) {
  const [category, setCategory] = useState<AuditCategoryFilter>('Semua');
  const [refreshing, setRefreshing] = useState(false);

  // Auto-refresh audit history every 10 seconds while viewing this menu
  useEffect(() => {
    if (!onRefresh) return;
    void onRefresh();
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [onRefresh]);

  const handleManualRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Semua: auditLogs.length };
    for (const log of auditLogs) {
      const cat = resolveCategory(log);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      const cat = resolveCategory(l);
      if (category !== 'Semua' && cat !== category) return false;
      if (!q) return true;
      return `${l.user} ${l.role} ${l.action} ${l.detail} ${cat}`.toLowerCase().includes(q);
    });
  }, [auditLogs, search, category]);

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      <motion.div variants={fadeUpItem} className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#04244F] tracking-tight">{settings.menus.audit}</h1>
          <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              Mencatat seluruh login, transaksi invoice/kwitansi, pengeluaran, perubahan karyawan, pengaturan, fitur, dan pembagian hasil secara otomatis.
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2">
            <Clock className="w-3.5 h-3.5 text-[#008FA8]" />
            <span className="tabular-nums">{auditLogs.length} catatan · Update otomatis</span>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#5CE1F0] ${refreshing ? 'animate-spin' : ''}`} />
              <span>Perbarui</span>
            </button>
          )}
        </div>
      </motion.div>

      {/* Category Filter Bar */}
      <motion.div variants={fadeUpItem} className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-1.5">
        {CATEGORIES.map((cat) => {
          const active = category === cat;
          const count = categoryCounts[cat] || 0;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'bg-[#04244F] text-white'
                  : 'text-slate-600 hover:bg-[#F3F7FB] hover:text-[#04244F]'
              }`}
            >
              <span>{cat}</span>
              <span
                className={`font-mono tabular-nums text-[10.5px] ${
                  active ? 'text-[#7DE8F5]' : 'text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </motion.div>

      <motion.div variants={fadeUpItem} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[#04244F]">
            <ShieldCheck className="w-4 h-4 text-[#008FA8]" />
            <span>Log Aktivitas Lengkap ({filtered.length})</span>
          </div>
          <span className="text-[11px] text-slate-400">
            Tersimpan permanen di server · Diurutkan dari terbaru
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-100">
                <th className="py-3 px-4 font-medium">Waktu</th>
                <th className="py-3 px-3 font-medium">Kategori</th>
                <th className="py-3 px-3 font-medium">Pengguna</th>
                <th className="py-3 px-3 font-medium">Jabatan</th>
                <th className="py-3 px-3 font-medium">Aksi</th>
                <th className="py-3 px-4 font-medium">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Tidak ada riwayat aktivitas yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => {
                  const cat = resolveCategory(log);
                  const isAlert = /gagal|ditolak|hapus/i.test(log.action);
                  return (
                    <tr key={log.id} className="hover:bg-[#F3F7FB] transition-colors">
                      <td className="py-3 px-4 text-slate-500 tabular-nums whitespace-nowrap font-mono text-[11px]">
                        {new Date(log.timestamp).toLocaleString('id-ID', {
                          dateStyle: 'medium',
                          timeStyle: 'medium',
                        })}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${getCategoryStyle(cat)}`}>
                          {cat}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#04244F] whitespace-nowrap">{log.user}</td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{log.role}</td>
                      <td
                        className={`py-3 px-3 font-semibold whitespace-nowrap ${
                          isAlert ? 'text-rose-700' : 'text-[#008FA8]'
                        }`}
                      >
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.detail}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </motion.div>
    </motion.div>
  );
}
