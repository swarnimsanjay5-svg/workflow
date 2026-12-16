import { Router } from 'express';
import {
  calculateAttendanceSummary,
  calculateRemainingBalance,
  computeFeeStatus,
  daysUntilDue,
  inferBillingMonth,
  todayIstDate,
} from '../../shared/coachflowRules.js';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../authMiddleware.js';
import { renewMonthlyFeeCycles } from '../services/feeReminderService.js';
import { getSupabaseAdmin } from '../supabaseAdmin.js';

export const studentRouter = Router();

studentRouter.use(requireAuth, requireRole('STUDENT'));

async function resolveStudentRecord(profileId: string, instituteId: string) {
  const admin = getSupabaseAdmin()!;
  const { data: student } = await admin
    .from('students')
    .select('*')
    .eq('profile_id', profileId)
    .eq('institute_id', instituteId)
    .single();

  if (!student) return null;

  const { data: enrollments } = await admin
    .from('batch_students')
    .select('batch_id, batches ( id, name, course_or_class, timing )')
    .eq('student_id', student.id)
    .eq('is_active', true);

  const activeBatches = (enrollments ?? []).map((e) => {
    const b = Array.isArray(e.batches) ? e.batches[0] : e.batches;
    return {
      id: e.batch_id,
      name: b?.name ?? 'Batch',
      courseOrClass: b?.course_or_class ?? '',
      timing: b?.timing ?? '',
    };
  });

  return { student, activeBatches };
}

// STUDENT DASHBOARD
studentRouter.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const resolved = await resolveStudentRecord(req.authUser!.id, instituteId);
  if (!resolved) {
    res.status(403).json({ error: 'Student profile not found.' });
    return;
  }

  const { student, activeBatches } = resolved;
  const batchIds = activeBatches.map((b) => b.id);
  const today = todayIstDate();

  try {
    await renewMonthlyFeeCycles(instituteId);

    const [attendanceRes, classesRes, testsRes, resultsRes, feesRes, notificationsRes] =
      await Promise.all([
        admin
          .from('attendance')
          .select('status, classes!inner ( status, subject, class_date )')
          .eq('student_id', student.id)
          .eq('institute_id', instituteId),
        batchIds.length > 0
          ? admin
              .from('classes')
              .select('*, batches ( name ), teachers ( full_name )')
              .in('batch_id', batchIds)
              .gte('class_date', today)
              .in('status', ['SCHEDULED', 'IN_PROGRESS'])
              .order('class_date', { ascending: true })
              .order('start_time', { ascending: true })
              .limit(6)
          : Promise.resolve({ data: [] }),
        batchIds.length > 0
          ? admin
              .from('tests')
              .select('*, batches ( name )')
              .in('batch_id', batchIds)
              .eq('is_notice_published', true)
              .eq('status', 'UPCOMING')
              .gte('test_date', today)
              .order('test_date', { ascending: true })
              .limit(6)
          : Promise.resolve({ data: [] }),
        admin
          .from('test_results')
          .select('marks_obtained, remarks, tests!inner ( id, title, subject, test_date, max_marks, results_published )')
          .eq('student_id', student.id)
          .eq('status', 'PUBLISHED')
          .eq('tests.results_published', true)
          .limit(5),
        admin
          .from('fee_records')
          .select('total_amount, amount_paid, due_date')
          .eq('student_id', student.id)
          .eq('institute_id', instituteId),
        admin
          .from('notifications')
          .select('*')
          .eq('recipient_profile_id', req.authUser!.id)
          .order('created_at', { ascending: false })
          .limit(6),
      ]);

    const attSummary = calculateAttendanceSummary(
      (attendanceRes.data ?? []).map((row) => {
        const cls = Array.isArray(row.classes) ? row.classes[0] : row.classes;
        return {
          status: row.status as 'PRESENT' | 'ABSENT',
          classStatus: (cls?.status ?? 'COMPLETED') as
            | 'SCHEDULED'
            | 'IN_PROGRESS'
            | 'COMPLETED'
            | 'CANCELLED',
        };
      }),
    );

    const pendingFeeAmount = (feesRes.data ?? []).reduce(
      (acc, f) =>
        acc + calculateRemainingBalance(Number(f.total_amount), Number(f.amount_paid)),
      0,
    );

    res.json({
      student: {
        id: student.id,
        studentCode: student.student_code,
        fullName: student.full_name,
        activeBatches,
      },
      attendance: attSummary,
      pendingFeeAmount,
      upcomingClasses: (classesRes.data ?? []).map((c) => {
        const b = Array.isArray(c.batches) ? c.batches[0] : c.batches;
        const t = Array.isArray(c.teachers) ? c.teachers[0] : c.teachers;
        return {
          id: c.id,
          subject: c.subject,
          topic: c.topic,
          classDate: c.class_date,
          startTime: c.start_time,
          endTime: c.end_time,
          meetLink: c.meet_link,
          status: c.status,
          batchName: b?.name ?? 'Batch',
          teacherName: t?.full_name ?? 'Teacher',
        };
      }),
      upcomingTests: (testsRes.data ?? []).map((t) => {
        const b = Array.isArray(t.batches) ? t.batches[0] : t.batches;
        return {
          id: t.id,
          title: t.title,
          subject: t.subject,
          testDate: t.test_date,
          startTime: t.start_time,
          maxMarks: Number(t.max_marks),
          syllabus: t.syllabus,
          instructions: t.instructions,
          status: t.status,
          batchName: b?.name ?? 'Batch',
        };
      }),
      latestResults: (resultsRes.data ?? []).map((r) => {
        const t = Array.isArray(r.tests) ? r.tests[0] : r.tests;
        const maxMarks = Number(t?.max_marks ?? 100);
        const obtained = Number(r.marks_obtained);
        return {
          testId: t?.id,
          title: t?.title ?? 'Test',
          subject: t?.subject ?? '',
          testDate: t?.test_date ?? '',
          marksObtained: obtained,
          maxMarks,
          percentage: maxMarks > 0 ? Number(((obtained / maxMarks) * 100).toFixed(1)) : 0,
        };
      }),
      notifications: (notificationsRes.data ?? []).map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        type: n.type,
        isRead: n.is_read,
        createdAt: n.created_at,
      })),
    });
  } catch (err) {
    console.error('Student dashboard error:', err);
    res.status(500).json({ error: 'Failed to load student dashboard.' });
  }
});

// STUDENT ATTENDANCE ANALYTICS (excluding cancelled classes)
studentRouter.get('/attendance', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const resolved = await resolveStudentRecord(req.authUser!.id, instituteId);
  if (!resolved) {
    res.status(403).json({ error: 'Student profile not found.' });
    return;
  }

  try {
    const { data, error } = await admin
      .from('attendance')
      .select(
        'id, status, marked_at, batches ( name ), classes!inner ( id, subject, topic, class_date, start_time, end_time, status, teachers ( full_name ) )',
      )
      .eq('student_id', resolved.student.id)
      .eq('institute_id', instituteId)
      .order('marked_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to load attendance.' });
      return;
    }

    const records = (data ?? []).map((row) => {
      const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
      const c = Array.isArray(row.classes) ? row.classes[0] : row.classes;
      const t = c ? (Array.isArray(c.teachers) ? c.teachers[0] : c.teachers) : null;
      return {
        id: row.id,
        batchName: b?.name ?? 'Batch',
        subject: c?.subject ?? 'Subject',
        topic: c?.topic ?? '',
        teacherName: t?.full_name ?? 'Teacher',
        classDate: c?.class_date ?? '',
        startTime: c?.start_time ?? '',
        endTime: c?.end_time ?? '',
        classStatus: c?.status ?? 'COMPLETED',
        status: row.status as 'PRESENT' | 'ABSENT',
      };
    });

    const overall = calculateAttendanceSummary(records);

    const subjectMap = new Map<string, Array<{ status: 'PRESENT' | 'ABSENT'; classStatus: typeof records[number]['classStatus'] }>>();
    const monthMap = new Map<string, Array<{ status: 'PRESENT' | 'ABSENT'; classStatus: typeof records[number]['classStatus'] }>>();

    for (const r of records) {
      const subList = subjectMap.get(r.subject) ?? [];
      subList.push({ status: r.status, classStatus: r.classStatus });
      subjectMap.set(r.subject, subList);

      const mKey = r.classDate.slice(0, 7);
      const mList = monthMap.get(mKey) ?? [];
      mList.push({ status: r.status, classStatus: r.classStatus });
      monthMap.set(mKey, mList);
    }

    const bySubject = Array.from(subjectMap.entries()).map(([subject, list]) => ({
      subject,
      ...calculateAttendanceSummary(list),
    }));

    const byMonth = Array.from(monthMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, list]) => ({
        month,
        ...calculateAttendanceSummary(list),
      }));

    res.json({ overall, bySubject, byMonth, records });
  } catch (err) {
    console.error('Student attendance error:', err);
    res.status(500).json({ error: 'Failed to load attendance analytics.' });
  }
});

// STUDENT CLASSES
studentRouter.get('/classes', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const resolved = await resolveStudentRecord(req.authUser!.id, instituteId);
  if (!resolved) {
    res.status(403).json({ error: 'Student profile not found.' });
    return;
  }

  const batchIds = resolved.activeBatches.map((b) => b.id);
  if (batchIds.length === 0) {
    res.json({ classes: [] });
    return;
  }

  try {
    const { data, error } = await admin
      .from('classes')
      .select('*, batches ( name ), teachers ( full_name )')
      .in('batch_id', batchIds)
      .eq('institute_id', instituteId)
      .order('class_date', { ascending: true })
      .order('start_time', { ascending: true });

    if (error) {
      res.status(500).json({ error: 'Failed to fetch classes.' });
      return;
    }

    res.json({
      classes: (data ?? []).map((c) => {
        const b = Array.isArray(c.batches) ? c.batches[0] : c.batches;
        const t = Array.isArray(c.teachers) ? c.teachers[0] : c.teachers;
        return {
          id: c.id,
          batchId: c.batch_id,
          batchName: b?.name ?? 'Batch',
          teacherName: t?.full_name ?? 'Teacher',
          subject: c.subject,
          classDate: c.class_date,
          startTime: c.start_time,
          endTime: c.end_time,
          topic: c.topic,
          description: c.description,
          meetLink: c.meet_link,
          status: c.status,
        };
      }),
    });
  } catch (err) {
    console.error('Student classes error:', err);
    res.status(500).json({ error: 'Failed to load classes.' });
  }
});

// STUDENT UPCOMING TEST NOTICES & PUBLISHED RESULTS ONLY
studentRouter.get('/tests', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const resolved = await resolveStudentRecord(req.authUser!.id, instituteId);
  if (!resolved) {
    res.status(403).json({ error: 'Student profile not found.' });
    return;
  }

  const batchIds = resolved.activeBatches.map((b) => b.id);

  try {
    const [testsRes, resultsRes] = await Promise.all([
      batchIds.length > 0
        ? admin
            .from('tests')
            .select('*, batches ( name ), teachers ( full_name )')
            .in('batch_id', batchIds)
            .eq('institute_id', instituteId)
            .eq('is_notice_published', true)
            .order('test_date', { ascending: true })
        : Promise.resolve({ data: [] }),
      admin
        .from('test_results')
        .select('id, marks_obtained, remarks, tests!inner ( id, title, subject, test_date, max_marks, results_published, batches ( name ) )')
        .eq('student_id', resolved.student.id)
        .eq('status', 'PUBLISHED')
        .eq('tests.results_published', true),
    ]);

    res.json({
      notices: (testsRes.data ?? []).map((t) => {
        const b = Array.isArray(t.batches) ? t.batches[0] : t.batches;
        const te = Array.isArray(t.teachers) ? t.teachers[0] : t.teachers;
        return {
          id: t.id,
          title: t.title,
          subject: t.subject,
          batchName: b?.name ?? 'Batch',
          teacherName: te?.full_name ?? 'Teacher',
          testDate: t.test_date,
          startTime: t.start_time,
          maxMarks: Number(t.max_marks),
          syllabus: t.syllabus,
          instructions: t.instructions,
          status: t.status,
          resultsPublished: t.results_published,
        };
      }),
      publishedResults: (resultsRes.data ?? []).map((r) => {
        const t = Array.isArray(r.tests) ? r.tests[0] : r.tests;
        const b = t ? (Array.isArray(t.batches) ? t.batches[0] : t.batches) : null;
        const maxMarks = Number(t?.max_marks ?? 100);
        const obtained = Number(r.marks_obtained);
        return {
          id: r.id,
          testId: t?.id,
          title: t?.title ?? 'Test',
          subject: t?.subject ?? '',
          batchName: b?.name ?? 'Batch',
          testDate: t?.test_date ?? '',
          marksObtained: obtained,
          maxMarks,
          percentage: maxMarks > 0 ? Number(((obtained / maxMarks) * 100).toFixed(1)) : 0,
          remarks: r.remarks,
        };
      }),
    });
  } catch (err) {
    console.error('Student tests error:', err);
    res.status(500).json({ error: 'Failed to load test notices and results.' });
  }
});

// STUDENT FEES & PAYMENT REMINDERS (strictly read-only)
studentRouter.get('/fees', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const resolved = await resolveStudentRecord(req.authUser!.id, instituteId);
  if (!resolved) {
    res.status(403).json({ error: 'Student profile not found.' });
    return;
  }

  const today = todayIstDate();

  try {
    await renewMonthlyFeeCycles(instituteId);

    const [feesRes, paymentsRes] = await Promise.all([
      admin
        .from('fee_records')
        .select('*, batches ( name )')
        .eq('student_id', resolved.student.id)
        .eq('institute_id', instituteId)
        .order('due_date', { ascending: false }),
      admin
        .from('payments')
        .select('*')
        .eq('student_id', resolved.student.id)
        .eq('institute_id', instituteId)
        .order('payment_date', { ascending: false }),
    ]);

    const paymentsByFee = new Map<string, Array<{
      id: string;
      amount: number;
      paymentDate: string;
      paymentMethod: string;
      referenceNote: string | null;
    }>>();

    for (const p of paymentsRes.data ?? []) {
      const list = paymentsByFee.get(p.fee_record_id) ?? [];
      list.push({
        id: p.id,
        amount: Number(p.amount),
        paymentDate: p.payment_date,
        paymentMethod: p.payment_method,
        referenceNote: p.reference_note,
      });
      paymentsByFee.set(p.fee_record_id, list);
    }

    const reminders: Array<{
      feeId: string;
      billingPeriod: string;
      remainingBalance: number;
      dueDate: string;
      urgency: 'OVERDUE' | 'DUE_SOON';
    }> = [];

    const records = (feesRes.data ?? []).map((f) => {
      const totalAmount = Number(f.total_amount);
      const amountPaid = Number(f.amount_paid);
      const remainingBalance = calculateRemainingBalance(totalAmount, amountPaid);
      const status = computeFeeStatus(totalAmount, amountPaid, f.due_date, today);
      const b = Array.isArray(f.batches) ? f.batches[0] : f.batches;
      const billingMonth =
        typeof f.billing_month === 'string' && /^\d{4}-\d{2}$/.test(f.billing_month)
          ? f.billing_month
          : inferBillingMonth(f.billing_period, f.due_date);

      if (remainingBalance > 0) {
        const diff = daysUntilDue(f.due_date, today);
        if (status === 'OVERDUE') {
          reminders.push({
            feeId: f.id,
            billingPeriod: f.billing_period,
            remainingBalance,
            dueDate: f.due_date,
            urgency: 'OVERDUE',
          });
        } else if (diff >= 0 && diff <= 5) {
          reminders.push({
            feeId: f.id,
            billingPeriod: f.billing_period,
            remainingBalance,
            dueDate: f.due_date,
            urgency: 'DUE_SOON',
          });
        }
      }

      return {
        id: f.id,
        billingMonth,
        billingPeriod: f.billing_period,
        batchName: b?.name ?? null,
        feeType: f.fee_type,
        totalAmount,
        amountPaid,
        remainingBalance,
        dueDate: f.due_date,
        status,
        payments: paymentsByFee.get(f.id) ?? [],
      };
    });

    res.json({ records, reminders });
  } catch (err) {
    console.error('Student fees error:', err);
    res.status(500).json({ error: 'Failed to load fee information.' });
  }
});

// STUDENT PROFILE
studentRouter.get('/profile', async (req: AuthenticatedRequest, res) => {
  const resolved = await resolveStudentRecord(
    req.authUser!.id,
    req.authUser!.instituteId,
  );
  if (!resolved) {
    res.status(403).json({ error: 'Student profile not found.' });
    return;
  }

  res.json({
    student: {
      id: resolved.student.id,
      studentCode: resolved.student.student_code,
      fullName: resolved.student.full_name,
      phone: resolved.student.phone,
      parentName: resolved.student.parent_name,
      parentPhone: resolved.student.parent_phone,
      email: resolved.student.email,
      schoolName: resolved.student.school_name ?? null,
      classGrade: resolved.student.class_grade ?? null,
      admissionDate: resolved.student.admission_date,
      activeBatches: resolved.activeBatches,
      institute: req.authUser!.institute,
    },
  });
});

// STUDENT NOTIFICATIONS
studentRouter.get('/notifications', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data, error } = await admin
    .from('notifications')
    .select('*')
    .eq('recipient_profile_id', req.authUser!.id)
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) {
    res.status(500).json({ error: 'Failed to load notifications.' });
    return;
  }

  res.json({
    notifications: (data ?? []).map((n) => ({
      id: n.id,
      recipientRole: n.recipient_role,
      type: n.type,
      title: n.title,
      message: n.message,
      linkPath: n.link_path,
      isRead: n.is_read,
      createdAt: n.created_at,
    })),
  });
});

studentRouter.patch('/notifications/:id/read', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('id', req.params.id)
    .eq('recipient_profile_id', req.authUser!.id);
  res.json({ ok: true });
});

studentRouter.post('/notifications/read-all', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('recipient_profile_id', req.authUser!.id)
    .eq('is_read', false);
  res.json({ ok: true });
});
