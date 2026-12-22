import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, audit } from '../db.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
import { getTeacherId, teacherHasClass } from '../services/permissions.js';
import type { AuthRequest } from '../types.js';
import { syncAcademicCalendar } from '../services/academic-calendar.js';

export const schoolRouter = Router();
schoolRouter.use(authenticate);
schoolRouter.use(async (_req, _res, next) => {
  try { await syncAcademicCalendar(); next(); }
  catch (error) { next(error); }
});

const adminRoles = ['super_admin', 'admin', 'headteacher'] as const;
const scoreRoles = ['super_admin', 'admin', 'headteacher', 'teacher', 'exams_officer'] as const;
const ghPhoneSchema = z.string().regex(/^\d{10}$/, 'Phone number must contain exactly 10 digits.');

const headteacherRemarkOptions = [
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

// Express 5 route parameter typings allow string arrays. Our routes use one path
// segment per parameter, so normalize and validate it before passing it to helpers
// with a single-string contract or to audit logging.
function routeParam(value: string | string[] | undefined, name: string): string {
  const normalized = Array.isArray(value) ? value[0] : value;
  if (typeof normalized !== 'string' || normalized.length === 0) {
    throw new Error(`Missing route parameter: ${name}`);
  }
  return normalized;
}

schoolRouter.get('/admin/overview', allowRoles(...adminRoles), async (_req, res, next) => {
  try {
    const [students, teachers, classes, reports] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS count FROM students WHERE status='active'`),
      pool.query(`SELECT COUNT(*)::int AS count FROM teachers t JOIN school_users u ON u.id=t.user_id WHERE t.employment_status='active' AND u.is_active=TRUE`),
      pool.query(`SELECT COUNT(*)::int AS count FROM classes WHERE is_active=TRUE`),
      pool.query(`SELECT COUNT(*) FILTER (WHERE rc.status='headteacher_approved')::int AS approved,
                         COUNT(*) FILTER (WHERE rc.status='teacher_submitted')::int AS submitted,
                         COUNT(*) FILTER (WHERE rc.status='draft')::int AS drafts
                    FROM report_cards rc
                    JOIN academic_terms at ON at.id=rc.term_id
                   WHERE at.status <> 'setup'`),
    ]);
    const currentYear = await pool.query(`SELECT id,name FROM academic_years WHERE is_current=TRUE LIMIT 1`);
    res.json({
      students: students.rows[0].count,
      teachers: teachers.rows[0].count,
      classes: classes.rows[0].count,
      reports: reports.rows[0],
      currentAcademicYear: currentYear.rows[0] ?? null,
    });
  } catch (error) { next(error); }
});

schoolRouter.get('/admin/academic-setup', allowRoles(...adminRoles), async (_req, res, next) => {
  try {
    const [years, levels, classes] = await Promise.all([
      pool.query(`SELECT ay.*, COALESCE(json_agg(json_build_object(
                       'id',t.id,'name',t.name,'termNumber',t.term_number,'status',t.status,'isCurrent',t.is_current,
                       'startDate',t.start_date,'endDate',t.end_date,'vacationDate',t.vacation_date,'reopeningDate',t.reopening_date
                     ) ORDER BY t.term_number) FILTER (WHERE t.id IS NOT NULL),'[]') AS terms
                   FROM academic_years ay LEFT JOIN academic_terms t ON t.academic_year_id=ay.id
                  GROUP BY ay.id ORDER BY ay.start_date DESC NULLS LAST,ay.created_at DESC`),
      pool.query('SELECT id,code,name,sort_order FROM school_levels ORDER BY sort_order'),
      pool.query(`SELECT c.id,c.name,c.stream,c.level_id,c.progression_order,c.is_active,sl.code AS level_code,sl.name AS level_name,COUNT(DISTINCT s.id)::int AS student_count
                    FROM classes c JOIN school_levels sl ON sl.id=c.level_id
                    LEFT JOIN student_class_enrolments e ON e.class_id=c.id AND e.enrolment_status='active'
                      AND e.academic_year_id=(SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1)
                    LEFT JOIN students s ON s.id=e.student_id AND s.status='active'
                   WHERE c.is_active=TRUE GROUP BY c.id,sl.id ORDER BY sl.sort_order,c.name`),
    ]);
    res.json({ academicYears: years.rows, levels: levels.rows, classes: classes.rows });
  } catch (error) { next(error); }
});

schoolRouter.post('/admin/academic-years', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({
    name: z.string().min(4).max(30),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }).refine(v => v.startDate <= v.endDate, { message: 'Academic year end date must be on or after its start date.' });
  try {
    const input = schema.parse(req.body);
    const overlap = await pool.query(
      `SELECT name FROM academic_years WHERE start_date IS NOT NULL AND end_date IS NOT NULL
        AND start_date <= $2::date AND end_date >= $1::date LIMIT 1`,
      [input.startDate,input.endDate],
    );
    if (overlap.rowCount) return res.status(409).json({error:`The selected dates overlap academic year ${overlap.rows[0].name}. Academic years must have separate date ranges.`});
    const result = await pool.query(
      `INSERT INTO academic_years(name,start_date,end_date,is_current,status)
       VALUES($1,$2,$3,$4,$5) RETURNING *`,
      [input.name, input.startDate, input.endDate, false, 'setup'],
    );
    await syncAcademicCalendar(true);
    await audit(req.user!.id, 'academic_year.created', 'academic_year', result.rows[0].id, { name: input.name }, req.ip);
    res.status(201).json({ academicYear: result.rows[0] });
  } catch (error) { next(error); }
});

schoolRouter.patch('/admin/academic-years/:yearId', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({
    name: z.string().min(4).max(30),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }).refine(v => v.startDate <= v.endDate, { message: 'Academic year end date must be on or after its start date.' });
  try {
    const input = schema.parse(req.body);
    const id = routeParam(req.params.yearId, 'yearId');
    const overlap = await pool.query(
      `SELECT name FROM academic_years WHERE id<>$1 AND start_date IS NOT NULL AND end_date IS NOT NULL
        AND start_date <= $3::date AND end_date >= $2::date LIMIT 1`,
      [id,input.startDate,input.endDate],
    );
    if (overlap.rowCount) return res.status(409).json({error:`The selected dates overlap academic year ${overlap.rows[0].name}. Academic years must have separate date ranges.`});
    const result = await pool.query(
      `UPDATE academic_years SET name=$2,start_date=$3,end_date=$4
        WHERE id=$1 RETURNING *`,
      [id, input.name, input.startDate, input.endDate],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Academic year not found.' });
    await syncAcademicCalendar(true);
    await audit(req.user!.id, 'academic_year.updated', 'academic_year', id, { name: input.name }, req.ip);
    res.json({ academicYear: result.rows[0] });
  } catch (error) { next(error); }
});

schoolRouter.delete('/admin/academic-years/:yearId', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ confirmName: z.string().min(1) });
  try {
    const { confirmName } = schema.parse(req.body);
    const id = routeParam(req.params.yearId, 'yearId');
    const year = await pool.query('SELECT id,name FROM academic_years WHERE id=$1', [id]);
    if (!year.rowCount) return res.status(404).json({ error: 'Academic year not found.' });
    if (confirmName !== year.rows[0].name) return res.status(400).json({ error: 'The confirmation name does not match.' });
    const dependencies = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM student_class_enrolments WHERE academic_year_id=$1) AS enrolments,
         (SELECT COUNT(*)::int FROM teacher_class_assignments WHERE academic_year_id=$1) AS teacher_assignments,
         (SELECT COUNT(*)::int FROM class_subject_assignments WHERE academic_year_id=$1) AS subject_assignments,
         (SELECT COUNT(*)::int FROM academic_terms t JOIN report_cards rc ON rc.term_id=t.id WHERE t.academic_year_id=$1) AS reports,
         (SELECT COUNT(*)::int FROM student_promotion_runs WHERE previous_academic_year_id=$1 OR next_academic_year_id=$1) AS promotion_runs,
         (SELECT COUNT(*)::int FROM promotion_batches WHERE from_academic_year_id=$1 OR to_academic_year_id=$1) AS promotion_batches,
         (SELECT COUNT(*)::int FROM assessments a JOIN academic_terms t ON t.id=a.term_id WHERE t.academic_year_id=$1) AS assessments,
         (SELECT COUNT(*)::int FROM exam_scores x JOIN academic_terms t ON t.id=x.term_id WHERE t.academic_year_id=$1) AS exam_scores,
         (SELECT COUNT(*)::int FROM student_attendance sa JOIN academic_terms t ON t.id=sa.term_id WHERE t.academic_year_id=$1) AS attendance_records,
         (SELECT COUNT(*)::int FROM examination_papers ep JOIN academic_terms t ON t.id=ep.term_id WHERE t.academic_year_id=$1) AS examination_papers`,
      [id],
    );
    const dep = dependencies.rows[0];
    const used = Number(dep.enrolments)+Number(dep.teacher_assignments)+Number(dep.subject_assignments)+Number(dep.reports)+Number(dep.promotion_runs)+Number(dep.promotion_batches)+Number(dep.assessments)+Number(dep.exam_scores)+Number(dep.attendance_records)+Number(dep.examination_papers);
    if (used > 0) return res.status(409).json({ error: `This academic year has linked records (enrolments: ${dep.enrolments}, teacher assignments: ${dep.teacher_assignments}, subject assignments: ${dep.subject_assignments}, reports: ${dep.reports}, promotion runs: ${dep.promotion_runs}, promotion batches: ${dep.promotion_batches}, assessments: ${dep.assessments}, examination scores: ${dep.exam_scores}, attendance: ${dep.attendance_records}, examination papers: ${dep.examination_papers}). Academic years with linked records must be retained for school history.` });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM academic_terms WHERE academic_year_id=$1', [id]);
      await client.query('DELETE FROM academic_years WHERE id=$1', [id]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
    await audit(req.user!.id, 'academic_year.deleted', 'academic_year', id, { name: year.rows[0].name }, req.ip);
    res.json({ deleted: true });
  } catch (error) { next(error); }
});

schoolRouter.post('/admin/academic-years/:yearId/terms', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ termNumber: z.number().int().min(1).max(3), name: z.string().min(2).max(30), startDate: z.string().date(), endDate: z.string().date(), vacationDate: z.string().date().optional(), reopeningDate: z.string().date().optional(), status: z.enum(['setup','open']).default('setup') }).refine(v => v.startDate <= v.endDate, { message: 'Term end date must be on or after its start date.' });
  try {
    const input = schema.parse(req.body);
    const yearId=routeParam(req.params.yearId,'yearId');
    // Compare DATE values inside PostgreSQL. node-postgres parses DATE columns
    // into JavaScript Date objects by default; String(date).slice(0, 10) is not
    // an ISO date (e.g. 'Tue Sep 08') and causes incorrect lexical comparisons.
    const yearBounds = await pool.query(
      `SELECT
         (start_date IS NOT NULL AND $2::date < start_date) AS starts_before_year,
         (end_date IS NOT NULL AND $3::date > end_date) AS ends_after_year
       FROM academic_years WHERE id=$1`,
      [yearId, input.startDate, input.endDate],
    );
    if (!yearBounds.rowCount) return res.status(404).json({ error: 'Academic year not found.' });
    if (yearBounds.rows[0].starts_before_year) {
      return res.status(400).json({ error: 'The term must start on or after the academic year start date.' });
    }
    if (yearBounds.rows[0].ends_after_year) {
      return res.status(400).json({ error: 'The term must end on or before the academic year end date.' });
    }
    const duplicate=await pool.query('SELECT 1 FROM academic_terms WHERE academic_year_id=$1 AND term_number=$2 LIMIT 1',[yearId,input.termNumber]);
    if(duplicate.rowCount)return res.status(409).json({error:'This academic year already has a term with that term number. Edit the existing term instead.'});
    const overlap=await pool.query(`SELECT name FROM academic_terms WHERE academic_year_id=$1 AND start_date <= $3::date AND end_date >= $2::date LIMIT 1`,[yearId,input.startDate,input.endDate]);
    if(overlap.rowCount)return res.status(409).json({error:`These dates overlap ${overlap.rows[0].name}. Academic terms in one year must not overlap.`});
    if(input.status==='open'){
      await syncAcademicCalendar(true);
      if(!input.startDate||!input.endDate)return res.status(400).json({error:'Set the term start and end dates before opening it.'});
      const dateWindow=await pool.query('SELECT CURRENT_DATE BETWEEN $1::date AND $2::date AS current',[input.startDate,input.endDate]);
      if(!dateWindow.rows[0].current)return res.status(409).json({error:'The term can only be opened during its configured date range.'});
      const year=await pool.query('SELECT is_current FROM academic_years WHERE id=$1',[yearId]);
      if(!year.rowCount)return res.status(404).json({error:'Academic year not found.'});
      if(!year.rows[0].is_current)return res.status(409).json({error:'Only a term in the date-current academic year can be opened.'});
      await pool.query(`UPDATE academic_terms SET status='closing' WHERE academic_year_id=$1 AND status='open'`,[yearId]);
    }
    const result = await pool.query(
      `INSERT INTO academic_terms(academic_year_id,term_number,name,start_date,end_date,vacation_date,reopening_date,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [yearId, input.termNumber, input.name, input.startDate, input.endDate, input.vacationDate ?? null, input.reopeningDate ?? null, input.status],
    );
    await syncAcademicCalendar(true);
    await audit(req.user!.id, 'academic_term.created', 'academic_term', result.rows[0].id, { name: input.name }, req.ip);
    res.status(201).json({ term: result.rows[0] });
  } catch (error) { next(error); }
});


schoolRouter.get('/teacher/current-term', allowRoles('teacher','super_admin','admin','headteacher','exams_officer'), async (_req,res,next)=>{
  try{
    const result=await pool.query(
      `SELECT t.id,t.name,t.term_number,t.academic_year_id,ay.name AS academic_year
         FROM academic_terms t JOIN academic_years ay ON ay.id=t.academic_year_id
        WHERE ay.is_current=TRUE AND t.is_current=TRUE AND t.status='open' ORDER BY t.term_number LIMIT 1`,
    );
    res.json({term:result.rows[0]??null});
  }catch(error){next(error);}
});

schoolRouter.get('/admin/classes/:classId/subjects', allowRoles(...adminRoles), async (req,res,next)=>{
  try{
    const result=await pool.query(
      `SELECT s.id,s.code,s.name,s.sort_order FROM classes c JOIN subjects s ON s.level_id=c.level_id
        WHERE c.id=$1 AND s.is_active=TRUE ORDER BY s.sort_order,s.name`,[routeParam(req.params.classId, 'classId')],
    );
    res.json({subjects:result.rows});
  }catch(error){next(error);}
});

schoolRouter.patch('/admin/terms/:termId/status', allowRoles(...adminRoles), async (req:AuthRequest,res,next)=>{
  const schema=z.object({status:z.enum(['setup','open','closing','closed'])});
  try{
    const input=schema.parse(req.body);
    if(input.status==='open'){
      await syncAcademicCalendar(true);
      const term=await pool.query('SELECT academic_year_id,is_current,start_date,end_date FROM academic_terms WHERE id=$1',[routeParam(req.params.termId, 'termId')]);
      if(!term.rowCount)return res.status(404).json({error:'Academic term not found.'});
      const active=await pool.query('SELECT is_current FROM academic_years WHERE id=$1',[term.rows[0].academic_year_id]);
      if(!active.rows[0]?.is_current || !term.rows[0].is_current)return res.status(409).json({error:'Only the date-current term can be opened for teacher entries.'});
      await pool.query(`UPDATE academic_terms SET status='closing' WHERE academic_year_id=$1 AND status='open'`,[term.rows[0].academic_year_id]);
    }
    const result=await pool.query('UPDATE academic_terms SET status=$2 WHERE id=$1 RETURNING id,name,status',[routeParam(req.params.termId, 'termId'),input.status]);
    if(!result.rowCount)return res.status(404).json({error:'Academic term not found.'});
    await audit(req.user!.id,'academic_term.status_changed','academic_term',routeParam(req.params.termId, 'termId'),{status:input.status},req.ip);
    res.json({term:result.rows[0]});
  }catch(error){next(error);}
});


schoolRouter.patch('/admin/terms/:termId', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({
    name: z.string().min(2).max(30),
    termNumber: z.number().int().min(1).max(3),
    startDate: z.string().date(),
    endDate: z.string().date(),
    vacationDate: z.string().date().nullable(),
    reopeningDate: z.string().date().nullable(),
    status: z.enum(['setup','open','closing','closed']),
  }).refine(v => v.startDate <= v.endDate, { message: 'Term end date must be on or after its start date.' });
  try {
    const input = schema.parse(req.body);
    const id = routeParam(req.params.termId, 'termId');
    const old = await pool.query(
      `SELECT t.academic_year_id,
              (ay.start_date IS NOT NULL AND $2::date < ay.start_date) AS starts_before_year,
              (ay.end_date IS NOT NULL AND $3::date > ay.end_date) AS ends_after_year
         FROM academic_terms t
         JOIN academic_years ay ON ay.id=t.academic_year_id
        WHERE t.id=$1`,
      [id, input.startDate, input.endDate],
    );
    if (!old.rowCount) return res.status(404).json({ error: 'Academic term not found.' });
    if (old.rows[0].starts_before_year) {
      return res.status(400).json({ error: 'The term must start on or after the academic year start date.' });
    }
    if (old.rows[0].ends_after_year) {
      return res.status(400).json({ error: 'The term must end on or before the academic year end date.' });
    }
    const duplicate=await pool.query('SELECT 1 FROM academic_terms WHERE academic_year_id=$1 AND term_number=$2 AND id<>$3 LIMIT 1',[old.rows[0].academic_year_id,input.termNumber,id]);
    if(duplicate.rowCount)return res.status(409).json({error:'This academic year already has another term with that term number.'});
    const overlap=await pool.query(`SELECT name FROM academic_terms WHERE academic_year_id=$1 AND id<>$4 AND start_date <= $3::date AND end_date >= $2::date LIMIT 1`,[old.rows[0].academic_year_id,input.startDate,input.endDate,id]);
    if(overlap.rowCount)return res.status(409).json({error:`These dates overlap ${overlap.rows[0].name}. Academic terms in one year must not overlap.`});
    if (input.status === 'open') {
      await syncAcademicCalendar(true);
      if (!input.startDate || !input.endDate) return res.status(400).json({ error: 'Set the term start and end dates before opening it.' });
      const year = await pool.query('SELECT is_current FROM academic_years WHERE id=$1', [old.rows[0].academic_year_id]);
      if (!year.rows[0]?.is_current) return res.status(409).json({ error: 'Only a term in the date-current academic year can be opened.' });
      if (input.startDate && input.endDate) {
        const dateWindow = await pool.query('SELECT CURRENT_DATE BETWEEN $1::date AND $2::date AS current', [input.startDate,input.endDate]);
        if (!dateWindow.rows[0].current) return res.status(409).json({ error: 'This term cannot be opened because today is outside its configured date range.' });
      }
      await pool.query(`UPDATE academic_terms SET status='closing' WHERE academic_year_id=$1 AND status='open' AND id<>$2`, [old.rows[0].academic_year_id,id]);
    }
    const result = await pool.query(
      `UPDATE academic_terms SET name=$2,term_number=$3,start_date=$4,end_date=$5,vacation_date=$6,reopening_date=$7,status=$8
        WHERE id=$1 RETURNING *`,
      [id,input.name,input.termNumber,input.startDate,input.endDate,input.vacationDate,input.reopeningDate,input.status],
    );
    await syncAcademicCalendar(true);
    await audit(req.user!.id, 'academic_term.updated', 'academic_term', id, { status: input.status }, req.ip);
    res.json({ term: result.rows[0] });
  } catch (error) { next(error); }
});

schoolRouter.delete('/admin/terms/:termId', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ confirmName: z.string().min(1) });
  try {
    const { confirmName } = schema.parse(req.body);
    const id = routeParam(req.params.termId, 'termId');
    const term = await pool.query('SELECT id,name,status FROM academic_terms WHERE id=$1', [id]);
    if (!term.rowCount) return res.status(404).json({ error: 'Academic term not found.' });
    if (confirmName !== term.rows[0].name) return res.status(400).json({ error: 'The confirmation name does not match.' });
    const dependencies = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM report_cards WHERE term_id=$1) AS reports,
         (SELECT COUNT(*)::int FROM assessments WHERE term_id=$1) AS assessments,
         (SELECT COUNT(*)::int FROM exam_scores WHERE term_id=$1) AS examinations,
         (SELECT COUNT(*)::int FROM promotion_batches WHERE source_term_id=$1) AS promotion_batches,
         (SELECT COUNT(*)::int FROM student_attendance WHERE term_id=$1) AS attendance_records,
         (SELECT COUNT(*)::int FROM examination_papers WHERE term_id=$1) AS examination_papers`,
      [id],
    );
    const dep = dependencies.rows[0];
    if (Number(dep.reports)+Number(dep.assessments)+Number(dep.examinations)+Number(dep.promotion_batches)+Number(dep.attendance_records)+Number(dep.examination_papers) > 0) {
      return res.status(409).json({ error: `This term contains linked academic records (reports: ${dep.reports}, assessments: ${dep.assessments}, examination scores: ${dep.examinations}, promotion batches: ${dep.promotion_batches}, attendance: ${dep.attendance_records}, examination papers: ${dep.examination_papers}). Close the term instead of deleting it.` });
    }
    await pool.query('DELETE FROM academic_terms WHERE id=$1', [id]);
    await audit(req.user!.id, 'academic_term.deleted', 'academic_term', id, { name: term.rows[0].name }, req.ip);
    res.json({ deleted: true });
  } catch (error) { next(error); }
});

schoolRouter.get('/admin/classes', allowRoles(...adminRoles), async (_req,res,next) => {
  try {
    const result = await pool.query(
      `SELECT c.id,c.name,c.stream,c.capacity,c.is_active,c.progression_order,c.level_id,
              sl.code AS level_code,sl.name AS level_name,
              COUNT(DISTINCT s.id) FILTER (WHERE s.status='active' AND e.enrolment_status='active')::int AS student_count,
              (SELECT next.name FROM classes next
                WHERE next.is_active=TRUE AND next.progression_order>c.progression_order
                ORDER BY CASE WHEN next.stream IS NOT DISTINCT FROM c.stream THEN 0 ELSE 1 END,next.progression_order,next.name LIMIT 1) AS next_class_name
         FROM classes c JOIN school_levels sl ON sl.id=c.level_id
         LEFT JOIN student_class_enrolments e ON e.class_id=c.id AND e.enrolment_status='active'
           AND e.academic_year_id=(SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1)
         LEFT JOIN students s ON s.id=e.student_id
        GROUP BY c.id,sl.id ORDER BY c.progression_order,c.name`,
    );
    res.json({classes:result.rows});
  } catch(error) { next(error); }
});

schoolRouter.patch('/admin/classes/:classId', allowRoles(...adminRoles), async (req:AuthRequest,res,next) => {
  const schema=z.object({name:z.string().min(1).max(60),stream:z.string().max(30).nullable(),capacity:z.number().int().positive().nullable(),progressionOrder:z.number().int().min(1).max(9999),isActive:z.boolean()});
  try {
    const input=schema.parse(req.body); const id=routeParam(req.params.classId,'classId');
    const result=await pool.query(
      `UPDATE classes SET name=$2,stream=$3,capacity=$4,progression_order=$5,is_active=$6 WHERE id=$1 RETURNING *`,
      [id,input.name,input.stream,input.capacity,input.progressionOrder,input.isActive],
    );
    if(!result.rowCount)return res.status(404).json({error:'Class not found.'});
    await audit(req.user!.id,'class.updated','class',id,{name:input.name,isActive:input.isActive},req.ip);
    res.json({class:result.rows[0]});
  } catch(error){next(error);}
});

schoolRouter.delete('/admin/classes/:classId', allowRoles(...adminRoles), async (req:AuthRequest,res,next)=>{
  const schema=z.object({confirmName:z.string().min(1)});
  try{
    const {confirmName}=schema.parse(req.body);const id=routeParam(req.params.classId,'classId');
    const klass=await pool.query('SELECT id,name FROM classes WHERE id=$1',[id]);
    if(!klass.rowCount)return res.status(404).json({error:'Class not found.'});
    if(confirmName!==klass.rows[0].name)return res.status(400).json({error:'The confirmation name does not match.'});
    const dependencies=await pool.query(
      `SELECT
        (SELECT COUNT(*)::int FROM student_class_enrolments WHERE class_id=$1) AS enrolments,
        (SELECT COUNT(*)::int FROM teacher_class_assignments WHERE class_id=$1) AS teacher_assignments,
        (SELECT COUNT(*)::int FROM class_subject_assignments WHERE class_id=$1) AS subject_assignments,
        (SELECT COUNT(*)::int FROM report_cards WHERE class_id=$1) AS reports,
        (SELECT COUNT(*)::int FROM assessments WHERE class_id=$1) AS assessments,
        (SELECT COUNT(*)::int FROM exam_scores WHERE class_id=$1) AS exam_scores,
        (SELECT COUNT(*)::int FROM promotion_batch_items WHERE destination_class_id=$1) AS promotion_destinations,
        (SELECT COUNT(*)::int FROM student_class_enrolments WHERE promoted_to_class_id=$1) AS enrolment_promotion_destinations,
        (SELECT COUNT(*)::int FROM report_cards WHERE promoted_to_class_id=$1) AS report_promotion_destinations,
        (SELECT COUNT(*)::int FROM student_attendance WHERE class_id=$1) AS attendance_records,
        (SELECT COUNT(*)::int FROM examination_papers WHERE class_id=$1) AS examination_papers`,[id]);
    const d=dependencies.rows[0];const linked=Object.values(d).reduce<number>((n,v)=>n+Number(v),0);
    if(linked>0)return res.status(409).json({error:`This class has linked records (enrolments: ${d.enrolments}, teacher assignments: ${d.teacher_assignments}, subject assignments: ${d.subject_assignments}, reports: ${d.reports}, assessments: ${d.assessments}, exam scores: ${d.exam_scores}, attendance: ${d.attendance_records}, examination papers: ${d.examination_papers}, promotion destinations: ${Number(d.promotion_destinations)+Number(d.enrolment_promotion_destinations)+Number(d.report_promotion_destinations)}). Deactivate it instead of deleting it.`});
    await pool.query('DELETE FROM classes WHERE id=$1',[id]);
    await audit(req.user!.id,'class.deleted','class',id,{name:klass.rows[0].name},req.ip);
    res.json({deleted:true});
  }catch(error){next(error);}
});

schoolRouter.get('/classes', async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT c.id,c.name,c.stream,c.capacity,sl.name AS level,sl.code AS level_code,
              COUNT(DISTINCT s.id)::int AS student_count
         FROM classes c JOIN school_levels sl ON sl.id=c.level_id
         LEFT JOIN student_class_enrolments e ON e.class_id=c.id AND e.enrolment_status='active'
          AND e.academic_year_id=(SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1)
         LEFT JOIN students s ON s.id=e.student_id AND s.status='active'
        WHERE c.is_active=TRUE GROUP BY c.id,sl.name,sl.code,sl.sort_order ORDER BY sl.sort_order,c.name`,
    );
    res.json({ classes: result.rows });
  } catch (error) { next(error); }
});

schoolRouter.post('/classes', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ levelCode: z.enum(['CRECHE','NURSERY','PRIMARY','JHS']), name: z.string().min(1).max(60), stream: z.string().max(30).optional(), capacity: z.number().int().positive().optional(), progressionOrder: z.number().int().min(1).max(9999).optional() });
  try {
    const input = schema.parse(req.body);
    const level = await pool.query('SELECT id,sort_order FROM school_levels WHERE code=$1',[input.levelCode]);
    if (!level.rowCount) return res.status(404).json({ error: 'Learning level not found.' });
    const numericSuffix = Number(input.name.match(/(\d+)/)?.[1] ?? 10);
    const progressionOrder = input.progressionOrder ?? (Number(level.rows[0].sort_order) * 100 + numericSuffix);
    const result = await pool.query(
      `INSERT INTO classes(level_id,name,stream,capacity,progression_order)
       VALUES($1,$2,$3,$4,$5) RETURNING *`,
      [level.rows[0].id,input.name,input.stream ?? null,input.capacity ?? null,progressionOrder],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Learning level not found.' });
    await audit(req.user!.id,'class.created','class',result.rows[0].id,{name:input.name,level:input.levelCode},req.ip);
    res.status(201).json({ class: result.rows[0] });
  } catch (error) { next(error); }
});


schoolRouter.get('/students/:studentId', allowRoles(...adminRoles,'exams_officer'), async (req, res, next) => {
  try {
    const [student, guardians, enrolments] = await Promise.all([
      pool.query(
        `SELECT s.*,sl.name AS level_name FROM students s JOIN school_levels sl ON sl.id=s.level_id WHERE s.id=$1`,
        [routeParam(req.params.studentId, 'studentId')],
      ),
      pool.query(
        `SELECT g.id,g.full_name,g.relationship,g.phone,g.alternate_phone,g.email,g.address,
                sg.is_primary,sg.receives_notifications
           FROM student_guardians sg JOIN guardians g ON g.id=sg.guardian_id
          WHERE sg.student_id=$1 ORDER BY sg.is_primary DESC,g.full_name`,
        [routeParam(req.params.studentId, 'studentId')],
      ),
      pool.query(
        `SELECT e.id,e.roll_number,e.enrolment_status,e.promotion_decision,e.promotion_reason,e.created_at,
                c.name AS class_name,sl.name AS level_name,ay.name AS academic_year
           FROM student_class_enrolments e JOIN classes c ON c.id=e.class_id
           JOIN school_levels sl ON sl.id=c.level_id JOIN academic_years ay ON ay.id=e.academic_year_id
          WHERE e.student_id=$1 ORDER BY ay.start_date DESC NULLS LAST,e.created_at DESC`,
        [routeParam(req.params.studentId, 'studentId')],
      ),
    ]);
    if (!student.rowCount) return res.status(404).json({error:'Student record not found.'});
    res.json({student:student.rows[0],guardians:guardians.rows,enrolments:enrolments.rows});
  } catch(error) { next(error); }
});

schoolRouter.get('/students', allowRoles(...adminRoles,'exams_officer'), async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const classId = String(req.query.classId ?? '').trim() || null;
    const status = String(req.query.status ?? '').trim() || null;
    const levelCode = String(req.query.levelCode ?? '').trim() || null;
    const result = await pool.query(
      `SELECT s.id,s.admission_number,s.first_name,s.middle_name,s.last_name,s.date_of_birth,s.gender,s.status,
              sl.code AS level_code,sl.name AS level,c.name AS class_name,e.class_id AS current_class_id,e.roll_number,
              e.promotion_decision,e.promotion_reason,
              g.id AS guardian_id,g.full_name AS primary_guardian,g.relationship AS guardian_relationship,
              g.phone AS guardian_phone,g.alternate_phone AS guardian_alternate_phone,g.email AS guardian_email,g.address AS guardian_address
         FROM students s JOIN school_levels sl ON sl.id=s.level_id
         LEFT JOIN student_class_enrolments e ON e.student_id=s.id
          AND e.academic_year_id=(SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1)
         LEFT JOIN classes c ON c.id=e.class_id
         LEFT JOIN student_guardians sg ON sg.student_id=s.id AND sg.is_primary=TRUE
         LEFT JOIN guardians g ON g.id=sg.guardian_id
        WHERE ($1='' OR s.admission_number ILIKE '%'||$1||'%' OR s.first_name ILIKE '%'||$1||'%' OR COALESCE(s.middle_name,'') ILIKE '%'||$1||'%' OR s.last_name ILIKE '%'||$1||'%')
          AND ($2::uuid IS NULL OR e.class_id=$2)
          AND ($3::text IS NULL OR s.status=$3)
          AND ($4::text IS NULL OR sl.code=$4)
        ORDER BY LOWER(s.last_name),LOWER(s.first_name),LOWER(COALESCE(s.middle_name,'')) LIMIT 300`,
      [search,classId,status,levelCode],
    );
    res.json({ students: result.rows });
  } catch (error) { next(error); }
});

schoolRouter.post('/students', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({
    firstName: z.string().min(1).max(80), middleName: z.string().max(80).optional(), lastName: z.string().min(1).max(80),
    dateOfBirth: z.string().date().optional(), gender: z.enum(['female','male','not_recorded']).optional(), admissionDate: z.string().date().optional(), levelCode: z.enum(['CRECHE','NURSERY','PRIMARY','JHS']),
    classId: z.string().uuid().optional(),
    guardian: z.object({ fullName: z.string().min(2).max(120), relationship: z.string().max(50).optional(), phone: ghPhoneSchema, alternatePhone: ghPhoneSchema.optional(), email: z.string().email().optional(), address: z.string().max(250).optional() }).optional(),
  });
  try {
    const input = schema.parse(req.body);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const level = await client.query('SELECT id FROM school_levels WHERE code=$1',[input.levelCode]);
      const student = await client.query(
        `INSERT INTO students(first_name,middle_name,last_name,date_of_birth,gender,admission_date,level_id)
         VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [input.firstName,input.middleName ?? null,input.lastName,input.dateOfBirth ?? null,input.gender ?? null,input.admissionDate ?? new Date().toISOString().slice(0,10),level.rows[0].id],
      );
      if (input.guardian) {
        const guardian = await client.query(
          `INSERT INTO guardians(full_name,relationship,phone,alternate_phone,email,address) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
          [input.guardian.fullName,input.guardian.relationship ?? null,input.guardian.phone,input.guardian.alternatePhone ?? null,input.guardian.email ?? null,input.guardian.address ?? null],
        );
        await client.query('INSERT INTO student_guardians(student_id,guardian_id,is_primary) VALUES($1,$2,TRUE)',[student.rows[0].id,guardian.rows[0].id]);
      }
      if (input.classId) {
        const year = await client.query('SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1');
        if (!year.rowCount) throw new Error('Create and mark the current academic year before enrolling students into a class.');
        const classLevel = await client.query('SELECT level_id FROM classes WHERE id=$1 AND is_active=TRUE',[input.classId]);
        if (!classLevel.rowCount) throw new Error('The selected class does not exist or is inactive.');
        if (classLevel.rows[0].level_id !== level.rows[0].id) throw new Error('The selected class does not belong to the student’s chosen learning level.');
        await client.query(
          `INSERT INTO student_class_enrolments(student_id,academic_year_id,class_id)
           VALUES($1,$2,$3)`,
          [student.rows[0].id,year.rows[0].id,input.classId],
        );
      }
      await client.query('COMMIT');
      await audit(req.user!.id,'student.created','student',student.rows[0].id,{admissionNumber:student.rows[0].admission_number},req.ip);
      res.status(201).json({ student: student.rows[0] });
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  } catch (error) { next(error); }
});


schoolRouter.patch('/students/:studentId', allowRoles(...adminRoles), async (req:AuthRequest,res,next)=>{
  const schema=z.object({
    firstName:z.string().min(1).max(80),middleName:z.string().max(80).nullable(),lastName:z.string().min(1).max(80),
    dateOfBirth:z.string().date().nullable(),gender:z.enum(['female','male','not_recorded']).nullable(),
    levelCode:z.enum(['CRECHE','NURSERY','PRIMARY','JHS']),status:z.enum(['active','withdrawn','graduated','transferred']),classId:z.string().uuid().nullable(),
    guardian:z.object({fullName:z.string().min(2).max(120),relationship:z.string().max(50).nullable(),phone:ghPhoneSchema,alternatePhone:ghPhoneSchema.nullable(),email:z.string().email().nullable(),address:z.string().max(250).nullable()}).nullable(),
    repeatNextYear:z.boolean().default(false),repeatReason:z.string().max(500).optional(),
  });
  const client=await pool.connect();
  try{
    const input=schema.parse(req.body);const id=routeParam(req.params.studentId,'studentId');
    if(input.repeatNextYear && input.status!=='active') return res.status(400).json({error:'Only an active learner can be included in next-year promotion or repetition.'});
    await client.query('BEGIN');
    const student=await client.query('SELECT id,admission_number FROM students WHERE id=$1',[id]);
    if(!student.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'Student record not found.'});}
    const level=await client.query('SELECT id FROM school_levels WHERE code=$1',[input.levelCode]);
    if(!level.rowCount)throw new Error('Selected learning level is not available.');
    await client.query(
      `UPDATE students SET first_name=$2,middle_name=$3,last_name=$4,date_of_birth=$5,gender=$6,level_id=$7,status=$8,updated_at=NOW() WHERE id=$1`,
      [id,input.firstName,input.middleName,input.lastName,input.dateOfBirth,input.gender,level.rows[0].id,input.status]);

    const guardianLink=await client.query(
      `SELECT g.id FROM student_guardians sg JOIN guardians g ON g.id=sg.guardian_id
        WHERE sg.student_id=$1 AND sg.is_primary=TRUE LIMIT 1`,[id]);
    if(input.guardian){
      if(guardianLink.rowCount){
        await client.query(
          `UPDATE guardians SET full_name=$2,relationship=$3,phone=$4,alternate_phone=$5,email=$6,address=$7 WHERE id=$1`,
          [guardianLink.rows[0].id,input.guardian.fullName,input.guardian.relationship,input.guardian.phone,input.guardian.alternatePhone,input.guardian.email,input.guardian.address]);
      }else{
        const guardian=await client.query(
          `INSERT INTO guardians(full_name,relationship,phone,alternate_phone,email,address) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
          [input.guardian.fullName,input.guardian.relationship,input.guardian.phone,input.guardian.alternatePhone,input.guardian.email,input.guardian.address]);
        await client.query(`INSERT INTO student_guardians(student_id,guardian_id,is_primary) VALUES($1,$2,TRUE)`,[id,guardian.rows[0].id]);
      }
    }else if(guardianLink.rowCount){
      await client.query('DELETE FROM student_guardians WHERE student_id=$1 AND guardian_id=$2',[id,guardianLink.rows[0].id]);
    }

    const currentYear=await client.query('SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1');
    if(input.repeatNextYear && !currentYear.rowCount) throw new Error('A current date-based academic year is required before recording a repeat request.');
    if(currentYear.rowCount){
      const currentEnrolment=await client.query(
        `SELECT id FROM student_class_enrolments WHERE student_id=$1 AND academic_year_id=$2 LIMIT 1`,[id,currentYear.rows[0].id]);
      if(input.classId){
        const classLevel=await client.query('SELECT level_id FROM classes WHERE id=$1 AND is_active=TRUE',[input.classId]);
        if(!classLevel.rowCount)throw new Error('The selected class does not exist or is inactive.');
        if(classLevel.rows[0].level_id!==level.rows[0].id)throw new Error('The selected class does not belong to the selected learning level.');
        const enrolmentStatus=input.status==='active'?'active':input.status==='withdrawn'?'withdrawn':input.status==='transferred'?'transferred':'completed';
        if(currentEnrolment.rowCount){
          await client.query(`UPDATE student_class_enrolments SET class_id=$2,enrolment_status=$3 WHERE id=$1`,[currentEnrolment.rows[0].id,input.classId,enrolmentStatus]);
        }else if(input.status==='active'){
          await client.query(`INSERT INTO student_class_enrolments(student_id,academic_year_id,class_id) VALUES($1,$2,$3)`,[id,currentYear.rows[0].id,input.classId]);
        }
      } else if(currentEnrolment.rowCount) {
        const enrolmentStatus=input.status==='active'?'active':input.status==='withdrawn'?'withdrawn':input.status==='transferred'?'transferred':'completed';
        await client.query(`UPDATE student_class_enrolments SET enrolment_status=$2 WHERE id=$1`,[currentEnrolment.rows[0].id,enrolmentStatus]);
      }
      if(currentEnrolment.rowCount){
        if(input.repeatNextYear){
          await client.query(
            `UPDATE student_class_enrolments SET promotion_decision='repeat',promotion_reason=$2 WHERE id=$1`,
            [currentEnrolment.rows[0].id,input.repeatReason?.trim()||'Parent requested the learner to repeat this grade.']);
        }else{
          await client.query(
            `UPDATE student_class_enrolments SET promotion_decision=NULL,promotion_reason=NULL WHERE id=$1 AND promotion_decision='repeat'`,
            [currentEnrolment.rows[0].id]);
        }
      }else if(input.repeatNextYear){
        throw new Error('This student has no enrolment in the current academic year. Add a class enrolment before recording a repeat request.');
      }
    }
    await client.query('COMMIT');
    await audit(req.user!.id,'student.updated','student',id,{admissionNumber:student.rows[0].admission_number,status:input.status,repeatNextYear:input.repeatNextYear},req.ip);
    res.json({updated:true,admissionNumber:student.rows[0].admission_number});
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);next(error);}finally{client.release();}
});

schoolRouter.get('/teacher/classes', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  try {
    const teacherId = await getTeacherId(req.user!.id);
    if (!teacherId) return res.json({ classes: [] });
    const result = await pool.query(
      `SELECT c.id,c.name,c.stream,sl.name AS level,sl.code AS level_code,tca.is_class_teacher,
              COUNT(DISTINCT s.id)::int AS student_count
         FROM teacher_class_assignments tca JOIN classes c ON c.id=tca.class_id
         JOIN school_levels sl ON sl.id=c.level_id
         LEFT JOIN student_class_enrolments e ON e.class_id=c.id AND e.academic_year_id=tca.academic_year_id AND e.enrolment_status='active'
         LEFT JOIN students s ON s.id=e.student_id AND s.status='active'
        WHERE c.is_active=TRUE AND tca.teacher_id=$1
          AND tca.academic_year_id=(SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1)
        GROUP BY c.id,sl.name,sl.code,sl.sort_order,tca.is_class_teacher ORDER BY sl.sort_order,c.name`,[teacherId],
    );
    res.json({ classes: result.rows });
  } catch (error) { next(error); }
});

schoolRouter.get('/teacher/classes/:classId/students', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  try {
    if (!(await teacherHasClass(req.user!,routeParam(req.params.classId, 'classId')))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const result = await pool.query(
      `SELECT s.id,s.admission_number,s.first_name,s.middle_name,s.last_name,e.roll_number
         FROM student_class_enrolments e JOIN students s ON s.id=e.student_id
        WHERE e.class_id=$1 AND e.enrolment_status='active' AND s.status='active'
          AND e.academic_year_id=(SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1)
        ORDER BY NULLIF(e.roll_number,'') NULLS LAST,s.last_name,s.first_name`,[routeParam(req.params.classId, 'classId')],
    );
    res.json({ students: result.rows });
  } catch (error) { next(error); }
});

schoolRouter.get('/teacher/classes/:classId/subjects', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  try {
    if (!(await teacherHasClass(req.user!,routeParam(req.params.classId, 'classId')))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const teacherId = await getTeacherId(req.user!.id);
    const result = await pool.query(
      `SELECT s.id,s.code,s.name,csa.teacher_id
         FROM class_subject_assignments csa JOIN subjects s ON s.id=csa.subject_id
        WHERE csa.class_id=$1 AND csa.academic_year_id=(SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1)
          AND ($2::uuid IS NULL OR csa.teacher_id=$2)
        ORDER BY s.sort_order,s.name`,[routeParam(req.params.classId, 'classId'),req.user!.role==='teacher' ? teacherId ?? null : null],
    );
    res.json({ subjects: result.rows });
  } catch (error) { next(error); }
});


schoolRouter.post('/assessments/with-scores', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({
    classId: z.string().uuid(), subjectId: z.string().uuid(), termId: z.string().uuid(),
    title: z.string().min(2).max(120), category: z.enum(['class_exercise','assignment','quiz','project','test','other']),
    maximumScore: z.number().positive().max(1000), weightPoints: z.number().positive().max(50),
    scores: z.array(z.object({ studentId: z.string().uuid(), score: z.number().min(0) })).min(1).max(150),
  });
  const client = await pool.connect();
  try {
    const input = schema.parse(req.body);
    if (!(await teacherHasClass(req.user!,input.classId))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const teacherId = await getTeacherId(req.user!.id);
    if (!teacherId && req.user!.role === 'teacher') return res.status(403).json({error:'Your teacher profile is not configured. Contact the administrator.'});
    const term = await client.query('SELECT academic_year_id,status,is_current FROM academic_terms WHERE id=$1',[input.termId]);
    if (!term.rowCount) return res.status(404).json({error:'Academic term not found.'});
    if (term.rows[0].status !== 'open' || !term.rows[0].is_current) return res.status(409).json({error:'The selected term is not the current open term for teacher mark entry.'});
    const yearId = term.rows[0].academic_year_id;
    const subjectAssignment = await client.query(
      `SELECT teacher_id FROM class_subject_assignments WHERE class_id=$1 AND subject_id=$2 AND academic_year_id=$3
         AND ($4::uuid IS NULL OR teacher_id=$4)`,
      [input.classId,input.subjectId,yearId,req.user!.role === 'teacher' ? teacherId ?? null : null],
    );
    if (!subjectAssignment.rowCount) return res.status(403).json({error:'This subject is not assigned to you for the selected class.'});
    const teacherForRecord = teacherId ?? subjectAssignment.rows[0].teacher_id;
    if (!teacherForRecord) return res.status(409).json({error:'Assign a teacher to this class and subject before creating assessments.'});
    const used = await client.query(
      `SELECT COALESCE(SUM(weight_points),0)::numeric AS used FROM assessments
        WHERE class_id=$1 AND subject_id=$2 AND term_id=$3 AND status <> 'locked'`,
      [input.classId,input.subjectId,input.termId],
    );
    if (Number(used.rows[0].used) + input.weightPoints > 50.001) return res.status(400).json({error:`This subject already has ${used.rows[0].used} of 50 class-score points allocated.`});
    if (input.scores.some((item) => item.score > input.maximumScore)) return res.status(400).json({error:`A score cannot exceed ${input.maximumScore}.`});
    const studentIds = input.scores.map((item) => item.studentId);
    if (new Set(studentIds).size !== studentIds.length) return res.status(400).json({error:'A learner appears more than once in this assessment.'});
    const enrolments = await client.query(
      `SELECT student_id FROM student_class_enrolments WHERE class_id=$1 AND academic_year_id=$2
         AND enrolment_status='active' AND student_id=ANY($3::uuid[])`,
      [input.classId,yearId,studentIds],
    );
    if (enrolments.rowCount !== studentIds.length) return res.status(400).json({error:'One or more selected learners are not actively enrolled in this class.'});
    await client.query('BEGIN');
    const assessment = await client.query(
      `INSERT INTO assessments(class_id,subject_id,academic_year_id,term_id,teacher_id,title,category,maximum_score,weight_points,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'open') RETURNING id`,
      [input.classId,input.subjectId,yearId,input.termId,teacherForRecord,input.title,input.category,input.maximumScore,input.weightPoints],
    );
    for (const item of input.scores) {
      await client.query(
        `INSERT INTO assessment_scores(assessment_id,student_id,score,entered_by) VALUES($1,$2,$3,$4)`,
        [assessment.rows[0].id,item.studentId,item.score,req.user!.id],
      );
    }
    await client.query('COMMIT');
    await audit(req.user!.id,'assessment.created_with_scores','assessment',assessment.rows[0].id,{classId:input.classId,subjectId:input.subjectId,scoreCount:input.scores.length},req.ip);
    res.status(201).json({assessmentId:assessment.rows[0].id,saved:input.scores.length});
  } catch(error) { await client.query('ROLLBACK').catch(()=>undefined); next(error); }
  finally { client.release(); }
});

schoolRouter.post('/assessments', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ classId: z.string().uuid(), subjectId: z.string().uuid(), termId: z.string().uuid(), title: z.string().min(2).max(120), category: z.enum(['class_exercise','assignment','quiz','project','test','other']), maximumScore: z.number().positive().max(1000), weightPoints: z.number().positive().max(50), assessmentDate: z.string().date().optional() });
  try {
    const input = schema.parse(req.body);
    if (!(await teacherHasClass(req.user!,input.classId))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const teacherId = await getTeacherId(req.user!.id);
    if (!teacherId && req.user!.role === 'teacher') return res.status(403).json({error:'Your teacher profile is not configured. Contact the administrator.'});
    const year = await pool.query('SELECT academic_year_id,status,is_current FROM academic_terms WHERE id=$1',[input.termId]);
    if (!year.rowCount) return res.status(404).json({error:'Academic term not found.'});
    if (year.rows[0].status !== 'open' || !year.rows[0].is_current) return res.status(409).json({error:'The selected term is not the current open term for teacher mark entry.'});
    const subjectAssignment = await pool.query(
      `SELECT 1 FROM class_subject_assignments WHERE class_id=$1 AND subject_id=$2 AND academic_year_id=$3
         AND ($4::uuid IS NULL OR teacher_id=$4)`,
      [input.classId,input.subjectId,year.rows[0].academic_year_id,teacherId ?? null],
    );
    if (!subjectAssignment.rowCount) return res.status(403).json({error:'This subject is not assigned to you for the selected class.'});
    const current = await pool.query(
      `SELECT COALESCE(SUM(weight_points),0)::numeric AS used FROM assessments WHERE class_id=$1 AND subject_id=$2 AND term_id=$3 AND status <> 'locked'`,
      [input.classId,input.subjectId,input.termId],
    );
    if (Number(current.rows[0].used) + input.weightPoints > 50.001) return res.status(400).json({error:`This subject already has ${current.rows[0].used} of 50 class-score points allocated. Reduce the weight or edit an existing assessment.`});
    const creatorTeacherId = teacherId ?? (await pool.query(
      `SELECT teacher_id FROM class_subject_assignments WHERE class_id=$1 AND subject_id=$2 AND academic_year_id=$3`,
      [input.classId,input.subjectId,year.rows[0].academic_year_id],
    )).rows[0]?.teacher_id;
    if (!creatorTeacherId) return res.status(409).json({error:'Assign a teacher to this class and subject before creating assessments.'});
    const result = await pool.query(
      `INSERT INTO assessments(class_id,subject_id,academic_year_id,term_id,teacher_id,title,category,maximum_score,weight_points,assessment_date,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open') RETURNING *`,
      [input.classId,input.subjectId,year.rows[0].academic_year_id,input.termId,creatorTeacherId,input.title,input.category,input.maximumScore,input.weightPoints,input.assessmentDate ?? null],
    );
    res.status(201).json({ assessment: result.rows[0] });
  } catch (error) { next(error); }
});

schoolRouter.post('/assessments/:assessmentId/scores', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ scores: z.array(z.object({ studentId: z.string().uuid(), score: z.number().min(0), teacherComment: z.string().max(500).optional() })).min(1).max(150) });
  const client = await pool.connect();
  try {
    const input = schema.parse(req.body);
    const assessment = await client.query('SELECT * FROM assessments WHERE id=$1',[routeParam(req.params.assessmentId, 'assessmentId')]);
    if (!assessment.rowCount) return res.status(404).json({error:'Assessment not found.'});
    const a = assessment.rows[0];
    if (!(await teacherHasClass(req.user!,a.class_id,a.academic_year_id))) return res.status(403).json({error:'You are not assigned to this class.'});
    if (req.user!.role === 'teacher') {
      if (a.teacher_id !== await getTeacherId(req.user!.id)) return res.status(403).json({error:'Only the assigned subject teacher can edit these marks.'});
      const termAccess = await client.query('SELECT status,is_current FROM academic_terms WHERE id=$1',[a.term_id]);
      if (!termAccess.rowCount || termAccess.rows[0].status !== 'open' || !termAccess.rows[0].is_current) {
        return res.status(409).json({error:'Teacher mark entry is closed for this academic term. Ask an administrator to reopen the current term if further changes are required.'});
      }
    }
    if (a.status === 'locked') return res.status(409).json({error:'This assessment has been locked.'});
    for (const item of input.scores) if (item.score > Number(a.maximum_score)) return res.status(400).json({error:`A score cannot exceed ${a.maximum_score}.`});
    const ids = input.scores.map(s=>s.studentId);
    const enrolled = await client.query(
      `SELECT student_id FROM student_class_enrolments WHERE class_id=$1 AND academic_year_id=$2 AND enrolment_status='active' AND student_id=ANY($3::uuid[])`,
      [a.class_id,a.academic_year_id,ids],
    );
    if (enrolled.rowCount !== new Set(ids).size) return res.status(400).json({error:'One or more selected students are not actively enrolled in this class.'});
    await client.query('BEGIN');
    for (const item of input.scores) {
      await client.query(
        `INSERT INTO assessment_scores(assessment_id,student_id,score,teacher_comment,entered_by)
         VALUES($1,$2,$3,$4,$5) ON CONFLICT(assessment_id,student_id)
         DO UPDATE SET score=EXCLUDED.score,teacher_comment=EXCLUDED.teacher_comment,entered_by=EXCLUDED.entered_by,updated_at=NOW()`,
        [a.id,item.studentId,item.score,item.teacherComment ?? null,req.user!.id],
      );
    }
    await client.query('COMMIT');
    await audit(req.user!.id,'assessment.scores_saved','assessment',a.id,{count:input.scores.length},req.ip);
    res.json({ saved: input.scores.length });
  } catch (error) {
    await client.query('ROLLBACK').catch(()=>undefined);
    next(error);
  } finally { client.release(); }
});



schoolRouter.get('/exam-scores', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  try {
    const classId = String(req.query.classId ?? '').trim();
    const subjectId = String(req.query.subjectId ?? '').trim();
    const termId = String(req.query.termId ?? '').trim();
    if (!classId || !subjectId || !termId) return res.status(400).json({error:'Choose a class, subject and term.'});
    const term = await pool.query('SELECT academic_year_id FROM academic_terms WHERE id=$1',[termId]);
    if (!term.rowCount) return res.status(404).json({error:'Academic term not found.'});
    if (!(await teacherHasClass(req.user!,classId,term.rows[0].academic_year_id))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const teacherId = await getTeacherId(req.user!.id);
    const assignment = await pool.query(
      `SELECT 1 FROM class_subject_assignments WHERE class_id=$1 AND subject_id=$2 AND academic_year_id=$3
        AND ($4::uuid IS NULL OR teacher_id=$4)`,
      [classId,subjectId,term.rows[0].academic_year_id,req.user!.role==='teacher' ? teacherId ?? null : null],
    );
    if (!assignment.rowCount) return res.status(403).json({error:'This subject is not assigned to your account for the selected class.'});
    const result = await pool.query(
      `SELECT student_id,score_out_of_50 FROM exam_scores WHERE class_id=$1 AND subject_id=$2 AND term_id=$3`,
      [classId,subjectId,termId],
    );
    res.json({scores:result.rows});
  } catch(error) { next(error); }
});

schoolRouter.post('/exam-scores/bulk', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({
    classId: z.string().uuid(), subjectId: z.string().uuid(), termId: z.string().uuid(),
    scores: z.array(z.object({ studentId: z.string().uuid(), score: z.number().min(0).max(50) })).min(1).max(150),
  });
  const client = await pool.connect();
  try {
    const input = schema.parse(req.body);
    const term = await client.query('SELECT academic_year_id,status,is_current FROM academic_terms WHERE id=$1',[input.termId]);
    if (!term.rowCount) return res.status(404).json({error:'Academic term not found.'});
    if (term.rows[0].status !== 'open' || !term.rows[0].is_current) return res.status(409).json({error:'The selected term is not the current open term for teacher mark entry.'});
    if (!(await teacherHasClass(req.user!,input.classId,term.rows[0].academic_year_id))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const teacherId = await getTeacherId(req.user!.id);
    const assigned = await client.query(
      `SELECT 1 FROM class_subject_assignments WHERE class_id=$1 AND subject_id=$2 AND academic_year_id=$3
         AND ($4::uuid IS NULL OR teacher_id=$4)`,
      [input.classId,input.subjectId,term.rows[0].academic_year_id,req.user!.role==='teacher' ? teacherId ?? null : null],
    );
    if (!assigned.rowCount) return res.status(403).json({error:'This subject is not assigned to your account for the selected class.'});
    const ids = input.scores.map(x=>x.studentId);
    if (new Set(ids).size !== ids.length) return res.status(400).json({error:'A student appears more than once in this mark submission.'});
    const enrolled = await client.query(
      `SELECT student_id FROM student_class_enrolments WHERE class_id=$1 AND academic_year_id=$2
         AND enrolment_status='active' AND student_id=ANY($3::uuid[])`,
      [input.classId,term.rows[0].academic_year_id,ids],
    );
    if (enrolled.rowCount !== ids.length) return res.status(400).json({error:'One or more selected students are not actively enrolled in this class.'});
    await client.query('BEGIN');
    for (const item of input.scores) {
      await client.query(
        `INSERT INTO exam_scores(student_id,class_id,subject_id,term_id,score_out_of_50,entered_by)
         VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(student_id,subject_id,term_id)
         DO UPDATE SET class_id=EXCLUDED.class_id,score_out_of_50=EXCLUDED.score_out_of_50,entered_by=EXCLUDED.entered_by,
                       approved_by=NULL,approved_at=NULL,updated_at=NOW()`,
        [item.studentId,input.classId,input.subjectId,input.termId,item.score,req.user!.id],
      );
    }
    await client.query('COMMIT');
    await audit(req.user!.id,'exam_scores.saved','exam_score',null,{classId:input.classId,subjectId:input.subjectId,termId:input.termId,count:ids.length},req.ip);
    res.json({saved:ids.length});
  } catch(error) { await client.query('ROLLBACK').catch(()=>undefined); next(error); }
  finally { client.release(); }
});


schoolRouter.get('/reports/cards/:reportCardId', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  try {
    const card = await pool.query(
      `SELECT rc.*,s.admission_number,s.first_name,s.middle_name,s.last_name,e.roll_number,c.name AS class_name,
              sl.name AS level_name,at.name AS term_name,ay.name AS academic_year,at.vacation_date,at.reopening_date,
              promoted.name AS promoted_to_class_name,u.full_name AS approved_by_name
         FROM report_cards rc JOIN students s ON s.id=rc.student_id
         JOIN student_class_enrolments e ON e.id=rc.enrolment_id JOIN classes c ON c.id=rc.class_id
         JOIN school_levels sl ON sl.id=c.level_id JOIN academic_terms at ON at.id=rc.term_id
         JOIN academic_years ay ON ay.id=at.academic_year_id LEFT JOIN classes promoted ON promoted.id=rc.promoted_to_class_id
         LEFT JOIN school_users u ON u.id=rc.approved_by WHERE rc.id=$1`,
      [routeParam(req.params.reportCardId, 'reportCardId')],
    );
    if (!card.rowCount) return res.status(404).json({error:'Report card not found.'});
    if (!(await teacherHasClass(req.user!,card.rows[0].class_id,card.rows[0].academic_year_id))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const subjects = await pool.query(
      `SELECT rcs.subject_id AS "subjectId",sub.name AS subject,rcs.class_score AS "classScore",
              rcs.exam_score AS "examScore",rcs.total_score AS "totalScore",rcs.position_in_subject AS position,
              rcs.grade,rcs.grade_descriptor AS "gradeDescriptor",rcs.remarks
         FROM report_card_subjects rcs JOIN subjects sub ON sub.id=rcs.subject_id
        WHERE rcs.report_card_id=$1 ORDER BY sub.sort_order`,[routeParam(req.params.reportCardId, 'reportCardId')],
    );
    res.json({reportCard:{...card.rows[0],subjects:subjects.rows}});
  } catch(error) { next(error); }
});

schoolRouter.get('/reports/cards', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  try {
    const termId = String(req.query.termId ?? '').trim() || null;
    const classId = String(req.query.classId ?? '').trim() || null;
    const status = String(req.query.status ?? '').trim() || null;
    const levelCode = String(req.query.levelCode ?? '').trim() || null;
    if (!termId) return res.status(400).json({error:'Choose an academic term.'});
    if (classId && !(await teacherHasClass(req.user!,classId))) return res.status(403).json({error:'This class is not assigned to your account.'});
    const result = await pool.query(
      `SELECT rc.id,rc.student_id,rc.class_id,rc.term_id,rc.template_code,rc.class_position,rc.aggregate,
              rc.attendance_present,rc.attendance_total,rc.conduct,rc.attitude,rc.interest,rc.promoted_to_class_id,
              rc.class_teacher_remarks,rc.headteacher_remarks,rc.status,rc.grading_review_required,rc.grading_review_note,
              s.admission_number,s.first_name,s.middle_name,s.last_name,e.roll_number,c.name AS class_name,sl.name AS level_name,
              at.name AS term_name,ay.name AS academic_year,at.vacation_date,at.reopening_date,
              promoted.name AS promoted_to_class_name,
              COALESCE((SELECT json_agg(json_build_object('subjectId',rcs.subject_id,'subject',sub.name,'classScore',rcs.class_score,'examScore',rcs.exam_score,'totalScore',rcs.total_score,'position',rcs.position_in_subject,'grade',rcs.grade,'gradeDescriptor',rcs.grade_descriptor,'remarks',rcs.remarks) ORDER BY sub.sort_order)
                          FROM report_card_subjects rcs JOIN subjects sub ON sub.id=rcs.subject_id WHERE rcs.report_card_id=rc.id),'[]') AS subjects
         FROM report_cards rc JOIN students s ON s.id=rc.student_id JOIN student_class_enrolments e ON e.id=rc.enrolment_id JOIN classes c ON c.id=rc.class_id
         JOIN school_levels sl ON sl.id=c.level_id JOIN academic_terms at ON at.id=rc.term_id
         JOIN academic_years ay ON ay.id=at.academic_year_id LEFT JOIN classes promoted ON promoted.id=rc.promoted_to_class_id
        WHERE rc.term_id=$1 AND ($2::uuid IS NULL OR rc.class_id=$2)
          AND ($3::boolean = FALSE OR EXISTS (
            SELECT 1 FROM teacher_class_assignments tca JOIN teachers t ON t.id=tca.teacher_id
             WHERE t.user_id=$4 AND tca.class_id=rc.class_id AND tca.academic_year_id=at.academic_year_id
          ))
        ORDER BY c.name,s.last_name,s.first_name`,[termId,classId,req.user!.role==='teacher',req.user!.id],
    );
    res.json({ reportCards: result.rows });
  } catch (error) { next(error); }
});

schoolRouter.post('/reports/generate', allowRoles(...adminRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ classId: z.string().uuid(), termId: z.string().uuid() });
  const client = await pool.connect();
  try {
    const input = schema.parse(req.body);
    const term = await client.query('SELECT * FROM academic_terms WHERE id=$1',[input.termId]);
    if (!term.rowCount) return res.status(404).json({error:'Academic term not found.'});
    const klass = await client.query('SELECT c.*,sl.code AS level_code FROM classes c JOIN school_levels sl ON sl.id=c.level_id WHERE c.id=$1',[input.classId]);
    if (!klass.rowCount) return res.status(404).json({error:'Class not found.'});
    if (klass.rows[0].level_code === 'PRIMARY') return res.status(409).json({error:'A Primary report-card template has not been supplied yet.'});
    if (klass.rows[0].level_code !== 'CRECHE' && klass.rows[0].level_code !== 'NURSERY' && klass.rows[0].level_code !== 'JHS') return res.status(400).json({error:'Unsupported report-card level.'});
    if (term.rows[0].academic_year_id !== (await client.query('SELECT id FROM academic_years WHERE is_current=TRUE LIMIT 1')).rows[0]?.id) {
      // Report generation can target a non-current historical year, but its class enrolments must match the term's year.
    }
    const students = await client.query(
      `SELECT e.id AS enrolment_id,e.student_id,s.first_name,s.last_name
         FROM student_class_enrolments e JOIN students s ON s.id=e.student_id
        WHERE e.class_id=$1 AND e.academic_year_id=$2 AND e.enrolment_status='active' AND s.status='active'
        ORDER BY s.last_name,s.first_name`,[input.classId,term.rows[0].academic_year_id],
    );
    const subjects = await client.query(
      `SELECT s.id,s.name,s.code,s.sort_order FROM class_subject_assignments csa JOIN subjects s ON s.id=csa.subject_id
        WHERE csa.class_id=$1 AND csa.academic_year_id=$2 ORDER BY s.sort_order,s.name`,
      [input.classId,term.rows[0].academic_year_id],
    );
    if (!subjects.rowCount) return res.status(409).json({error:'No subjects have been assigned to this class for the academic year.'});
    // Never regenerate a class batch after any report has been submitted or approved.
    // Regeneration recalculates subject scores and must not silently undo a teacher submission.
    const protectedReports = await client.query(
      `SELECT COUNT(*)::int AS count FROM report_cards
        WHERE class_id=$1 AND term_id=$2 AND status IN ('teacher_submitted','headteacher_approved')`,
      [input.classId,input.termId],
    );
    if (Number(protectedReports.rows[0].count) > 0) {
      return res.status(409).json({error:'This class already has report cards submitted for review or approved. Refresh the report-card list instead of regenerating. Submitted reports must be handled through the correction workflow before a new batch is generated.'});
    }
    const templateCode = klass.rows[0].level_code === 'JHS' ? 'JHS' : 'EARLY_YEARS';
    const bands = await client.query('SELECT grade,minimum_score,maximum_score,descriptor FROM grading_bands WHERE template_code=$1 ORDER BY grade',[templateCode]);
    const teacher = await client.query(
      `SELECT teacher_id FROM teacher_class_assignments WHERE class_id=$1 AND academic_year_id=$2 AND is_class_teacher=TRUE LIMIT 1`,
      [input.classId,term.rows[0].academic_year_id],
    );
    await client.query('BEGIN');
    const cardTotals: Array<{id:string; total:number; aggregate:number | null; review:boolean}> = [];
    for (const student of students.rows) {
      const reportCard = await client.query(
        `INSERT INTO report_cards(student_id,class_id,enrolment_id,term_id,template_code,class_teacher_id)
         VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(student_id,term_id)
         DO UPDATE SET class_id=EXCLUDED.class_id,enrolment_id=EXCLUDED.enrolment_id,template_code=EXCLUDED.template_code,
                       class_teacher_id=COALESCE(EXCLUDED.class_teacher_id,report_cards.class_teacher_id),
                       status=report_cards.status,submitted_at=report_cards.submitted_at,updated_at=NOW()
         RETURNING id,status`,
        [student.student_id,input.classId,student.enrolment_id,input.termId,templateCode,teacher.rows[0]?.teacher_id ?? null],
      );
      const cardId = reportCard.rows[0].id as string;
      if (reportCard.rows[0].status === 'teacher_submitted' || reportCard.rows[0].status === 'headteacher_approved') continue;
      let aggregate = 0;
      let aggregateComplete = true;
      let review = false;
      let scoreSum = 0;
      for (const subject of subjects.rows) {
        const classScoreResult = await client.query(
          `SELECT COALESCE(SUM((ascore.score / a.maximum_score) * a.weight_points),0)::numeric AS class_score,
                  COUNT(a.id)::int AS assessment_count,COUNT(ascore.id)::int AS entered_count
             FROM assessments a LEFT JOIN assessment_scores ascore ON ascore.assessment_id=a.id AND ascore.student_id=$1
            WHERE a.class_id=$2 AND a.subject_id=$3 AND a.term_id=$4`,
          [student.student_id,input.classId,subject.id,input.termId],
        );
        const exam = await client.query('SELECT score_out_of_50 FROM exam_scores WHERE student_id=$1 AND subject_id=$2 AND term_id=$3',[student.student_id,subject.id,input.termId]);
        const classScore = Math.min(50,Number(classScoreResult.rows[0].class_score));
        const classScorePending = Number(classScoreResult.rows[0].assessment_count) === 0 || Number(classScoreResult.rows[0].entered_count) < Number(classScoreResult.rows[0].assessment_count);
        // Missing class or examination marks remain pending, rather than being silently converted to zero.
        const examScore = exam.rowCount ? Number(exam.rows[0].score_out_of_50) : null;
        const total = classScorePending || examScore === null ? null : Math.min(100,Number((classScore + examScore).toFixed(2)));
        const matching = total === null ? [] : bands.rows.filter((b:any)=>total >= Number(b.minimum_score) && total <= Number(b.maximum_score));
        const grade = matching.length === 1 ? Number(matching[0].grade) : null;
        const descriptor = classScorePending ? 'CLASS SCORE PENDING' : examScore === null ? 'EXAM SCORE PENDING' : matching.length === 1 ? matching[0].descriptor : (matching.length > 1 ? 'REVIEW REQUIRED' : '');
        if (matching.length > 1) review = true;
        if (grade === null) aggregateComplete = false;
        else aggregate += grade;
        if (total !== null) scoreSum += total;
        await client.query(
          `INSERT INTO report_card_subjects(report_card_id,subject_id,class_score,exam_score,total_score,grade,grade_descriptor)
           VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(report_card_id,subject_id)
           DO UPDATE SET class_score=EXCLUDED.class_score,exam_score=EXCLUDED.exam_score,total_score=EXCLUDED.total_score,
                         grade=EXCLUDED.grade,grade_descriptor=EXCLUDED.grade_descriptor`,
          [cardId,subject.id,classScorePending ? null : classScore,examScore,total,grade,descriptor],
        );
      }
      await client.query(
        `UPDATE report_cards SET aggregate=$2,grading_review_required=$3,
          grading_review_note=CASE WHEN $3 THEN 'At least one score matches multiple printed grading bands. Confirm the official grade.' ELSE NULL END,
          updated_at=NOW() WHERE id=$1`,
        [cardId,templateCode === 'JHS' && aggregateComplete ? aggregate : null,review],
      );
      cardTotals.push({id:cardId,total:scoreSum,aggregate:templateCode === 'JHS' && aggregateComplete ? aggregate : null,review});
    }
    // Clear previous positions first; incomplete cards must not retain stale ranks from an earlier generation.
    await client.query('UPDATE report_cards SET class_position=NULL WHERE class_id=$1 AND term_id=$2',[input.classId,input.termId]);
    await client.query('UPDATE report_card_subjects rcs SET position_in_subject=NULL FROM report_cards rc WHERE rc.id=rcs.report_card_id AND rc.class_id=$1 AND rc.term_id=$2',[input.classId,input.termId]);
    // Rank students within the class by total subject score and rank each subject separately.
    await client.query(
      `WITH totals AS (
         SELECT report_card_id,SUM(total_score) AS total,COUNT(*) AS subject_count,COUNT(total_score) AS completed_count
           FROM report_card_subjects GROUP BY report_card_id
       ),
       ranked AS (SELECT rc.id, RANK() OVER (ORDER BY totals.total DESC) AS pos FROM report_cards rc JOIN totals ON totals.report_card_id=rc.id
                   WHERE rc.class_id=$1 AND rc.term_id=$2 AND totals.completed_count=totals.subject_count)
       UPDATE report_cards rc SET class_position=ranked.pos FROM ranked WHERE rc.id=ranked.id`,[input.classId,input.termId],
    );
    await client.query(
      `WITH ranked AS (
         SELECT rcs.id,RANK() OVER(PARTITION BY rc.class_id,rc.term_id,rcs.subject_id ORDER BY rcs.total_score DESC) AS pos
           FROM report_card_subjects rcs JOIN report_cards rc ON rc.id=rcs.report_card_id
          WHERE rc.class_id=$1 AND rc.term_id=$2 AND rcs.total_score IS NOT NULL
       ) UPDATE report_card_subjects rcs SET position_in_subject=ranked.pos FROM ranked WHERE rcs.id=ranked.id`,
      [input.classId,input.termId],
    );
    await client.query('COMMIT');
    await audit(req.user!.id,'report_cards.generated','report_card',null,{classId:input.classId,termId:input.termId,count:students.rowCount},req.ip);
    res.json({ generated: students.rowCount, subjects: subjects.rowCount, message:'Report cards generated from the saved assessment and examination marks. Drafts remain editable until submitted.' });
  } catch (error) {
    await client.query('ROLLBACK').catch(()=>undefined);
    next(error);
  } finally { client.release(); }
});

schoolRouter.patch('/reports/cards/:reportCardId', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  const schema = z.object({ attendancePresent: z.number().int().min(0).optional(), attendanceTotal: z.number().int().min(0).optional(), conduct: z.string().max(120).optional(), attitude: z.string().max(120).optional(), interest: z.string().max(120).optional(), promotedToClassId: z.string().uuid().nullable().optional(), classTeacherRemarks: z.string().max(1500).optional(), subjectRemarks: z.array(z.object({ subjectId: z.string().uuid(), remarks: z.string().max(300) })).optional() });
  try {
    const input = schema.parse(req.body);
    const card = await pool.query('SELECT * FROM report_cards WHERE id=$1',[routeParam(req.params.reportCardId, 'reportCardId')]);
    if (!card.rowCount) return res.status(404).json({error:'Report card not found.'});
    if (!(await teacherHasClass(req.user!,card.rows[0].class_id))) return res.status(403).json({error:'This class is not assigned to your account.'});
    if (req.user!.role === 'teacher') {
      const termAccess = await pool.query('SELECT status,is_current FROM academic_terms WHERE id=$1',[card.rows[0].term_id]);
      if (!termAccess.rowCount || termAccess.rows[0].status !== 'open' || !termAccess.rows[0].is_current) {
        return res.status(409).json({error:'Report details cannot be changed because teacher entry is closed for this term.'});
      }
    }
    if (card.rows[0].status === 'headteacher_approved') return res.status(409).json({error:'Approved report cards are locked. An administrator must return the card before it can be edited.'});
    if (input.attendancePresent !== undefined && input.attendanceTotal !== undefined && input.attendancePresent > input.attendanceTotal) return res.status(400).json({error:'Attendance present cannot exceed attendance total.'});
    await pool.query(
      `UPDATE report_cards SET attendance_present=COALESCE($2,attendance_present),attendance_total=COALESCE($3,attendance_total),
       conduct=COALESCE($4,conduct),attitude=COALESCE($5,attitude),interest=COALESCE($6,interest),
       promoted_to_class_id=CASE WHEN $7::boolean THEN $8::uuid ELSE promoted_to_class_id END,
       class_teacher_remarks=COALESCE($9,class_teacher_remarks),updated_at=NOW()
       WHERE id=$1`,
      [routeParam(req.params.reportCardId, 'reportCardId'),input.attendancePresent ?? null,input.attendanceTotal ?? null,input.conduct ?? null,input.attitude ?? null,input.interest ?? null,
       input.promotedToClassId !== undefined,input.promotedToClassId ?? null,input.classTeacherRemarks ?? null],
    );
    for (const item of input.subjectRemarks ?? []) {
      await pool.query('UPDATE report_card_subjects SET remarks=$3 WHERE report_card_id=$1 AND subject_id=$2',[routeParam(req.params.reportCardId, 'reportCardId'),item.subjectId,item.remarks]);
    }
    await audit(req.user!.id,'report_card.updated','report_card',routeParam(req.params.reportCardId, 'reportCardId'),{},req.ip);
    res.json({ updated:true });
  } catch (error) { next(error); }
});

schoolRouter.post('/reports/cards/:reportCardId/submit', allowRoles(...scoreRoles), async (req: AuthRequest, res, next) => {
  try {
    const card = await pool.query('SELECT * FROM report_cards WHERE id=$1',[routeParam(req.params.reportCardId, 'reportCardId')]);
    if (!card.rowCount) return res.status(404).json({error:'Report card not found.'});
    if (!(await teacherHasClass(req.user!,card.rows[0].class_id))) return res.status(403).json({error:'This class is not assigned to your account.'});
    if (req.user!.role === 'teacher') {
      const termAccess = await pool.query('SELECT status,is_current FROM academic_terms WHERE id=$1',[card.rows[0].term_id]);
      if (!termAccess.rowCount || termAccess.rows[0].status !== 'open' || !termAccess.rows[0].is_current) {
        return res.status(409).json({error:'Report submission is closed for this term. Ask an administrator to reopen the current term if submission is still required.'});
      }
    }
    if (card.rows[0].status === 'headteacher_approved') return res.status(409).json({error:'This report card is already approved.'});
    const incomplete = await pool.query(
      `SELECT COUNT(*)::int AS missing FROM report_card_subjects WHERE report_card_id=$1
         AND (grade_descriptor IN ('REVIEW REQUIRED','EXAM SCORE PENDING','CLASS SCORE PENDING') OR total_score IS NULL)`,[routeParam(req.params.reportCardId, 'reportCardId')],
    );
    if (incomplete.rows[0].missing > 0) return res.status(409).json({error:'One or more report-card subject scores are incomplete or match overlapping printed grading bands. Complete the marks and resolve any grading-rule review before submission.'});
    await pool.query(`UPDATE report_cards SET status='teacher_submitted',submitted_at=NOW(),updated_at=NOW() WHERE id=$1`,[routeParam(req.params.reportCardId, 'reportCardId')]);
    await audit(req.user!.id,'report_card.submitted','report_card',routeParam(req.params.reportCardId, 'reportCardId'),{},req.ip);
    res.json({ submitted:true });
  } catch (error) { next(error); }
});

schoolRouter.patch('/reports/cards/:reportCardId/headteacher-remark', allowRoles('super_admin','admin','headteacher'), async (req: AuthRequest, res, next) => {
  const schema = z.object({ remark: z.enum(headteacherRemarkOptions) });
  try {
    const input = schema.parse(req.body);
    const reportCardId = routeParam(req.params.reportCardId, 'reportCardId');
    const card = await pool.query('SELECT id,status FROM report_cards WHERE id=$1', [reportCardId]);
    if (!card.rowCount) return res.status(404).json({error:'Report card not found.'});
    if (card.rows[0].status !== 'teacher_submitted') {
      return res.status(409).json({error:'A headteacher remark can only be added to a report card submitted for review.'});
    }
    const saved = await pool.query(
      `UPDATE report_cards SET headteacher_remarks=$2,updated_at=NOW()
        WHERE id=$1 AND status='teacher_submitted' RETURNING id`,
      [reportCardId, input.remark],
    );
    if (!saved.rowCount) return res.status(409).json({error:'The report card changed while the remark was being saved. Refresh and try again.'});
    await audit(req.user!.id,'report_card.headteacher_remark_saved','report_card',reportCardId,{remark:input.remark},req.ip);
    res.json({saved:true,headteacherRemarks:input.remark});
  } catch (error) { next(error); }
});

schoolRouter.post('/reports/cards/:reportCardId/approve', allowRoles('super_admin','admin','headteacher'), async (req: AuthRequest, res, next) => {
  try {
    const result = await pool.query(
      `UPDATE report_cards SET status='headteacher_approved',approved_by=$2,approved_at=NOW(),updated_at=NOW()
        WHERE id=$1 AND status='teacher_submitted' AND grading_review_required=FALSE
          AND headteacher_remarks = ANY($3::text[]) RETURNING id`,
      [routeParam(req.params.reportCardId, 'reportCardId'),req.user!.id,headteacherRemarkOptions],
    );
    if (!result.rowCount) return res.status(409).json({error:'Choose and save an approved headteacher remark, and resolve any grading-rule review, before approving this report.'});
    await audit(req.user!.id,'report_card.approved','report_card',routeParam(req.params.reportCardId, 'reportCardId'),{},req.ip);
    res.json({ approved:true });
  } catch (error) { next(error); }
});

schoolRouter.get('/admin/teachers', allowRoles(...adminRoles), async (_req,res,next)=>{
  try {
    const result=await pool.query(`SELECT t.id,u.full_name,u.email,u.phone,t.staff_number,t.employment_status,u.is_active FROM teachers t JOIN school_users u ON u.id=t.user_id ORDER BY u.full_name`);
    res.json({teachers:result.rows});
  } catch(error){next(error);}
});


schoolRouter.get('/admin/teachers/:teacherId', allowRoles(...adminRoles), async (req,res,next)=>{
  try{
    const id=routeParam(req.params.teacherId,'teacherId');
    const teacher=await pool.query(
      `SELECT t.id,t.staff_number,t.employment_status,u.id AS user_id,u.full_name,u.email,u.phone,u.is_active
         FROM teachers t JOIN school_users u ON u.id=t.user_id WHERE t.id=$1`,[id]);
    if(!teacher.rowCount)return res.status(404).json({error:'Teacher not found.'});
    const assignments=await pool.query(
      `SELECT tca.id,tca.academic_year_id,ay.name AS academic_year,tca.class_id,c.name AS class_name,
              tca.is_class_teacher,
              COALESCE(json_agg(json_build_object('id',s.id,'name',s.name,'code',s.code) ORDER BY s.sort_order,s.name)
                FILTER(WHERE s.id IS NOT NULL),'[]') AS subjects
         FROM teacher_class_assignments tca JOIN classes c ON c.id=tca.class_id
         JOIN academic_years ay ON ay.id=tca.academic_year_id
         LEFT JOIN class_subject_assignments csa ON csa.class_id=c.id AND csa.academic_year_id=tca.academic_year_id AND csa.teacher_id=tca.teacher_id
         LEFT JOIN subjects s ON s.id=csa.subject_id
        WHERE tca.teacher_id=(SELECT id FROM teachers WHERE id=$1)
        GROUP BY tca.id,ay.name,ay.start_date,c.name ORDER BY ay.start_date DESC NULLS LAST,c.name`,[id]);
    res.json({teacher:teacher.rows[0],assignments:assignments.rows});
  }catch(error){next(error);}
});

schoolRouter.patch('/admin/teachers/:teacherId', allowRoles(...adminRoles), async (req:AuthRequest,res,next)=>{
  const schema=z.object({
    fullName:z.string().min(2).max(120),email:z.string().email(),phone:ghPhoneSchema.nullable(),
    employmentStatus:z.enum(['active','inactive','left']),temporaryPassword:z.string().min(12).max(100).optional(),
    assignments:z.array(z.object({academicYearId:z.string().uuid(),classId:z.string().uuid(),subjectIds:z.array(z.string().uuid()),isClassTeacher:z.boolean()})).max(100),
    assignmentYears:z.array(z.string().uuid()).max(30),
  });
  const client=await pool.connect();
  try{
    const input=schema.parse(req.body);const id=routeParam(req.params.teacherId,'teacherId');
    const teacher=await client.query('SELECT id,user_id FROM teachers WHERE id=$1',[id]);
    if(!teacher.rowCount)return res.status(404).json({error:'Teacher not found.'});
    await client.query('BEGIN');
    if(input.temporaryPassword){
      const hash=await bcrypt.hash(input.temporaryPassword,12);
      await client.query(`UPDATE school_users SET password_hash=$2,updated_at=NOW() WHERE id=$1`,[teacher.rows[0].user_id,hash]);
    }
    await client.query(
      `UPDATE school_users SET full_name=$2,email=lower($3),phone=$4,is_active=$5,updated_at=NOW() WHERE id=$1`,
      [teacher.rows[0].user_id,input.fullName,input.email,input.phone,input.employmentStatus==='active'],
    );
    await client.query(`UPDATE teachers SET employment_status=$2 WHERE id=$1`,[id,input.employmentStatus]);
    const years=[...new Set([...input.assignmentYears,...input.assignments.map(a=>a.academicYearId)])];
    if(years.length){
      await client.query(`DELETE FROM class_subject_assignments WHERE teacher_id=$1 AND academic_year_id=ANY($2::uuid[])`,[id,years]);
      await client.query(`DELETE FROM teacher_class_assignments WHERE teacher_id=$1 AND academic_year_id=ANY($2::uuid[])`,[id,years]);
    }
    for(const assignment of input.assignments){
      const klass=await client.query('SELECT level_id FROM classes WHERE id=$1 AND is_active=TRUE',[assignment.classId]);
      if(!klass.rowCount)throw new Error('One of the assigned classes is unavailable or inactive.');
      if(!assignment.subjectIds.length&&!assignment.isClassTeacher)throw new Error('Each teaching responsibility needs a subject or class-teacher designation.');
      await client.query(
        `INSERT INTO teacher_class_assignments(teacher_id,class_id,academic_year_id,is_class_teacher)
         VALUES($1,$2,$3,$4)`,[id,assignment.classId,assignment.academicYearId,assignment.isClassTeacher]);
      for(const subjectId of assignment.subjectIds){
        const subject=await client.query('SELECT level_id FROM subjects WHERE id=$1 AND is_active=TRUE',[subjectId]);
        if(!subject.rowCount||subject.rows[0].level_id!==klass.rows[0].level_id)throw new Error('A selected subject does not belong to the chosen class level.');
        await client.query(
          `INSERT INTO class_subject_assignments(class_id,subject_id,academic_year_id,teacher_id)
           VALUES($1,$2,$3,$4) ON CONFLICT(class_id,subject_id,academic_year_id)
           DO UPDATE SET teacher_id=EXCLUDED.teacher_id`,[assignment.classId,subjectId,assignment.academicYearId,id]);
      }
    }
    await client.query('COMMIT');
    await audit(req.user!.id,'teacher.updated','teacher',id,{employmentStatus:input.employmentStatus,assignmentCount:input.assignments.length,passwordChanged:Boolean(input.temporaryPassword)},req.ip);
    res.json({updated:true});
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);next(error);}finally{client.release();}
});

schoolRouter.post('/admin/teachers', allowRoles(...adminRoles), async (req:AuthRequest,res,next)=>{
  const schema=z.object({fullName:z.string().min(2).max(120),email:z.string().email(),phone:ghPhoneSchema.optional(),temporaryPassword:z.string().min(12).max(100)});
  const client=await pool.connect();
  try{
    const input=schema.parse(req.body);
    await client.query('BEGIN');
    const hash=await bcrypt.hash(input.temporaryPassword,12);
    const user=await client.query(`INSERT INTO school_users(full_name,email,phone,password_hash,role) VALUES($1,lower($2),$3,$4,'teacher') RETURNING id,full_name,email,role`,[input.fullName,input.email,input.phone??null,hash]);
    const teacher=await client.query(`INSERT INTO teachers(user_id) VALUES($1) RETURNING id,staff_number`,[user.rows[0].id]);
    await client.query('COMMIT');
    await audit(req.user!.id,'teacher.created','teacher',teacher.rows[0].id,{email:input.email},req.ip);
    res.status(201).json({teacher:{...user.rows[0],teacherId:teacher.rows[0].id,staffNumber:teacher.rows[0].staff_number}});
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);next(error);}finally{client.release();}
});

schoolRouter.post('/admin/teaching-assignments', allowRoles(...adminRoles), async (req:AuthRequest,res,next)=>{
  const schema=z.object({teacherId:z.string().uuid(),classId:z.string().uuid(),subjectId:z.string().uuid().optional(),academicYearId:z.string().uuid(),isClassTeacher:z.boolean().default(false)});
  try{
    const input=schema.parse(req.body);
    if (!input.subjectId && !input.isClassTeacher) return res.status(400).json({error:'Choose a subject or mark this teacher as the class teacher.'});
    await pool.query(`INSERT INTO teacher_class_assignments(teacher_id,class_id,academic_year_id,is_class_teacher) VALUES($1,$2,$3,$4) ON CONFLICT(teacher_id,class_id,academic_year_id) DO UPDATE SET is_class_teacher=EXCLUDED.is_class_teacher`,[input.teacherId,input.classId,input.academicYearId,input.isClassTeacher]);
    if(input.subjectId){
      await pool.query(`INSERT INTO class_subject_assignments(class_id,subject_id,academic_year_id,teacher_id) VALUES($1,$2,$3,$4) ON CONFLICT(class_id,subject_id,academic_year_id) DO UPDATE SET teacher_id=EXCLUDED.teacher_id`,[input.classId,input.subjectId,input.academicYearId,input.teacherId]);
    }
    res.status(201).json({assigned:true});
  }catch(error){next(error);}
});
