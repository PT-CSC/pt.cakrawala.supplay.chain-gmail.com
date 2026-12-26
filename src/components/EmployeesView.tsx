import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Plus,
  Server,
  Pencil,
  Trash2,
  X,
  Shield,
  Link2,
  Copy,
  Check,
  Mail,
  MessageCircle,
  Share2,
} from 'lucide-react';
import { CompanySettings, Employee, UserRole } from '../types';
import {
  buildEmployeeShareLink,
  buildMainShareLink,
  formatPhoneForWhatsApp,
  getCompanyShareUrl,
} from '../utils/format';
import {
  MOTION_SPRING,
  fadeUpItem,
  staggerContainer,
} from './MotionPrimitives';

interface EmployeesViewProps {
  settings: CompanySettings;
  employees: Employee[];
  currentUser: Employee;
  search: string;
  isManager: boolean;
  isDirector: boolean;
  isServer: boolean;
  shareUrl?: string;
  syncVersion?: number;
  onSyncBeforeCopy?: () => Promise<number | void>;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
  onLogShare?: (detail: string) => void;
  onOpenEmployeeModal: (emp?: Employee) => void;
  onDeleteEmployee: (emp: Employee) => void;
}

export default function EmployeesView({
  settings,
  employees,
  currentUser,
  search,
  isManager,
  isDirector,
  isServer,
  shareUrl,
  syncVersion,
  onSyncBeforeCopy,
  onNotify,
  onLogShare,
  onOpenEmployeeModal,
  onDeleteEmployee,
}: EmployeesViewProps) {
  const [copiedKey, setCopiedKey] = useState<string>('');
  const resolvedShareUrl = useMemo(() => getCompanyShareUrl(shareUrl), [shareUrl]);
  const resolvedMainLink = useMemo(
    () => buildMainShareLink(resolvedShareUrl, syncVersion),
    [resolvedShareUrl, syncVersion]
  );

  // Strictly separate Server Account(s) from the Company Organizational Structure
  const serverAccounts = useMemo(
    () => employees.filter((e) => e.isServerAccount || e.role === 'Akun Server'),
    [employees]
  );

  const companyMembers = useMemo(
    () => employees.filter((e) => !e.isServerAccount && e.role !== 'Akun Server'),
    [employees]
  );

  const activeCompanyMembers = useMemo(
    () => companyMembers.filter((e) => e.status === 'Aktif'),
    [companyMembers]
  );

  const readyToLoginCount = useMemo(
    () => activeCompanyMembers.filter((e) => e.hasPassword).length,
    [activeCompanyMembers]
  );

  const needPasswordCount = activeCompanyMembers.length - readyToLoginCount;

  const copyText = async (text: string, key: string, successMsg: string, auditDetail: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2000);
      onNotify?.(successMsg);
      onLogShare?.(auditDetail);
    } catch {
      onNotify?.('Gagal menyalin tautan. Silakan salin manual.', 'error');
    }
  };

  const buildPersonalInviteMessage = (emp: Employee, version = syncVersion) => {
    const personalLink = buildEmployeeShareLink(resolvedShareUrl, emp.email, version);
    return [
      `Halo ${emp.name} (${emp.position}),`,
      `Berikut tautan resmi (sinkron otomatis) Sistem Manajemen ${settings.companyName}:`,
      personalLink,
      `Email login: ${emp.email}`,
      emp.hasPassword
        ? 'Silakan buka tautan di atas dan masuk dengan kata sandi akun Anda. Data akan otomatis tersinkron ke versi terbaru.'
        : 'Jika kata sandi belum diberikan, silakan hubungi Akun Server atau Direksi.',
    ].join('\n');
  };

  const buildBroadcastMessage = (version = syncVersion) => {
    const mainLink = buildMainShareLink(resolvedShareUrl, version);
    const lines = [
      `Akses Resmi Sistem Manajemen ${settings.companyName}`,
      `Link Utama (Auto-Sync): ${mainLink}`,
      '',
      'Tautan Login Personal Karyawan (Otomatis Sinkron Data Terbaru):',
      ...activeCompanyMembers.map(
        (m, idx) =>
          `${idx + 1}. ${m.name} (${m.role}${m.hasPassword ? ' · Siap login' : ''}) — ${m.email}\n   ${buildEmployeeShareLink(resolvedShareUrl, m.email, version)}`
      ),
    ];
    return lines.join('\n');
  };

  const copySyncedLink = (
    buildText: (latestVersion?: number) => string,
    key: string,
    successMsg: string,
    auditDetail: string
  ) => {
    const initialVersion = syncVersion || 0;
    // Copy immediately inside the click gesture for fast response & reliable clipboard access
    void copyText(buildText(initialVersion), key, successMsg, auditDetail);
    if (onSyncBeforeCopy) {
      void onSyncBeforeCopy()
        .then((syncedV) => {
          if (typeof syncedV === 'number' && syncedV > initialVersion) {
            const refreshedText = buildText(syncedV);
            if (navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(refreshedText).catch(() => {});
            }
          }
        })
        .catch(() => {});
    }
  };

  const filteredCompanyMembers = useMemo(() => {
    if (!search) return companyMembers;
    const q = search.toLowerCase();
    return companyMembers.filter((e) =>
      `${e.name} ${e.email} ${e.position} ${e.department} ${e.role}`.toLowerCase().includes(q)
    );
  }, [companyMembers, search]);

  const getNodeStyle = (role: UserRole) => {
    if (role === 'Komisaris') {
      return 'csc-card-navy text-white border-[#04244F]';
    }
    if (role === 'Direktur Utama') {
      return 'bg-[#0B3B73] text-white border-[#0B3B73]';
    }
    if (role === 'Admin') {
      return 'bg-[#E6F7FA] text-[#04244F] border-[#8DD9E6]';
    }
    return 'bg-white text-slate-900 border-slate-200 hover:border-[#00B8D4]';
  };

  const getRoleTextStyle = (role: UserRole) => {
    if (role === 'Komisaris' || role === 'Direktur Utama') return 'text-[#5CE1F0]';
    if (role === 'Admin') return 'text-[#007D94]';
    return 'text-[#008FA8]';
  };

  const renderOrgBranch = (parentId: string, depth = 0): React.ReactNode => {
    if (depth > 5) return null;
    const children = companyMembers.filter((e) => {
      if (parentId === '') {
        // Root nodes: empty parentId OR parentId pointing to a removed/server account
        return !e.parentId || !companyMembers.some((m) => m.id === e.parentId);
      }
      return e.parentId === parentId;
    });

    if (children.length === 0) return null;

    return (
      <div className="flex flex-col items-center">
        {depth > 0 && <div className="w-px h-6 bg-[#00B8D4]" />}
        <div className="flex flex-wrap justify-center gap-4 relative">
          {children.map((emp) => {
            const hasKids = companyMembers.some((child) => child.parentId === emp.id);
            const isExec = emp.role === 'Komisaris' || emp.role === 'Direktur Utama';
            return (
              <div key={emp.id} className="flex flex-col items-center">
                <motion.div
                  whileHover={{ y: -4, scale: 1.03 }}
                  whileTap={{ scale: 0.98 }}
                  transition={MOTION_SPRING}
                  className={`relative min-w-[205px] rounded-2xl p-4 text-center border transition-colors cursor-pointer ${getNodeStyle(
                    emp.role
                  )}`}
                >
                  <div
                    className={`relative z-10 text-[11px] font-semibold flex items-center justify-center gap-1 ${getRoleTextStyle(
                      emp.role
                    )}`}
                  >
                    {emp.role === 'Komisaris' && <Shield className="w-3 h-3" />}
                    <span>{emp.role}</span>
                  </div>
                  <div className="relative z-10 font-bold text-xs mt-1">{emp.name}</div>
                  <div
                    className={`relative z-10 text-[11px] mt-0.5 ${
                      isExec ? 'text-sky-100/85' : 'text-slate-600'
                    }`}
                  >
                    {emp.position}
                  </div>
                  <div
                    className={`relative z-10 text-[10px] mt-1 font-mono truncate max-w-[185px] mx-auto ${
                      isExec ? 'text-sky-200/75' : 'text-slate-400'
                    }`}
                  >
                    {emp.email}
                  </div>
                </motion.div>
                {hasKids && renderOrgBranch(emp.id, depth + 1)}
              </div>
            );
          })}
        </div>
      </div>
    );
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
          <h1 className="text-xl font-bold text-[#04244F] tracking-tight">
            {settings.menus.employees} & Struktur Organisasi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Akun Server Pusat terpisah dari bagan perusahaan (Komisaris, Direktur Utama, Admin, dan Karyawan).
          </p>
        </div>
        {isManager && (
          <motion.button
            whileHover={{ y: -1.5, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={MOTION_SPRING}
            onClick={() => onOpenEmployeeModal(undefined)}
            className="px-4 py-2 bg-[#04244F] hover:bg-[#0B3B73] text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Karyawan</span>
          </motion.button>
        )}
      </motion.div>

      {/* Dedicated Server Account Panel (Outside Company Org Chart) */}
      <motion.div variants={fadeUpItem} className="csc-card-navy rounded-2xl p-5 text-white">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 csc-hex-icon bg-[#00B8D4]/20 border border-[#00D4E0]/40 flex items-center justify-center shrink-0">
              <Server className="w-5 h-5 text-[#5CE1F0]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#5CE1F0]">
                Akun Server Pusat · Di Luar Struktur Organisasi
              </div>
              <p className="text-xs text-sky-100/80 mt-0.5 max-w-xl">
                Mengelola database terpusat, hak akses, pengaturan perusahaan, dan pemulihan data secara independen dari jabatan Direksi maupun Komisaris.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {serverAccounts.map((srv) => (
              <div
                key={srv.id}
                className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 flex items-center gap-3"
              >
                <div className="text-xs">
                  <div className="font-bold text-white">{srv.name}</div>
                  <div className="font-mono text-[11px] text-[#7DE8F5]">{srv.email}</div>
                </div>
                {isServer && (
                  <button
                    onClick={() => onOpenEmployeeModal(srv)}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
                    title="Ubah Akun Server"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Company Website Share Link Panel (Connected to All Employees in Structure) */}
      <motion.div variants={fadeUpItem} className="bg-white rounded-2xl border border-[#DCE6F0] p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E6F7FA] flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5 text-[#008FA8]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#04244F]">
                Share Link Website Perusahaan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Terhubung ke seluruh {activeCompanyMembers.length} karyawan aktif di struktur organisasi.{' '}
                <span className="font-semibold text-emerald-700">{readyToLoginCount} siap login</span>
                {needPasswordCount > 0 && (
                  <>
                    {' · '}
                    <span className="font-semibold text-amber-700">
                      {needPasswordCount} perlu atur kata sandi
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                void copySyncedLink(
                  (v) => buildMainShareLink(resolvedShareUrl, v),
                  'main-link',
                  'Link utama (auto-sync data terbaru) berhasil disalin.',
                  `Menyalin link utama auto-sync website perusahaan (${resolvedMainLink}).`
                )
              }
              className="px-3 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              {copiedKey === 'main-link' ? (
                <Check className="w-3.5 h-3.5 text-[#5CE1F0]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#5CE1F0]" />
              )}
              <span>{copiedKey === 'main-link' ? 'Link Disalin' : 'Salin Link'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void copySyncedLink(
                  (v) => buildBroadcastMessage(v),
                  'all-invite',
                  'Daftar tautan login auto-sync untuk seluruh karyawan berhasil disalin.',
                  `Menyalin undangan akses auto-sync untuk ${activeCompanyMembers.length} karyawan aktif.`
                )
              }
              className="px-3 py-2 rounded-xl bg-[#E6F7FA] hover:bg-[#CCEBF2] text-[#04244F] border border-[#B2E6F0] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              {copiedKey === 'all-invite' ? (
                <Check className="w-3.5 h-3.5 text-[#008FA8]" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-[#008FA8]" />
              )}
              <span>{copiedKey === 'all-invite' ? 'Undangan Disalin' : 'Salin Semua Karyawan'}</span>
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(buildBroadcastMessage())}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                onLogShare?.(`Membagikan tautan akses auto-sync seluruh karyawan via WhatsApp (${activeCompanyMembers.length} orang).`)
              }
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Kirim WhatsApp</span>
            </a>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#F3F7FB] border border-[#DCE6F0] rounded-xl px-3 py-2">
          <Link2 className="w-3.5 h-3.5 text-[#008FA8] shrink-0" />
          <input
            type="text"
            readOnly
            value={resolvedMainLink}
            aria-label="Link Website Perusahaan"
            className="w-full bg-transparent font-mono text-xs text-[#04244F] focus:outline-none select-all"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] text-slate-600">
          <div className="bg-slate-50 rounded-xl px-3 py-2">
            <span className="font-bold text-[#04244F]">Komisaris & Direksi (6 fitur):</span>{' '}
            Dashboard, Orders & Invoice, Ledger & Profit, Pembagian Hasil, Employees, dan Riwayat Data.
          </div>
          <div className="bg-slate-50 rounded-xl px-3 py-2">
            <span className="font-bold text-[#04244F]">Manager/Admin & Karyawan (4 fitur):</span>{' '}
            Dashboard, Orders & Invoice, Ledger & Profit, dan Employees.
          </div>
        </div>
      </motion.div>

      {/* Company Org Structure Tree (Komisaris -> Direktur Utama -> Admin -> Karyawan) */}
      <motion.div variants={fadeUpItem} className="bg-white rounded-2xl border border-slate-200 p-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
          <div>
            <h2 className="text-sm font-bold text-[#04244F]">Bagan Struktur Perusahaan</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Hierarki resmi: Komisaris · Direktur Utama · Manajemen & Staf
            </p>
          </div>
        </div>
        <div className="min-w-[540px] flex justify-center pb-2">
          {companyMembers.length > 0 ? (
            renderOrgBranch('')
          ) : (
            <p className="text-xs text-slate-400 py-6">Belum ada data anggota perusahaan.</p>
          )}
        </div>
      </motion.div>

      {/* Company Directory Table (Excluding Server Account) */}
      <motion.div variants={fadeUpItem} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-bold text-[#04244F]">Daftar Personel Perusahaan</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-100">
                <th className="py-3 px-4 font-medium">Nama & Email Perusahaan</th>
                <th className="py-3 px-3 font-medium">Jabatan & Departemen</th>
                <th className="py-3 px-3 font-medium">Hak Akses</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCompanyMembers.map((emp) => (
                <tr key={emp.id} className="hover:bg-[#F3F7FB] transition">
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#04244F]">{emp.name}</div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">{emp.email}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{emp.position}</div>
                    <div className="text-[11px] text-slate-400">{emp.department}</div>
                  </td>
                  <td className="py-3 px-3 font-semibold text-[#008FA8]">{emp.role}</td>
                  <td className="py-3 px-3">
                    <span
                      className={
                        emp.status === 'Aktif'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-slate-500 font-semibold'
                      }
                    >
                      {emp.status}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        emp.hasPassword ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {' · '}
                      {emp.hasPassword
                        ? emp.status === 'Aktif'
                          ? 'Siap login · Auto-sync'
                          : 'Siap login'
                        : 'Perlu atur sandi'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {emp.status === 'Aktif' && (() => {
                        const waNumber = formatPhoneForWhatsApp(emp.phone);
                        const inviteMsg = buildPersonalInviteMessage(emp);
                        const waHref = waNumber
                          ? `https://wa.me/${waNumber}?text=${encodeURIComponent(inviteMsg)}`
                          : `https://wa.me/?text=${encodeURIComponent(inviteMsg)}`;
                        const mailHref = `mailto:${encodeURIComponent(emp.email)}?subject=${encodeURIComponent(
                          `Akses Sistem ${settings.companyName}`
                        )}&body=${encodeURIComponent(inviteMsg)}`;
                        const copyKey = `emp-${emp.id}`;
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void copySyncedLink(
                                  (v) => buildEmployeeShareLink(resolvedShareUrl, emp.email, v),
                                  copyKey,
                                  emp.hasPassword
                                    ? `Link login ${emp.name} (siap login & auto-sync) berhasil disalin.`
                                    : `Link login personal ${emp.name} (auto-sync) berhasil disalin.`,
                                  `Menyalin link akses auto-sync untuk ${emp.name} (${emp.email}).`
                                )
                              }
                              title={`Salin link login auto-sync untuk ${emp.name}`}
                              className="p-1.5 rounded-lg bg-[#E6F7FA] hover:bg-[#CCEBF2] text-[#007D94] cursor-pointer transition-colors"
                            >
                              {copiedKey === copyKey ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Link2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Kirim link via WhatsApp ke ${emp.name}`}
                              onClick={() => {
                                if (onSyncBeforeCopy) void onSyncBeforeCopy();
                                onLogShare?.(`Mengirim link akses ke ${emp.name} (${emp.email}) via WhatsApp.`);
                              }}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                            <a
                              href={mailHref}
                              title={`Kirim link via Email ke ${emp.email}`}
                              onClick={() => {
                                if (onSyncBeforeCopy) void onSyncBeforeCopy();
                                onLogShare?.(`Mengirim link akses ke ${emp.name} (${emp.email}) via Email.`);
                              }}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </a>
                          </>
                        );
                      })()}
                      {isManager &&
                        (isDirector ||
                          isServer ||
                          (emp.role !== 'Komisaris' && emp.role !== 'Direktur Utama')) && (
                          <button
                            onClick={() => onOpenEmployeeModal(emp)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#E6F7FA] text-[#04244F] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{emp.hasPassword ? 'Edit' : 'Atur Sandi'}</span>
                          </button>
                        )}
                      {(isDirector || isServer) && emp.id !== currentUser.id && (
                        <button
                          onClick={() => onDeleteEmployee(emp)}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Hapus Karyawan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ---- MODAL: Tambah / Edit Karyawan ---- */
interface EmployeeModalProps {
  employee?: Employee;
  allEmployees: Employee[];
  isDirector: boolean;
  isServer: boolean;
  onClose: () => void;
  onSubmit: (payload: {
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
  }) => Promise<void>;
}

export function EmployeeModal({
  employee,
  allEmployees,
  isDirector,
  isServer,
  onClose,
  onSubmit,
}: EmployeeModalProps) {
  const editingServerAccount = Boolean(employee?.isServerAccount || employee?.role === 'Akun Server');
  const [name, setName] = useState(employee?.name || '');
  const [email, setEmail] = useState(employee?.email || '');
  const [position, setPosition] = useState(
    employee?.position || (editingServerAccount ? 'Administrator Server Pusat' : '')
  );
  const [department, setDepartment] = useState(
    employee?.department || (editingServerAccount ? 'IT & Server Pusat' : 'Operasional')
  );
  const [role, setRole] = useState<UserRole>(employee?.role || 'Karyawan');
  const [parentId, setParentId] = useState(employee?.parentId || '');
  const [phone, setPhone] = useState(employee?.phone || '');
  const [status, setStatus] = useState<'Aktif' | 'Nonaktif'>(employee?.status || 'Aktif');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // Exclude server accounts from "Atasan Langsung" dropdown
  const selectableParents = allEmployees.filter(
    (x) => x.id !== employee?.id && !x.isServerAccount && x.role !== 'Akun Server'
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSubmit({
        id: employee?.id,
        name,
        email,
        position,
        department: editingServerAccount ? 'IT & Server Pusat' : department,
        role: editingServerAccount ? 'Akun Server' : role,
        parentId: editingServerAccount ? '' : parentId,
        phone,
        status,
        isServerAccount: editingServerAccount,
        password: password || undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#021836]/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-2xl my-auto overflow-hidden">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-[#04244F]">
            {editingServerAccount
              ? 'Pengaturan Akun Server Pusat'
              : employee
              ? 'Edit Data & Jabatan Karyawan'
              : 'Tambah Personel Perusahaan'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Nama</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Email Perusahaan</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40"
              />
            </div>

            {!editingServerAccount && (
              <>
                <div>
                  <label className="font-semibold text-slate-700">Jabatan</label>
                  <input
                    required
                    value={position}
                    onChange={(e) => setPosition(e.target.value)}
                    placeholder="Contoh: Komisaris Utama"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Departemen</label>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Hak Akses / Peran</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Karyawan">Karyawan</option>
                    <option value="Admin">Admin</option>
                    {(isDirector || isServer) && <option value="Direktur Utama">Direktur Utama</option>}
                    {(isDirector || isServer) && <option value="Komisaris">Komisaris</option>}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Atasan Langsung</label>
                  <select
                    value={parentId}
                    onChange={(e) => setParentId(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="">Puncak Struktur (Komisaris)</option>
                    {selectableParents.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({x.position})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700">No. Telepon</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Status Akun</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'Aktif' | 'Nonaktif')}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </>
            )}
          </div>

          <div>
            <label className="font-semibold text-slate-700">
              Kata Sandi Login {employee ? '(Kosongkan jika tidak diubah)' : '(Minimal 6 karakter)'}
            </label>
            <input
              type="password"
              minLength={password ? 6 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Atur kata sandi akun ini"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>

          {editingServerAccount && (
            <div className="p-3 bg-[#E6F7FA] border border-[#B2E6F0] rounded-xl text-[#04244F] leading-relaxed">
              Akun ini selalu berada <strong>di luar struktur organisasi perusahaan</strong> dan tidak terikat dengan posisi Direktur Utama maupun Komisaris.
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-60 text-white font-semibold cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
