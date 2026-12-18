import { pool } from '../db.js';

let lastCalendarSync = 0;
let syncInFlight: Promise<void> | null = null;
const SYNC_INTERVAL_MS = 45_000;

/**
 * Date-derived academic calendar and idempotent start-of-year promotions.
 * Term status remains an administrator-controlled switch; is_current is date-derived.
 */
export async function syncAcademicCalendar(force = false): Promise<void> {
  if (!force && Date.now() - lastCalendarSync < SYNC_INTERVAL_MS) return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const dateCurrentYear = await client.query(
        `SELECT id FROM academic_years
          WHERE start_date IS NOT NULL AND end_date IS NOT NULL
            AND CURRENT_DATE BETWEEN start_date AND end_date
          ORDER BY start_date DESC, created_at DESC LIMIT 1`,
      );
      const dateCurrentYearId: string | null = dateCurrentYear.rows[0]?.id ?? null;
      // Clear first so the partial unique index is never transiently violated
      // when the date window moves from one academic year to another.
      await client.query('UPDATE academic_years SET is_current=FALSE WHERE is_current=TRUE');
      if (dateCurrentYearId) {
        await client.query('UPDATE academic_years SET is_current=TRUE WHERE id=$1', [dateCurrentYearId]);
      }
      await client.query(
        `UPDATE academic_years
            SET status = CASE
                  WHEN status = 'archived' THEN status
                  WHEN id = $1::uuid THEN 'active'
                  WHEN end_date < CURRENT_DATE THEN 'completed'
                  WHEN start_date > CURRENT_DATE THEN 'setup'
                  ELSE status
                END
          WHERE start_date IS NOT NULL AND end_date IS NOT NULL`,
        [dateCurrentYearId],
      );

      // Past open/closing terms close automatically after their end date. Admins can
      // still manually open or close the date-current term from Academic terms.
      await client.query(
        `UPDATE academic_terms SET status='closed'
          WHERE status IN ('open','closing') AND end_date IS NOT NULL AND end_date < CURRENT_DATE`,
      );

      const currentYear = await client.query(
        `SELECT id,start_date,end_date FROM academic_years WHERE is_current=TRUE LIMIT 1`,
      );
      const currentYearId: string | null = currentYear.rows[0]?.id ?? null;
      let currentTermId: string | null = null;
      if (currentYearId) {
        const datedTerms = await client.query(
          `SELECT COUNT(*)::int AS count FROM academic_terms
            WHERE academic_year_id=$1 AND start_date IS NOT NULL AND end_date IS NOT NULL`,
          [currentYearId],
        );
        if (Number(datedTerms.rows[0].count) > 0) {
          const currentTerm = await client.query(
            `SELECT id FROM academic_terms
              WHERE academic_year_id=$1 AND start_date IS NOT NULL AND end_date IS NOT NULL
                AND CURRENT_DATE BETWEEN start_date AND end_date
              ORDER BY term_number LIMIT 1`,
            [currentYearId],
          );
          currentTermId = currentTerm.rows[0]?.id ?? null;
          await client.query(
            `UPDATE academic_terms SET is_current=COALESCE(id=$2::uuid,FALSE)
              WHERE academic_year_id=$1 OR is_current=TRUE`,
            [currentYearId, currentTermId],
          );
        } else {
          await client.query('UPDATE academic_terms SET is_current=FALSE WHERE is_current=TRUE');
        }
      } else {
        await client.query('UPDATE academic_terms SET is_current=FALSE WHERE is_current=TRUE');
      }

      // Promotion happens once, on the first term's date window in the new academic year.
      // Parent-requested repeats are stored against the previous year's enrolment.
      if (currentYearId && currentTermId) {
        const firstTerm = await client.query(
          `SELECT id,start_date FROM academic_terms WHERE id=$1 AND term_number=1`,
          [currentTermId],
        );
        if (firstTerm.rowCount && firstTerm.rows[0].start_date) {
          const previousYear = await client.query(
            `SELECT id FROM academic_years
              WHERE id<>$1 AND end_date IS NOT NULL
                AND end_date < (SELECT start_date FROM academic_years WHERE id=$1)
              ORDER BY end_date DESC LIMIT 1`,
            [currentYearId],
          );
          if (previousYear.rowCount) {
            const hasCompletedThirdTerm = await client.query(
              `SELECT 1 FROM academic_terms t
                JOIN academic_years next_year ON next_year.id=$2
                WHERE t.academic_year_id=$1 AND t.term_number=3
                  AND t.end_date IS NOT NULL AND next_year.start_date IS NOT NULL
                  AND t.end_date < next_year.start_date
                LIMIT 1`,
              [previousYear.rows[0].id, currentYearId],
            );
            if (hasCompletedThirdTerm.rowCount) {
              const run = await client.query(
                `INSERT INTO student_promotion_runs(previous_academic_year_id,next_academic_year_id)
                 VALUES($1,$2) ON CONFLICT(previous_academic_year_id,next_academic_year_id) DO NOTHING
                 RETURNING id`,
                [previousYear.rows[0].id, currentYearId],
              );
              if (run.rowCount) {
                const enrolments = await client.query(
                  `SELECT e.id AS enrolment_id,e.student_id,e.class_id,e.promotion_decision,
                          c.progression_order,c.stream,sl.code AS level_code
                     FROM student_class_enrolments e
                     JOIN students s ON s.id=e.student_id
                     JOIN classes c ON c.id=e.class_id
                     JOIN school_levels sl ON sl.id=c.level_id
                    WHERE e.academic_year_id=$1 AND e.enrolment_status='active'
                      AND s.status='active'
                    ORDER BY e.created_at,e.student_id`,
                  [previousYear.rows[0].id],
                );
                let promoted = 0;
                let repeated = 0;
                let graduated = 0;
                let held = 0;

                for (const enrolment of enrolments.rows) {
                  let targetClassId: string | null = null;
                  let targetLevelId: string | null = null;
                  let decision: 'promote' | 'repeat' | 'graduate' | 'hold';
                  let reason: string;

                  if (enrolment.promotion_decision === 'repeat') {
                    decision = 'repeat';
                    targetClassId = enrolment.class_id;
                    reason = 'Parent-requested repetition of the current grade.';
                  } else {
                    const nextClass = await client.query(
                      `SELECT c.id,c.level_id,c.name
                         FROM classes c
                        WHERE c.is_active=TRUE AND c.progression_order>$1
                        ORDER BY CASE WHEN c.stream IS NOT DISTINCT FROM $2::text THEN 0 ELSE 1 END,
                                 c.progression_order,c.name
                        LIMIT 1`,
                      [enrolment.progression_order, enrolment.stream],
                    );
                    if (nextClass.rowCount) {
                      decision = 'promote';
                      targetClassId = nextClass.rows[0].id;
                      targetLevelId = nextClass.rows[0].level_id;
                      reason = 'Automatically promoted at the start of the new academic year.';
                    } else if (enrolment.level_code === 'JHS') {
                      decision = 'graduate';
                      reason = 'Completed the final configured JHS class.';
                    } else {
                      decision = 'hold';
                      targetClassId = enrolment.class_id;
                      reason = 'No higher progression class is configured; retained in the current class.';
                    }
                  }

                  if (decision === 'graduate') {
                    await client.query(
                      `UPDATE student_class_enrolments
                          SET enrolment_status='completed',promotion_decision='graduate',promotion_reason=$2,
                              promoted_to_class_id=NULL
                        WHERE id=$1`,
                      [enrolment.enrolment_id, reason],
                    );
                    await client.query(`UPDATE students SET status='graduated',updated_at=NOW() WHERE id=$1`, [enrolment.student_id]);
                    graduated += 1;
                    continue;
                  }

                  if (targetClassId) {
                    await client.query(
                      `INSERT INTO student_class_enrolments(student_id,academic_year_id,class_id)
                       VALUES($1,$2,$3)
                       ON CONFLICT(student_id,academic_year_id)
                       DO UPDATE SET class_id=EXCLUDED.class_id,enrolment_status='active',
                         roll_number=CASE WHEN student_class_enrolments.class_id=EXCLUDED.class_id
                                          THEN student_class_enrolments.roll_number ELSE EXCLUDED.roll_number END`,
                      [enrolment.student_id, currentYearId, targetClassId],
                    );
                    if (targetLevelId) {
                      await client.query(`UPDATE students SET level_id=$2,updated_at=NOW() WHERE id=$1`, [enrolment.student_id, targetLevelId]);
                    }
                  }

                  await client.query(
                    `UPDATE student_class_enrolments
                        SET enrolment_status='completed',promotion_decision=$2,promotion_reason=$3,
                            promoted_to_class_id=$4
                      WHERE id=$1`,
                    [enrolment.enrolment_id, decision, reason, targetClassId],
                  );
                  if (decision === 'promote') promoted += 1;
                  else if (decision === 'repeat') repeated += 1;
                  else held += 1;
                }

                await client.query(
                  `UPDATE student_promotion_runs
                      SET promoted_count=$3,repeated_count=$4,graduated_count=$5,held_count=$6,executed_at=NOW()
                    WHERE previous_academic_year_id=$1 AND next_academic_year_id=$2`,
                  [previousYear.rows[0].id, currentYearId, promoted, repeated, graduated, held],
                );
              }
            }
          }
        }
      }

      await client.query('COMMIT');
      lastCalendarSync = Date.now();
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  })();

  try {
    await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}
