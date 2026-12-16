import {
  calculateRemainingBalance,
  computeDueDateForMonth,
  computeFeeStatus,
  currentIstMonth,
  daysUntilDue,
  enumerateMonthsBetween,
  formatBillingPeriodLabel,
  formatInr,
  formatIstDate,
  shiftYearMonth,
  todayIstDate,
} from '../../shared/coachflowRules.ts';
import type { FeeCycleRenewalResult } from '../../shared/types.ts';
import { getSupabaseAdmin } from '../supabaseAdmin.ts';
import { createNotification, notifyInstituteOwners } from './notificationService.ts';

export function isMissingMonthlyPlanSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    msg.includes('monthly_fee_plans') ||
    msg.includes('billing_month') ||
    msg.includes('fee_plan_id') ||
    msg.includes('schema cache')
  );
}

export async function renewMonthlyFeeCycles(
  instituteIdFilter?: string,
  referenceDate: Date = new Date(),
): Promise<FeeCycleRenewalResult> {
  const admin = getSupabaseAdmin();
  const currentMonth = currentIstMonth(referenceDate);
  const today = todayIstDate(referenceDate);

  if (!admin) {
    return { checkedPlans: 0, generatedInvoices: 0, currentMonth, schemaAvailable: false };
  }

  let plansQuery = admin
    .from('monthly_fee_plans')
    .select(
      'id, institute_id, student_id, batch_id, monthly_amount, billing_day, start_month, last_generated_month, notes, students!inner ( id, full_name, student_code, profile_id, is_active ), batches ( name )',
    )
    .eq('is_active', true);

  if (instituteIdFilter) {
    plansQuery = plansQuery.eq('institute_id', instituteIdFilter);
  }

  const { data: plans, error } = await plansQuery;
  if (error) {
    if (isMissingMonthlyPlanSchemaError(error)) {
      return { checkedPlans: 0, generatedInvoices: 0, currentMonth, schemaAvailable: false };
    }
    console.error('Monthly fee plan query error:', error);
    return { checkedPlans: 0, generatedInvoices: 0, currentMonth, schemaAvailable: true };
  }

  if (!plans || plans.length === 0) {
    return { checkedPlans: 0, generatedInvoices: 0, currentMonth, schemaAvailable: true };
  }

  let generatedInvoices = 0;
  const generatedByInstitute = new Map<string, number>();

  for (const plan of plans) {
    const student = Array.isArray(plan.students) ? plan.students[0] : plan.students;
    if (!student || !student.is_active) continue;

    const firstTargetMonth = plan.last_generated_month
      ? shiftYearMonth(plan.last_generated_month, 1)
      : plan.start_month;

    if (firstTargetMonth > currentMonth) {
      continue;
    }

    const targetMonths = enumerateMonthsBetween(firstTargetMonth, currentMonth);
    if (targetMonths.length === 0) continue;

    const { data: existingFeeMonths } = await admin
      .from('fee_records')
      .select('billing_month')
      .eq('fee_plan_id', plan.id)
      .in('billing_month', targetMonths);

    const existingSet = new Set(
      (existingFeeMonths ?? [])
        .map((r) => r.billing_month)
        .filter((m): m is string => Boolean(m)),
    );

    const batch = Array.isArray(plan.batches) ? plan.batches[0] : plan.batches;
    const monthlyAmount = Number(plan.monthly_amount);
    let latestGeneratedForPlan = plan.last_generated_month;

    for (const targetMonth of targetMonths) {
      if (existingSet.has(targetMonth)) {
        latestGeneratedForPlan = targetMonth;
        continue;
      }

      const dueDate = computeDueDateForMonth(targetMonth, Number(plan.billing_day || 5));
      const billingPeriod = formatBillingPeriodLabel(targetMonth);
      const initialStatus = computeFeeStatus(monthlyAmount, 0, dueDate, today);

      const { error: insertErr } = await admin.from('fee_records').insert({
        institute_id: plan.institute_id,
        student_id: plan.student_id,
        batch_id: plan.batch_id ?? null,
        fee_plan_id: plan.id,
        billing_month: targetMonth,
        billing_period: billingPeriod,
        fee_type: 'MONTHLY',
        total_amount: monthlyAmount,
        amount_paid: 0,
        due_date: dueDate,
        status: initialStatus,
        notes: plan.notes || (batch?.name ? `Auto monthly cycle · ${batch.name}` : 'Auto monthly fee cycle'),
      });

      if (!insertErr) {
        generatedInvoices += 1;
        generatedByInstitute.set(
          plan.institute_id,
          (generatedByInstitute.get(plan.institute_id) ?? 0) + 1,
        );
        latestGeneratedForPlan = targetMonth;

        if (student.profile_id) {
          await createNotification(admin, {
            instituteId: plan.institute_id,
            recipientProfileId: student.profile_id,
            recipientRole: 'STUDENT',
            type: 'FEE_DUE_REMINDER',
            title: `Monthly Fee Renewed — ${billingPeriod}`,
            message: `Your monthly fee of ${formatInr(monthlyAmount)} for ${billingPeriod} is due on ${formatIstDate(dueDate)}.`,
            linkPath: '/student',
          });
        }
      } else if (insertErr.code === '23505') {
        latestGeneratedForPlan = targetMonth;
      }
    }

    if (latestGeneratedForPlan && latestGeneratedForPlan !== plan.last_generated_month) {
      await admin
        .from('monthly_fee_plans')
        .update({ last_generated_month: latestGeneratedForPlan })
        .eq('id', plan.id);
    }
  }

  const periodLabel = formatBillingPeriodLabel(currentMonth);
  for (const [instId, count] of generatedByInstitute.entries()) {
    await notifyInstituteOwners(admin, {
      instituteId: instId,
      type: 'FEE_CYCLE_RENEWED',
      title: `Monthly Fee Cycle Renewed (${periodLabel})`,
      message: `${count} recurring monthly fee invoice(s) were automatically generated for ${periodLabel}.`,
      linkPath: '/owner',
    });
  }

  return {
    checkedPlans: plans.length,
    generatedInvoices,
    currentMonth,
    schemaAvailable: true,
  };
}

export async function runAutomatedFeeReminderCheck(instituteIdFilter?: string): Promise<{
  checked: number;
  markedOverdue: number;
  remindersSent: number;
}> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return { checked: 0, markedOverdue: 0, remindersSent: 0 };
  }

  const today = todayIstDate();
  let query = admin
    .from('fee_records')
    .select(
      'id, institute_id, student_id, billing_period, total_amount, amount_paid, due_date, status, students ( full_name, student_code, profile_id )',
    )
    .in('status', ['PENDING', 'PARTIALLY_PAID', 'OVERDUE']);

  if (instituteIdFilter) {
    query = query.eq('institute_id', instituteIdFilter);
  }

  const { data: records, error } = await query;
  if (error || !records) {
    return { checked: 0, markedOverdue: 0, remindersSent: 0 };
  }

  let markedOverdue = 0;
  let remindersSent = 0;
  const todayStartIso = `${today}T00:00:00+05:30`;

  for (const rec of records) {
    const total = Number(rec.total_amount);
    const paid = Number(rec.amount_paid);
    const remaining = calculateRemainingBalance(total, paid);
    if (remaining <= 0) continue;

    const nextStatus = computeFeeStatus(total, paid, rec.due_date, today);
    const student = Array.isArray(rec.students) ? rec.students[0] : rec.students;
    const studentName = student?.full_name ?? 'Student';
    const studentCode = student?.student_code ?? '';
    const daysRemaining = daysUntilDue(rec.due_date, today);

    if (nextStatus === 'OVERDUE' && rec.status !== 'OVERDUE') {
      await admin.from('fee_records').update({ status: 'OVERDUE' }).eq('id', rec.id);
      markedOverdue += 1;

      await notifyInstituteOwners(admin, {
        instituteId: rec.institute_id,
        type: 'FEE_OVERDUE',
        title: `Overdue Fee: ${studentName}`,
        message: `${studentName} (${studentCode}) has ${formatInr(remaining)} overdue for ${rec.billing_period} (due ${formatIstDate(rec.due_date)}).`,
        linkPath: '/owner',
      });

      if (student?.profile_id) {
        await createNotification(admin, {
          instituteId: rec.institute_id,
          recipientProfileId: student.profile_id,
          recipientRole: 'STUDENT',
          type: 'FEE_OVERDUE_REMINDER',
          title: `Fee Overdue — ${rec.billing_period}`,
          message: `Your remaining fee balance of ${formatInr(remaining)} for ${rec.billing_period} was due on ${formatIstDate(rec.due_date)}.`,
          linkPath: '/student',
        });
      }
      remindersSent += 1;
    } else if (daysRemaining >= 0 && daysRemaining <= 3 && student?.profile_id) {
      // Deduplicate approaching due reminder once per day per student profile & period
      const { count } = await admin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_profile_id', student.profile_id)
        .eq('type', 'FEE_DUE_REMINDER')
        .gte('created_at', todayStartIso)
        .ilike('title', `%${rec.billing_period}%`);

      if ((count ?? 0) === 0) {
        await createNotification(admin, {
          instituteId: rec.institute_id,
          recipientProfileId: student.profile_id,
          recipientRole: 'STUDENT',
          type: 'FEE_DUE_REMINDER',
          title: `Fee Due Soon — ${rec.billing_period}`,
          message: `Reminder: ${formatInr(remaining)} for ${rec.billing_period} is due on ${formatIstDate(rec.due_date)}.`,
          linkPath: '/student',
        });
        remindersSent += 1;
      }
    }
  }

  return { checked: records.length, markedOverdue, remindersSent };
}
