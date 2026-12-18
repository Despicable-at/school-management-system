'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, GraduationCap, Search, Settings2 } from 'lucide-react';
import { api } from '@/lib/api';

type Teacher={id:string;full_name:string;email:string;phone?:string|null;staff_number?:string|null;employment_status:string;is_active:boolean};
export default function ManageStaffPage(){
  const [teachers,setTeachers]=useState<Teacher[]>([]);const [search,setSearch]=useState('');const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  useEffect(()=>{api<{teachers:Teacher[]}>('/admin/teachers').then(r=>setTeachers(r.teachers)).catch(e=>setError(e.message)).finally(()=>setLoading(false));},[]);
  const rows=teachers.filter(t=>`${t.full_name} ${t.email} ${t.staff_number||''}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="page-stack"><div className="page-title-row"><div><Link href="/staff" className="back-link"><ArrowLeft size={15}/> Teaching staff</Link><p className="eyebrow">PEOPLE &amp; PERMISSIONS</p><h1>Manage staff accounts</h1><p className="page-lede">View teacher details, update responsibilities, reset passwords and activate or deactivate access.</p></div><span className="status-pill success"><GraduationCap size={14}/>{teachers.length} teachers</span></div>
    {error&&<div className="notice error">{error}</div>}
    <section className="panel table-panel"><div className="table-toolbar"><div className="search-box"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search teacher name, email or staff number"/></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Teacher</th><th>Staff number</th><th>Email</th><th>Phone</th><th>Status</th><th/></tr></thead><tbody>{loading?<tr><td colSpan={6}><div className="skeleton-table-rows">{Array.from({length:4},(_,i)=><span key={i}/>)}</div></td></tr>:rows.map(t=><tr key={t.id}><td><strong>{t.full_name}</strong></td><td className="mono">{t.staff_number||'—'}</td><td>{t.email}</td><td>{t.phone||'—'}</td><td><span className={`status-pill ${t.employment_status==='active'&&t.is_active?'success':'inactive'}`}>{t.employment_status==='active'&&t.is_active?'Active':t.employment_status==='left'?'Left':'Inactive'}</span></td><td><Link className="btn btn-ghost btn-small" href={`/staff/${t.id}`}><Settings2 size={14}/> Manage</Link></td></tr>)}{!loading&&!rows.length&&<tr><td colSpan={6}><div className="table-empty">No matching teacher accounts.</div></td></tr>}</tbody></table></div></section>
  </div>;
}
