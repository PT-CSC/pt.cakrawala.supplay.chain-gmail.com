import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, animate, type Variants } from 'framer-motion';
import {
  LayoutDashboard,
  FileText,
  BarChart3,
  Users,
  History,
  Settings,
  Building2,
  Sparkles,
  PieChart,
} from 'lucide-react';
import { CompanySettings, TabKey } from '../types';
import { getSafeLogoSrc } from '../utils/format';

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const;

export const MOTION_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 28,
  mass: 0.85,
};

export const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.04,
    },
  },
};

export const fadeUpItem: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.42,
      ease: MOTION_EASE,
    },
  },
};

interface SectionMeta {
  title: string;
  subtitle: string;
  kicker: string;
  icon: React.ComponentType<{ className?: string }>;
}

function getSectionMeta(tab: TabKey, settings: CompanySettings): SectionMeta {
  switch (tab) {
    case 'dashboard':
      return {
        kicker: 'SELAMAT DATANG DI DASHBOARD',
        title: settings.companyName,
        subtitle: 'Menyiapkan ringkasan pendapatan, pesanan, piutang & pencapaian target...',
        icon: LayoutDashboard,
      };
    case 'orders':
      return {
        kicker: 'MEMBUKA PESANAN & INVOICE',
        title: settings.menus.orders,
        subtitle: `Kelola faktur otomatis, kwitansi resmi & status pembayaran ${settings.companyName}`,
        icon: FileText,
      };
    case 'finance':
      return {
        kicker: 'MEMBUKA BUKU BESAR & LABA',
        title: settings.menus.finance,
        subtitle: 'Pantau arus kas masuk, pengeluaran operasional & keuntungan bersih',
        icon: BarChart3,
      };
    case 'profit-share':
      return {
        kicker: 'KHUSUS JAJARAN DIREKSI',
        title: settings.menus.profitShare || 'Pembagian Hasil',
        subtitle: 'Menyiapkan kalkulasi distribusi Komisaris, Direksi, Kas & Operasional...',
        icon: PieChart,
      };
    case 'employees':
      return {
        kicker: 'MEMBUKA STRUKTUR ORGANISASI',
        title: settings.menus.employees,
        subtitle: 'Bagan Komisaris, Direktur Utama, Admin & manajemen karyawan perusahaan',
        icon: Users,
      };
    case 'audit':
      return {
        kicker: 'MEMBUKA RIWAYAT DATA',
        title: settings.menus.audit,
        subtitle: 'Rekam jejak login, perubahan dokumen & keamanan database terpusat',
        icon: History,
      };
    case 'settings':
      return {
        kicker: 'MEMBUKA PENGATURAN SISTEM',
        title: settings.menus.settings,
        subtitle: 'Identitas perusahaan, format penomoran, stempel, TTD & backup data',
        icon: Settings,
      };
  }
}

interface SectionWelcomeOverlayProps {
  visible: boolean;
  tab: TabKey;
  triggerKey: number;
  settings: CompanySettings;
  userName?: string;
  onDismiss: () => void;
}

export function SectionWelcomeOverlay({
  visible,
  tab,
  triggerKey,
  settings,
  userName,
  onDismiss,
}: SectionWelcomeOverlayProps) {
  const meta = getSectionMeta(tab, settings);
  const Icon = meta.icon;
  const logoSrc = getSafeLogoSrc(settings.logo);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={`welcome-${tab}-${triggerKey}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 0.985, y: -12 }}
          transition={{ duration: 0.28, ease: MOTION_EASE }}
          onClick={onDismiss}
          className="fixed inset-0 z-50 lg:left-[272px] top-16 flex items-center justify-center p-6 cursor-pointer no-print"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(9, 51, 102, 0.96) 0%, rgba(4, 36, 79, 0.97) 58%, rgba(2, 24, 54, 0.985) 100%)',
          }}
        >
          {/* Subtle animated hexagonal grid backdrop */}
          <motion.div
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, ease: MOTION_EASE }}
            className="absolute inset-0 csc-hex-pattern pointer-events-none"
          />

          {/* Sweeping ambient cyan light orbs */}
          <motion.div
            animate={{
              x: [-24, 24, -24],
              y: [-16, 16, -16],
              opacity: [0.18, 0.32, 0.18],
            }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute w-72 h-72 rounded-full bg-[#00D4E0] blur-3xl pointer-events-none"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.93 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -18, scale: 0.96 }}
            transition={{ duration: 0.38, ease: MOTION_EASE }}
            className="relative z-10 text-center max-w-lg w-full px-6"
          >
            {/* Animated Company Logo & Expanding Ring */}
            <div className="relative w-24 h-24 mx-auto mb-6 flex items-center justify-center">
              <motion.div
                initial={{ scale: 0.65, opacity: 0.7 }}
                animate={{ scale: 1.48, opacity: 0 }}
                transition={{ duration: 0.95, ease: MOTION_EASE }}
                className="absolute inset-0 rounded-3xl border-2 border-[#00D4E0]"
              />
              <motion.div
                initial={{ scale: 0.78, rotate: -6, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 20, delay: 0.05 }}
                className="w-20 h-20 rounded-2xl bg-white shadow-2xl border border-[#5CE1F0]/40 flex items-center justify-center overflow-hidden p-1.5 relative z-10"
              >
                {logoSrc ? (
                  <img
                    src={logoSrc}
                    alt={settings.companyName}
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Building2 className="w-9 h-9 text-[#04244F]" />
                )}
              </motion.div>
              <motion.div
                initial={{ scale: 0, rotate: -20 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 20, delay: 0.18 }}
                className="absolute -bottom-1 -right-1 w-9 h-9 rounded-xl bg-[#00B8D4] text-white shadow-lg flex items-center justify-center border-2 border-[#04244F] z-20"
              >
                <Icon className="w-4 h-4" />
              </motion.div>
            </div>

            {/* Kicker Badge */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, delay: 0.1, ease: MOTION_EASE }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.18em] text-[#7DE8F5]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{meta.kicker}</span>
            </motion.div>

            {/* Headline */}
            <motion.h2
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.16, ease: MOTION_EASE }}
              className="mt-2.5 text-xl sm:text-2xl font-bold text-white tracking-tight leading-snug"
            >
              {meta.title}
            </motion.h2>

            {/* Subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36, delay: 0.22, ease: MOTION_EASE }}
              className="mt-2 text-xs sm:text-sm text-sky-100/80 leading-relaxed"
            >
              {tab === 'dashboard' && userName
                ? `Halo, ${userName}. ${meta.subtitle}`
                : meta.subtitle}
            </motion.p>

            {/* Animated Progress Shimmer Line */}
            <div className="mt-7 w-56 h-1 bg-white/15 rounded-full overflow-hidden mx-auto">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.85, ease: MOTION_EASE }}
                style={{ transformOrigin: '0% 50%' }}
                className="h-full rounded-full bg-gradient-to-r from-[#00B8D4] via-[#5CE1F0] to-white"
              />
            </div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.65 }}
              transition={{ delay: 0.35, duration: 0.3 }}
              className="mt-3 text-[10.5px] text-sky-200/70"
            >
              Klik di mana saja untuk langsung masuk
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface AnimatedCounterProps {
  value: number;
  formatter: (n: number) => string;
  duration?: number;
  className?: string;
}

export function AnimatedCounter({
  value,
  formatter,
  duration = 0.72,
  className,
}: AnimatedCounterProps) {
  const [display, setDisplay] = useState<number>(0);

  useEffect(() => {
    const controls = animate(0, value, {
      duration,
      ease: MOTION_EASE,
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [value, duration]);

  return <span className={className}>{formatter(Math.round(display))}</span>;
}

/**
 * Globally animates every Lucide icon inside any clicked button, label, link,
 * KPI card, or standalone clickable icon wrapper using the `.csc-icon-bounce` keyframe.
 */
export function useGlobalIconClickMotion(): void {
  useEffect(() => {
    const timers = new WeakMap<Element, number>();

    const triggerBounce = (icon: Element) => {
      const prev = timers.get(icon);
      if (prev !== undefined) window.clearTimeout(prev);
      icon.classList.remove('csc-icon-bounce');
      // Force reflow so rapid repeated clicks replay the animation cleanly
      void (icon as HTMLElement).getBoundingClientRect();
      icon.classList.add('csc-icon-bounce');
      const tid = window.setTimeout(() => {
        icon.classList.remove('csc-icon-bounce');
        timers.delete(icon);
      }, 520);
      timers.set(icon, tid);
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== 'function') return;

      const directIcon = target.closest('svg.lucide');
      if (directIcon) {
        triggerBounce(directIcon);
      }

      const container = target.closest(
        'button, a, label, [role="button"], .csc-card-navy, .csc-icon-trigger'
      );
      if (!container) return;

      const icons = container.querySelectorAll('svg.lucide');
      icons.forEach((icon) => {
        if (icon !== directIcon) {
          triggerBounce(icon);
        }
      });
    };

    document.addEventListener('click', handleClick, { passive: true });
    return () => {
      document.removeEventListener('click', handleClick);
    };
  }, []);
}

