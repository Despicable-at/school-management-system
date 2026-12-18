'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarDays, Edit3, Trash2, AlertTriangle, CheckCircle2, ListChecks } from 'lucide-react';
import { api } from '@/lib/api';
import DangerConfirmDialog from '@/components/DangerConfirmDialog';

type Year={id:string;name:string;start_date:string|null;end_date:string|null;is_current:boolean;status:string;terms:Array<{id:string;name:string;status:string}>};
const dateInput=(v:string|null|undefined)=>v?v.slice(0,10):'';
const dateLabel=(v:string|null|undefined)=>{if(!v)return 'Not set';const [y,m,d]=v.slice(0,10).split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});};

export default function ManageYearsPage(){
  const [items,setItems]=useState<Year[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [message,setMessage]=useState('');
  const [editing,setEditing]=useState<Year|null>(null);const [form,setForm]=useState({name:'',startDate:'',endDate:''});const [saving,setSaving]=useState(false);
  const [deleting,setDeleting]=useState<Year|null>(null);const [deleteBusy,setDeleteBusy]=useState(false);
  async function load(){setLoading(true);try{const r=await api<{academicYears:Year[]}>('/admin/academic-setup');setItems(r.academicYears);}catch(e){setError(e instanceof Error?e.message:'Unable to load academic years.');}finally{setLoading(false);}}
  useEffect(()=>{void load();},[]);
  function openEdit(item:Year){setEditing(item);setForm({name:item.name,startDate:dateInput(item.start_date),endDate:dateInput(item.end_date)});setError('');}
  async function save(e:React.FormEvent){e.preventDefault();if(!editing)return;setSaving(true);setError('');setMessage('');try{await api(`/admin/academic-years/${editing.id}`,{method:'PATCH',body:JSON.stringify({name:form.name,startDate:form.startDate,endDate:form.endDate})});setEditing(null);setMessage('Academic year updated. Current year detection has been recalculated from the dates.');await load();}catch(e){setError(e instanceof Error?e.message:'Unable to update academic year.');}finally{setSaving(false);}}
  async function remove(){if(!deleting)return;setDeleteBusy(true);setError('');try{await api(`/admin/academic-years/${deleting.id}`,{method:'DELETE',body:JSON.stringify({confirmName:deleting.name})});setDeleting(null);setMessage('Academic year deleted.');await load();}catch(e){setError(e instanceof Error?e.message:'Unable to delete academic year.');}finally{setDeleteBusy(false);}}

  return <div className="page-stack">
    <div className="page-title-row"><div><Link href="/classes" className="back-link"><ArrowLeft size={15}/> Classes &amp; levels</Link><p className="eyebrow">ACADEMIC CALENDAR</p><h1>Manage academic years</h1><p className="page-lede">The current academic year is identified automatically from the configured start and end dates.</p></div></div>
    {error&&<div className="notice error"><AlertTriangle size={16}/>{error}</div>}{message&&<div className="notice success"><CheckCircle2 size={16}/>{message}</div>}
    <div className="management-status-note"><CalendarDays size={17}/><span>When today's date enters a year's date range, it becomes the current academic year. When that range ends, the year is marked completed and the next date-current year takes over. Do not manually switch the current-year flag.</span></div>
    <section className="panel table-panel"><div className="panel-head"><div><p className="eyebrow">YEAR RECORDS</p><h3>{items.length} academic years</h3></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Academic year</th><th>Date range</th><th>Terms configured</th><th>Current detection</th><th>Status</th><th/></tr></thead><tbody>
      {loading?<tr><td colSpan={6}><div className="skeleton-table-rows">{Array.from({length:4},(_,i)=><span key={i}/>)}</div></td></tr>:items.map(item=><tr key={item.id}><td><strong>{item.name}</strong></td><td>{dateLabel(item.start_date)} – {dateLabel(item.end_date)}</td><td><span className="row-count"><ListChecks size={14}/>{item.terms?.length||0}</span></td><td><span className={`status-pill ${item.is_current?'current':'neutral'}`}>{item.is_current?'Current by dates':'Not current'}</span></td><td><span className={`status-pill ${item.status==='active'?'success':item.status==='completed'?'neutral':'muted-status'}`}>{item.status}</span></td><td><div className="action-row"><button className="table-icon-button" type="button" title="Edit academic year" onClick={()=>openEdit(item)}><Edit3 size={15}/></button><button className="btn-small-danger" type="button" onClick={()=>setDeleting(item)}><Trash2 size={13}/> Delete</button></div></td></tr>)}
      {!loading&&!items.length&&<tr><td colSpan={6}><div className="table-empty">No academic years created yet.</div></td></tr>}
    </tbody></table></div></section>

    {editing&&<div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setEditing(null);}}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="edit-year-title"><div className="modal-head"><div><p className="eyebrow">ACADEMIC YEAR SETTINGS</p><h2 id="edit-year-title">Edit {editing.name}</h2><p>Changing dates may change which year the system identifies as current.</p></div><button className="icon-button" type="button" onClick={()=>setEditing(null)}>×</button></div><form onSubmit={save}><div className="modal-grid"><div className="field field-full"><label>Academic year name *</label><input required value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))}/></div><div className="field"><label>Start date *</label><input required type="date" value={form.startDate} onChange={e=>setForm(v=>({...v,startDate:e.target.value}))}/></div><div className="field"><label>End date *</label><input required type="date" value={form.endDate} onChange={e=>setForm(v=>({...v,endDate:e.target.value}))}/></div></div>{error&&<div className="notice error">{error}</div>}<div className="modal-actions"><button className="btn btn-ghost" type="button" onClick={()=>setEditing(null)} disabled={saving}>Cancel</button><button className="btn btn-primary" disabled={saving}>{saving?'Saving…':'Save changes'}</button></div></form></section></div>}
    <DangerConfirmDialog open={Boolean(deleting)} title="Delete this academic year?" itemName={deleting?.name||''} description="The year can only be deleted if it has no student enrolments, teacher assignments, subject assignments or report cards. Years with academic history should be retained rather than erased." busy={deleteBusy} onCancel={()=>setDeleting(null)} onConfirm={remove}/>
  </div>;
}
