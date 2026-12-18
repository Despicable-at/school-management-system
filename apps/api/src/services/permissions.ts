import { pool } from '../db.js';
import type { AuthUser } from '../types.js';

export async function teacherHasClass(user: AuthUser, classId: string, yearId?: string) {
  if (['super_admin', 'admin', 'headteacher', 'exams_officer'].includes(user.role)) return true;

  const result = await pool.query(
    `SELECT 1
       FROM teacher_class_assignments tca
       JOIN teachers t ON t.id = tca.teacher_id AND t.employment_status='active'
       JOIN classes c ON c.id=tca.class_id AND c.is_active=TRUE
      WHERE t.user_id = $1 AND tca.class_id = $2
        AND ($3::uuid IS NULL OR tca.academic_year_id = $3)
      LIMIT 1`,
    [user.id, classId, yearId ?? null],
  );

  // pg's rowCount is typed as number | null. Since this query selects at most
  // one matching row, checking the returned rows is both type-safe and clear.
  return result.rows.length > 0;
}

export async function getTeacherId(userId: string) {
  const result = await pool.query('SELECT id FROM teachers WHERE user_id = $1', [userId]);
  return result.rows[0]?.id as string | undefined;
}
