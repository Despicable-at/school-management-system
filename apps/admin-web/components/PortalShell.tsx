'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, clearSession, getToken } from '@/lib/api';
import { LayoutDashboard, Users, BookOpen, ClipboardList, GraduationCap, LogOut, Menu, X, Bell, ChevronDown, Leaf } from 'lucide-react';

type User = { id:string;fullName:string;email:string;role:string };
const nav = [
  {href:'/dashboard',label:'Overview',icon:LayoutDashboard},
  {href:'/students',label:'Students',icon:Users},
  {href:'/classes',label:'Classes & levels',icon:BookOpen},
  {href:'/reports',label:'Report cards',icon:ClipboardList},
  {href:'/staff',label:'Teaching staff',icon:GraduationCap},
];

export default function PortalShell({children}:{children:React.ReactNode}) {
  const pathname=usePathname(); const router=useRouter();
  const [user,setUser]=useState<User|null>(null); const [ready,setReady]=useState(false); const [mobileOpen,setMobileOpen]=useState(false);
  useEffect(()=>{
    if(!getToken()){router.replace('/');return;}
    api<{user:User}>('/auth/me').then(({user})=>{setUser(user);setReady(true);}).catch(()=>{clearSession();router.replace('/');});
  },[router]);
  const active=nav.find(item=>pathname===item.href||pathname.startsWith(`${item.href}/`));
  function signOut(){clearSession();router.replace('/');}
  if(!ready) return <div className="app-loading"><div className="loading-mark"><Leaf size={22}/></div><span>Opening school workspace…</span></div>;
  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen?'sidebar-open':''}`}>
      <div className="sidebar-brand"><Image src="/logo.svg" width={44} height={44} alt="Green Leaf crest"/><span><strong>Green Leaf</strong><small>School workspace</small></span><button className="sidebar-close" onClick={()=>setMobileOpen(false)}><X size={18}/></button></div>
      <div className="sidebar-school-label">SCHOOL OFFICE</div>
      <nav className="side-nav">{nav.map(item=>{const Icon=item.icon;return <Link key={item.href} href={item.href} onClick={()=>setMobileOpen(false)} className={`side-link ${active?.href===item.href?'active':''}`}><Icon size={18}/><span>{item.label}</span>{item.href==='/reports'&&<span className="nav-dot"/>}</Link>;})}</nav>
      <div className="sidebar-spacer"/>
      <div className="sidebar-motto"><span className="motto-leaf"><Leaf size={18}/></span><p>Faith and determination.</p><small>Growing every learner.</small></div>
      <button className="side-logout" onClick={signOut}><LogOut size={17}/> Sign out</button>
      <div className="sidebar-foot">ATIMATIM · EDWENASE</div>
    </aside>
    {mobileOpen&&<button aria-label="Close menu" className="mobile-backdrop" onClick={()=>setMobileOpen(false)}/>}
    <main className="workspace">
      <header className="topbar"><div className="topbar-left"><button className="mobile-menu" onClick={()=>setMobileOpen(true)} aria-label="Open navigation"><Menu size={20}/></button><div className="breadcrumbs"><span>School office</span><span className="crumb-sep">/</span><strong>{active?.label || 'Workspace'}</strong></div></div><div className="topbar-actions"><span className="year-chip">Academic records</span><button className="notification-button" aria-label="Notifications"><Bell size={18}/><i/></button><div className="user-menu"><span className="user-avatar">{user?.fullName.split(' ').map(v=>v[0]).slice(0,2).join('').toUpperCase()}</span><span className="user-copy"><strong>{user?.fullName}</strong><small>{user?.role.replace('_',' ')}</small></span><ChevronDown size={15}/></div></div></header>
      <div className="page-content">{children}</div>
      <footer className="workspace-footer"><span>© {new Date().getFullYear()} Green Leaf School</span><span>Faith and determination</span></footer>
    </main>
  </div>;
}
