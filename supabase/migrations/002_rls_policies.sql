-- CoachFlow Row Level Security (RLS) Policies for Supabase
-- Run this in Supabase Dashboard -> SQL Editor AFTER 001_initial_schema.sql (Step 2 of 2)

-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active = true limit 1;
$$;

create or replace function public.current_user_institute_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select institute_id from public.profiles where id = auth.uid() and is_active = true limit 1;
$$;

create or replace function public.current_teacher_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.teachers where profile_id = auth.uid() and is_active = true limit 1;
$$;

create or replace function public.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.students where profile_id = auth.uid() and is_active = true limit 1;
$$;

-- Enable RLS on every table
alter table public.institutes enable row level security;
alter table public.profiles enable row level security;
alter table public.teachers enable row level security;
alter table public.students enable row level security;
alter table public.batches enable row level security;
alter table public.batch_students enable row level security;
alter table public.batch_teachers enable row level security;
alter table public.monthly_fee_plans enable row level security;
alter table public.fee_records enable row level security;
alter table public.payments enable row level security;
alter table public.classes enable row level security;
alter table public.attendance enable row level security;
alter table public.tests enable row level security;
alter table public.test_results enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- INSTITUTES
create policy "Institute members can view own institute"
  on public.institutes for select
  using (id = public.current_user_institute_id());

create policy "Owners can update own institute"
  on public.institutes for update
  using (id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

-- PROFILES
create policy "Users can view own profile"
  on public.profiles for select
  using (id = auth.uid());

create policy "Owners can manage institute profiles"
  on public.profiles for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

-- TEACHERS
create policy "Owners can manage institute teachers"
  on public.teachers for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can view own record"
  on public.teachers for select
  using (profile_id = auth.uid());

create policy "Students can view teachers in their active batches"
  on public.teachers for select
  using (
    public.current_user_role() = 'STUDENT'
    and exists (
      select 1
      from public.batch_teachers bt
      join public.batch_students bs on bs.batch_id = bt.batch_id
      where bt.teacher_id = teachers.id
        and bt.is_active = true
        and bs.student_id = public.current_student_id()
        and bs.is_active = true
    )
  );

-- STUDENTS
create policy "Owners can manage institute students"
  on public.students for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can view students in assigned batches"
  on public.students for select
  using (
    public.current_user_role() = 'TEACHER'
    and exists (
      select 1
      from public.batch_students bs
      join public.batch_teachers bt on bt.batch_id = bs.batch_id
      where bs.student_id = students.id
        and bs.is_active = true
        and bt.teacher_id = public.current_teacher_id()
        and bt.is_active = true
    )
  );

create policy "Students can view own student record"
  on public.students for select
  using (profile_id = auth.uid());

-- BATCHES
create policy "Owners can manage institute batches"
  on public.batches for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can view assigned batches"
  on public.batches for select
  using (
    public.current_user_role() = 'TEACHER'
    and exists (
      select 1 from public.batch_teachers bt
      where bt.batch_id = batches.id
        and bt.teacher_id = public.current_teacher_id()
        and bt.is_active = true
    )
  );

create policy "Students can view own enrolled batches"
  on public.batches for select
  using (
    public.current_user_role() = 'STUDENT'
    and exists (
      select 1 from public.batch_students bs
      where bs.batch_id = batches.id
        and bs.student_id = public.current_student_id()
    )
  );

-- BATCH_STUDENTS
create policy "Owners can manage batch enrollments"
  on public.batch_students for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can view enrollments for assigned batches"
  on public.batch_students for select
  using (
    public.current_user_role() = 'TEACHER'
    and exists (
      select 1 from public.batch_teachers bt
      where bt.batch_id = batch_students.batch_id
        and bt.teacher_id = public.current_teacher_id()
        and bt.is_active = true
    )
  );

create policy "Students can view own enrollment history"
  on public.batch_students for select
  using (student_id = public.current_student_id());

-- BATCH_TEACHERS
create policy "Owners can manage batch teacher assignments"
  on public.batch_teachers for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can view own batch assignments"
  on public.batch_teachers for select
  using (teacher_id = public.current_teacher_id());

create policy "Students can view teachers assigned to their batches"
  on public.batch_teachers for select
  using (
    public.current_user_role() = 'STUDENT'
    and exists (
      select 1 from public.batch_students bs
      where bs.batch_id = batch_teachers.batch_id
        and bs.student_id = public.current_student_id()
        and bs.is_active = true
    )
  );

-- MONTHLY FEE PLANS (Owner full control, Student read-only own plans, Teacher NO access)
drop policy if exists "Owners can manage monthly fee plans" on public.monthly_fee_plans;
create policy "Owners can manage monthly fee plans"
  on public.monthly_fee_plans for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

drop policy if exists "Students can view own monthly fee plans" on public.monthly_fee_plans;
create policy "Students can view own monthly fee plans"
  on public.monthly_fee_plans for select
  using (student_id = public.current_student_id());

-- FEE_RECORDS (Owner full control, Student read-only own records, Teacher NO access)
create policy "Owners can manage fee records"
  on public.fee_records for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Students can view own fee records"
  on public.fee_records for select
  using (student_id = public.current_student_id());

-- PAYMENTS (Owner full control, Student read-only own payments, Teacher NO access)
create policy "Owners can manage payments"
  on public.payments for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Students can view own payments"
  on public.payments for select
  using (student_id = public.current_student_id());

-- CLASSES
create policy "Owners can manage all institute classes"
  on public.classes for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can manage own classes in assigned batches"
  on public.classes for all
  using (
    public.current_user_role() = 'TEACHER'
    and teacher_id = public.current_teacher_id()
    and exists (
      select 1 from public.batch_teachers bt
      where bt.batch_id = classes.batch_id
        and bt.teacher_id = public.current_teacher_id()
        and bt.is_active = true
    )
  )
  with check (
    public.current_user_role() = 'TEACHER'
    and teacher_id = public.current_teacher_id()
    and exists (
      select 1 from public.batch_teachers bt
      where bt.batch_id = classes.batch_id
        and bt.teacher_id = public.current_teacher_id()
        and bt.is_active = true
    )
  );

create policy "Students can view classes for enrolled batches"
  on public.classes for select
  using (
    public.current_user_role() = 'STUDENT'
    and exists (
      select 1 from public.batch_students bs
      where bs.batch_id = classes.batch_id
        and bs.student_id = public.current_student_id()
        and bs.is_active = true
    )
  );

-- ATTENDANCE
create policy "Owners can manage institute attendance"
  on public.attendance for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can manage attendance for own classes"
  on public.attendance for all
  using (
    public.current_user_role() = 'TEACHER'
    and exists (
      select 1 from public.classes c
      where c.id = attendance.class_id
        and c.teacher_id = public.current_teacher_id()
    )
  )
  with check (
    public.current_user_role() = 'TEACHER'
    and exists (
      select 1 from public.classes c
      where c.id = attendance.class_id
        and c.teacher_id = public.current_teacher_id()
    )
  );

create policy "Students can view own attendance"
  on public.attendance for select
  using (student_id = public.current_student_id());

-- TESTS
create policy "Owners can manage institute tests"
  on public.tests for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can manage tests for assigned batches"
  on public.tests for all
  using (
    public.current_user_role() = 'TEACHER'
    and teacher_id = public.current_teacher_id()
    and exists (
      select 1 from public.batch_teachers bt
      where bt.batch_id = tests.batch_id
        and bt.teacher_id = public.current_teacher_id()
        and bt.is_active = true
    )
  )
  with check (
    public.current_user_role() = 'TEACHER'
    and teacher_id = public.current_teacher_id()
    and exists (
      select 1 from public.batch_teachers bt
      where bt.batch_id = tests.batch_id
        and bt.teacher_id = public.current_teacher_id()
        and bt.is_active = true
    )
  );

create policy "Students can view published test notices for enrolled batches"
  on public.tests for select
  using (
    public.current_user_role() = 'STUDENT'
    and is_notice_published = true
    and exists (
      select 1 from public.batch_students bs
      where bs.batch_id = tests.batch_id
        and bs.student_id = public.current_student_id()
        and bs.is_active = true
    )
  );

-- TEST RESULTS
create policy "Owners can manage test results"
  on public.test_results for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Teachers can manage results for own tests"
  on public.test_results for all
  using (
    public.current_user_role() = 'TEACHER'
    and exists (
      select 1 from public.tests t
      where t.id = test_results.test_id
        and t.teacher_id = public.current_teacher_id()
    )
  )
  with check (
    public.current_user_role() = 'TEACHER'
    and exists (
      select 1 from public.tests t
      where t.id = test_results.test_id
        and t.teacher_id = public.current_teacher_id()
    )
  );

create policy "Students can view own published test results only"
  on public.test_results for select
  using (
    student_id = public.current_student_id()
    and status = 'PUBLISHED'
    and exists (
      select 1 from public.tests t
      where t.id = test_results.test_id
        and t.results_published = true
    )
  );

-- NOTIFICATIONS
create policy "Users can view and mark read own notifications"
  on public.notifications for select
  using (recipient_profile_id = auth.uid());

create policy "Users can update own notification read status"
  on public.notifications for update
  using (recipient_profile_id = auth.uid())
  with check (recipient_profile_id = auth.uid());

create policy "Owners can insert institute notifications"
  on public.notifications for insert
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

-- AUDIT LOGS (append-only)
create policy "Owners can view institute audit logs"
  on public.audit_logs for select
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

create policy "Authenticated users can append audit logs for own institute"
  on public.audit_logs for insert
  with check (institute_id = public.current_user_institute_id() and actor_profile_id = auth.uid());
