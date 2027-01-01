'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Users,
  ArrowLeftRight,
  MapPin,
  History,
  BarChart3,
  Settings,
  FileText,
  Menu,
  X,
  LogOut,
  Cylinder,
  Calculator,
  Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { BrandPoweredBy } from '@/components/ui/brand-watermark';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { AdminAccentTheme, UiAccessConfig, UserProfile } from '@/lib/supabase/types';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: Array<'admin' | 'operator' | 'viewer' | 'employee'>;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/', icon: LayoutDashboard, roles: ['admin', 'operator', 'viewer', 'employee'] },
  { label: 'Calculator', href: '/calculator', icon: Calculator, roles: ['employee'] },
  { label: 'Site Data', href: '/sites', icon: MapPin, roles: ['admin', 'operator', 'viewer', 'employee'] },
  { label: 'My History', href: '/my-history', icon: History, roles: ['employee'] },
  { label: 'Material Issue & Return', href: '/transactions', icon: ArrowLeftRight, roles: ['admin', 'operator', 'viewer'] },
  { label: 'Employees & Users', href: '/employees', icon: Users, roles: ['admin', 'operator', 'viewer'] },
  { label: 'Materials & Rolls', href: '/pipes', icon: Wrench, roles: ['admin', 'operator'] },
  { label: 'Reports', href: '/reports', icon: BarChart3, roles: ['admin', 'operator', 'viewer', 'employee'] },
  { label: 'Settings', href: '/settings', icon: Settings, roles: ['admin'] },
  { label: 'Audit Logs', href: '/audit-logs', icon: FileText, roles: ['admin', 'operator'] },
];

const ACCENT_HEX: Record<AdminAccentTheme, string> = {
  copper: '#B85D32',
  blue: '#2563EB',
  emerald: '#059669',
  slate: '#334155',
  violet: '#7C3AED',
};

interface AppShellProps {
  children: React.ReactNode;
  businessName: string;
  profile: UserProfile | null;
  uiConfig?: UiAccessConfig;
}

function NavLinks({
  visibleItems,
  pathname,
  onNavigate,
}: {
  visibleItems: NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
      {visibleItems.map((item) => {
        const isActive =
          item.href === '/'
            ? pathname === '/'
            : pathname === item.href || pathname.startsWith(item.href + '/');
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              'relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'text-white'
                : 'text-slate-600 hover:bg-[#F3EFE9] hover:text-slate-900'
            )}
          >
            {isActive && (
              <motion.span
                layoutId="sidebar-active-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-slate-900 shadow-sm"
              />
            )}
            <Icon
              className={cn(
                'relative z-10 h-4 w-4 shrink-0',
                isActive ? 'text-[#E38B5B]' : 'text-slate-500'
              )}
            />
            <span className="relative z-10 truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children, businessName, profile, uiConfig }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const accentHex = ACCENT_HEX[uiConfig?.adminUi.accentColor || 'copper'] || '#B85D32';
  const defaultWidth = uiConfig?.adminUi.compactSidebar ? 224 : 272;
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return defaultWidth;
    try {
      const saved = Number(window.localStorage.getItem('umiya_sidebar_width'));
      if (saved >= 200 && saved <= 420) return saved;
    } catch {
      // ignore
    }
    return defaultWidth;
  });
  const isResizingRef = useRef(false);

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      if (!isResizingRef.current) return;
      const next = Math.min(420, Math.max(200, e.clientX));
      setSidebarWidth(next);
    }
    function onMouseUp() {
      if (!isResizingRef.current) return;
      isResizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('umiya_sidebar_width', String(sidebarWidth));
    } catch {
      // ignore
    }
  }, [sidebarWidth]);

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (!item.roles) return true;
    if (!profile) return item.href === '/pipes';
    if (!item.roles.includes(profile.role)) return false;

    if (!uiConfig) return true;

    if (profile.role === 'admin') {
      if (item.href === '/') return uiConfig.adminAccess.showDashboard;
      if (item.href === '/sites') return uiConfig.adminAccess.showSites;
      if (item.href === '/transactions') return uiConfig.adminAccess.showTransactions;
      if (item.href === '/employees') return uiConfig.adminAccess.showEmployees;
      if (item.href === '/pipes') return uiConfig.adminAccess.showPipes;
      if (item.href === '/reports') return uiConfig.adminAccess.showReports;
      if (item.href === '/audit-logs') return uiConfig.adminAccess.showAuditLogs;
      if (item.href === '/settings') return true;
    }

    if (profile.role === 'employee') {
      if (item.href === '/') return uiConfig.employeeAccess.showDashboard;
      if (item.href === '/calculator') return uiConfig.employeeAccess.showCalculator;
      if (item.href === '/my-history') return uiConfig.employeeAccess.showMyHistory;
      if (item.href === '/sites') return uiConfig.employeeAccess.showSites;
      if (item.href === '/reports') return uiConfig.employeeAccess.showReports;
    }

    if (profile.role === 'operator') {
      if (item.href === '/') return uiConfig.operatorAccess.showDashboard;
      if (item.href === '/sites') return uiConfig.operatorAccess.showSites;
      if (item.href === '/transactions') return uiConfig.operatorAccess.showTransactions;
      if (item.href === '/employees') return uiConfig.operatorAccess.showEmployees;
      if (item.href === '/reports') return uiConfig.operatorAccess.showReports;
      if (item.href === '/pipes') return uiConfig.operatorAccess.canManagePipes;
      if (item.href === '/audit-logs') return uiConfig.operatorAccess.showAuditLogs;
    }

    return true;
  });

  async function handleSignOut() {
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push('/login');
    router.refresh();
  }

  return (
    <div
      className="min-h-screen flex bg-[#FAF8F5] text-slate-900"
      style={{ '--sidebar-w': `${sidebarWidth}px` } as React.CSSProperties}
    >
      {/* Desktop Sidebar */}
      <aside
        style={{ width: sidebarWidth }}
        className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#E7E2DA] bg-white"
      >
        <div className="flex items-center gap-3 px-5 py-5 border-b border-[#E7E2DA]">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm"
            style={{ backgroundColor: accentHex }}
          >
            <Cylinder className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight text-slate-900 truncate">
              {businessName}
            </p>
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              Material Calculator
            </p>
          </div>
        </div>

        <NavLinks visibleItems={visibleItems} pathname={pathname} />

        {profile && (
          <div className="border-t border-[#E7E2DA] p-4 bg-[#FAF8F5]/60 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {profile.display_name}
                </p>
                <p className="text-xs text-slate-500 capitalize">
                  {profile.role} Account
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-red-600 border border-transparent hover:border-[#E7E2DA] transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
            <div className="pt-2 border-t border-[#E7E2DA]/70">
              <BrandPoweredBy />
            </div>
          </div>
        )}

        {/* Drag Handle to Resize Sidebar */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          title="Drag to resize sidebar"
          onMouseDown={() => {
            isResizingRef.current = true;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
          }}
          className="hidden lg:block absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#B85D32]/40 active:bg-[#B85D32]/60 transition-colors z-20"
        />
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex-1 flex flex-col lg:pl-[var(--sidebar-w)] min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E7E2DA] bg-white/90 backdrop-blur-md px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#B85D32] text-white shrink-0">
              <Cylinder className="h-4 w-4" />
            </div>
            <span className="font-extrabold text-sm tracking-tight truncate">
              {businessName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7E2DA] bg-white text-slate-700"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        <AnimatePresence>
          {mobileOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setMobileOpen(false)}
                className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs lg:hidden"
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-white shadow-2xl lg:hidden"
              >
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#E7E2DA]">
                  <span className="font-extrabold text-sm tracking-tight">
                    {businessName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close navigation menu"
                    className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#F3EFE9]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <NavLinks
                  visibleItems={visibleItems}
                  pathname={pathname}
                  onNavigate={() => setMobileOpen(false)}
                />
                {profile && (
                  <div className="border-t border-[#E7E2DA] p-4 flex items-center justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {profile.display_name}
                      </p>
                      <p className="text-xs text-slate-500 capitalize">
                        {profile.role}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                )}
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
