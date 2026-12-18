'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Edit3, Trash2, BookOpen, Users, CheckCircle2, AlertTriangle, PlusCircle } from 'lucide-react';
import { api } from '@/lib/api';
import DangerConfirmDialog from '@/components/DangerConfirmDialog';

type ManagedClass={id:string;name:string;stream:string|null;capacity:number|null;is_active:boolean;progression_order:number;level_code:string;level_name:string;student_count:number;next_class_name?:string|null};

export default function ManageClassesPage(){
  const [items,setItems]=useState<ManagedClass[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [message,setMessage]=useState('');
  const [editing,setEditing]=useState<ManagedClass|null>(null);const [form,setForm]=useState({name:'',stream:'',capacity:'',progressionOrder:'',isActive:true});
  const [deleting,setDeleting]=useState<ManagedClass|null>(null);const [saving,setSaving]=useState(false);const [deleteBusy,setDeleteBusy]=useState(false);
  async function load(){setLoading(true);try{const r=await api<{classes:ManagedClass[]}>('/admin/classes');setItems(r.classes);}catch(e){setError(e instanceof Error?e.message:'Unable to load classes.');}finally{setLoading(false);}}
  useEffect(()=>{void load();},[]);
  function openEdit(item:ManagedClass){setEditing(item);setForm({name:item.name,stream:item.stream||'',capacity:item.capacity?String(item.capacity):'',progressionOrder:String(item.progression_order),isActive:item.is_active});setError('');setMessage('');}
  async function save(e:React.FormEvent){e.preventDefault();if(!editing)return;setSaving(true);setError('');setMessage('');try{await api(`/admin/classes/${editing.id}`,{method:'PATCH',body:JSON.stringify({name:form.name,stream:form.stream||null,capacity:form.capacity?Number(form.capacity):null,progressionOrder:Number(form.progressionOrder),isActive:form.isActive})});setEditing(null);setMessage('Class details updated.');await load();}catch(e){setError(e instanceof Error?e.message:'Unable to update class.');}finally{setSaving(false);}}
  async function remove(){if(!deleting)return;setDeleteBusy(true);setError('');try{await api(`/admin/classes/${deleting.id}`,{method:'DELETE',body:JSON.stringify({confirmName:deleting.name})});setDeleting(null);setMessage('Class deleted.');await load();}catch(e){setError(e instanceof Error?e.message:'Unable to delete class.');}finally{setDeleteBusy(false);}}

  return <div className="page-stack">
    <div className="page-title-row"><div><Link href="/classes" className="back-link"><ArrowLeft size={15}/> Classes &amp; levels</Link><p className="eyebrow">ACADEMIC STRUCTURE</p><h1>Manage classes</h1><p className="page-lede">View, update, deactivate or carefully delete configured classes.</p></div><Link className="btn btn-primary" href="/classes"><PlusCircle size={16}/> Create class</Link></div>
    {error&&<div className="notice error"><AlertTriangle size={16}/>{error}</div>}{message&&<div className="notice success"><CheckCircle2 size={16}/>{message}</div>}
    <section className="panel table-panel"><div className="panel-head"><div><p className="eyebrow">CLASS DIRECTORY</p><h3>{items.length} configured classes</h3></div><span className="muted tiny">Progression order determines automatic promotion.</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Class</th><th>Level</th><th>Students</th><th>Next class</th><th>Progression</th><th>Status</th><th/></tr></thead><tbody>
      {loading?<tr><td colSpan={7}><div className="skeleton-table-rows">{Array.from({length:5},(_,i)=><span key={i}/>)}</div></td></tr>:items.map(item=><tr key={item.id}><td><strong>{item.name}{item.stream?` · ${item.stream}`:''}</strong></td><td>{item.level_name}</td><td><span className="row-count"><Users size={14}/>{item.student_count}</span></td><td>{item.next_class_name||<span className="muted">Final configured class</span>}</td><td className="mono">{item.progression_order}</td><td><span className={`status-pill ${item.is_active?'success':'inactive'}`}>{item.is_active?'Active':'Inactive'}</span></td><td><div className="action-row"><button className="table-icon-button" type="button" title="Edit class" onClick={()=>openEdit(item)}><Edit3 size={15}/></button><button className="btn-small-danger" type="button" onClick={()=>setDeleting(item)}><Trash2 size={13}/> Delete</button></div></td></tr>)}
      {!loading&&!items.length&&<tr><td colSpan={7}><div className="table-empty">No classes have been created yet.</div></td></tr>}
    </tbody></table></div></section>

    {editing&&<div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setEditing(null);}}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="edit-class-title"><div className="modal-head"><div><p className="eyebrow">CLASS SETTINGS</p><h2 id="edit-class-title">Edit {editing.name}</h2><p>The learning level cannot be changed after student records have been attached.</p></div><button className="icon-button" type="button" onClick={()=>setEditing(null)}>×</button></div><form onSubmit={save}>
      <div className="modal-grid"><div className="field"><label>Class name *</label><input required value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))}/></div><div className="field"><label>Stream / section</label><input value={form.stream} onChange={e=>setForm(v=>({...v,stream:e.target.value}))}/></div><div className="field"><label>Capacity</label><input type="number" min="1" value={form.capacity} onChange={e=>setForm(v=>({...v,capacity:e.target.value}))}/></div><div className="field"><label>Progression order *</label><input type="number" min="1" max="9999" required value={form.progressionOrder} onChange={e=>setForm(v=>({...v,progressionOrder:e.target.value}))}/><small>Next class is the next active class with a higher order; matching streams are preferred.</small></div><label className="check-field field-full"><input type="checkbox" checked={form.isActive} onChange={e=>setForm(v=>({...v,isActive:e.target.checked}))}/> Class is active and available for enrolment</label></div>
      {error&&<div className="notice error">{error}</div>}<div className="modal-actions"><button className="btn btn-ghost" type="button" onClick={()=>setEditing(null)} disabled={saving}>Cancel</button><button className="btn btn-primary" disabled={saving}>{saving?'Saving…':'Save changes'}</button></div>
    </form></section></div>}

    <DangerConfirmDialog open={Boolean(deleting)} title="Delete this class?" itemName={deleting?.name||''} description="The class can only be deleted when it has no enrolments, teacher assignments, subject assignments, report cards, assessments or examination scores. If it has records, deactivate it instead." busy={deleteBusy} onCancel={()=>setDeleting(null)} onConfirm={remove}/>
  </div>;
}
