-- Automatically assign permanent Green Leaf School admission numbers.
-- Format: GLS/YYYY/NNN. YYYY is the calendar year of admission_date.
-- Existing admission numbers are preserved and used to seed each yearly counter.

BEGIN;

CREATE TABLE IF NOT EXISTS student_admission_sequences (
  admission_year INTEGER PRIMARY KEY CHECK (admission_year BETWEEN 2000 AND 9999),
  last_sequence INTEGER NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Continue from the highest existing GLS/YYYY/NNN number, if any records exist.
INSERT INTO student_admission_sequences (admission_year, last_sequence)
SELECT
  split_part(admission_number, '/', 2)::INTEGER AS admission_year,
  MAX(split_part(admission_number, '/', 3)::INTEGER) AS last_sequence
FROM students
WHERE admission_number ~ '^GLS/[0-9]{4}/[0-9]{3,}$'
GROUP BY split_part(admission_number, '/', 2)::INTEGER
ON CONFLICT (admission_year) DO UPDATE
SET last_sequence = GREATEST(
      student_admission_sequences.last_sequence,
      EXCLUDED.last_sequence
    ),
    updated_at = NOW();

CREATE OR REPLACE FUNCTION gls_next_student_admission_number(p_admission_date DATE)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_year INTEGER;
  v_sequence INTEGER;
BEGIN
  v_year := EXTRACT(YEAR FROM COALESCE(p_admission_date, CURRENT_DATE))::INTEGER;

  -- The upsert is atomic, so simultaneous admissions cannot receive the same number.
  INSERT INTO student_admission_sequences (admission_year, last_sequence)
  VALUES (v_year, 1)
  ON CONFLICT (admission_year) DO UPDATE
    SET last_sequence = student_admission_sequences.last_sequence + 1,
        updated_at = NOW()
  RETURNING last_sequence INTO v_sequence;

  RETURN 'GLS/' || v_year::TEXT || '/' || LPAD(v_sequence::TEXT, 3, '0');
END;
$$;

CREATE OR REPLACE FUNCTION gls_assign_student_admission_number()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.admission_number IS NULL OR BTRIM(NEW.admission_number) = '' THEN
    NEW.admission_number := gls_next_student_admission_number(
      COALESCE(NEW.admission_date, CURRENT_DATE)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gls_assign_student_admission_number ON students;
CREATE TRIGGER trg_gls_assign_student_admission_number
BEFORE INSERT ON students
FOR EACH ROW
EXECUTE FUNCTION gls_assign_student_admission_number();

CREATE OR REPLACE FUNCTION gls_prevent_admission_number_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.admission_number IS DISTINCT FROM OLD.admission_number THEN
    RAISE EXCEPTION 'Admission numbers are permanent and cannot be changed.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gls_keep_admission_number_immutable ON students;
CREATE TRIGGER trg_gls_keep_admission_number_immutable
BEFORE UPDATE OF admission_number ON students
FOR EACH ROW
EXECUTE FUNCTION gls_prevent_admission_number_change();

COMMIT;
