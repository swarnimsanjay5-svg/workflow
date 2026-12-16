import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CalendarDays,
  Check,
  Copy,
  Edit3,
  Layers,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  computeDueDateForMonth,
  currentIstMonth,
  formatBillingPeriodLabel,
  formatInr,
  formatIstDate,
  formatIstDateTime,
  inferBillingMonth,
  todayIstDate,
} from '../../shared/coachflowRules.ts';
import type {
  BatchSummary,
  FeeCycleRenewalResult,
  FeeRecordView,
  FeeStatus,
  FeeType,
  MonthlyFeePlanView,
  PaymentMethod,
  PaymentRecord,
  StudentRecord,
} from '../../shared/types.ts';
import { FeeCalendarView, SeparateMonthsBar } from '../shared/FeeCalendarAndMonths.tsx';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

const inputCls =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]';

const YAGPAL_003_MIGRATION_SQL = `-- Yagpal Monthly Fee Cycle & Student Fields Migration
alter table public.students
  add column if not exists school_name text;

alter table public.students
  add column if not exists class_grade text;

create table if not exists public.monthly_fee_plans (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete set null,
  monthly_amount numeric(12, 2) not null check (monthly_amount > 0),
  billing_day integer not null default 5 check (billing_day >= 1 and billing_day <= 28),
  start_month text not null check (start_month ~ '^\\d{4}-\\d{2}$'),
  last_generated_month text check (last_generated_month is null or last_generated_month ~ '^\\d{4}-\\d{2}$'),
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
  using (student_id = public.current_student_id());`;

type FeeSectionTab = 'CYCLES' | 'CALENDAR';
type BillingMode = 'MONTHLY_CYCLE' | 'ONE_TIME';

type DeleteConfirmationTarget =
  | { kind: 'FEE'; fee: FeeRecordView }
  | { kind: 'PAYMENT'; payment: PaymentRecord; studentName: string }
  | { kind: 'PLAN'; plan: MonthlyFeePlanView };

export function OwnerFeesView() {
  const { accessToken } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<FeeSectionTab>('CYCLES');
  const [fees, setFees] = useState<FeeRecordView[]>([]);
  const [feePlans, setFeePlans] = useState<MonthlyFeePlanView[]>([]);
  const [schemaSupportsPlans, setSchemaSupportsPlans] = useState(true);
  const [showMigrationSql, setShowMigrationSql] = useState(true);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [batches, setBatches] = useState<BatchSummary[]>([]);

  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | FeeStatus>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  // Unified Add / Edit Billing Builder (Monthly Cycle OR One-Time Fee)
  const initialMonth = currentIstMonth();
  const [showBuilder, setShowBuilder] = useState(false);
  const [billingMode, setBillingMode] = useState<BillingMode>('MONTHLY_CYCLE');
  const [editingPlan, setEditingPlan] = useState<MonthlyFeePlanView | null>(null);
  const [builderStudentId, setBuilderStudentId] = useState('');
  const [builderBatchId, setBuilderBatchId] = useState('');
  const [builderAmount, setBuilderAmount] = useState('');
  const [builderNotes, setBuilderNotes] = useState('');
  // Monthly Cycle specific fields
  const [planBillingDay, setPlanBillingDay] = useState('5');
  const [planStartMonth, setPlanStartMonth] = useState(initialMonth);
  // One-Time Fee specific fields
  const [oneTimeCategory, setOneTimeCategory] = useState<FeeType>('CUSTOM');
  const [oneTimeLabel, setOneTimeLabel] = useState('Course / Admission Fee');
  const [oneTimeDueDate, setOneTimeDueDate] = useState(todayIstDate());
  const [savingBuilder, setSavingBuilder] = useState(false);

  // Edit fee invoice modal
  const [editingFee, setEditingFee] = useState<FeeRecordView | null>(null);
  const [editFeeBatchId, setEditFeeBatchId] = useState('');
  const [editFeeMonth, setEditFeeMonth] = useState('');
  const [editFeePeriod, setEditFeePeriod] = useState('');
  const [editFeeType, setEditFeeType] = useState<FeeType>('MONTHLY');
  const [editFeeAmount, setEditFeeAmount] = useState('');
  const [editFeeDueDate, setEditFeeDueDate] = useState('');
  const [editFeeNotes, setEditFeeNotes] = useState('');

  // Quick Record Payment modal
  const [payingFee, setPayingFee] = useState<FeeRecordView | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payRef, setPayRef] = useState('');

  // Edit payment modal (with mandatory audit reason)
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editMethod, setEditMethod] = useState<PaymentMethod>('UPI');
  const [editRef, setEditRef] = useState('');
  const [editReason, setEditReason] = useState('');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmationTarget | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [fRes, sRes, bRes] = await Promise.all([
      apiRequest<{
        fees: FeeRecordView[];
        feePlans?: MonthlyFeePlanView[];
        schemaSupportsPlans?: boolean;
      }>('/api/owner/fees', { accessToken }),
      apiRequest<{ students: StudentRecord[] }>('/api/owner/students', { accessToken }),
      apiRequest<{ batches: BatchSummary[] }>('/api/owner/batches', { accessToken }),
    ]);
    if (fRes.ok && fRes.data) {
      setFees(fRes.data.fees ?? []);
      setFeePlans(fRes.data.feePlans ?? []);
      setSchemaSupportsPlans(fRes.data.schemaSupportsPlans !== false);
    }
    if (sRes.ok && sRes.data) setStudents(sRes.data.students);
    if (bRes.ok && bRes.data) setBatches(bRes.data.batches);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const copyMigrationSql = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(YAGPAL_003_MIGRATION_SQL);
      } else {
        throw new Error('Clipboard unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = YAGPAL_003_MIGRATION_SQL;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setSqlCopied(true);
    showToast({
      type: 'success',
      title: 'SQL copied to clipboard',
      message: 'Paste into Supabase SQL Editor and click Run.',
    });
    window.setTimeout(() => setSqlCopied(false), 3000);
  };

  const openUnifiedBuilder = (mode: BillingMode = 'MONTHLY_CYCLE') => {
    setEditingPlan(null);
    setBillingMode(mode);
    setBuilderStudentId('');
    setBuilderBatchId(
      selectedBatchFilter !== 'ALL' && selectedBatchFilter !== 'UNASSIGNED'
        ? selectedBatchFilter
        : '',
    );
    setBuilderAmount('');
    setBuilderNotes('');
    setPlanBillingDay('5');
    setPlanStartMonth(currentIstMonth());
    setOneTimeCategory('CUSTOM');
    setOneTimeLabel('One-Time / Course Fee');
    setOneTimeDueDate(todayIstDate());
    setShowBuilder(true);
    setActiveTab('CYCLES');
  };

  const openEditPlan = (p: MonthlyFeePlanView) => {
    setEditingPlan(p);
    setBillingMode('MONTHLY_CYCLE');
    setBuilderStudentId(p.studentId);
    setBuilderBatchId(p.batchId ?? '');
    setBuilderAmount(String(p.monthlyAmount));
    setPlanBillingDay(String(p.billingDay));
    setPlanStartMonth(p.startMonth);
    setBuilderNotes(p.notes ?? '');
    setShowBuilder(true);
    setActiveTab('CYCLES');
  };

  const openEditFeeModal = (f: FeeRecordView) => {
    setEditingFee(f);
    setEditFeeBatchId(f.batchId ?? '');
    setEditFeeMonth(f.billingMonth || inferBillingMonth(f.billingPeriod, f.dueDate));
    setEditFeePeriod(f.billingPeriod);
    setEditFeeType(f.feeType);
    setEditFeeAmount(String(f.totalAmount));
    setEditFeeDueDate(f.dueDate);
    setEditFeeNotes(f.notes ?? '');
  };

  const handleSaveBuilder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const amt = Number(builderAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', text: 'Enter a valid fee amount.' });
      return;
    }

    setSavingBuilder(true);
    try {
      if (editingPlan) {
        const res = await apiRequest(`/api/owner/fee-plans/${editingPlan.id}`, {
          method: 'PATCH',
          accessToken,
          body: JSON.stringify({
            batchId: builderBatchId || null,
            monthlyAmount: amt,
            billingDay: Number(planBillingDay),
            startMonth: planStartMonth,
            notes: builderNotes || null,
          }),
        });
        if (!res.ok) {
          setFeedback({ type: 'error', text: res.error ?? 'Failed to update monthly cycle.' });
          showToast({ type: 'error', title: 'Update failed', message: res.error });
          return;
        }
        setFeedback({
          type: 'success',
          text: `Updated monthly cycle for ${editingPlan.studentName}.`,
        });
        showToast({ type: 'success', title: 'Monthly cycle updated' });
      } else if (billingMode === 'MONTHLY_CYCLE') {
        const res = await apiRequest<{ renewal?: FeeCycleRenewalResult }>('/api/owner/fee-plans', {
          method: 'POST',
          accessToken,
          body: JSON.stringify({
            studentId: builderStudentId,
            batchId: builderBatchId || null,
            monthlyAmount: amt,
            billingDay: Number(planBillingDay),
            startMonth: planStartMonth,
            isActive: true,
            notes: builderNotes || null,
          }),
        });
        if (!res.ok) {
          if (
            res.error?.includes('003_yagpal_enhancements') ||
            res.error?.includes('monthly_fee_plans')
          ) {
            setSchemaSupportsPlans(false);
            setShowMigrationSql(true);
          }
          setFeedback({ type: 'error', text: res.error ?? 'Failed to activate monthly cycle.' });
          showToast({ type: 'error', title: 'Monthly cycle error', message: res.error });
          return;
        }
        const generated = res.data?.renewal?.generatedInvoices ?? 0;
        const msg =
          generated > 0
            ? `Monthly cycle activated and ${generated} monthly bill(s) generated automatically.`
            : 'Monthly cycle activated. Bills will auto-generate on the selected start month.';
        setFeedback({ type: 'success', text: msg });
        showToast({ type: 'success', title: 'Monthly cycle created', message: msg });
      } else {
        const resolvedMonth = oneTimeDueDate ? oneTimeDueDate.slice(0, 7) : currentIstMonth();
        const res = await apiRequest('/api/owner/fees', {
          method: 'POST',
          accessToken,
          body: JSON.stringify({
            studentId: builderStudentId,
            batchId: builderBatchId || null,
            billingMonth: resolvedMonth,
            billingPeriod: oneTimeLabel.trim() || formatBillingPeriodLabel(resolvedMonth),
            feeType: oneTimeCategory,
            totalAmount: amt,
            dueDate: oneTimeDueDate,
            notes: builderNotes || null,
          }),
        });
        if (!res.ok) {
          setFeedback({ type: 'error', text: res.error ?? 'Failed to add one-time fee.' });
          showToast({ type: 'error', title: 'Could not add fee', message: res.error });
          return;
        }
        setFeedback({ type: 'success', text: `One-time fee "${oneTimeLabel}" created and student notified.` });
        showToast({ type: 'success', title: 'One-time fee created', message: formatInr(amt) });
      }

      setShowBuilder(false);
      setEditingPlan(null);
      await loadAll();
    } finally {
      setSavingBuilder(false);
    }
  };

  const handleUpdateFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFee) return;
    setFeedback(null);

    const amt = Number(editFeeAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', text: 'Enter a valid total fee amount.' });
      return;
    }

    const res = await apiRequest(`/api/owner/fees/${editingFee.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({
        batchId: editFeeBatchId || null,
        billingMonth: editFeeMonth || null,
        billingPeriod: editFeePeriod,
        feeType: editFeeType,
        totalAmount: amt,
        dueDate: editFeeDueDate,
        notes: editFeeNotes || null,
      }),
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to update entry.' });
      showToast({ type: 'error', title: 'Update failed', message: res.error });
      return;
    }

    setEditingFee(null);
    setFeedback({ type: 'success', text: `Updated entry for ${editingFee.studentName}.` });
    showToast({ type: 'success', title: 'Entry updated', message: editFeePeriod });
    await loadAll();
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingFee) return;
    setFeedback(null);
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', text: 'Enter a valid payment amount.' });
      return;
    }

    const res = await apiRequest(`/api/owner/fees/${payingFee.id}/payments`, {
      method: 'POST',
      accessToken,
      body: JSON.stringify({
        amount: amt,
        paymentMethod: payMethod,
        referenceNote: payRef || null,
      }),
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Payment failed.' });
      showToast({ type: 'error', title: 'Payment failed', message: res.error });
      return;
    }

    setPayingFee(null);
    setPayAmount('');
    setPayRef('');
    setFeedback({ type: 'success', text: 'Payment recorded successfully.' });
    showToast({ type: 'success', title: 'Payment recorded', message: formatInr(amt) });
    await loadAll();
  };

  const handleEditPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayment) return;
    setFeedback(null);

    const res = await apiRequest(`/api/owner/payments/${editingPayment.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({
        amount: Number(editAmount),
        paymentMethod: editMethod,
        referenceNote: editRef || null,
        reason: editReason,
      }),
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to update payment.' });
      showToast({ type: 'error', title: 'Correction failed', message: res.error });
      return;
    }

    setEditingPayment(null);
    setEditReason('');
    setFeedback({ type: 'success', text: 'Payment updated and logged.' });
    showToast({ type: 'success', title: 'Payment updated' });
    await loadAll();
  };

  const handleMarkPaid = async (fee: FeeRecordView) => {
    setFeedback(null);
    const res = await apiRequest<{ message: string }>(`/api/owner/fees/${fee.id}/mark-paid`, {
      method: 'POST',
      accessToken,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to mark paid.' });
      showToast({ type: 'error', title: 'Failed to mark paid', message: res.error });
      return;
    }
    const msg = res.data?.message ?? 'Marked paid.';
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Marked Paid', message: fee.studentName });
    await loadAll();
  };

  const handleTogglePlanActive = async (plan: MonthlyFeePlanView) => {
    const res = await apiRequest(`/api/owner/fee-plans/${plan.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ isActive: !plan.isActive }),
    });
    if (res.ok) {
      const msg = `Monthly cycle for ${plan.studentName} ${!plan.isActive ? 'resumed' : 'paused'}.`;
      setFeedback({ type: 'success', text: msg });
      showToast({ type: 'success', title: !plan.isActive ? 'Cycle resumed' : 'Cycle paused' });
      await loadAll();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingTarget(true);
    setFeedback(null);

    try {
      if (deleteTarget.kind === 'FEE') {
        const res = await apiRequest(`/api/owner/fees/${deleteTarget.fee.id}`, {
          method: 'DELETE',
          accessToken,
        });
        if (!res.ok) {
          setFeedback({ type: 'error', text: res.error ?? 'Could not remove entry.' });
          showToast({ type: 'error', title: 'Delete failed', message: res.error });
          return;
        }
        setFeedback({
          type: 'success',
          text: `Removed fee entry (${deleteTarget.fee.billingPeriod}) for ${deleteTarget.fee.studentName}.`,
        });
        showToast({ type: 'success', title: 'Fee entry removed' });
      } else if (deleteTarget.kind === 'PAYMENT') {
        const res = await apiRequest(`/api/owner/payments/${deleteTarget.payment.id}`, {
          method: 'DELETE',
          accessToken,
        });
        if (!res.ok) {
          setFeedback({ type: 'error', text: res.error ?? 'Could not remove payment.' });
          showToast({ type: 'error', title: 'Delete failed', message: res.error });
          return;
        }
        setFeedback({
          type: 'success',
          text: `Removed payment of ${formatInr(deleteTarget.payment.amount)} for ${deleteTarget.studentName}.`,
        });
        showToast({ type: 'success', title: 'Payment entry removed' });
      } else if (deleteTarget.kind === 'PLAN') {
        const res = await apiRequest(`/api/owner/fee-plans/${deleteTarget.plan.id}`, {
          method: 'DELETE',
          accessToken,
        });
        if (!res.ok) {
          setFeedback({ type: 'error', text: res.error ?? 'Could not remove cycle.' });
          showToast({ type: 'error', title: 'Delete failed', message: res.error });
          return;
        }
        setFeedback({
          type: 'success',
          text: `Removed monthly cycle for ${deleteTarget.plan.studentName}.`,
        });
        showToast({ type: 'success', title: 'Monthly cycle removed' });
      }

      setDeleteTarget(null);
      await loadAll();
    } finally {
      setDeletingTarget(false);
    }
  };

  const handleRunOverdueCheck = async () => {
    setFeedback(null);
    const res = await apiRequest<{ markedOverdue: number; remindersSent: number }>(
      '/api/owner/fees/run-overdue-check',
      { method: 'POST', accessToken },
    );
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to run overdue check.' });
      showToast({ type: 'error', title: 'Overdue check failed', message: res.error });
      return;
    }
    const msg = `Overdue sweep complete: ${res.data?.markedOverdue ?? 0} overdue, ${res.data?.remindersSent ?? 0} notified.`;
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Overdue check complete', message: msg });
    await loadAll();
  };

  const handleRenewMonthlyCycles = async () => {
    setFeedback(null);
    const res = await apiRequest<FeeCycleRenewalResult>('/api/owner/fees/renew-monthly-cycle', {
      method: 'POST',
      accessToken,
    });
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to sync monthly cycles.' });
      showToast({ type: 'error', title: 'Sync failed', message: res.error });
      return;
    }
    if (res.data.schemaAvailable === false) {
      setSchemaSupportsPlans(false);
      setShowMigrationSql(true);
      setActiveTab('CYCLES');
      setFeedback({
        type: 'error',
        text: 'Monthly fee cycle table needs one-time SQL setup in Supabase. Copy and run the SQL below.',
      });
      return;
    }
    setSchemaSupportsPlans(true);
    const msg = `Synced ${res.data.checkedPlans} active cycle(s); generated ${res.data.generatedInvoices} bill(s) through ${formatBillingPeriodLabel(res.data.currentMonth)}.`;
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Monthly cycle synced', message: msg });
    await loadAll();
  };

  const matchesBatchSelection = (batchId: string | null) => {
    if (selectedBatchFilter === 'ALL') return true;
    if (selectedBatchFilter === 'UNASSIGNED') return !batchId;
    return batchId === selectedBatchFilter;
  };

  const batchScopedFeePlans = feePlans.filter((p) => matchesBatchSelection(p.batchId));
  const batchScopedFees = fees.filter((f) => matchesBatchSelection(f.batchId));
  const unassignedFeesCount = fees.filter((f) => !f.batchId).length;
  const activeSelectedBatch = batches.find((b) => b.id === selectedBatchFilter);

  const visibleFees = batchScopedFees.filter((f) => {
    if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
    const m = f.billingMonth || inferBillingMonth(f.billingPeriod, f.dueDate);
    if (selectedMonth !== 'ALL' && m !== selectedMonth) return false;
    const q = search.trim().toLowerCase();
    if (q) {
      const hay = `${f.studentName} ${f.studentCode} ${f.batchName ?? ''} ${f.billingPeriod}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const selectedStudentForBuilder = students.find((s) => s.id === builderStudentId);
  const activePlansCount = batchScopedFeePlans.filter((p) => p.isActive).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Monthly Cycles &amp; Payments
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Simple billing built around auto-renewing monthly cycles, one-time fees, quick payments,
            and entry management.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleRenewMonthlyCycles()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-[#00E599] dark:hover:border-[#00E599]/40 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Sync New Month</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRunOverdueCheck()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-[#00E599]/40 whitespace-nowrap"
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>Overdue Check</span>
          </button>
          <button
            type="button"
            onClick={() =>
              showBuilder ? setShowBuilder(false) : openUnifiedBuilder('MONTHLY_CYCLE')
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showBuilder ? 'Close Form' : 'Add Cycle / Fee'}</span>
          </button>
        </div>
      </div>

      {/* Streamlined 2-Tab Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1 w-fit dark:bg-[#070B09] dark:border dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setActiveTab('CYCLES')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'CYCLES'
              ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
              : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <Repeat className="h-3.5 w-3.5" />
          <span>Monthly Cycles &amp; Bills ({activePlansCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('CALENDAR')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'CALENDAR'
              ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
              : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <CalendarDays className="h-3.5 w-3.5" />
          <span>Fee Calendar</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00E599]/40 dark:bg-[#00E599]/10 dark:text-[#00E599]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Batch-Wise Payment Selection Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
            <div>
              <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                Batch-Wise Payment Filter
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {activeSelectedBatch
                  ? `Showing cycles, bills, and payments for ${activeSelectedBatch.name} (${activeSelectedBatch.courseOrClass}).`
                  : selectedBatchFilter === 'UNASSIGNED'
                    ? 'Showing general / non-batch fees and cycles.'
                    : 'Choose a batch to check its monthly cycles, collected payments, and pending dues.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="batch-payment-select"
              className="text-xs font-medium text-slate-600 dark:text-zinc-400 whitespace-nowrap"
            >
              Select Batch:
            </label>
            <select
              id="batch-payment-select"
              value={selectedBatchFilter}
              onChange={(e) => setSelectedBatchFilter(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]"
            >
              <option value="ALL">All Batches ({fees.length} bills)</option>
              {batches.map((b) => {
                const count = fees.filter((f) => f.batchId === b.id).length;
                return (
                  <option key={b.id} value={b.id}>
                    {b.name} ({count})
                  </option>
                );
              })}
              {unassignedFeesCount > 0 && (
                <option value="UNASSIGNED">General / No Batch ({unassignedFeesCount})</option>
              )}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedBatchFilter('ALL')}
            className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              selectedBatchFilter === 'ALL'
                ? 'bg-slate-950 text-white dark:bg-[#00E599] dark:text-black'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-zinc-800 dark:bg-[#000000] dark:text-zinc-300 dark:hover:border-[#00E599]/40'
            }`}
          >
            All Batches ({fees.length})
          </button>
          {batches.map((b) => {
            const count = fees.filter((f) => f.batchId === b.id).length;
            const active = selectedBatchFilter === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBatchFilter(b.id)}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white dark:bg-[#00E599] dark:text-black'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-[#000000] dark:text-zinc-300 dark:hover:border-[#00E599]/40'
                }`}
              >
                {b.name} ({count})
              </button>
            );
          })}
          {unassignedFeesCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedBatchFilter('UNASSIGNED')}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                selectedBatchFilter === 'UNASSIGNED'
                  ? 'bg-indigo-600 text-white dark:bg-[#00E599] dark:text-black'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-[#000000] dark:text-zinc-300 dark:hover:border-[#00E599]/40'
              }`}
            >
              General / No Batch ({unassignedFeesCount})
            </button>
          )}
        </div>
      </section>

      {!schemaSupportsPlans && (
        <div
          role="alert"
          className="yagpal-enter rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-3 dark:border-[#00E599]/45 dark:bg-[#070B09] dark:text-zinc-100"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-amber-950 dark:text-[#00E599]">
                One-Time Supabase SQL Setup Needed for Monthly Cycles
              </p>
              <p className="mt-1 text-xs leading-relaxed text-amber-900 dark:text-zinc-300">
                Copy the SQL below, paste the <strong className="font-semibold">SQL statements</strong> (not the file name) into{' '}
                <span className="font-semibold">Supabase Dashboard &rarr; SQL Editor &rarr; Run</span>, then click Re-check &amp; Sync.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyMigrationSql()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
              >
                {sqlCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{sqlCopied ? 'Copied!' : 'Copy SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMigrationSql((v) => !v)}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 whitespace-nowrap"
              >
                {showMigrationSql ? 'Hide SQL' : 'View SQL'}
              </button>
              <button
                type="button"
                onClick={() => void handleRenewMonthlyCycles()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100/60 dark:border-[#00E599]/40 dark:bg-zinc-900 dark:text-[#00E599] whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-check &amp; Sync</span>
              </button>
            </div>
          </div>
          {showMigrationSql && (
            <pre className="max-h-60 overflow-auto rounded-lg border border-amber-200 bg-white p-3 font-mono text-[11px] leading-relaxed text-slate-900 dark:border-zinc-800 dark:bg-[#000000] dark:text-[#6EE7B7]">
              {YAGPAL_003_MIGRATION_SQL}
            </pre>
          )}
        </div>
      )}

      {/* Unified Billing Builder (Monthly Cycle OR One-Time Fee) */}
      {showBuilder && (
        <form
          onSubmit={handleSaveBuilder}
          className="yagpal-enter rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-zinc-800">
            <div>
              <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                {editingPlan
                  ? `Edit Monthly Cycle — ${editingPlan.studentName}`
                  : 'Set Up Student Billing'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Choose auto-renewing Monthly Cycle or a flexible One-Time Fee.
              </p>
            </div>

            {!editingPlan && (
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#000000] dark:border dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setBillingMode('MONTHLY_CYCLE')}
                  className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    billingMode === 'MONTHLY_CYCLE'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                      : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  Monthly Cycle (Auto-Renew)
                </button>
                <button
                  type="button"
                  onClick={() => setBillingMode('ONE_TIME')}
                  className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    billingMode === 'ONE_TIME'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                      : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  One-Time Fee
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="builder-student"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Student
              </label>
              <select
                id="builder-student"
                required
                disabled={Boolean(editingPlan)}
                value={builderStudentId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setBuilderStudentId(sid);
                  const st = students.find((s) => s.id === sid);
                  setBuilderBatchId(st?.activeBatchId ?? '');
                }}
                className={inputCls}
              >
                <option value="">Select student...</option>
                {students
                  .filter((s) => s.isActive || s.id === builderStudentId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.studentCode})
                      {s.activeBatchName ? ` · ${s.activeBatchName}` : ''}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="builder-batch"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Batch (optional)
              </label>
              <select
                id="builder-batch"
                value={builderBatchId}
                onChange={(e) => setBuilderBatchId(e.target.value)}
                className={inputCls}
              >
                <option value="">All / General Tuition</option>
                {(selectedStudentForBuilder?.activeBatches?.length
                  ? selectedStudentForBuilder.activeBatches
                  : batches.map((b) => ({ id: b.id, name: b.name }))
                ).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="builder-amount"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                {billingMode === 'MONTHLY_CYCLE' ? 'Monthly Fee Amount (₹)' : 'Fee Amount (₹)'}
              </label>
              <input
                id="builder-amount"
                type="number"
                min="1"
                step="0.01"
                required
                value={builderAmount}
                onChange={(e) => setBuilderAmount(e.target.value)}
                placeholder="2500"
                className={`${inputCls} font-mono`}
              />
            </div>

            {billingMode === 'MONTHLY_CYCLE' ? (
              <>
                <div>
                  <label
                    htmlFor="builder-day"
                    className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    Due Day Every Month (1–28)
                  </label>
                  <input
                    id="builder-day"
                    type="number"
                    min="1"
                    max="28"
                    required
                    value={planBillingDay}
                    onChange={(e) => setPlanBillingDay(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="builder-start-month"
                    className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    Start Month
                  </label>
                  <input
                    id="builder-start-month"
                    type="month"
                    required
                    value={planStartMonth}
                    onChange={(e) => setPlanStartMonth(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="builder-category"
                    className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    One-Time Fee Type
                  </label>
                  <select
                    id="builder-category"
                    value={oneTimeCategory}
                    onChange={(e) => setOneTimeCategory(e.target.value as FeeType)}
                    className={inputCls}
                  >
                    <option value="CUSTOM">One-Time / Admission / Material</option>
                    <option value="COURSE">Full Course Package</option>
                    <option value="MONTHLY">Single Month (Non-Repeating)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="builder-label"
                    className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    Fee Title / Description
                  </label>
                  <input
                    id="builder-label"
                    required
                    value={oneTimeLabel}
                    onChange={(e) => setOneTimeLabel(e.target.value)}
                    placeholder="Crash Course / Registration"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label
                    htmlFor="builder-due"
                    className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    Due Date
                  </label>
                  <input
                    id="builder-due"
                    type="date"
                    required
                    value={oneTimeDueDate}
                    onChange={(e) => setOneTimeDueDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </>
            )}

            <div className={billingMode === 'MONTHLY_CYCLE' ? '' : 'sm:col-span-2'}>
              <label
                htmlFor="builder-notes"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Notes (optional)
              </label>
              <input
                id="builder-notes"
                value={builderNotes}
                onChange={(e) => setBuilderNotes(e.target.value)}
                placeholder={
                  billingMode === 'MONTHLY_CYCLE' ? 'Monthly tuition cycle' : 'Optional note'
                }
                className={inputCls}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowBuilder(false);
                setEditingPlan(null);
              }}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingBuilder}
              className="min-h-[40px] rounded-lg bg-slate-950 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD]"
            >
              {savingBuilder
                ? 'Saving...'
                : editingPlan
                  ? 'Save Plan Changes'
                  : billingMode === 'MONTHLY_CYCLE'
                    ? 'Activate Monthly Cycle'
                    : 'Create One-Time Fee'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'CYCLES' && (
        <div className="space-y-6">
          {/* Active Monthly Cycles Section */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                  Recurring Monthly Cycles ({batchScopedFeePlans.length})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                  Every active plan auto-generates a new bill at the start of each month.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openUnifiedBuilder('ONE_TIME')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>One-Time Fee</span>
                </button>
                <button
                  type="button"
                  onClick={() => openUnifiedBuilder('MONTHLY_CYCLE')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>New Monthly Cycle</span>
                </button>
              </div>
            </div>

            {batchScopedFeePlans.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                {selectedBatchFilter === 'ALL'
                  ? 'No monthly cycles configured yet. Click "New Monthly Cycle" to automate monthly student billing.'
                  : 'No recurring monthly cycles assigned to this batch yet.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-zinc-800/80 dark:border-zinc-800">
                {batchScopedFeePlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-950 dark:text-white">
                          {plan.studentName}
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-[#00E599]">
                          {plan.studentCode}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-zinc-700">
                          ·
                        </span>
                        <span className="text-xs text-slate-600 dark:text-zinc-400">
                          {plan.batchName || 'General Tuition'}
                        </span>
                        <StatusLabel status={plan.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      </div>
                      <p className="font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums">
                        {formatInr(plan.monthlyAmount)}/month · Due Day {plan.billingDay} · Starts{' '}
                        {formatBillingPeriodLabel(plan.startMonth)} · Last Renewed:{' '}
                        {plan.lastGeneratedMonth
                          ? formatBillingPeriodLabel(plan.lastGeneratedMonth)
                          : 'Pending'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditPlan(plan)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTogglePlanActive(plan)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        {plan.isActive ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00E599]" />
                            <span>Resume</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'PLAN', plan })}
                        aria-label={`Delete monthly cycle for ${plan.studentName}`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-500/30 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Separate Months Selector + Monthly KPIs */}
          <SeparateMonthsBar
            fees={batchScopedFees}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
          />

          {/* Status Filter & Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit dark:bg-[#070B09] dark:border dark:border-zinc-800">
              {(['ALL', 'PENDING', 'PARTIALLY_PAID', 'OVERDUE', 'PAID'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    statusFilter === status
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                      : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  {status === 'ALL'
                    ? 'All Bills'
                    : status.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400 dark:text-zinc-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, ID, or month..."
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-[#182820] dark:bg-[#070B09] dark:text-white dark:focus:border-[#00E599]"
              />
            </div>
          </div>

          {/* Monthly Bills & One-Time Entries */}
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
              Loading monthly bills &amp; payments...
            </div>
          ) : visibleFees.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
              No monthly bills or fee entries match this filter.
            </div>
          ) : (
            <div className="space-y-4">
              {visibleFees.map((f) => {
                const cycleTypeText = f.feePlanId
                  ? 'Monthly Cycle'
                  : f.feeType === 'COURSE'
                    ? 'Course Package'
                    : f.feeType === 'CUSTOM'
                      ? 'One-Time Fee'
                      : 'Monthly Bill';

                return (
                  <div
                    key={f.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                            {f.studentName}
                          </h3>
                          <span className="font-mono text-xs text-slate-500 dark:text-[#00E599]">
                            {f.studentCode}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-zinc-700">
                            ·
                          </span>
                          <span className="text-xs text-slate-600 dark:text-zinc-400">
                            {f.batchName || 'General'} · {f.billingPeriod}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-zinc-700">
                            ·
                          </span>
                          <span className="font-mono text-[11px] font-medium text-indigo-600 dark:text-[#6EE7B7]">
                            {cycleTypeText}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums">
                          <span>Total: {formatInr(f.totalAmount)}</span>
                          <span className="text-emerald-700 dark:text-[#00E599]">
                            Paid: {formatInr(f.amountPaid)}
                          </span>
                          <span className="font-semibold text-slate-950 dark:text-white">
                            Balance: {formatInr(f.remainingBalance)}
                          </span>
                          <span>Due: {formatIstDate(f.dueDate)}</span>
                        </div>
                        {f.notes && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{f.notes}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <StatusLabel status={f.status} />
                        {f.remainingBalance > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPayingFee(f);
                                setPayAmount(String(f.remainingBalance));
                              }}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
                            >
                              <Wallet className="h-3.5 w-3.5" />
                              <span>Pay</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleMarkPaid(f)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Mark Paid</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditFeeModal(f)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-[#00E599]/40 whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'FEE', fee: f })}
                          aria-label={`Remove fee entry for ${f.studentName}`}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-500/30 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-red-950/30 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    {f.payments.length > 0 && (
                      <div className="border-t border-slate-100 pt-3 dark:border-zinc-800">
                        <p className="mb-2 text-xs font-medium text-slate-500 dark:text-zinc-400">
                          Payments Recorded
                        </p>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="text-slate-500 dark:text-zinc-400">
                              <tr>
                                <th className="py-1 pr-3 font-medium">Date</th>
                                <th className="py-1 px-3 font-medium">Amount</th>
                                <th className="py-1 px-3 font-medium">Method</th>
                                <th className="py-1 px-3 font-medium">Note</th>
                                <th className="py-1 pl-3 text-right font-medium">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                              {f.payments.map((p) => (
                                <tr key={p.id}>
                                  <td className="py-1.5 pr-3 font-mono text-slate-600 dark:text-zinc-400">
                                    {formatIstDateTime(p.paymentDate)}
                                  </td>
                                  <td className="py-1.5 px-3 font-mono font-semibold text-slate-950 dark:text-[#00E599]">
                                    {formatInr(p.amount)}
                                  </td>
                                  <td className="py-1.5 px-3 text-slate-700 dark:text-zinc-300">
                                    {p.paymentMethod}
                                  </td>
                                  <td className="py-1.5 px-3 text-slate-600 dark:text-zinc-400">
                                    {p.referenceNote || '—'}
                                  </td>
                                  <td className="py-1.5 pl-3 text-right whitespace-nowrap space-x-3">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingPayment(p);
                                        setEditAmount(String(p.amount));
                                        setEditMethod(p.paymentMethod);
                                        setEditRef(p.referenceNote ?? '');
                                        setEditReason('');
                                      }}
                                      aria-label="Edit payment"
                                      className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-700 dark:text-zinc-300 dark:hover:text-[#00E599]"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteTarget({
                                          kind: 'PAYMENT',
                                          payment: p,
                                          studentName: f.studentName,
                                        })
                                      }
                                      aria-label="Delete payment entry"
                                      className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 dark:text-rose-400 dark:hover:text-rose-300"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      <span>Remove</span>
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'CALENDAR' && (
        <FeeCalendarView
          fees={batchScopedFees}
          showStudentName
          onEditFee={openEditFeeModal}
          onRecordPayment={(fee) => {
            setPayingFee(fee);
            setPayAmount(String(fee.remainingBalance));
          }}
          onMarkPaid={(fee) => void handleMarkPaid(fee)}
        />
      )}

      {/* Update Fee Entry Modal */}
      {editingFee && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleUpdateFee}
            className="yagpal-toast w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]"
          >
            <div>
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
                Update Bill — {editingFee.studentName}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-[#00E599] tabular-nums">
                Already paid: {formatInr(editingFee.amountPaid)} · Balance recalculates automatically
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-fee-batch"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Batch
                </label>
                <select
                  id="edit-fee-batch"
                  value={editFeeBatchId}
                  onChange={(e) => setEditFeeBatchId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">None / General</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-fee-type"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Billing Type
                </label>
                <select
                  id="edit-fee-type"
                  value={editFeeType}
                  onChange={(e) => setEditFeeType(e.target.value as FeeType)}
                  className={inputCls}
                >
                  <option value="MONTHLY">Monthly Fee</option>
                  <option value="COURSE">Course Fee</option>
                  <option value="CUSTOM">One-Time / Custom</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-fee-month"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Billing Month
                </label>
                <input
                  id="edit-fee-month"
                  type="month"
                  value={editFeeMonth}
                  onChange={(e) => {
                    const m = e.target.value;
                    setEditFeeMonth(m);
                    if (m) setEditFeePeriod(formatBillingPeriodLabel(m));
                  }}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-fee-period"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Label / Period
                </label>
                <input
                  id="edit-fee-period"
                  required
                  value={editFeePeriod}
                  onChange={(e) => setEditFeePeriod(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-fee-amount"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Total Amount (₹)
                </label>
                <input
                  id="edit-fee-amount"
                  type="number"
                  min={Math.max(1, editingFee.amountPaid)}
                  step="0.01"
                  required
                  value={editFeeAmount}
                  onChange={(e) => setEditFeeAmount(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label
                  htmlFor="edit-fee-due"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Due Date
                </label>
                <input
                  id="edit-fee-due"
                  type="date"
                  required
                  value={editFeeDueDate}
                  onChange={(e) => setEditFeeDueDate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-fee-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Notes (optional)
                </label>
                <input
                  id="edit-fee-notes"
                  value={editFeeNotes}
                  onChange={(e) => setEditFeeNotes(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingFee(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
              >
                Save Update
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Payment Modal */}
      {payingFee && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleRecordPayment}
            className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]"
          >
            <div>
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
                Record Payment — {payingFee.studentName}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-slate-600 dark:text-[#00E599]">
                Remaining balance: {formatInr(payingFee.remainingBalance)} ({payingFee.billingPeriod})
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPayAmount(String(payingFee.remainingBalance))}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-[#00E599]"
              >
                Full ({formatInr(payingFee.remainingBalance)})
              </button>
              {payingFee.remainingBalance >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    setPayAmount(String(Math.round((payingFee.remainingBalance / 2) * 100) / 100))
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  Half ({formatInr(Math.round((payingFee.remainingBalance / 2) * 100) / 100)})
                </button>
              )}
            </div>
            <div>
              <label
                htmlFor="pay-amount"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Payment Amount (₹)
              </label>
              <input
                id="pay-amount"
                type="number"
                min="1"
                max={payingFee.remainingBalance}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label
                htmlFor="pay-method"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Payment Method
              </label>
              <select
                id="pay-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className={inputCls}
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card</option>
                <option value="CHEQUE">Cheque</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="pay-note"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Reference / Receipt Note (optional)
              </label>
              <input
                id="pay-note"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="UPI Ref #..."
                className={inputCls}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingFee(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Payment Modal */}
      {editingPayment && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleEditPayment}
            className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]"
          >
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              Edit Payment Entry
            </h3>
            <div>
              <label
                htmlFor="edit-pay-amt"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Corrected Amount (₹)
              </label>
              <input
                id="edit-pay-amt"
                type="number"
                min="1"
                step="0.01"
                required
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label
                htmlFor="edit-pay-method"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Method
              </label>
              <select
                id="edit-pay-method"
                value={editMethod}
                onChange={(e) => setEditMethod(e.target.value as PaymentMethod)}
                className={inputCls}
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card</option>
                <option value="CHEQUE">Cheque</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="edit-pay-reason"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Reason (required for audit log)
              </label>
              <input
                id="edit-pay-reason"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Reason for correction..."
                className={inputCls}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
              >
                Save Correction
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal (Fee Entry / Payment Entry / Monthly Cycle Plan) */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]">
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              {deleteTarget.kind === 'FEE'
                ? `Delete Fee Entry — ${deleteTarget.fee.studentName}?`
                : deleteTarget.kind === 'PAYMENT'
                  ? `Remove Payment Entry?`
                  : `Remove Monthly Cycle — ${deleteTarget.plan.studentName}?`}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
              {deleteTarget.kind === 'FEE' && (
                <>
                  This will remove the{' '}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {deleteTarget.fee.billingPeriod}
                  </span>{' '}
                  entry ({formatInr(deleteTarget.fee.totalAmount)})
                  {deleteTarget.fee.amountPaid > 0
                    ? ` and its ${formatInr(deleteTarget.fee.amountPaid)} recorded payment(s)`
                    : ''}
                  .
                </>
              )}
              {deleteTarget.kind === 'PAYMENT' && (
                <>
                  Removes the {formatInr(deleteTarget.payment.amount)} ({deleteTarget.payment.paymentMethod}) payment entry for{' '}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {deleteTarget.studentName}
                  </span>{' '}
                  and updates the remaining balance automatically.
                </>
              )}
              {deleteTarget.kind === 'PLAN' && (
                <>
                  Stops future automatic renewals for{' '}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {deleteTarget.plan.studentName}
                  </span>{' '}
                  ({formatInr(deleteTarget.plan.monthlyAmount)}/month). Existing bills stay intact
                  unless deleted separately.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingTarget ? 'Removing...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
