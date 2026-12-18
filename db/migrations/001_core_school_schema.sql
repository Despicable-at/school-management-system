-- Green Leaf School central database.
-- Apply through the API migration runner. No student or staff demo records are inserted.

CREATE TABLE IF NOT EXISTS school_levels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  sort_order SMALLINT NOT NULL
);

INSERT INTO school_levels (code, name, sort_order) VALUES
  ('CRECHE', 'Creche', 1),
  ('NURSERY', 'Nursery', 2),
  ('PRIMARY', 'Primary', 3),
  ('JHS', 'JHS', 4)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS school_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin','admin','headteacher','teacher','exams_officer')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES school_users(id) ON DELETE CASCADE,
  staff_number TEXT UNIQUE,
  employment_status TEXT NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active','inactive','left')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  start_date DATE,
  end_date DATE,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'setup' CHECK (status IN ('setup','active','completed','archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (start_date IS NULL OR end_date IS NULL OR start_date <= end_date)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_current_academic_year ON academic_years(is_current) WHERE is_current = TRUE;

CREATE TABLE IF NOT EXISTS academic_terms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  term_number SMALLINT NOT NULL CHECK (term_number BETWEEN 1 AND 3),
  name TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  vacation_date DATE,
  reopening_date DATE,
  status TEXT NOT NULL DEFAULT 'setup' CHECK (status IN ('setup','open','closing','closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (academic_year_id, term_number),
  CHECK (start_date IS NULL OR end_date IS NULL OR start_date <= end_date)
);

CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level_id UUID NOT NULL REFERENCES school_levels(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  stream TEXT,
  capacity SMALLINT CHECK (capacity IS NULL OR capacity > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (level_id, name, stream)
);

CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_number TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  preferred_name TEXT,
  date_of_birth DATE,
  gender TEXT CHECK (gender IN ('female','male','not_recorded')),
  admission_date DATE NOT NULL DEFAULT CURRENT_DATE,
  level_id UUID NOT NULL REFERENCES school_levels(id) ON DELETE RESTRICT,
  photo_url TEXT,
  medical_notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','graduated','withdrawn','transferred')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS students_name_idx ON students(last_name, first_name);
CREATE INDEX IF NOT EXISTS students_level_idx ON students(level_id, status);

CREATE TABLE IF NOT EXISTS guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  relationship TEXT,
  phone TEXT,
  alternate_phone TEXT,
  email TEXT,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_guardians (
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  receives_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (student_id, guardian_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_primary_guardian_per_student
  ON student_guardians(student_id) WHERE is_primary = TRUE;

CREATE TABLE IF NOT EXISTS student_class_enrolments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  roll_number TEXT,
  enrolment_status TEXT NOT NULL DEFAULT 'active' CHECK (enrolment_status IN ('active','completed','withdrawn','transferred')),
  promotion_decision TEXT CHECK (promotion_decision IN ('promote','repeat','hold','graduate')),
  promotion_reason TEXT,
  promoted_to_class_id UUID REFERENCES classes(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, academic_year_id),
  UNIQUE (class_id, academic_year_id, roll_number)
);
CREATE INDEX IF NOT EXISTS enrolments_class_year_idx ON student_class_enrolments(class_id, academic_year_id, enrolment_status);

CREATE TABLE IF NOT EXISTS teacher_class_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  is_class_teacher BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (teacher_id, class_id, academic_year_id)
);

CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level_id UUID NOT NULL REFERENCES school_levels(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (level_id, code)
);

CREATE TABLE IF NOT EXISTS class_subject_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  teacher_id UUID REFERENCES teachers(id) ON DELETE SET NULL,
  UNIQUE (class_id, subject_id, academic_year_id)
);

CREATE TABLE IF NOT EXISTS report_card_templates (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  page_size TEXT NOT NULL DEFAULT 'A4',
  orientation TEXT NOT NULL DEFAULT 'portrait' CHECK (orientation IN ('portrait','landscape')),
  description TEXT
);
INSERT INTO report_card_templates (code, name, description) VALUES
 ('EARLY_YEARS', 'Creche and Nursery Terminal Report', 'The supplied shared Creche/Nursery report card template.'),
 ('JHS', 'JHS Terminal Report', 'The supplied JHS terminal report card template.')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS grading_bands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_code TEXT NOT NULL REFERENCES report_card_templates(code) ON DELETE CASCADE,
  grade SMALLINT NOT NULL CHECK (grade BETWEEN 1 AND 9),
  minimum_score NUMERIC(5,2) NOT NULL CHECK (minimum_score BETWEEN 0 AND 100),
  maximum_score NUMERIC(5,2) NOT NULL CHECK (maximum_score BETWEEN 0 AND 100),
  descriptor TEXT NOT NULL,
  source_note TEXT,
  UNIQUE (template_code, grade),
  CHECK (minimum_score <= maximum_score)
);

-- Exact JHS grading intervals printed on PDF page 1.
INSERT INTO grading_bands (template_code, grade, minimum_score, maximum_score, descriptor) VALUES
 ('JHS',1,85,100,'HIGHEST'), ('JHS',2,70,84,'HIGHER'), ('JHS',3,65,69,'HIGH'),
 ('JHS',4,60,64,'HIGH AVERAGE'), ('JHS',5,55,59,'AVERAGE'), ('JHS',6,50,54,'LOW AVERAGE'),
 ('JHS',7,45,49,'LOW'), ('JHS',8,40,44,'LOWER'), ('JHS',9,0,39,'LOWEST')
ON CONFLICT (template_code, grade) DO NOTHING;

-- Exact early-years grading bands printed on PDF page 2. The source prints
-- both grade 5 and grade 6 as 40–49. This overlap is deliberately retained.
INSERT INTO grading_bands (template_code, grade, minimum_score, maximum_score, descriptor, source_note) VALUES
 ('EARLY_YEARS',1,80,100,'HIGHEST',NULL), ('EARLY_YEARS',2,70,79,'HIGHER',NULL),
 ('EARLY_YEARS',3,60,69,'HIGH',NULL), ('EARLY_YEARS',4,50,59,'HIGH AVERAGE',NULL),
 ('EARLY_YEARS',5,40,49,'AVERAGE','PDF page 2 prints 40–49 for grade 5.'),
 ('EARLY_YEARS',6,40,49,'LOW AVERAGE','PDF page 2 also prints 40–49 for grade 6; school confirmation required.'),
 ('EARLY_YEARS',7,35,39,'LOW',NULL), ('EARLY_YEARS',8,30,34,'LOWER',NULL),
 ('EARLY_YEARS',9,0,29,'LOWEST',NULL)
ON CONFLICT (template_code, grade) DO NOTHING;

-- Subjects transcribed from the two supplied report-card pages.
INSERT INTO subjects (level_id, code, name, sort_order)
SELECT sl.id, v.code, v.name, v.sort_order
FROM school_levels sl
JOIN (VALUES
 ('EARLY','LITERACY','Literacy',1), ('EARLY','NUMERACY','Numeracy',2),
 ('EARLY','WRITING_SKILLS','Writing Skills',3), ('EARLY','ORALS','Orals',4),
 ('EARLY','CREATIVE_ARTS','Creative Arts',5), ('EARLY','DICTATION','Dictation',6)
) AS v(group_code,code,name,sort_order) ON v.group_code='EARLY'
WHERE sl.code IN ('CRECHE','NURSERY')
ON CONFLICT (level_id, code) DO NOTHING;

INSERT INTO subjects (level_id, code, name, sort_order)
SELECT sl.id, v.code, v.name, v.sort_order
FROM school_levels sl
CROSS JOIN (VALUES
 ('ENGLISH','English Language',1), ('MATHEMATICS','Mathematics',2),
 ('INTEGRATED_SCIENCE','Integrated Science',3), ('SOCIAL_STUDIES','Social Studies',4),
 ('RME','Religious & Moral Education',5), ('TWI','Ghanaian Language (Twi)',6),
 ('COMPUTING','Computing',7), ('CAREER_TECH','Career Technology',8),
 ('CREATIVE_ARTS_DESIGN','Creative Arts & Design',9), ('FRENCH','French',10)
) AS v(code,name,sort_order)
WHERE sl.code='JHS'
ON CONFLICT (level_id, code) DO NOTHING;

-- Primary level is supported in enrolment and subject setup, but no Primary
-- report-card subject list/template was supplied yet.

CREATE TABLE IF NOT EXISTS assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  term_id UUID NOT NULL REFERENCES academic_terms(id) ON DELETE RESTRICT,
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('class_exercise','assignment','quiz','project','test','other')),
  maximum_score NUMERIC(6,2) NOT NULL CHECK (maximum_score > 0),
  weight_points NUMERIC(5,2) NOT NULL CHECK (weight_points > 0 AND weight_points <= 50),
  assessment_date DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','locked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, class_id, subject_id, term_id)
);
CREATE INDEX IF NOT EXISTS assessments_lookup_idx ON assessments(class_id, subject_id, term_id);

CREATE TABLE IF NOT EXISTS assessment_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  score NUMERIC(6,2) NOT NULL CHECK (score >= 0),
  teacher_comment TEXT,
  entered_by UUID NOT NULL REFERENCES school_users(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assessment_id, student_id)
);

CREATE TABLE IF NOT EXISTS exam_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  term_id UUID NOT NULL REFERENCES academic_terms(id) ON DELETE RESTRICT,
  score_out_of_50 NUMERIC(5,2) NOT NULL CHECK (score_out_of_50 BETWEEN 0 AND 50),
  entered_by UUID NOT NULL REFERENCES school_users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, subject_id, term_id)
);

CREATE TABLE IF NOT EXISTS report_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  enrolment_id UUID NOT NULL REFERENCES student_class_enrolments(id) ON DELETE RESTRICT,
  term_id UUID NOT NULL REFERENCES academic_terms(id) ON DELETE RESTRICT,
  template_code TEXT NOT NULL REFERENCES report_card_templates(code) ON DELETE RESTRICT,
  class_teacher_id UUID REFERENCES teachers(id) ON DELETE SET NULL,
  class_position SMALLINT,
  aggregate SMALLINT,
  attendance_present SMALLINT,
  attendance_total SMALLINT,
  conduct TEXT,
  attitude TEXT,
  interest TEXT,
  promoted_to_class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  class_teacher_remarks TEXT,
  headteacher_remarks TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','teacher_submitted','headteacher_approved','returned')),
  grading_review_required BOOLEAN NOT NULL DEFAULT FALSE,
  grading_review_note TEXT,
  submitted_at TIMESTAMPTZ,
  approved_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, term_id),
  CHECK (attendance_present IS NULL OR attendance_present >= 0),
  CHECK (attendance_total IS NULL OR attendance_total >= 0),
  CHECK (attendance_present IS NULL OR attendance_total IS NULL OR attendance_present <= attendance_total)
);
CREATE INDEX IF NOT EXISTS report_cards_class_term_idx ON report_cards(class_id, term_id, status);

CREATE TABLE IF NOT EXISTS report_card_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_card_id UUID NOT NULL REFERENCES report_cards(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  class_score NUMERIC(5,2) CHECK (class_score BETWEEN 0 AND 50),
  exam_score NUMERIC(5,2) CHECK (exam_score BETWEEN 0 AND 50),
  total_score NUMERIC(5,2) CHECK (total_score BETWEEN 0 AND 100),
  position_in_subject SMALLINT,
  grade SMALLINT CHECK (grade BETWEEN 1 AND 9),
  grade_descriptor TEXT,
  remarks TEXT,
  UNIQUE (report_card_id, subject_id)
);

CREATE TABLE IF NOT EXISTS student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  term_id UUID NOT NULL REFERENCES academic_terms(id) ON DELETE RESTRICT,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present','absent','late','excused')),
  recorded_by UUID NOT NULL REFERENCES school_users(id) ON DELETE RESTRICT,
  UNIQUE (student_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS promotion_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  to_academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  source_term_id UUID NOT NULL REFERENCES academic_terms(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_approval','approved','applied','cancelled')),
  created_by UUID NOT NULL REFERENCES school_users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  applied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (from_academic_year_id <> to_academic_year_id)
);

CREATE TABLE IF NOT EXISTS promotion_batch_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES promotion_batches(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  source_enrolment_id UUID NOT NULL REFERENCES student_class_enrolments(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('promote','repeat','hold','graduate')),
  destination_class_id UUID REFERENCES classes(id) ON DELETE RESTRICT,
  reason TEXT,
  UNIQUE (batch_id, student_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID REFERENCES school_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON audit_logs(entity_type, entity_id, created_at DESC);

-- Future examination portal foundation (not exposed in the current app yet).
CREATE TABLE IF NOT EXISTS curriculum_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level_id UUID NOT NULL REFERENCES school_levels(id) ON DELETE RESTRICT,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES academic_years(id) ON DELETE SET NULL,
  term_number SMALLINT CHECK (term_number BETWEEN 1 AND 3),
  strand TEXT,
  sub_strand TEXT,
  topic TEXT NOT NULL,
  learning_outcome TEXT,
  curriculum_reference TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS curriculum_topics_search_idx ON curriculum_topics(subject_id, term_number, topic);

CREATE TABLE IF NOT EXISTS question_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID REFERENCES curriculum_topics(id) ON DELETE SET NULL,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  level_id UUID NOT NULL REFERENCES school_levels(id) ON DELETE RESTRICT,
  question_type TEXT NOT NULL CHECK (question_type IN ('multiple_choice','true_false','short_answer','essay','structured')),
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  prompt TEXT NOT NULL,
  options JSONB,
  correct_answer JSONB,
  marking_guide TEXT,
  default_marks NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (default_marks > 0),
  created_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS question_bank_filters_idx ON question_bank(level_id, subject_id, difficulty, question_type);

CREATE TABLE IF NOT EXISTS examination_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  term_id UUID NOT NULL REFERENCES academic_terms(id) ON DELETE RESTRICT,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  duration_minutes SMALLINT CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  total_marks NUMERIC(7,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','published','completed','archived')),
  created_by UUID NOT NULL REFERENCES school_users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS examination_paper_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id UUID NOT NULL REFERENCES examination_papers(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES question_bank(id) ON DELETE RESTRICT,
  question_snapshot JSONB NOT NULL,
  question_number SMALLINT NOT NULL,
  marks NUMERIC(5,2) NOT NULL CHECK (marks > 0),
  UNIQUE (paper_id, question_number),
  UNIQUE (paper_id, question_id)
);

CREATE TABLE IF NOT EXISTS examination_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id UUID NOT NULL REFERENCES examination_papers(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  marks_obtained NUMERIC(7,2) NOT NULL CHECK (marks_obtained >= 0),
  marked_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES school_users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (paper_id, student_id)
);
