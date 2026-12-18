'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Printer, AlertTriangle, Save, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { api } from '@/lib/api';

type Subject={subjectId:string;subject:string;classScore:number|null;examScore:number|null;totalScore:number|null;position:number|null;grade:number|null;gradeDescriptor:string|null;remarks:string|null};
type Card={id:string;template_code:string;admission_number:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string;roll_number?:string|null;academic_year:string;term_name:string;vacation_date?:string|null;reopening_date?:string|null;class_position:number|null;aggregate:number|null;attendance_present:number|null;attendance_total:number|null;conduct?:string|null;attitude?:string|null;interest?:string|null;promoted_to_class_name?:string|null;class_teacher_remarks?:string|null;headteacher_remarks?:string|null;status:string;grading_review_required:boolean;grading_review_note?:string;approved_by_name?:string|null;subjects:Subject[]};
type SessionUser={id?:string;fullName?:string;role?:string};

const HEADTEACHER_REMARKS = [
  'Excellent performance.',
  'Hard work and dedication have yielded outstanding results.',
  'Demonstrated remarkable academic ability.',
  'Great commitment to studies.',
  'Very good performance.',
  'Commendable effort and steady improvement across core subjects.',
  'Positive attitude to learning.',
  'Capable of much more.',
  'Struggled with key topics this term.',
  'Focus and time management need work.',
  'Well-behaved and respectful.',
  'Obeys school rules and cooperates with classmates.',
  'Needs stronger self-discipline.',
  'Punctuality and attendance must improve next term.',
] as const;

const fmt=(v?:string|null)=>v?new Date(`${v.slice(0,10)}T00:00:00`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—';

export default function ReportCardDetailPage(){
  const params=useParams<{reportCardId:string}>();
  const [card,setCard]=useState<Card|null>(null);
  const [error,setError]=useState('');
  const [actionMessage,setActionMessage]=useState('');
  const [userRole,setUserRole]=useState('');
  const [selectedRemark,setSelectedRemark]=useState('');
  const [savingRemark,setSavingRemark]=useState(false);
  const [approving,setApproving]=useState(false);

  useEffect(()=>{
    let active=true;
    try {
      const session=window.sessionStorage.getItem('gls_user');
      if(session){const user=JSON.parse(session) as SessionUser;if(active)setUserRole(user.role??'');}
    } catch { /* The API continues to enforce the actual role. */ }
    if(params.reportCardId){
      api<{reportCard:Card}>(`/reports/cards/${params.reportCardId}`)
        .then(r=>{if(active){setCard(r.reportCard);setSelectedRemark(r.reportCard.headteacher_remarks??'');}})
        .catch(e=>{if(active)setError(e.message);});
    }
    return ()=>{active=false;};
  },[params.reportCardId]);

  async function saveRemark(){
    if(!card||!HEADTEACHER_REMARKS.includes(selectedRemark as typeof HEADTEACHER_REMARKS[number]))return;
    setSavingRemark(true);setError('');setActionMessage('');
    try{
      await api(`/reports/cards/${card.id}/headteacher-remark`,{method:'PATCH',body:JSON.stringify({remark:selectedRemark})});
      setCard(current=>current?{...current,headteacher_remarks:selectedRemark}:current);
      setActionMessage('Headteacher remark saved. You can now approve this report.');
    }catch(e){setError(e instanceof Error?e.message:'Unable to save the headteacher remark.');}
    finally{setSavingRemark(false);}
  }

  async function approveReport(){
    if(!card||!card.headteacher_remarks||selectedRemark!==card.headteacher_remarks)return;
    setApproving(true);setError('');setActionMessage('');
    try{
      await api(`/reports/cards/${card.id}/approve`,{method:'POST',body:'{}'});
      setCard(current=>current?{...current,status:'headteacher_approved'}:current);
      setActionMessage('Report card approved successfully.');
    }catch(e){setError(e instanceof Error?e.message:'Unable to approve this report card.');}
    finally{setApproving(false);}
  }

  if(error&&!card)return <div className="page-stack"><Link href="/reports" className="back-link"><ArrowLeft size={16}/> Back to report cards</Link><div className="notice error">{error}</div></div>;
  if(!card)return <div className="page-stack skeleton-detail" aria-label="Loading report card">{Array.from({length:7},(_,i)=><span key={i}/>)}</div>;

  const canHeadteacherReview=['super_admin','admin','headteacher'].includes(userRole);
  const isAwaitingHeadteacher=card.status==='teacher_submitted'&&canHeadteacherReview;
  const isRemarkSaved=Boolean(selectedRemark&&card.headteacher_remarks===selectedRemark);

  return <div className="page-stack single-report-screen">
    <div className="page-title-row screen-only"><div><Link href="/reports" className="back-link"><ArrowLeft size={16}/> Back to report cards</Link><p className="eyebrow">REPORT CARD REVIEW</p><h1>{card.first_name} {card.last_name}</h1><p className="page-lede">{card.class_name} · {card.term_name} · {card.academic_year}</p></div><button className="btn btn-primary" onClick={()=>window.print()}><Printer size={16}/> Print report</button></div>
    <div className="report-review-strip screen-only"><span className={`status-pill ${card.status==='headteacher_approved'?'success':card.status==='teacher_submitted'?'warning':'muted-status'}`}>{card.status.replaceAll('_',' ')}</span>{card.grading_review_required&&<span className="review-flag"><AlertTriangle size={14}/> Grading-rule review required</span>}{card.approved_by_name&&<span className="muted tiny">Approved by {card.approved_by_name}</span>}</div>

    {isAwaitingHeadteacher&&<section className="panel headteacher-approval-panel screen-only">
      <div className="panel-head"><div><p className="eyebrow">HEADTEACHER REVIEW</p><h3>Add the headteacher's remark</h3><p className="muted tiny">Select and save a remark before approval.</p></div><span className="status-pill warning">Awaiting approval</span></div>
      {card.grading_review_required&&<div className="notice error"><AlertTriangle size={16}/><span>{card.grading_review_note||'A grading-rule review must be resolved before this report can be approved.'}</span></div>}
      <div className="field headteacher-remark-field"><label htmlFor="headteacher-remark">Headteacher's remark *</label><select id="headteacher-remark" value={selectedRemark} onChange={e=>{setSelectedRemark(e.target.value);setActionMessage('');}}><option value="">Choose a remark</option>{HEADTEACHER_REMARKS.map(remark=><option key={remark} value={remark}>{remark}</option>)}</select></div>
      {actionMessage&&<div className="notice success"><CheckCircle2 size={16}/>{actionMessage}</div>}
      {error&&<div className="notice error"><AlertTriangle size={16}/>{error}</div>}
      <div className="form-actions headteacher-review-actions">
        <button className="btn btn-ghost" onClick={saveRemark} disabled={!selectedRemark||savingRemark||approving}><Save size={15}/>{savingRemark?'Saving…':'Save remark'}</button>
        <button className="btn btn-primary" onClick={approveReport} disabled={!isRemarkSaved||savingRemark||approving||card.grading_review_required}><ShieldCheck size={16}/>{approving?'Approving…':'Approve report card'}</button>
      </div>
      {!isRemarkSaved&&<p className="helper-text">{selectedRemark?'Save the selected remark to enable approval.':'A headteacher remark is required before approval.'}</p>}
    </section>}

    {card.status==='headteacher_approved'&&<div className="notice success screen-only"><CheckCircle2 size={16}/>This report card has been approved and is ready for printing.</div>}
    {error&&isAwaitingHeadteacher===false&&<div className="notice error screen-only"><AlertTriangle size={16}/>{error}</div>}
    {actionMessage&&isAwaitingHeadteacher===false&&<div className="notice success screen-only"><CheckCircle2 size={16}/>{actionMessage}</div>}

    <article className="single-report-card">
      <div className="single-report-header"><img src="/logo.svg" alt="Green Leaf School crest"/><div><h1>GREEN LEAF SCHOOL</h1><p>ATIMATIM - EDWENASE</p><h2>PUPIL'S TERMINAL REPORT SHEET</h2><em>FAITH AND DETERMINATION</em></div></div>
      <div className="single-report-meta"><div><p><b>NAME</b><span>{card.first_name} {card.middle_name||''} {card.last_name}</span></p><p><b>CLASS</b><span>{card.class_name}</span></p><p><b>ACADEMIC YEAR</b><span>{card.academic_year}</span></p><p><b>VACATION DATE</b><span>{fmt(card.vacation_date)}</span></p></div><div><p><b>TERM</b><span>{card.term_name}</span></p><p><b>POSITION</b><span>{card.class_position??'—'}</span></p><p><b>{card.template_code==='JHS'?'CLASS NO. / NUMBER ON ROLL':'NUMBER ON ROLL'}</b><span>{card.roll_number||'—'}</span></p><p><b>REOPENING DATE</b><span>{fmt(card.reopening_date)}</span></p></div></div>
      <table className="single-report-subjects"><thead><tr><th>SUBJECTS</th><th>CLASS<br/>SCORE<br/>50%</th><th>EXAM<br/>SCORE<br/>50%</th><th>TOTAL<br/>SCORE<br/>100%</th><th>POSITION IN<br/>SUBJECT</th><th>GRADE IN<br/>SUBJECT</th><th>REMARKS</th></tr></thead><tbody>{card.subjects.map(s=><tr key={s.subjectId}><td>{s.subject}</td><td>{s.classScore==null?'—':Number(s.classScore).toFixed(1)}</td><td>{s.examScore==null?'—':Number(s.examScore).toFixed(1)}</td><td>{s.totalScore==null?'—':Number(s.totalScore).toFixed(1)}</td><td>{s.position??'—'}</td><td>{s.grade??'—'}</td><td>{s.remarks||s.gradeDescriptor||''}</td></tr>)}<tr className="total-row"><td>TOTAL</td><td>{card.subjects.every(s=>s.classScore!=null)?card.subjects.reduce((n,s)=>n+Number(s.classScore),0).toFixed(1):'—'}</td><td>{card.subjects.every(s=>s.examScore!=null)?card.subjects.reduce((n,s)=>n+Number(s.examScore),0).toFixed(1):'—'}</td><td>{card.subjects.every(s=>s.totalScore!=null)?card.subjects.reduce((n,s)=>n+Number(s.totalScore),0).toFixed(1):'—'}</td><td/><td/><td/></tr></tbody></table>
      {card.template_code==='JHS'&&<p className="single-report-aggregate"><b>AGGREGATE:</b><span>{card.aggregate??'—'}</span></p>}
      <div className="single-report-bottom"><div className="single-report-attendance"><b>ATTENDANCE</b><span>{card.attendance_present??'—'}</span><b>OUT OF</b><span>{card.attendance_total??'—'}</span><b>PROMOTED TO</b><span>{card.promoted_to_class_name||''}</span></div><div className="single-report-pastoral"><b>CONDUCT</b><span>{card.conduct||''}</span><b>ATTITUDE</b><span>{card.attitude||''}</span><b>INTEREST</b><span>{card.interest||''}</span></div><div className="single-report-remarks"><b>CLASS TEACHER'S REMARKS</b><span>{card.class_teacher_remarks||''}</span></div><div className="single-report-remarks"><b>HEADTEACHER'S REMARKS</b><span>{card.headteacher_remarks||''}</span></div></div>
      <div className="single-report-grade"><h3>GRADING SYSTEM</h3>{card.template_code==='JHS'?<p>85–100 = 1 HIGHEST　70–84 = 2 HIGHER　65–69 = 3 HIGH　60–64 = 4 HIGH AVERAGE　55–59 = 5 AVERAGE　50–54 = 6 LOW AVERAGE　45–49 = 7 LOW　40–44 = 8 LOWER　0–39 = 9 LOWEST</p>:<p>80–100 = 1 HIGHEST　70–79 = 2 HIGHER　60–69 = 3 HIGH　50–59 = 4 HIGH AVERAGE　40–49 = 5 AVERAGE　40–49 = 6 LOW AVERAGE　35–39 = 7 LOW　30–34 = 8 LOWER　0–29 = 9 LOWEST</p>}</div><footer className="single-report-footer">FAITH AND DETERMINATION</footer>
    </article>
  </div>;
}
