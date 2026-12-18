'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Plus, SlidersHorizontal, Users, ArrowUpRight } from 'lucide-react';
import { api, type Student } from '@/lib/api';

export default function StudentsPage(){
  const [students,setStudents]=useState<Student[]>([]);const [search,setSearch]=useState('');const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  async function load(){setLoading(true);setError('');try{const result=await api<{students:Student[]}>(`/students?search=${encodeURIComponent(search)}`);setStudents(result.students);}catch(e){setError(e instanceof Error?e.message:'Unable to load students.');}finally{setLoading(false);}}
  useEffect(()=>{const timer=setTimeout(()=>void load(),250);return()=>clearTimeout(timer);},[search]);
  return <div className="page-stack"><div className="page-title-row"><div><p className="eyebrow">STUDENT RECORDS</p><h1>Students</h1><p className="page-lede">Manage enrolment records and keep every learner's details in one place.</p></div><Link className="btn btn-primary" href="/students/new"><Plus size={17}/> Enrol student</Link></div>
    <section className="panel table-panel"><div className="table-toolbar"><div className="search-box"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name or admission number"/></div><span className="result-count"><Users size={15}/>{students.length} students</span></div>
      {error&&<div className="notice error">{error}</div>}
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Student</th><th>Admission no.</th><th>Level</th><th>Current class</th><th>Guardian</th><th>Status</th><th/></tr></thead><tbody>
        {loading?<tr><td colSpan={7}><div className="table-empty">Loading student records…</div></td></tr>:students.length===0?<tr><td colSpan={7}><div className="empty-state"><span className="empty-icon"><Users size={24}/></span><strong>No student records yet</strong><p>Once the administrator enrols students, their records will appear here.</p><Link className="btn btn-primary btn-small" href="/students/new"><Plus size={15}/> Enrol first student</Link></div></td></tr>:students.map(s=><tr key={s.id}><td><div className="student-cell"><span className="student-avatar">{s.first_name[0]}{s.last_name[0]}</span><span><strong>{s.first_name} {s.middle_name?`${s.middle_name} `:''}{s.last_name}</strong><small>{s.gender? s.gender.replace('_',' '):'Gender not recorded'}</small></span></div></td><td className="mono">{s.admission_number}</td><td>{s.level}</td><td>{s.class_name||'—'}</td><td>{s.primary_guardian||'—'}{s.guardian_phone&&<small className="table-sub">{s.guardian_phone}</small>}</td><td><span className={`status-pill ${s.status==='active'?'success':'muted-status'}`}>{s.status}</span></td><td><Link className="table-icon-button" title="View student details" href={`/students/${s.id}`}><ArrowUpRight size={16}/></Link></td></tr>)}
      </tbody></table></div>
    </section>
  </div>;
}
