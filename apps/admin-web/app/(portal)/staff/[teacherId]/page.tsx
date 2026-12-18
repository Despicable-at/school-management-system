'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Plus, Trash2, Save, GraduationCap, ShieldCheck, AlertTriangle, CheckCircle2, BookOpen } from 'lucide-react';
import { api } from '@/lib/api';

type Subject={id:string;name:string;code:string};
type Year={id:string;name:string;is_current:boolean};
type ClassItem={id:string;name:string;level_name:string};
type AssignmentApi={id:string;academic_year_id:string;academic_year:string;class_id:string;class_name:string;is_class_teacher:boolean;subjects:Subject[]};
type Teacher={id:string;staff_number:string;employment_status:string;is_active:boolean;full_name:string;email:string;phone:string|null};
type AssignmentRow={key:string;academicYearId:string;classId:string;subjectIds:string[];isClassTeacher:boolean;subjectOptions:Subject[]};

export default function TeacherDetailPage(){
  const params=useParams<{teacherId:string}>();const [teacher,setTeacher]=useState<Teacher|null>(null);const [years,setYears]=useState<Year[]>([]);const [classes,setClasses]=useState<ClassItem[]>([]);const [assignments,setAssignments]=useState<AssignmentRow[]>([]);const [originalAssignmentYears,setOriginalAssignmentYears]=useState<string[]>([]);
  const [form,setForm]=useState({fullName:'',email:'',phone:'',employmentStatus:'active',temporaryPassword:''});
  const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState('');const [message,setMessage]=useState('');
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{
      const [detail,setup]=await Promise.all([api<{teacher:Teacher;assignments:AssignmentApi[]}>(`/admin/teachers/${params.teacherId}`),api<{academicYears:Year[];classes:Array<{id:string;name:string;level_name:string}>}>('/admin/academic-setup')]);
      setTeacher(detail.teacher);setYears(setup.academicYears);setClasses(setup.classes);
      setForm({fullName:detail.teacher.full_name,email:detail.teacher.email,phone:detail.teacher.phone||'',employmentStatus:detail.teacher.employment_status,temporaryPassword:''});
      const rows=await Promise.all(detail.assignments.map(async a=>{
        let subjectOptions:Subject[]=[];try{subjectOptions=(await api<{subjects:Subject[]}>(`/admin/classes/${a.class_id}/subjects`)).subjects;}catch{/* Keep the existing subject data visible if the class is archived. */}
        return {key:a.id,academicYearId:a.academic_year_id,classId:a.class_id,subjectIds:a.subjects.map(s=>s.id),isClassTeacher:a.is_class_teacher,subjectOptions};
      }));
      setAssignments(rows);setOriginalAssignmentYears([...new Set(detail.assignments.map(a=>a.academic_year_id))]);
    }catch(e){setError(e instanceof Error?e.message:'Unable to load teacher details.');}finally{setLoading(false);}
  },[params.teacherId]);
  useEffect(()=>{void load();},[load]);

  function addAssignment(){const current=years.find(y=>y.is_current);setAssignments(rows=>[...rows,{key:`new-${Date.now()}`,academicYearId:current?.id||'',classId:'',subjectIds:[],isClassTeacher:false,subjectOptions:[]}]);}
  async function updateClass(key:string,classId:string){
    const option=classId?(await api<{subjects:Subject[]}>(`/admin/classes/${classId}/subjects`).then(r=>r.subjects).catch(()=>[])):[];
    setAssignments(rows=>rows.map(r=>r.key===key?{...r,classId,subjectOptions:option,subjectIds:r.subjectIds.filter(id=>option.some(s=>s.id===id))}:r));
  }
  function toggleSubject(key:string,subjectId:string,checked:boolean){setAssignments(rows=>rows.map(r=>r.key===key?{...r,subjectIds:checked?[...r.subjectIds,subjectId]:r.subjectIds.filter(id=>id!==subjectId)}:r));}
  async function save(e:React.FormEvent){
    e.preventDefault();if(!teacher)return;setSaving(true);setError('');setMessage('');
    try{
      if(form.phone&&form.phone.length!==10)throw new Error('Phone number must contain exactly 10 digits.');
      const payload={fullName:form.fullName,email:form.email,phone:form.phone||null,employmentStatus:form.employmentStatus,temporaryPassword:form.temporaryPassword||undefined,
        assignmentYears:[...new Set([...originalAssignmentYears,...assignments.map(a=>a.academicYearId)].filter(Boolean))],
        assignments:assignments.filter(a=>a.academicYearId&&a.classId).map(a=>({academicYearId:a.academicYearId,classId:a.classId,subjectIds:a.subjectIds,isClassTeacher:a.isClassTeacher}))};
      await api(`/admin/teachers/${teacher.id}`,{method:'PATCH',body:JSON.stringify(payload)});
      setMessage('Teacher account and teaching responsibilities updated.');setForm(v=>({...v,temporaryPassword:''}));await load();
    }catch(e){setError(e instanceof Error?e.message:'Unable to save teacher changes.');}finally{setSaving(false);}
  }

  if(loading&&!teacher)return <div className="page-stack skeleton-detail">{Array.from({length:6},(_,i)=><span key={i}/>)}</div>;
  if(!teacher)return <div className="page-stack"><Link href="/staff/manage" className="back-link"><ArrowLeft size={15}/> Manage staff accounts</Link><div className="notice error">{error||'Teacher not found.'}</div></div>;
  const active=form.employmentStatus==='active';

  return <div className="page-stack"><div className="page-title-row"><div><Link href="/staff/manage" className="back-link"><ArrowLeft size={15}/> Manage staff accounts</Link><p className="eyebrow">TEACHER ACCOUNT</p><h1>{teacher.full_name}</h1><p className="page-lede">{teacher.staff_number} · Update contact details, access status and teaching assignments.</p></div><span className={`status-pill ${active&&teacher.is_active?'success':'inactive'}`}>{active&&teacher.is_active?'Active':'Inactive'}</span></div>
    {error&&<div className="notice error"><AlertTriangle size={16}/>{error}</div>}{message&&<div className="notice success"><CheckCircle2 size={16}/>{message}</div>}
    <form onSubmit={save} className="page-stack">
      <section className="panel form-panel"><div className="form-section-heading"><span className="form-icon"><GraduationCap size={19}/></span><div><h3>Teacher profile</h3></div></div><div className="form-grid"><div className="field"><label>Full name *</label><input required value={form.fullName} onChange={e=>setForm(v=>({...v,fullName:e.target.value}))}/></div><div className="field"><label>Email address *</label><input required type="email" value={form.email} onChange={e=>setForm(v=>({...v,email:e.target.value}))}/></div><div className="field"><label>Phone number</label><input inputMode="numeric" maxLength={10} minLength={10} pattern="[0-9]{10}" value={form.phone} onChange={e=>setForm(v=>({...v,phone:e.target.value.replace(/\D/g,'').slice(0,10)}))}/><small>Enter exactly 10 digits.</small></div><div className="field"><label>Staff number (system generated)</label><input readOnly className="readonly-field" value={teacher.staff_number}/></div><div className="field"><label>Account status *</label><select value={form.employmentStatus} onChange={e=>setForm(v=>({...v,employmentStatus:e.target.value}))}><option value="active">Active — can sign in</option><option value="inactive">Inactive — access disabled</option><option value="left">Left school — access disabled</option></select></div><div className="field"><label>Reset password (optional)</label><input type="password" minLength={12} value={form.temporaryPassword} onChange={e=>setForm(v=>({...v,temporaryPassword:e.target.value}))} placeholder="Leave blank to keep current password"/><small>Enter at least 12 characters to change the teacher's password.</small></div></div><div className="management-status-note"><ShieldCheck size={16}/><span>Deactivating a teacher disables login but preserves historic records and previously entered marks.</span></div></section>

      <section className="panel form-panel"><div className="panel-head"><div><p className="eyebrow">CLASS &amp; SUBJECT RESPONSIBILITIES</p><h3>Teaching assignments</h3></div><button className="btn btn-ghost btn-small" type="button" onClick={addAssignment}><Plus size={15}/> Add responsibility</button></div><div className="assignment-editor-list">{assignments.map(row=><div className="assignment-editor-row" key={row.key}><div className="field"><label>Academic year *</label><select required value={row.academicYearId} onChange={e=>setAssignments(rows=>rows.map(r=>r.key===row.key?{...r,academicYearId:e.target.value}:r))}><option value="">Select year</option>{years.map(y=><option key={y.id} value={y.id}>{y.name}{y.is_current?' · Current':''}</option>)}</select></div><div className="field"><label>Class *</label><select required value={row.classId} onChange={e=>void updateClass(row.key,e.target.value)}><option value="">Select class</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name} · {c.level_name}</option>)}</select></div><div className="field assignment-editor-subjects-wrap"><label>Subjects assigned</label><div className="assignment-editor-subjects">{row.subjectOptions.map(subject=><label className="assignment-subject-option" key={subject.id}><input type="checkbox" checked={row.subjectIds.includes(subject.id)} onChange={e=>toggleSubject(row.key,subject.id,e.target.checked)}/>{subject.name}</label>)}{row.classId&&!row.subjectOptions.length&&<small className="muted">No active subjects available for this class.</small>}{!row.classId&&<small className="muted">Choose a class to load its subjects.</small>}</div></div><div className="field assignment-editor-class-teacher"><label className="check-field"><input type="checkbox" checked={row.isClassTeacher} onChange={e=>setAssignments(rows=>rows.map(r=>r.key===row.key?{...r,isClassTeacher:e.target.checked}:r))}/> <span>Also make this teacher the class teacher</span></label></div><div className="assignment-row-actions"><button className="btn-small-danger" type="button" onClick={()=>setAssignments(rows=>rows.filter(r=>r.key!==row.key))}><Trash2 size={13}/> Remove</button></div></div>)}{!assignments.length&&<div className="empty-state compact-empty"><strong>No teaching assignments recorded</strong><p>Add a class responsibility below.</p><button type="button" className="btn btn-ghost btn-small" onClick={addAssignment}><Plus size={14}/> Add responsibility</button></div>}</div></section>
      <div className="form-actions"><button className="btn btn-primary" disabled={saving}>{saving?'Saving teacher…': 'Save teacher changes'}</button></div>
    </form>
  </div>;
}
