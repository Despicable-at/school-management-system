BEGIN;

-- Date-derived current term flag. This flag is maintained by the API calendar sync.
ALTER TABLE academic_terms
  ADD COLUMN IF NOT EXISTS is_current BOOLEAN NOT NULL DEFAULT FALSE;

-- Progression order is an explicit, editable sequence used for automatic year-end promotion.
ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS progression_order INTEGER;

UPDATE classes c
   SET progression_order = (sl.sort_order * 100) + COALESCE(NULLIF((regexp_match(c.name, '([0-9]+)'))[1], '')::INTEGER, 10)
  FROM school_levels sl
 WHERE sl.id = c.level_id
   AND c.progression_order IS NULL;

ALTER TABLE classes
  ALTER COLUMN progression_order SET DEFAULT 100;
UPDATE classes SET progression_order = 100 WHERE progression_order IS NULL;
ALTER TABLE classes ALTER COLUMN progression_order SET NOT NULL;
CREATE INDEX IF NOT EXISTS classes_progression_order_idx ON classes(progression_order, name);

-- Generate staff identifiers centrally and atomically. Staff numbers are not user-editable.
CREATE TABLE IF NOT EXISTS staff_number_sequences (
  sequence_key TEXT PRIMARY KEY,
  last_value BIGINT NOT NULL DEFAULT 0 CHECK (last_value >= 0)
);

CREATE OR REPLACE FUNCTION gls_next_staff_number()
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE next_value BIGINT;
BEGIN
  INSERT INTO staff_number_sequences(sequence_key, last_value)
  VALUES ('teacher', 1)
  ON CONFLICT (sequence_key) DO UPDATE
    SET last_value = staff_number_sequences.last_value + 1
  RETURNING last_value INTO next_value;
  RETURN 'GLS-TCH-' || CASE WHEN next_value < 10000 THEN LPAD(next_value::TEXT, 4, '0') ELSE next_value::TEXT END;
END;
$$;

CREATE OR REPLACE FUNCTION gls_assign_teacher_staff_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.staff_number IS NULL OR BTRIM(NEW.staff_number) = '' THEN
    NEW.staff_number := gls_next_staff_number();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gls_assign_teacher_staff_number ON teachers;
CREATE TRIGGER trg_gls_assign_teacher_staff_number
BEFORE INSERT ON teachers
FOR EACH ROW EXECUTE FUNCTION gls_assign_teacher_staff_number();

-- Backfill legacy teacher records without changing existing assigned identifiers.
DO $$
DECLARE next_value BIGINT;
BEGIN
  SELECT COALESCE(MAX(NULLIF(substring(staff_number FROM '([0-9]+)$'), '')::BIGINT), 0)
    INTO next_value
    FROM teachers
   WHERE staff_number IS NOT NULL;
  INSERT INTO staff_number_sequences(sequence_key, last_value)
  VALUES ('teacher', next_value)
  ON CONFLICT (sequence_key) DO UPDATE
    SET last_value = GREATEST(staff_number_sequences.last_value, EXCLUDED.last_value);
  UPDATE teachers
     SET staff_number = gls_next_staff_number()
   WHERE staff_number IS NULL OR BTRIM(staff_number) = '';
END;
$$;

-- Give every existing class enrolment a stable class roll number.
WITH current_max AS (
  SELECT class_id, academic_year_id,
         COALESCE(MAX(NULLIF(regexp_replace(roll_number, '[^0-9]', '', 'g'), '')::INTEGER), 0) AS max_roll
    FROM student_class_enrolments
   GROUP BY class_id, academic_year_id
), missing AS (
  SELECT e.id, e.class_id, e.academic_year_id,
         COALESCE(m.max_roll, 0) + ROW_NUMBER() OVER (
           PARTITION BY e.class_id, e.academic_year_id
           ORDER BY s.last_name, s.first_name, s.middle_name NULLS FIRST, s.id
         ) AS next_roll
    FROM student_class_enrolments e
    JOIN students s ON s.id = e.student_id
    LEFT JOIN current_max m ON m.class_id = e.class_id AND m.academic_year_id = e.academic_year_id
   WHERE e.roll_number IS NULL OR BTRIM(e.roll_number) = ''
)
UPDATE student_class_enrolments e
   SET roll_number = CASE WHEN missing.next_roll < 1000 THEN LPAD(missing.next_roll::TEXT, 3, '0') ELSE missing.next_roll::TEXT END
  FROM missing
 WHERE e.id = missing.id;

CREATE OR REPLACE FUNCTION gls_assign_class_roll_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE next_roll INTEGER;
BEGIN
  IF NEW.roll_number IS NOT NULL AND BTRIM(NEW.roll_number) <> '' THEN
    RETURN NEW;
  END IF;

  -- Lock the class row so concurrent enrolments cannot receive the same roll number.
  PERFORM 1 FROM classes WHERE id = NEW.class_id FOR UPDATE;
  SELECT COALESCE(MAX(NULLIF(regexp_replace(roll_number, '[^0-9]', '', 'g'), '')::INTEGER), 0) + 1
    INTO next_roll
    FROM student_class_enrolments
   WHERE class_id = NEW.class_id
     AND academic_year_id = NEW.academic_year_id;
  NEW.roll_number := CASE WHEN next_roll < 1000 THEN LPAD(next_roll::TEXT, 3, '0') ELSE next_roll::TEXT END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gls_assign_class_roll_number ON student_class_enrolments;
CREATE TRIGGER trg_gls_assign_class_roll_number
BEFORE INSERT ON student_class_enrolments
FOR EACH ROW EXECUTE FUNCTION gls_assign_class_roll_number();

-- Track automatic year transitions so they are applied exactly once.
CREATE TABLE IF NOT EXISTS student_promotion_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  previous_academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  next_academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  promoted_count INTEGER NOT NULL DEFAULT 0,
  repeated_count INTEGER NOT NULL DEFAULT 0,
  graduated_count INTEGER NOT NULL DEFAULT 0,
  held_count INTEGER NOT NULL DEFAULT 0,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(previous_academic_year_id, next_academic_year_id),
  CHECK(previous_academic_year_id <> next_academic_year_id)
);

-- Derive the current year immediately on migration. Clear the flag first to
-- respect the partial unique index while transitioning between two years.
DO $$
DECLARE current_year_id UUID;
BEGIN
  SELECT id INTO current_year_id
    FROM academic_years
   WHERE start_date IS NOT NULL AND end_date IS NOT NULL
     AND CURRENT_DATE BETWEEN start_date AND end_date
   ORDER BY start_date DESC, created_at DESC
   LIMIT 1;

  UPDATE academic_years SET is_current=FALSE WHERE is_current=TRUE;
  IF current_year_id IS NOT NULL THEN
    UPDATE academic_years SET is_current=TRUE WHERE id=current_year_id;
  END IF;

  UPDATE academic_years
     SET status = CASE
       WHEN status='archived' THEN status
       WHEN id=current_year_id THEN 'active'
       WHEN end_date IS NOT NULL AND end_date<CURRENT_DATE THEN 'completed'
       WHEN start_date IS NOT NULL AND start_date>CURRENT_DATE THEN 'setup'
       ELSE status
     END
   WHERE start_date IS NOT NULL AND end_date IS NOT NULL;
END;
$$;

WITH current_term AS (
  SELECT t.id
    FROM academic_terms t
    JOIN academic_years ay ON ay.id = t.academic_year_id
   WHERE ay.is_current = TRUE
     AND t.start_date IS NOT NULL AND t.end_date IS NOT NULL
     AND CURRENT_DATE BETWEEN t.start_date AND t.end_date
   ORDER BY t.term_number
   LIMIT 1
)
UPDATE academic_terms t
   SET is_current = COALESCE(t.id = (SELECT id FROM current_term), FALSE)
 WHERE t.academic_year_id IN (SELECT id FROM academic_years WHERE is_current = TRUE)
    OR t.is_current = TRUE;

COMMIT;
