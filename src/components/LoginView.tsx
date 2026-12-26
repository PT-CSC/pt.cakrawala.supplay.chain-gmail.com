import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  Lock,
  Mail,
  UserCheck,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { PublicInfo } from '../types';
import { getSafeLogoSrc } from '../utils/format';
import { MOTION_EASE, MOTION_SPRING } from './MotionPrimitives';

interface LoginViewProps {
  publicInfo: PublicInfo;
  onAuthenticated: (token: string) => Promise<void>;
}

const INTRO_DURATION_MS = 2600;

export default function LoginView({ publicInfo, onAuthenticated }: LoginViewProps) {
  const isSetup = publicInfo.needsSetup;
  const [showIntro, setShowIntro] = useState(true);
  const [introKey, setIntroKey] = useState(0);
  const [logoSpinKey, setLogoSpinKey] = useState(0);
  const [showPassword, setShowPassword] = useState(false);

  const [invitedEmail] = useState<string>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('email') || '';
      const clean = param.trim().toLowerCase().slice(0, 120);
      return clean.includes('@') ? clean : '';
    } catch {
      return '';
    }
  });
  const [autoSyncRequested] = useState<boolean>(() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      return qs.get('sync') === '1' || qs.has('v');
    } catch {
      return false;
    }
  });

  const [name, setName] = useState('Server Terpusat');
  const [email, setEmail] = useState(
    () =>
      (!isSetup && invitedEmail) ||
      publicInfo.defaultServerEmail ||
      'pt.cakrawala.supplay.chain@gmail.com'
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const logoSrc = getSafeLogoSrc(publicInfo.logo);

  useEffect(() => {
    if (!showIntro) return;
    const timer = window.setTimeout(() => {
      setShowIntro(false);
    }, INTRO_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [showIntro, introKey]);

  const replayIntro = () => {
    setIntroKey((k) => k + 1);
    setShowIntro(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isSetup && password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = isSetup ? '/api/setup' : '/api/login';
      const body = isSetup ? { name, email, password } : { email, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal masuk ke sistem.');
      }
      await onAuthenticated(data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan koneksi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#021836] csc-hex-pattern flex items-center justify-center p-4 lg:p-8">
      {/* Ambient floating cyan / marine light orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -left-28 w-[420px] h-[420px] rounded-full bg-[#00B8D4]/20 blur-3xl csc-orb-drift"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-24 w-[460px] h-[460px] rounded-full bg-[#0B4D8C]/35 blur-3xl csc-orb-drift"
        style={{ animationDelay: '-3.5s' }}
      />

      {/* Fullscreen Animated Login Welcome Splash */}
      <AnimatePresence>
        {showIntro && (
          <motion.div
            key={`login-welcome-${introKey}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.03 }}
            transition={{ duration: 0.45, ease: MOTION_EASE }}
            onClick={() => setShowIntro(false)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setShowIntro(false);
            }}
            aria-label="Lewati animasi selamat datang"
            className="fixed inset-0 z-50 flex items-center justify-center p-6 cursor-pointer overflow-hidden"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, #093366 0%, #04244F 54%, #021836 100%)',
            }}
          >
            {/* Subtle Hex Grid Zoom */}
            <motion.div
              initial={{ scale: 1.12, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 1.2, ease: MOTION_EASE }}
              className="absolute inset-0 csc-hex-pattern pointer-events-none"
            />

            {/* Expanding Geometric Hexagon Rings */}
            <motion.svg
              aria-hidden="true"
              viewBox="0 0 320 320"
              initial={{ scale: 0.68, opacity: 0, rotate: -14 }}
              animate={{ scale: 1.06, opacity: 0.18, rotate: 0 }}
              transition={{ duration: 1.8, ease: MOTION_EASE }}
              className="pointer-events-none absolute w-[480px] h-[480px] sm:w-[620px] sm:h-[620px]"
              fill="none"
            >
              <polygon
                points="160,12 292,86 292,234 160,308 28,234 28,86"
                stroke="#00D4E0"
                strokeWidth="1.2"
              />
              <polygon
                points="160,46 262,103 262,217 160,274 58,217 58,103"
                stroke="#5CE1F0"
                strokeWidth="1"
                strokeDasharray="6 6"
              />
            </motion.svg>

            {/* Drifting Glow Behind Logo */}
            <motion.div
              animate={{
                scale: [0.95, 1.16, 0.95],
                opacity: [0.22, 0.42, 0.22],
              }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute w-80 h-80 rounded-full bg-[#00D4E0] blur-3xl"
            />

            <div className="relative z-10 text-center max-w-2xl w-full px-4">
              {/* Animated Logo Container */}
              <div className="relative w-28 h-28 mx-auto mb-7 flex items-center justify-center">
                <motion.div
                  initial={{ scale: 0.6, opacity: 0.8 }}
                  animate={{ scale: 1.6, opacity: 0 }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: MOTION_EASE }}
                  className="absolute inset-2 rounded-3xl border border-[#5CE1F0]"
                />
                <motion.div
                  initial={{ scale: 0.65, rotate: -10, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.08 }}
                  whileHover={{ scale: 1.08, rotate: 3 }}
                  whileTap={{ scale: 0.92, rotate: -6 }}
                  className="w-24 h-24 rounded-2xl bg-white shadow-[0_20px_50px_-10px_rgba(0,212,224,0.45)] border-2 border-[#5CE1F0]/60 flex items-center justify-center overflow-hidden p-1.5 relative z-10"
                >
                  {logoSrc ? (
                    <img
                      src={logoSrc}
                      alt={publicInfo.companyName}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Building2 className="w-10 h-10 text-[#04244F]" />
                  )}
                </motion.div>
                <motion.div
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 18, delay: 0.3 }}
                  className="absolute -top-1 -right-1 w-8 h-8 rounded-full bg-[#00B8D4] text-white flex items-center justify-center shadow-lg border-2 border-[#04244F] z-20"
                >
                  <Sparkles className="w-4 h-4" />
                </motion.div>
              </div>

              {/* Kicker: SELAMAT DATANG */}
              <motion.div
                initial={{ opacity: 0, y: 12, letterSpacing: '0.32em' }}
                animate={{ opacity: 1, y: 0, letterSpacing: '0.26em' }}
                transition={{ duration: 0.5, delay: 0.18, ease: MOTION_EASE }}
                className="text-xs sm:text-sm font-bold text-[#5CE1F0] uppercase"
              >
                SELAMAT DATANG
              </motion.div>

              {/* System Title */}
              <motion.h1
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.32, ease: MOTION_EASE }}
                className="mt-2.5 text-lg sm:text-2xl lg:text-[26px] font-bold text-white tracking-wide leading-snug uppercase"
                style={{ textWrap: 'balance' }}
              >
                SISTEM MANAJEMEN PERUSAHAAN TERPADU
              </motion.h1>

              {/* Decorative Expanding Cyan Divider */}
              <motion.div
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.44, ease: MOTION_EASE }}
                className="h-[2px] w-40 mx-auto my-3.5 rounded-full bg-gradient-to-r from-transparent via-[#00D4E0] to-transparent"
              />

              {/* Company Name */}
              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.55, delay: 0.52, ease: MOTION_EASE }}
                className="text-xl sm:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-white via-[#B8F4FA] to-[#5CE1F0] bg-clip-text text-transparent"
              >
                {publicInfo.companyName}
              </motion.div>

              {/* Tagline */}
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.8 }}
                transition={{ duration: 0.5, delay: 0.68 }}
                className="mt-2 text-xs sm:text-sm text-sky-100/80"
              >
                {publicInfo.tagline}
              </motion.p>

              {/* Progress Shimmer Bar */}
              <div className="mt-8 w-64 h-1.5 bg-white/15 rounded-full overflow-hidden mx-auto">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: INTRO_DURATION_MS / 1000 - 0.12, ease: MOTION_EASE }}
                  style={{ transformOrigin: '0% 50%' }}
                  className="h-full w-full rounded-full bg-gradient-to-r from-[#008FA8] via-[#00D4E0] to-white"
                />
              </div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.65 }}
                transition={{ delay: 0.9, duration: 0.4 }}
                className="mt-3 text-[11px] text-sky-200/70"
              >
                Klik di mana saja untuk langsung menuju halaman login
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Split Login Card */}
      <motion.div
        initial={{ opacity: 0, y: 26, scale: 0.96 }}
        animate={showIntro ? { opacity: 0, y: 26, scale: 0.96 } : { opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: MOTION_EASE }}
        className="relative z-10 w-full max-w-4xl bg-white rounded-2xl overflow-hidden shadow-[0_28px_70px_-15px_rgba(0,12,32,0.65)] grid grid-cols-1 lg:grid-cols-12 border border-white/10"
      >
        {/* CSC Brand Side Panel */}
        <div className="lg:col-span-5 relative overflow-hidden bg-gradient-to-br from-[#093366] via-[#04244F] to-[#021836] text-white p-8 lg:p-10 flex flex-col justify-between">
          {/* Animated radiating bar motif inspired by CSC hexagon shield */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 160"
            className="pointer-events-none absolute -top-6 -right-8 w-52 h-36 opacity-20"
            fill="none"
          >
            <motion.polygon
              points="120,10 220,48 220,115 120,150 20,115 20,48"
              stroke="#00D4E0"
              strokeWidth="3"
              animate={{ opacity: [0.55, 1, 0.55] }}
              transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
            />
            {[
              { x: 65, y: 48, h: 44, delay: 0 },
              { x: 89, y: 38, h: 54, delay: 0.15 },
              { x: 114, y: 30, h: 62, delay: 0.3 },
              { x: 139, y: 38, h: 54, delay: 0.45 },
              { x: 163, y: 48, h: 44, delay: 0.6 },
            ].map((bar) => (
              <motion.rect
                key={bar.x}
                x={bar.x}
                y={bar.y}
                width="12"
                height={bar.h}
                rx="2"
                fill="#00D4E0"
                animate={{ scaleY: [0.82, 1.08, 0.82] }}
                transition={{
                  duration: 2.6,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay: bar.delay,
                }}
                style={{ transformOrigin: `${bar.x + 6}px 92px` }}
              />
            ))}
          </svg>

          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-8">
              <motion.button
                type="button"
                key={`logo-btn-${logoSpinKey}`}
                onClick={() => setLogoSpinKey((k) => k + 1)}
                initial={{ scale: 0.9, rotate: -10 }}
                animate={{ scale: 1, rotate: 0 }}
                whileHover={{ scale: 1.08, rotate: 4 }}
                whileTap={{ scale: 0.88, rotate: -12 }}
                transition={MOTION_SPRING}
                title="Klik logo untuk memutar"
                className="w-12 h-12 rounded-xl bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-md cursor-pointer csc-icon-trigger"
              >
                {logoSrc ? (
                  <img
                    src={logoSrc}
                    alt={publicInfo.companyName}
                    className="w-full h-full object-contain p-0.5"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Building2 className="w-6 h-6 text-[#04244F]" />
                )}
              </motion.button>
              <div className="min-w-0">
                <div className="font-bold text-sm tracking-tight leading-snug">
                  {publicInfo.companyName}
                </div>
                <div className="text-[11px] text-[#7DE8F5] truncate">
                  {publicInfo.tagline}
                </div>
              </div>
            </div>

            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={showIntro ? { opacity: 0, y: 12 } : { opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.14, ease: MOTION_EASE }}
              className="text-2xl font-bold leading-snug tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              {isSetup
                ? 'Aktivasi Akun Server Pusat'
                : 'Portal Keuangan & Supply Chain Terpadu'}
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={showIntro ? { opacity: 0, y: 10 } : { opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.22, ease: MOTION_EASE }}
              className="mt-3 text-sm text-sky-100/80 leading-relaxed"
            >
              {isSetup
                ? 'Tentukan email server perusahaan dan kata sandi pengelola database pusat. Akun server berjalan terpisah dari struktur Komisaris & Direksi.'
                : 'Kelola pesanan, invoice otomatis, kwitansi, buku besar, pengeluaran, serta struktur organisasi perusahaan dalam satu sistem.'}
            </motion.p>
          </div>

          <div className="relative z-10 mt-8 pt-6 border-t border-white/15 space-y-2.5 text-xs text-sky-100/90">
            <motion.div
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.97 }}
              transition={MOTION_SPRING}
              className="flex items-center gap-2 cursor-pointer csc-icon-trigger select-none"
            >
              <ShieldCheck className="w-4 h-4 text-[#00D4E0] shrink-0" />
              <span>Hak akses: Akun Server, Komisaris, Direktur, Admin, Karyawan</span>
            </motion.div>
            <motion.div
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.97 }}
              transition={MOTION_SPRING}
              className="flex items-center gap-2 cursor-pointer csc-icon-trigger select-none"
            >
              <UserCheck className="w-4 h-4 text-[#00D4E0] shrink-0" />
              <span>Enkripsi kata sandi & catatan audit otomatis</span>
            </motion.div>
          </div>

          {/* Cyan sweeping ribbon bottom accent */}
          <div className="h-1.5 w-full absolute bottom-0 left-0 right-0 csc-ribbon-line" />
        </div>

        {/* Form Side Panel */}
        <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-center">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={showIntro ? { opacity: 0, y: 10 } : { opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.16, ease: MOTION_EASE }}
            className="mb-6 flex items-start justify-between gap-3"
          >
            <div>
              <h2 className="text-xl font-bold text-[#04244F]">
                {isSetup ? 'Konfigurasi Akun Server Pusat' : 'Masuk ke Akun Perusahaan'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isSetup
                  ? 'Langkah satu kali sebelum sistem digunakan oleh seluruh tim.'
                  : invitedEmail
                  ? autoSyncRequested
                    ? 'Email perusahaan Anda telah terisi & data akan otomatis tersinkron ke versi terbaru saat masuk.'
                    : 'Email perusahaan Anda telah terisi dari tautan undangan. Masukkan kata sandi untuk masuk.'
                  : autoSyncRequested
                  ? 'Masuk untuk langsung menyinkronkan data terbaru perusahaan secara otomatis.'
                  : 'Gunakan email perusahaan dan kata sandi yang terdaftar.'}
              </p>
            </div>
            <motion.button
              type="button"
              onClick={replayIntro}
              whileHover={{ scale: 1.08, rotate: 6 }}
              whileTap={{ scale: 0.9 }}
              transition={MOTION_SPRING}
              title="Putar ulang animasi selamat datang"
              className="p-2 rounded-xl bg-[#E6F7FA] hover:bg-[#CCEBF2] text-[#008FA8] border border-[#B2E6F0] shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
            </motion.button>
          </motion.div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSetup && (
              <motion.div
                initial={{ opacity: 0, x: 12 }}
                animate={showIntro ? { opacity: 0, x: 12 } : { opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: 0.2, ease: MOTION_EASE }}
              >
                <label
                  htmlFor="setup-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nama Akun Server
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40 focus:border-[#00B8D4] transition"
                  placeholder="Server Terpusat"
                />
              </motion.div>
            )}

            <motion.div
              initial={{ opacity: 0, x: 12 }}
              animate={showIntro ? { opacity: 0, x: 12 } : { opacity: 1, x: 0 }}
              transition={{ duration: 0.4, delay: 0.24, ease: MOTION_EASE }}
            >
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Email Perusahaan
              </label>
              <div className="relative group csc-icon-trigger">
                <Mail className="w-4 h-4 text-slate-400 group-focus-within:text-[#008FA8] absolute left-3.5 top-3 transition-colors cursor-pointer" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40 focus:border-[#00B8D4] transition"
                  placeholder="nama@perusahaan.co.id"
                />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 12 }}
              animate={showIntro ? { opacity: 0, x: 12 } : { opacity: 1, x: 0 }}
              transition={{ duration: 0.4, delay: 0.3, ease: MOTION_EASE }}
            >
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Kata Sandi {isSetup ? '(Minimal 6 karakter)' : ''}
              </label>
              <div className="relative group csc-icon-trigger">
                <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-[#008FA8] absolute left-3.5 top-3 transition-colors cursor-pointer" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={isSetup ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40 focus:border-[#00B8D4] transition"
                  placeholder="Masukkan kata sandi"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-2.5 top-2 p-1 rounded-lg text-slate-400 hover:text-[#04244F] hover:bg-slate-200/60 transition cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </motion.div>

            {isSetup && (
              <motion.div
                initial={{ opacity: 0, x: 12 }}
                animate={showIntro ? { opacity: 0, x: 12 } : { opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: 0.36, ease: MOTION_EASE }}
              >
                <label
                  htmlFor="auth-confirm"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Ulangi Kata Sandi
                </label>
                <div className="relative group csc-icon-trigger">
                  <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-[#008FA8] absolute left-3.5 top-3 transition-colors cursor-pointer" />
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00B8D4]/40 focus:border-[#00B8D4] transition"
                    placeholder="Ulangi kata sandi"
                  />
                </div>
              </motion.div>
            )}

            <AnimatePresence>
              {error && (
                <motion.div
                  key={error}
                  initial={{ opacity: 0, x: -8, scale: 0.98 }}
                  animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0], scale: 1 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.38 }}
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ y: -2, scale: 1.012 }}
              whileTap={{ scale: 0.97 }}
              transition={MOTION_SPRING}
              className="group csc-btn-sheen w-full py-2.5 px-4 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin text-[#5CE1F0]" />}
              <span>
                {loading
                  ? 'Memproses...'
                  : isSetup
                  ? 'Aktifkan & Masuk Dashboard'
                  : 'Masuk ke Sistem'}
              </span>
              {!loading && (
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1 text-[#5CE1F0]" />
              )}
            </motion.button>
          </form>

          {isSetup && (
            <p className="mt-5 text-[11px] text-slate-500 leading-relaxed">
              Setelah masuk, Anda dapat mengatur kata sandi untuk{' '}
              <strong>Komisaris</strong>, <strong>Direktur Utama</strong>,{' '}
              <strong>Admin</strong>, dan <strong>Karyawan</strong> di menu{' '}
              <strong>Data Karyawan</strong>.
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}
