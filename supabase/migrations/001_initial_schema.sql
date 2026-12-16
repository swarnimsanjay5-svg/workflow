-- Yagpal Initial PostgreSQL Schema for Supabase
-- Run this in Supabase Dashboard -> SQL Editor (Step 1 of 2)

create extension if not exists "pgcrypto";

-- 1. Institutes (supports future multi-institute expansion)
create table if not exists public.institutes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  phone text,
  email text,
  address text,
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User Profiles (1-to-1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  institute_id uuid not null references public.institutes(id) on delete restrict,
  role text not null check (role in ('OWNER', 'TEACHER', 'STUDENT')),
  login_id text not null,
  auth_email text not null unique,
  full_name text not null,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institute_id, login_id)
);

-- 3. Teachers
create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  profile_id uuid unique references public.profiles(id) on delete set null,
  teacher_code text not null,
  full_name text not null,
  phone text not null,
  email text,
  subjects text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institute_id, teacher_code)
);

-- 4. Students
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  profile_id uuid unique references public.profiles(id) on delete set null,
  student_code text not null,
  full_name text not null,
  phone text not null,
  parent_name text not null,
  parent_phone text not null,
  email text,
  school_name text,
  class_grade text,
  admission_date date not null default current_date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institute_id, student_code)
);

-- 5. Batches
create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  name text not null,
  course_or_class text not null,
  description text,
  timing text not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ARCHIVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institute_id, name)
);

-- 6. Batch <-> Student Enrollment History (preserves history when students move batches)
create table if not exists public.batch_students (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  enrolled_at timestamptz not null default now(),
  left_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_active_batch_student
  on public.batch_students (batch_id, student_id)
  where is_active = true;

-- 7. Batch <-> Teacher Subject Assignments (prevents duplicate subject assignments)
create table if not exists public.batch_teachers (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  subject text not null,
  is_active boolean not null default true,
  assigned_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists uq_active_batch_teacher_subject
  on public.batch_teachers (batch_id, teacher_id, lower(subject))
  where is_active = true;

-- 8. Monthly Fee Cycle Plans (recurring monthly billing per student & optional batch)
create table if not exists public.monthly_fee_plans (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete set null,
  monthly_amount numeric(12, 2) not null check (monthly_amount > 0),
  billing_day integer not null default 5 check (billing_day >= 1 and billing_day <= 28),
  start_month text not null check (start_month ~ '^\d{4}-\d{2}$'),
  last_generated_month text check (last_generated_month is null or last_generated_month ~ '^\d{4}-\d{2}$'),
  is_active boolean not null default true,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_active_monthly_fee_plan
  on public.monthly_fee_plans (student_id, coalesce(batch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where is_active = true;

-- 9. Fee Records (billing periods per student/batch)
create table if not exists public.fee_records (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  batch_id uuid references public.batches(id) on delete set null,
  fee_plan_id uuid references public.monthly_fee_plans(id) on delete set null,
  billing_month text,
  billing_period text not null,
  fee_type text not null default 'MONTHLY' check (fee_type in ('MONTHLY', 'COURSE', 'CUSTOM')),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0),
  due_date date not null,
  status text not null default 'PENDING' check (status in ('PAID', 'PARTIALLY_PAID', 'PENDING', 'OVERDUE')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_fee_plan_month
  on public.fee_records (fee_plan_id, billing_month)
  where fee_plan_id is not null and billing_month is not null;

-- 9. Payments (multiple payment transactions per fee_record)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  fee_record_id uuid not null references public.fee_records(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0),
  payment_date timestamptz not null default now(),
  payment_method text not null check (payment_method in ('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'OTHER')),
  reference_note text,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Classes (scheduled, in-progress, completed, cancelled)
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  subject text not null,
  class_date date not null,
  start_time time not null,
  end_time time not null,
  topic text not null,
  description text,
  meet_link text,
  status text not null default 'SCHEDULED' check (status in ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  actual_start_at timestamptz,
  actual_end_at timestamptz,
  actual_duration_minutes integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);

-- 11. Attendance (one record per student per class)
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  class_id uuid not null references public.classes(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  status text not null check (status in ('PRESENT', 'ABSENT')),
  marked_by uuid references public.profiles(id) on delete set null,
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, student_id)
);

-- 12. Tests
create table if not exists public.tests (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  subject text not null,
  title text not null,
  test_date date not null,
  start_time time not null,
  max_marks numeric(7, 2) not null check (max_marks > 0),
  syllabus text,
  instructions text,
  status text not null default 'UPCOMING' check (status in ('UPCOMING', 'COMPLETED', 'CANCELLED')),
  is_notice_published boolean not null default true,
  results_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 13. Test Results
create table if not exists public.test_results (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  test_id uuid not null references public.tests(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  marks_obtained numeric(7, 2) not null check (marks_obtained >= 0),
  remarks text,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED')),
  entered_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (test_id, student_id)
);

-- 14. In-App Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  recipient_profile_id uuid not null references public.profiles(id) on delete cascade,
  recipient_role text not null check (recipient_role in ('OWNER', 'TEACHER', 'STUDENT')),
  type text not null,
  title text not null,
  message text not null,
  link_path text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 15. Audit Logs (immutable trail for attendance, payments, and admin actions)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  reason text,
  created_at timestamptz not null default now()
);

-- Helpful Indexes for Query Performance
create index if not exists idx_profiles_institute_role on public.profiles (institute_id, role);
create index if not exists idx_batch_students_student on public.batch_students (student_id, is_active);
create index if not exists idx_batch_teachers_teacher on public.batch_teachers (teacher_id, is_active);
create index if not exists idx_monthly_fee_plans_active on public.monthly_fee_plans (institute_id, is_active);
create index if not exists idx_fee_records_student_status on public.fee_records (student_id, status, due_date);
create index if not exists idx_fee_records_billing_month on public.fee_records (institute_id, billing_month);
create index if not exists idx_classes_batch_date on public.classes (batch_id, class_date, status);
create index if not exists idx_attendance_student on public.attendance (student_id, batch_id);
create index if not exists idx_tests_batch_date on public.tests (batch_id, test_date, status);
create index if not exists idx_notifications_recipient on public.notifications (recipient_profile_id, is_read, created_at desc);
create index if not exists idx_audit_logs_institute_created on public.audit_logs (institute_id, created_at desc);

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_institutes_updated_at on public.institutes;
create trigger trg_institutes_updated_at before update on public.institutes for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

drop trigger if exists trg_teachers_updated_at on public.teachers;
create trigger trg_teachers_updated_at before update on public.teachers for each row execute function public.set_updated_at();

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at before update on public.students for each row execute function public.set_updated_at();

drop trigger if exists trg_batches_updated_at on public.batches;
create trigger trg_batches_updated_at before update on public.batches for each row execute function public.set_updated_at();

drop trigger if exists trg_monthly_fee_plans_updated_at on public.monthly_fee_plans;
create trigger trg_monthly_fee_plans_updated_at before update on public.monthly_fee_plans for each row execute function public.set_updated_at();

drop trigger if exists trg_fee_records_updated_at on public.fee_records;
create trigger trg_fee_records_updated_at before update on public.fee_records for each row execute function public.set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before update on public.payments for each row execute function public.set_updated_at();

drop trigger if exists trg_classes_updated_at on public.classes;
create trigger trg_classes_updated_at before update on public.classes for each row execute function public.set_updated_at();

drop trigger if exists trg_attendance_updated_at on public.attendance;
create trigger trg_attendance_updated_at before update on public.attendance for each row execute function public.set_updated_at();

drop trigger if exists trg_tests_updated_at on public.tests;
create trigger trg_tests_updated_at before update on public.tests for each row execute function public.set_updated_at();

drop trigger if exists trg_test_results_updated_at on public.test_results;
create trigger trg_test_results_updated_at before update on public.test_results for each row execute function public.set_updated_at();
