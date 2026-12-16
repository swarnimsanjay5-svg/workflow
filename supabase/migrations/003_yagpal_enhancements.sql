-- Yagpal Incremental Enhancement Migration (Idempotent)
-- Safe to run on top of 001_initial_schema.sql and 002_rls_policies.sql in Supabase SQL Editor.

-- 1. Student School & Class fields
alter table public.students
  add column if not exists school_name text;

alter table public.students
  add column if not exists class_grade text;

-- 2. Recurring Monthly Fee Cycle Plans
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

create index if not exists idx_monthly_fee_plans_active
  on public.monthly_fee_plans (institute_id, is_active);

-- 3. Link Fee Records to Monthly Plans & Normalized Billing Month (YYYY-MM)
alter table public.fee_records
  add column if not exists fee_plan_id uuid references public.monthly_fee_plans(id) on delete set null;

alter table public.fee_records
  add column if not exists billing_month text;

update public.fee_records
set billing_month = to_char(due_date, 'YYYY-MM')
where billing_month is null and due_date is not null;

create unique index if not exists uq_fee_plan_month
  on public.fee_records (fee_plan_id, billing_month)
  where fee_plan_id is not null and billing_month is not null;

create index if not exists idx_fee_records_billing_month
  on public.fee_records (institute_id, billing_month);

-- 4. Ensure helper functions exist (self-contained even if 002_rls_policies.sql was not run yet)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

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

create or replace function public.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.students where profile_id = auth.uid() and is_active = true limit 1;
$$;

-- 5. Updated-at trigger & RLS on monthly_fee_plans
drop trigger if exists trg_monthly_fee_plans_updated_at on public.monthly_fee_plans;
create trigger trg_monthly_fee_plans_updated_at
  before update on public.monthly_fee_plans
  for each row execute function public.set_updated_at();

alter table public.monthly_fee_plans enable row level security;

drop policy if exists "Owners can manage monthly fee plans" on public.monthly_fee_plans;
create policy "Owners can manage monthly fee plans"
  on public.monthly_fee_plans for all
  using (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER')
  with check (institute_id = public.current_user_institute_id() and public.current_user_role() = 'OWNER');

drop policy if exists "Students can view own monthly fee plans" on public.monthly_fee_plans;
create policy "Students can view own monthly fee plans"
  on public.monthly_fee_plans for select
  using (student_id = public.current_student_id());
