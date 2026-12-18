'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CalendarDays, GraduationCap, MapPin, Phone, UserRound, Users } from 'lucide-react';
import { api } from '@/lib/api';

type StudentRecord = {
  id:string; admission_number:string; first_name:string; middle_name?:string|null; last_name:string;
  preferred_name?:string|null; date_of_birth?:string|null; gender?:string|null; admission_date:string;
  level_name:string; photo_url?:string|null; medical_notes?:string|null; status:string;
};
type Guardian = { id:string;full_name:string;relationship?:string|null;phone?:string|null;alternate_phone?:string|null;email?:string|null;address?:string|null;is_primary:boolean;receives_notifications:boolean };
type Enrolment = { id:string;roll_number?:string|null;enrolment_status:string;promotion_decision?:string|null;promotion_reason?:string|null;class_name:string;level_name:string;academic_year:string };
type Detail = { student:StudentRecord;guardians:Guardian[];enrolments:Enrolment[] };
const dateLabel=(value?:string|null)=>value?new Date(`${value.slice(0,10)}T00:00:00`).toLocaleDateString('en-GB',{day:'2-digit',month:'long',year:'numeric'}):'Not recorded';

export default function StudentDetailPage(){
  const params=useParams<{studentId:string}>();const [data,setData]=useState<Detail|null>(null);const [error,setError]=useState('');
  useEffect(()=>{if(params.studentId)api<Detail>(`/students/${params.studentId}`).then(setData).catch(e=>setError(e.message));},[params.studentId]);
  if(error)return <div className="page-stack"><Link href="/students" className="back-link"><ArrowLeft size={16}/> Back to students</Link><div className="notice error">{error}</div></div>;
  if(!data)return <div className="app-loading"><span>Loading student record…</span></div>;
  const s=data.student;
  return <div className="page-stack">
    <Link href="/students" className="back-link"><ArrowLeft size={16}/> Back to students</Link>
    <section className="welcome-banner student-profile-banner"><div><p className="eyebrow light">STUDENT RECORD · {s.admission_number}</p><h1>{s.first_name} {s.middle_name?`${s.middle_name} `:''}{s.last_name}</h1><p>{s.level_name}{s.preferred_name?` · Known as ${s.preferred_name}`:''}</p><div className="welcome-meta"><span><CalendarDays size={15}/>Admitted {dateLabel(s.admission_date)}</span><span className={`status-pill ${s.status==='active'?'success':'muted-status'}`}>{s.status}</span></div></div><div className="welcome-art"><div className="art-circle"><UserRound size={70}/></div><span>GREEN LEAF LEARNER</span></div></section>
    <div className="two-panels">
      <section className="panel form-panel"><div className="form-section-heading"><span className="form-icon"><UserRound size={19}/></span><div><h3>Personal information</h3><p>Permanent student identity details.</p></div></div><div className="detail-grid"><div><small>Admission number</small><strong>{s.admission_number}</strong></div><div><small>Date of birth</small><strong>{dateLabel(s.date_of_birth)}</strong></div><div><small>Gender</small><strong>{s.gender?.replace('_',' ')||'Not recorded'}</strong></div><div><small>Learning level</small><strong>{s.level_name}</strong></div><div><small>Preferred name</small><strong>{s.preferred_name||'—'}</strong></div><div><small>Admission date</small><strong>{dateLabel(s.admission_date)}</strong></div></div>{s.medical_notes&&<div className="notice"><strong>Medical / care notes:</strong> {s.medical_notes}</div>}</section>
      <section className="panel form-panel"><div className="form-section-heading"><span className="form-icon gold"><Users size={19}/></span><div><h3>Parents and guardians</h3><p>Contacts recorded for this student.</p></div></div>{data.guardians.length?data.guardians.map(g=><div className="guardian-detail" key={g.id}><div className="guardian-detail-head"><strong>{g.full_name}</strong>{g.is_primary&&<span className="status-pill success">Primary contact</span>}</div><small>{g.relationship||'Relationship not specified'}</small>{g.phone&&<span><Phone size={14}/>{g.phone}</span>}{g.alternate_phone&&<span><Phone size={14}/>{g.alternate_phone} · alternate</span>}{g.email&&<span>{g.email}</span>}{g.address&&<span><MapPin size={14}/>{g.address}</span>}</div>):<div className="empty-state compact-empty"><strong>No guardian details recorded</strong><p>Add guardian contact details when editing the student record becomes available.</p></div>}</section>
    </div>
    <section className="panel table-panel"><div className="panel-head"><div><p className="eyebrow">ACADEMIC HISTORY</p><h3>Class enrolments</h3></div><span className="muted tiny">{data.enrolments.length} recorded year(s)</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Academic year</th><th>Learning level</th><th>Class</th><th>Roll number</th><th>Enrolment</th><th>Promotion decision</th></tr></thead><tbody>{data.enrolments.map(e=><tr key={e.id}><td><strong>{e.academic_year}</strong></td><td>{e.level_name}</td><td>{e.class_name}</td><td>{e.roll_number||'—'}</td><td><span className={`status-pill ${e.enrolment_status==='active'?'success':'muted-status'}`}>{e.enrolment_status}</span></td><td>{e.promotion_decision||'—'}{e.promotion_reason&&<small className="table-sub">{e.promotion_reason}</small>}</td></tr>)}{!data.enrolments.length&&<tr><td colSpan={6}><div className="table-empty">No class enrolments recorded yet.</div></td></tr>}</tbody></table></div></section>
  </div>;
}
