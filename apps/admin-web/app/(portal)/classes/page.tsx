'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, BookOpen, Users, Layers3, CalendarDays, Save, ArrowRight, Settings2, ListChecks, GraduationCap } from 'lucide-react';
import { api } from '@/lib/api';

type Term={id:string;name:string;termNumber:number;status:string;isCurrent:boolean;startDate?:string|null;endDate?:string|null;vacationDate?:string|null;reopeningDate?:string|null};
type AcademicYear={id:string;name:string;is_current:boolean;status:string;start_date?:string|null;end_date?:string|null;terms:Term[]};
type ClassItem={id:string;name:string;stream?:string|null;level_name:string;progression_order:number;student_count:number};
type Setup={academicYears:AcademicYear[];levels:Array<{id:string;code:string;name:string}>;classes:ClassItem[]};

const shortDate=(v?:string|null)=>{if(!v)return 'Date not set';const d=v.slice(0,10).split('-');return d.length===3?new Date(Number(d[0]),Number(d[1])-1,Number(d[2])).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'Date not set';};

export default function ClassesPage(){
  const [setup,setSetup]=useState<Setup|null>(null);
  const [error,setError]=useState('');const [message,setMessage]=useState('');const [saving,setSaving]=useState(false);
  const [classForm,setClassForm]=useState({levelCode:'CRECHE',name:'',stream:'',capacity:''});
  const [yearForm,setYearForm]=useState({name:'',startDate:'',endDate:''});
  const [termForm,setTermForm]=useState({academicYearId:'',termNumber:'1',name:'First Term',startDate:'',endDate:'',vacationDate:'',reopeningDate:'',status:'setup'});

  async function load(){try{setSetup(await api<Setup>('/admin/academic-setup'));}catch(e){setError(e instanceof Error?e.message:'Could not load academic setup.');}}
  useEffect(()=>{void load();},[]);

  async function createClass(e:React.FormEvent){
    e.preventDefault();setSaving(true);setError('');setMessage('');
    try{
      await api('/classes',{method:'POST',body:JSON.stringify({levelCode:classForm.levelCode,name:classForm.name,stream:classForm.stream||undefined,capacity:classForm.capacity?Number(classForm.capacity):undefined})});
      setMessage('Class created successfully.');setClassForm(v=>({...v,name:'',stream:'',capacity:''}));await load();
    }catch(e){setError(e instanceof Error?e.message:'Unable to create class.');}finally{setSaving(false);}
  }
  async function createYear(e:React.FormEvent){
    e.preventDefault();setSaving(true);setError('');setMessage('');
    try{
      await api('/admin/academic-years',{method:'POST',body:JSON.stringify({name:yearForm.name,startDate:yearForm.startDate||undefined,endDate:yearForm.endDate||undefined})});
      setMessage('Academic year saved. The system identifies the current year from its date range.');setYearForm({name:'',startDate:'',endDate:''});await load();
    }catch(e){setError(e instanceof Error?e.message:'Unable to create academic year.');}finally{setSaving(false);}
  }
  async function createTerm(e:React.FormEvent){
    e.preventDefault();setSaving(true);setError('');setMessage('');
    try{
      await api(`/admin/academic-years/${termForm.academicYearId}/terms`,{method:'POST',body:JSON.stringify({termNumber:Number(termForm.termNumber),name:termForm.name,startDate:termForm.startDate||undefined,endDate:termForm.endDate||undefined,vacationDate:termForm.vacationDate||undefined,reopeningDate:termForm.reopeningDate||undefined,status:termForm.status})});
      setMessage('Academic term created. Its current status is determined from its date range and admin entry setting.');await load();
    }catch(e){setError(e instanceof Error?e.message:'Unable to create term.');}finally{setSaving(false);}
  }

  const currentYear=setup?.academicYears.find(y=>y.is_current);
  const currentTerm=currentYear?.terms.find(t=>t.isCurrent);

  return <div className="page-stack">
    <div className="page-title-row"><div><p className="eyebrow">ACADEMIC STRUCTURE</p><h1>Classes &amp; levels</h1><p className="page-lede">Manage the school's classes, academic years and term calendar.</p></div></div>
    {error&&<div className="notice error">{error}</div>}{message&&<div className="notice success">{message}</div>}

    <section className="panel current-period-panel">
      <div className="panel-head current-period-heading">
        <div><p className="eyebrow">ACADEMIC CALENDAR</p><h3>Current academic period</h3></div>
        <span className={`status-pill ${currentYear?'success':'muted-status'}`}>{currentYear?`Current year · ${currentYear.name}`:'Date range needed'}</span>
      </div>
      <div className="current-period-grid">
        <div className="current-period-item">
          <span className="current-period-icon"><CalendarDays size={17}/></span>
          <div className="current-period-content">
            <small>Current term</small>
            <strong>{currentTerm?.name||'No term currently matches today'}</strong>
            <span className="current-period-hint">{currentTerm?`${shortDate(currentTerm.startDate)} – ${shortDate(currentTerm.endDate)}`:'No term date range includes today.'}</span>
          </div>
        </div>
        <div className="current-period-item">
          <span className="current-period-icon status"><Save size={17}/></span>
          <div className="current-period-content">
            <small>Teacher entry status</small>
            <strong>{currentTerm?.status==='open'?'Open for entries':currentTerm?.status==='closed'?'Closed':currentTerm?.status==='closing'?'Closing':'Not open'}</strong>
            <span className={`current-entry-indicator ${currentTerm?.status==='open'?'is-open':'is-closed'}`}><i/>{currentTerm?.status==='open'?'Teachers can enter marks':'Teacher mark entry is unavailable'}</span>
          </div>
        </div>
        <div className="current-period-item">
          <span className="current-period-icon year"><CalendarDays size={17}/></span>
          <div className="current-period-content">
            <small>Academic year dates</small>
            <strong>{currentYear?`${shortDate(currentYear.start_date)} – ${shortDate(currentYear.end_date)}`:'Set start and end dates'}</strong>
            <span className="current-period-hint">{currentYear?.name||'No current academic year identified'}</span>
          </div>
        </div>
      </div>
      <div className="management-link-grid period-management-links">
        <Link href="/classes/manage" className="management-link-card"><span className="management-link-icon"><BookOpen size={20}/></span><span className="management-link-copy"><strong>Manage classes</strong><small>View, edit, deactivate or carefully delete configured classes.</small></span><ArrowRight size={17}/></Link>
        <Link href="/classes/years" className="management-link-card"><span className="management-link-icon gold"><CalendarDays size={20}/></span><span className="management-link-copy"><strong>Manage academic years</strong><small>Review and update date ranges and year records.</small></span><ArrowRight size={17}/></Link>
        <Link href="/classes/terms" className="management-link-card"><span className="management-link-icon sage"><ListChecks size={20}/></span><span className="management-link-copy"><strong>Manage academic terms</strong><small>Identify current terms and control teacher mark-entry access.</small></span><ArrowRight size={17}/></Link>
      </div>
    </section>

    <section className="panel"><div className="panel-head"><div><p className="eyebrow">SCHOOL STRUCTURE</p><h3>Learning levels</h3></div><span className="status-pill success">4 stages</span></div><div className="level-tiles">{!setup?Array.from({length:4},(_,i)=><div className="level-tile" key={i}><span className="skeleton-block skeleton-label"/><span className="skeleton-block skeleton-value"/></div>):setup.levels.map((level,index)=><div className="level-tile" key={level.id}><span className="level-num">0{index+1}</span><strong>{level.name}</strong><small>{level.code==='PRIMARY'?'Report-card template pending':level.code==='JHS'?'JHS report template':'Early-years report template'}</small></div>)}</div></section>

    <div className="two-panels">
      <section className="panel form-panel"><div className="form-section-heading"><span className="form-icon"><BookOpen size={19}/></span><div><h3>Create a class</h3></div></div><form onSubmit={createClass} className="stack-form">
        <div className="field"><label>Learning level *</label><select value={classForm.levelCode} onChange={e=>setClassForm(v=>({...v,levelCode:e.target.value}))}><option value="CRECHE">Creche</option><option value="NURSERY">Nursery</option><option value="PRIMARY">Primary</option><option value="JHS">JHS</option></select></div>
        <div className="field"><label>Class name *</label><input required value={classForm.name} onChange={e=>setClassForm(v=>({...v,name:e.target.value}))} placeholder="e.g. Nursery 1, JHS 2"/></div>
        <div className="form-grid"><div className="field"><label>Stream / section</label><input value={classForm.stream} onChange={e=>setClassForm(v=>({...v,stream:e.target.value}))} placeholder="Optional"/></div><div className="field"><label>Class capacity</label><input type="number" min="1" value={classForm.capacity} onChange={e=>setClassForm(v=>({...v,capacity:e.target.value}))} placeholder="Optional"/></div></div>
        <button className="btn btn-primary" disabled={saving}><Plus size={16}/> Create class</button>
      </form></section>

      <section className="panel form-panel"><div className="form-section-heading"><span className="form-icon gold"><CalendarDays size={19}/></span><div><h3>Create an academic year</h3></div></div><form onSubmit={createYear} className="stack-form">
        <div className="field"><label>Academic year name *</label><input required value={yearForm.name} onChange={e=>setYearForm(v=>({...v,name:e.target.value}))} placeholder="e.g. 2026/2027"/></div>
        <div className="form-grid"><div className="field"><label>Start date *</label><input required type="date" value={yearForm.startDate} onChange={e=>setYearForm(v=>({...v,startDate:e.target.value}))}/></div><div className="field"><label>End date *</label><input required type="date" value={yearForm.endDate} onChange={e=>setYearForm(v=>({...v,endDate:e.target.value}))}/></div></div>
        <div className="management-status-note"><CalendarDays size={16}/><span>The system automatically identifies the current academic year using these dates. You no longer need to manually mark a year as current.</span></div>
        <button className="btn btn-primary" disabled={saving}><Save size={16}/> Save academic year</button>
      </form></section>
    </div>

    <section className="panel form-panel"><div className="form-section-heading"><span className="form-icon sage"><Layers3 size={19}/></span><div><h3>Add an academic term</h3></div></div><form onSubmit={createTerm} className="form-grid">
      <div className="field"><label>Academic year *</label><select required value={termForm.academicYearId} onChange={e=>setTermForm(v=>({...v,academicYearId:e.target.value}))}><option value="">Select year</option>{(setup?.academicYears||[]).map(y=><option value={y.id} key={y.id}>{y.name}{y.is_current?' · Current':''}</option>)}</select></div>
      <div className="field"><label>Term number *</label><select value={termForm.termNumber} onChange={e=>setTermForm(v=>({...v,termNumber:e.target.value,name:['','First Term','Second Term','Third Term'][Number(e.target.value)]}))}><option value="1">Term 1</option><option value="2">Term 2</option><option value="3">Term 3</option></select></div>
      <div className="field"><label>Term name *</label><input required value={termForm.name} onChange={e=>setTermForm(v=>({...v,name:e.target.value}))}/></div>
      <div className="field"><label>Teacher entry status</label><select value={termForm.status} onChange={e=>setTermForm(v=>({...v,status:e.target.value}))}><option value="setup">Setup — teachers cannot enter marks</option><option value="open">Open — allow teacher entries (only if dates are current)</option></select></div>
      <div className="field"><label>Start date *</label><input required type="date" value={termForm.startDate} onChange={e=>setTermForm(v=>({...v,startDate:e.target.value}))}/></div>
      <div className="field"><label>End date *</label><input required type="date" value={termForm.endDate} onChange={e=>setTermForm(v=>({...v,endDate:e.target.value}))}/></div>
      <div className="field"><label>Vacation date</label><input type="date" value={termForm.vacationDate} onChange={e=>setTermForm(v=>({...v,vacationDate:e.target.value}))}/></div>
      <div className="field"><label>Reopening date</label><input type="date" value={termForm.reopeningDate} onChange={e=>setTermForm(v=>({...v,reopeningDate:e.target.value}))}/></div>
      <div className="field field-actions"><button className="btn btn-primary" disabled={saving||!termForm.academicYearId}><Plus size={16}/> Add term</button></div>
    </form></section>

    <section className="panel table-panel"><div className="panel-head"><div><p className="eyebrow">CLASS DIRECTORY</p><h3>Configured classes</h3></div><Link className="table-action-link" href="/classes/manage">View and manage all classes <ArrowRight size={14}/></Link></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Class</th><th>Learning level</th><th>Students enrolled</th><th>Progression order</th></tr></thead><tbody>{!setup?Array.from({length:3},(_,i)=><tr key={i}><td colSpan={4}><div className="skeleton-table-rows"><span/></div></td></tr>):setup.classes.map(c=><tr key={c.id}><td><strong>{c.name}</strong></td><td>{c.level_name}</td><td><span className="row-count"><Users size={15}/>{c.student_count}</span></td><td className="mono">{c.progression_order??'Auto'}</td></tr>)}{setup?.classes.length===0&&<tr><td colSpan={4}><div className="table-empty">No classes configured yet.</div></td></tr>}</tbody></table></div></section>

    <div className="info-strip"><GraduationCap size={18}/><p><strong>Automatic academic progression:</strong> At the start of the next academic year's First Term, the system processes active learners once. Parent-requested repeats are honoured; all other learners move to the next configured progression class.</p></div>
  </div>;
}
