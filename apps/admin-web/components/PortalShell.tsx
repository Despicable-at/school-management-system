'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, clearSession, getToken } from '@/lib/api';
import { LayoutDashboard, Users, BookOpen, ClipboardList, GraduationCap, LogOut, Menu, X, Bell, ChevronDown } from 'lucide-react';

type User = { id: string; fullName: string; email: string; role: string };
const nav = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/students', label: 'Students', icon: Users },
  { href: '/classes', label: 'Classes & levels', icon: BookOpen },
  { href: '/reports', label: 'Report cards', icon: ClipboardList },
  { href: '/staff', label: 'Teaching staff', icon: GraduationCap },
];

export default function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const active = nav.find(item => pathname === item.href || pathname.startsWith(`${item.href}/`));

  useEffect(() => {
    if (!getToken()) { router.replace('/'); return; }
    api<{ user: User }>('/auth/me')
      .then(({ user }) => { setUser(user); setReady(true); })
      .catch(() => { clearSession(); router.replace('/'); });
  }, [router]);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  function signOut() { clearSession(); router.replace('/'); }

  if (!ready) {
    return (
      <div className="app-loading">
        <div className="loading-mark"><Image src="/logo.svg" width={36} height={36} alt="" /></div>
        <div className="loading-lines"><span /><span /></div>
      </div>
    );
  }

  const initials = user?.fullName.split(' ').map(v => v[0]).slice(0, 2).join('').toUpperCase() || 'GL';

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <Image src="/logo.svg" width={42} height={42} alt="Green Leaf School crest" />
          <span><strong>Green Leaf School</strong><small>Administration</small></span>
          <button className="sidebar-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>
        <div className="sidebar-school-label">MAIN MENU</div>
        <nav className="side-nav" aria-label="Main navigation">
          {nav.map(item => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href}
                className={`side-link ${active?.href === item.href ? 'active' : ''}`}>
                <Icon size={18} strokeWidth={1.8} /><span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-spacer" />
        <button className="side-logout" onClick={signOut}><LogOut size={17} /> Sign out</button>
      </aside>

      {mobileOpen && <button aria-label="Close navigation" className="mobile-backdrop" onClick={() => setMobileOpen(false)} />}

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
            <div className="breadcrumbs"><span>Administration</span><span className="crumb-sep">/</span><strong>{active?.label || 'Workspace'}</strong></div>
          </div>
          <div className="topbar-actions">
            <button className="notification-button" aria-label="Notifications"><Bell size={18} /><i /></button>
            <div className="user-menu">
              <span className="user-avatar">{initials}</span>
              <span className="user-copy"><strong>{user?.fullName}</strong><small>{user?.role.replaceAll('_', ' ')}</small></span>
              <ChevronDown size={15} />
            </div>
          </div>
        </header>
        <div className="page-content" key={pathname}>{children}</div>
        <footer className="workspace-footer"><span>© {new Date().getFullYear()} Green Leaf School</span></footer>
      </main>
    </div>
  );
}
