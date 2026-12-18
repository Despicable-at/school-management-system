'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, ClipboardCheck, GraduationCap, Users, ArrowRight, CircleAlert, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';

type Overview = {
  students: number;
  teachers: number;
  classes: number;
  reports: { approved: number; submitted: number; drafts: number };
  currentAcademicYear: { id: string; name: string } | null;
};

function StatSkeleton() {
  return <div className="stat-card skeleton-stat" aria-hidden="true">
    <span className="skeleton-block skeleton-icon" /><span className="skeleton-block skeleton-label" />
    <span className="skeleton-block skeleton-value" /><span className="skeleton-block skeleton-foot" />
  </div>;
}

export default function DashboardPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { api<Overview>('/admin/overview').then(setData).catch(e => setError(e.message)); }, []);

  const cards = [
    { label: 'Total students', value: data?.students ?? '—', icon: Users, href: '/students', tone: 'green' },
    { label: 'Teaching staff', value: data?.teachers ?? '—', icon: GraduationCap, href: '/staff', tone: 'highlight' },
    { label: 'Classes', value: data?.classes ?? '—', icon: BookOpen, href: '/classes', tone: 'gold' },
    { label: 'Approved reports', value: data?.reports.approved ?? '—', icon: ClipboardCheck, href: '/reports', tone: 'sage' },
  ];

  return (
    <div className="page-stack dashboard-page">
      <div className="page-title-row dashboard-title-row">
        <div><p className="eyebrow">OVERVIEW</p><h1>Dashboard</h1></div>
        {data?.currentAcademicYear && <span className="current-year-chip">{data.currentAcademicYear.name}</span>}
      </div>
      {error && <div className="notice error"><CircleAlert size={17} />{error}</div>}

      <section className="stat-grid" aria-label="School statistics">
        {!data ? Array.from({ length: 4 }, (_, i) => <StatSkeleton key={i} />) : cards.map(card => {
          const Icon = card.icon;
          return <Link href={card.href} className={`stat-card stat-card-${card.tone}`} key={card.label}>
            <div className="stat-card-top"><span className="stat-label">{card.label}</span><span className="stat-icon"><Icon size={19} /></span></div>
            <div className="stat-value">{card.value}</div>
            <div className="stat-foot"><span>View records</span><ArrowUpRight size={16} /></div>
          </Link>;
        })}
      </section>

      <section className="dashboard-grid">
        <div className="panel workflow-panel">
          <div className="panel-head"><div><p className="eyebrow">ACADEMIC RECORDS</p><h3>Report-card status</h3></div><Link href="/reports" className="text-action">View reports <ArrowRight size={15} /></Link></div>
          {!data ? <div className="workflow-skeleton"><span className="skeleton-block" /><span className="skeleton-block" /><span className="skeleton-block" /></div> :
            <>
              <div className="workflow-counts">
                <div><span className="count-mark submitted" /><strong>{data.reports.submitted}</strong><span>Awaiting approval</span></div>
                <div><span className="count-mark draft" /><strong>{data.reports.drafts}</strong><span>Drafts</span></div>
                <div><span className="count-mark approved" /><strong>{data.reports.approved}</strong><span>Approved</span></div>
              </div>
              <div className="workflow-progress" aria-label="Report-card status distribution">
                <span className="progress-submitted" style={{ width: `${percentage(data.reports.submitted, data.reports)}` }} />
                <span className="progress-draft" style={{ width: `${percentage(data.reports.drafts, data.reports)}` }} />
                <span className="progress-approved" style={{ width: `${percentage(data.reports.approved, data.reports)}` }} />
              </div>
            </>
          }
        </div>

        <div className="panel quick-panel">
          <div className="panel-head"><div><p className="eyebrow">SHORTCUTS</p><h3>Quick actions</h3></div></div>
          <Link href="/students/new" className="quick-action"><span className="quick-icon"><UserPlus size={18} /></span><strong>Enrol a student</strong><ArrowUpRight size={17} /></Link>
          <Link href="/classes" className="quick-action"><span className="quick-icon gold"><BookOpen size={18} /></span><strong>Manage classes</strong><ArrowUpRight size={17} /></Link>
          <Link href="/reports" className="quick-action"><span className="quick-icon sage"><ClipboardCheck size={18} /></span><strong>Review report cards</strong><ArrowUpRight size={17} /></Link>
        </div>
      </section>
    </div>
  );
}

function percentage(value: number, values: Overview['reports']) {
  const total = values.submitted + values.drafts + values.approved;
  return total === 0 ? '0%' : `${(value / total) * 100}%`;
}
