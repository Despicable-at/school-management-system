'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, ClipboardCheck, GraduationCap, Users, CalendarDays, ArrowRight, Sparkles, CircleAlert } from 'lucide-react';
import { api } from '@/lib/api';

type Overview={students:number;teachers:number;classes:number;reports:{approved:number;submitted:number;drafts:number};currentAcademicYear:{id:string;name:string}|null};
export default function DashboardPage(){
  const [data,setData]=useState<Overview|null>(null); const [error,setError]=useState('');
  useEffect(()=>{api<Overview>('/admin/overview').then(setData).catch(e=>setError(e.message));},[]);
  const cards=[
    {label:'Active students',value:data?.students??'—',detail:'Student records in the school',icon:Users,tone:'green',href:'/students'},
    {label:'Teaching staff',value:data?.teachers??'—',detail:'Active teacher accounts',icon:GraduationCap,tone:'gold',href:'/staff'},
    {label:'Classes',value:data?.classes??'—',detail:'Configured learning groups',icon:BookOpen,tone:'sage',href:'/classes'},
    {label:'Approved reports',value:data?.reports.approved??'—',detail:'Ready for printing',icon:ClipboardCheck,tone:'plum',href:'/reports'},
  ];
  return <div className="page-stack">
    <section className="welcome-banner"><div><p className="eyebrow light">SCHOOL OVERVIEW</p><h1>Good morning.</h1><p>Your school office, all in one place. Here is the latest picture of your records.</p><div className="welcome-meta"><span><CalendarDays size={15}/>{data?.currentAcademicYear?.name || 'Academic year not configured'}</span><span><Sparkles size={15}/>Faith and determination</span></div></div><div className="welcome-art"><div className="art-circle"><GraduationCap size={76}/></div><span>LEARN · GROW · SHINE</span></div></section>
    {error&&<div className="notice error"><CircleAlert size={17}/>{error}</div>}
    <div className="section-heading-row"><div><p className="eyebrow">AT A GLANCE</p><h2>School at a glance</h2></div><span className="muted tiny">Live school records</span></div>
    <section className="stat-grid">{cards.map(card=>{const Icon=card.icon;return <Link href={card.href} className="stat-card" key={card.label}><div className={`stat-icon ${card.tone}`}><Icon size={20}/></div><div className="stat-label">{card.label}</div><div className="stat-value">{card.value}</div><div className="stat-foot">{card.detail}<ArrowUpRight size={15}/></div></Link>;})}</section>
    <section className="dashboard-grid">
      <div className="panel workflow-panel"><div className="panel-head"><div><p className="eyebrow">ACADEMIC WORKFLOW</p><h3>Report-card progress</h3></div><Link href="/reports" className="text-action">Open reports <ArrowRight size={15}/></Link></div>
        <div className="workflow-counts"><div><span className="count-mark submitted"/><strong>{data?.reports.submitted??'—'}</strong><span>Awaiting approval</span></div><div><span className="count-mark draft"/><strong>{data?.reports.drafts??'—'}</strong><span>Drafts in progress</span></div><div><span className="count-mark approved"/><strong>{data?.reports.approved??'—'}</strong><span>Approved</span></div></div>
        <div className="workflow-note"><ClipboardCheck size={18}/><div><strong>End-of-term reporting</strong><p>Generate the term's report cards from saved continuous-assessment and examination scores, then review and approve them for printing.</p></div></div>
      </div>
      <div className="panel quick-panel"><div className="panel-head"><div><p className="eyebrow">QUICK ACTIONS</p><h3>Move things forward</h3></div></div>
        <Link href="/students/new" className="quick-action"><span className="quick-icon"><Users size={18}/></span><span><strong>Enrol a student</strong><small>Create a new student record</small></span><ArrowUpRight size={17}/></Link>
        <Link href="/classes" className="quick-action"><span className="quick-icon gold"><BookOpen size={18}/></span><span><strong>Review classes</strong><small>Check levels and class lists</small></span><ArrowUpRight size={17}/></Link>
        <Link href="/reports" className="quick-action"><span className="quick-icon plum"><ClipboardCheck size={18}/></span><span><strong>Manage report cards</strong><small>Generate, review and print</small></span><ArrowUpRight size={17}/></Link>
      </div>
    </section>
    <div className="info-strip"><Sparkles size={18}/><p><strong>One connected school record.</strong> Student enrolment, teacher assessment and report cards will use the same central school database.</p></div>
  </div>;
}
