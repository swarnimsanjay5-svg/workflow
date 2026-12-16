import { Router } from 'express';
import { z } from 'zod';
import {
  buildInternalAuthEmail,
  normalizeLoginId,
} from '../../shared/authValidation.ts';
import {
  calculateAttendanceSummary,
  calculateRemainingBalance,
  computeFeeStatus,
  formatInr,
  formatIstDate,
  generateWeeklyClassOccurrences,
  hasScheduleOverlap,
  inferBillingMonth,
  todayIstDate,
  validateMeetUrl,
} from '../../shared/coachflowRules.ts';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../authMiddleware.ts';
import {
  isMissingMonthlyPlanSchemaError,
  renewMonthlyFeeCycles,
  runAutomatedFeeReminderCheck,
} from '../services/feeReminderService.ts';
import {
  createNotification,
  notifyBatchStudents,
  notifyInstituteOwners,
  recordAuditLog,
} from '../services/notificationService.ts';
import { buildOverallStudentReport } from '../services/studentReportService.ts';
import { getSupabaseAdmin } from '../supabaseAdmin.ts';

export const ownerRouter = Router();

ownerRouter.use(requireAuth, requireRole('OWNER'));

const batchSchema = z.object({
  name: z.string().trim().min(2).max(100),
  courseOrClass: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().nullable(),
  timing: z.string().trim().min(2).max(120),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
});

const createStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  studentCode: z.string().trim().max(40).optional(),
  phone: z.string().trim().min(7).max(24),
  parentName: z.string().trim().min(2).max(120),
  parentPhone: z.string().trim().min(7).max(24),
  email: z.string().trim().email().optional().or(z.literal('')),
  schoolName: z.string().trim().max(140).optional().or(z.literal('')).nullable(),
  classGrade: z.string().trim().max(60).optional().or(z.literal('')).nullable(),
  admissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  batchId: z.string().uuid().optional().nullable(),
  batchIds: z.array(z.string().uuid()).optional(),
  password: z.string().min(6).max(128),
});

const updateStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(24).optional(),
  parentName: z.string().trim().min(2).max(120).optional(),
  parentPhone: z.string().trim().min(7).max(24).optional(),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  schoolName: z.string().trim().max(140).optional().or(z.literal('')).nullable(),
  classGrade: z.string().trim().max(60).optional().or(z.literal('')).nullable(),
  admissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  batchIds: z.array(z.string().uuid()).optional(),
  isActive: z.boolean().optional(),
});

const createTeacherSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  teacherCode: z.string().trim().max(40).optional(),
  phone: z.string().trim().min(7).max(24),
  email: z.string().trim().email().optional().or(z.literal('')),
  subjects: z.array(z.string().trim().min(1)).default([]),
  password: z.string().min(6).max(128),
});

const updateTeacherSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(24).optional(),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  subjects: z.array(z.string().trim().min(1)).optional(),
  isActive: z.boolean().optional(),
});

const assignBatchTeacherSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('EXISTING'),
    teacherId: z.string().uuid(),
    subject: z.string().trim().min(1).max(80),
  }),
  z.object({
    mode: z.literal('NEW'),
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(24),
    subject: z.string().trim().min(1).max(80),
    password: z.string().min(6).max(128).optional(),
  }),
]);

const feeCreateSchema = z.object({
  studentId: z.string().uuid(),
  batchId: z.string().uuid().optional().nullable(),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/).optional().nullable(),
  billingPeriod: z.string().trim().min(2).max(80),
  feeType: z.enum(['MONTHLY', 'COURSE', 'CUSTOM']).default('MONTHLY'),
  totalAmount: z.number().positive(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(300).optional().nullable(),
});

const feeUpdateSchema = z.object({
  batchId: z.string().uuid().optional().nullable(),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/).optional().nullable(),
  billingPeriod: z.string().trim().min(2).max(80).optional(),
  feeType: z.enum(['MONTHLY', 'COURSE', 'CUSTOM']).optional(),
  totalAmount: z.number().positive().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(300).optional().nullable(),
});

const feePlanCreateSchema = z.object({
  studentId: z.string().uuid(),
  batchId: z.string().uuid().optional().nullable(),
  monthlyAmount: z.number().positive(),
  billingDay: z.number().int().min(1).max(28).default(5),
  startMonth: z.string().regex(/^\d{4}-\d{2}$/),
  isActive: z.boolean().default(true),
  notes: z.string().trim().max(300).optional().nullable(),
});

const feePlanUpdateSchema = z.object({
  batchId: z.string().uuid().optional().nullable(),
  monthlyAmount: z.number().positive().optional(),
  billingDay: z.number().int().min(1).max(28).optional(),
  startMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  isActive: z.boolean().optional(),
  notes: z.string().trim().max(300).optional().nullable(),
});

const paymentCreateSchema = z.object({
  amount: z.number().positive(),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'OTHER']),
  paymentDate: z.string().optional(),
  referenceNote: z.string().trim().max(250).optional().nullable(),
});

const paymentEditSchema = z.object({
  amount: z.number().positive(),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'OTHER']),
  referenceNote: z.string().trim().max(250).optional().nullable(),
  reason: z.string().trim().min(3).max(250),
});

const attendanceCorrectionSchema = z.object({
  status: z.enum(['PRESENT', 'ABSENT']),
  reason: z.string().trim().min(3).max(250),
});

async function generateNextCode(
  instituteId: string,
  table: 'students' | 'teachers',
  prefix: string,
): Promise<string> {
  const admin = getSupabaseAdmin()!;
  const { count } = await admin
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('institute_id', instituteId);
  const seq = (count ?? 0) + 1;
  return `${prefix}-${String(seq).padStart(3, '0')}`;
}

async function createUserAndStudent(params: {
  instituteId: string;
  instituteSlug: string;
  actorId: string;
  fullName: string;
  studentCode?: string;
  phone: string;
  parentName: string;
  parentPhone: string;
  email?: string | null;
  schoolName?: string | null;
  classGrade?: string | null;
  admissionDate?: string;
  batchId?: string | null;
  batchIds?: string[];
  password: string;
}) {
  const admin = getSupabaseAdmin()!;
  const year = new Date().getFullYear();
  const code = params.studentCode?.trim()
    ? normalizeLoginId(params.studentCode)
    : await generateNextCode(params.instituteId, 'students', `STU-${year}`);

  const { data: existingCode } = await admin
    .from('students')
    .select('id')
    .eq('institute_id', params.instituteId)
    .eq('student_code', code)
    .maybeSingle();

  if (existingCode) {
    throw new Error(`Student ID ${code} already exists in this institute.`);
  }

  const authEmail = buildInternalAuthEmail(code, params.instituteSlug);
  const { data: createdAuth, error: authError } = await admin.auth.admin.createUser({
    email: authEmail,
    password: params.password,
    email_confirm: true,
    user_metadata: {
      full_name: params.fullName,
      role: 'STUDENT',
      institute_id: params.instituteId,
      login_id: code,
    },
  });

  if (authError || !createdAuth.user) {
    throw new Error(authError?.message || 'Unable to provision student login.');
  }

  const profileId = createdAuth.user.id;
  const { error: profileError } = await admin.from('profiles').insert({
    id: profileId,
    institute_id: params.instituteId,
    role: 'STUDENT',
    login_id: code,
    auth_email: authEmail,
    full_name: params.fullName,
    phone: params.phone,
    is_active: true,
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(profileId);
    throw new Error('Failed to create student profile.');
  }

  const { data: student, error: studentError } = await admin
    .from('students')
    .insert({
      institute_id: params.instituteId,
      profile_id: profileId,
      student_code: code,
      full_name: params.fullName,
      phone: params.phone,
      parent_name: params.parentName,
      parent_phone: params.parentPhone,
      email: params.email || null,
      school_name: params.schoolName?.trim() || null,
      class_grade: params.classGrade?.trim() || null,
      admission_date: params.admissionDate || todayIstDate(),
      is_active: true,
    })
    .select('*')
    .single();

  if (studentError || !student) {
    await admin.from('profiles').delete().eq('id', profileId);
    await admin.auth.admin.deleteUser(profileId);
    throw new Error('Failed to create student record.');
  }

  const uniqueBatchIds = Array.from(
    new Set([
      ...(params.batchIds ?? []),
      ...(params.batchId ? [params.batchId] : []),
    ]),
  );

  if (uniqueBatchIds.length > 0) {
    await admin.from('batch_students').insert(
      uniqueBatchIds.map((bId) => ({
        institute_id: params.instituteId,
        batch_id: bId,
        student_id: student.id,
        is_active: true,
      })),
    );
  }

  await notifyInstituteOwners(admin, {
    instituteId: params.instituteId,
    type: 'STUDENT_ADDED',
    title: 'New Student Added',
    message: `${params.fullName} (${code}) was enrolled.`,
    linkPath: '/owner',
  });

  await recordAuditLog(admin, {
    instituteId: params.instituteId,
    actorProfileId: params.actorId,
    actorRole: 'OWNER',
    action: 'CREATE_STUDENT',
    entityType: 'students',
    entityId: student.id,
    afterData: {
      student_code: code,
      full_name: params.fullName,
      batch_ids: uniqueBatchIds,
    },
  });

  return { student, loginId: code };
}

async function createUserAndTeacher(params: {
  instituteId: string;
  instituteSlug: string;
  actorId: string;
  fullName: string;
  teacherCode?: string;
  phone: string;
  email?: string | null;
  subjects: string[];
  password: string;
}) {
  const admin = getSupabaseAdmin()!;
  const code = params.teacherCode?.trim()
    ? normalizeLoginId(params.teacherCode)
    : await generateNextCode(params.instituteId, 'teachers', 'TCH');

  const { data: existingCode } = await admin
    .from('teachers')
    .select('id')
    .eq('institute_id', params.instituteId)
    .eq('teacher_code', code)
    .maybeSingle();

  if (existingCode) {
    throw new Error(`Teacher ID ${code} already exists in this institute.`);
  }

  const authEmail = buildInternalAuthEmail(code, params.instituteSlug);
  const { data: createdAuth, error: authError } = await admin.auth.admin.createUser({
    email: authEmail,
    password: params.password,
    email_confirm: true,
    user_metadata: {
      full_name: params.fullName,
      role: 'TEACHER',
      institute_id: params.instituteId,
      login_id: code,
    },
  });

  if (authError || !createdAuth.user) {
    throw new Error(authError?.message || 'Unable to provision teacher login.');
  }

  const profileId = createdAuth.user.id;
  const { error: profileError } = await admin.from('profiles').insert({
    id: profileId,
    institute_id: params.instituteId,
    role: 'TEACHER',
    login_id: code,
    auth_email: authEmail,
    full_name: params.fullName,
    phone: params.phone,
    is_active: true,
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(profileId);
    throw new Error('Failed to create teacher profile.');
  }

  const { data: teacher, error: teacherError } = await admin
    .from('teachers')
    .insert({
      institute_id: params.instituteId,
      profile_id: profileId,
      teacher_code: code,
      full_name: params.fullName,
      phone: params.phone,
      email: params.email || null,
      subjects: params.subjects,
      is_active: true,
    })
    .select('*')
    .single();

  if (teacherError || !teacher) {
    await admin.from('profiles').delete().eq('id', profileId);
    await admin.auth.admin.deleteUser(profileId);
    throw new Error('Failed to create teacher record.');
  }

  await notifyInstituteOwners(admin, {
    instituteId: params.instituteId,
    type: 'TEACHER_ADDED',
    title: 'New Teacher Added',
    message: `${params.fullName} (${code}) joined the faculty.`,
    linkPath: '/owner',
  });

  await recordAuditLog(admin, {
    instituteId: params.instituteId,
    actorProfileId: params.actorId,
    actorRole: 'OWNER',
    action: 'CREATE_TEACHER',
    entityType: 'teachers',
    entityId: teacher.id,
    afterData: { teacher_code: code, full_name: params.fullName, subjects: params.subjects },
  });

  return { teacher, loginId: code };
}

// DASHBOARD ANALYTICS
ownerRouter.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const today = todayIstDate();
  const monthPrefix = today.slice(0, 7);

  try {
    await renewMonthlyFeeCycles(instituteId);

    const [
      studentsRes,
      teachersRes,
      batchesRes,
      classesRes,
      attendanceRes,
      feesRes,
      paymentsRes,
      testsRes,
      logsRes,
    ] = await Promise.all([
      admin.from('students').select('id, is_active').eq('institute_id', instituteId),
      admin.from('teachers').select('id, is_active').eq('institute_id', instituteId),
      admin.from('batches').select('id, name, status').eq('institute_id', instituteId),
      admin
        .from('classes')
        .select('id, subject, class_date, start_time, end_time, topic, status, batches ( name ), teachers ( full_name )')
        .eq('institute_id', instituteId)
        .gte('class_date', today)
        .order('class_date', { ascending: true })
        .order('start_time', { ascending: true })
        .limit(20),
      admin
        .from('attendance')
        .select('status, class_id, classes!inner ( class_date, status )')
        .eq('institute_id', instituteId),
      admin
        .from('fee_records')
        .select('id, total_amount, amount_paid, due_date, status, billing_period')
        .eq('institute_id', instituteId),
      admin
        .from('payments')
        .select('amount, payment_date')
        .eq('institute_id', instituteId),
      admin
        .from('tests')
        .select('id, title, subject, test_date, start_time, max_marks, status, batches ( name )')
        .eq('institute_id', instituteId)
        .eq('status', 'UPCOMING')
        .gte('test_date', today)
        .order('test_date', { ascending: true })
        .limit(8),
      admin
        .from('audit_logs')
        .select('id, actor_role, action, entity_type, after_data, reason, created_at, profiles ( full_name )')
        .eq('institute_id', instituteId)
        .order('created_at', { ascending: false })
        .limit(12),
    ]);

    const activeStudents = (studentsRes.data ?? []).filter((s) => s.is_active).length;
    const activeTeachers = (teachersRes.data ?? []).filter((t) => t.is_active).length;
    const activeBatches = (batchesRes.data ?? []).filter((b) => b.status === 'ACTIVE').length;

    const todaysClasses = (classesRes.data ?? []).filter((c) => c.class_date === today);

    let todayPresent = 0;
    let todayTotal = 0;
    const monthlyAttendanceMap = new Map<string, { present: number; total: number }>();

    for (const att of attendanceRes.data ?? []) {
      const cls = Array.isArray(att.classes) ? att.classes[0] : att.classes;
      if (!cls || cls.status === 'CANCELLED') continue;
      if (cls.class_date === today) {
        todayTotal += 1;
        if (att.status === 'PRESENT') todayPresent += 1;
      }
      const mKey = String(cls.class_date).slice(0, 7);
      const bucket = monthlyAttendanceMap.get(mKey) ?? { present: 0, total: 0 };
      bucket.total += 1;
      if (att.status === 'PRESENT') bucket.present += 1;
      monthlyAttendanceMap.set(mKey, bucket);
    }

    let feesCollectedThisMonth = 0;
    const monthlyCollectionsMap = new Map<string, number>();
    for (const p of paymentsRes.data ?? []) {
      const pMonth = String(p.payment_date).slice(0, 7);
      const amt = Number(p.amount);
      monthlyCollectionsMap.set(pMonth, (monthlyCollectionsMap.get(pMonth) ?? 0) + amt);
      if (pMonth === monthPrefix) {
        feesCollectedThisMonth += amt;
      }
    }

    let pendingFees = 0;
    let overdueFees = 0;
    for (const f of feesRes.data ?? []) {
      const total = Number(f.total_amount);
      const paid = Number(f.amount_paid);
      const rem = calculateRemainingBalance(total, paid);
      if (rem <= 0) continue;
      const computed = computeFeeStatus(total, paid, f.due_date, today);
      if (computed === 'OVERDUE') {
        overdueFees += rem;
      } else {
        pendingFees += rem;
      }
    }

    const monthlyTrend = Array.from(
      new Set([...monthlyCollectionsMap.keys(), ...monthlyAttendanceMap.keys(), monthPrefix]),
    )
      .sort()
      .slice(-6)
      .map((month) => {
        const att = monthlyAttendanceMap.get(month) ?? { present: 0, total: 0 };
        return {
          month,
          collected: monthlyCollectionsMap.get(month) ?? 0,
          attendancePct: att.total > 0 ? Math.round((att.present / att.total) * 100) : 0,
        };
      });

    res.json({
      kpis: {
        totalStudents: activeStudents,
        totalTeachers: activeTeachers,
        activeBatches,
        todaysClassesCount: todaysClasses.length,
        todayAttendance: {
          present: todayPresent,
          total: todayTotal,
          percentage: todayTotal > 0 ? Math.round((todayPresent / todayTotal) * 100) : 0,
        },
        feesCollectedThisMonth,
        pendingFees,
        overdueFees,
        upcomingTestsCount: (testsRes.data ?? []).length,
      },
      todaysClasses: todaysClasses.map((c) => {
        const b = Array.isArray(c.batches) ? c.batches[0] : c.batches;
        const t = Array.isArray(c.teachers) ? c.teachers[0] : c.teachers;
        return {
          id: c.id,
          subject: c.subject,
          topic: c.topic,
          classDate: c.class_date,
          startTime: c.start_time,
          endTime: c.end_time,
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
          batchName: b?.name ?? 'Batch',
        };
      }),
      recentActivities: (logsRes.data ?? []).map((l) => {
        const actor = Array.isArray(l.profiles) ? l.profiles[0] : l.profiles;
        return {
          id: l.id,
          action: l.action,
          entityType: l.entity_type,
          actorName: actor?.full_name ?? l.actor_role ?? 'System',
          reason: l.reason,
          createdAt: l.created_at,
        };
      }),
      monthlyTrend,
    });
  } catch (err) {
    console.error('Owner dashboard error:', err);
    res.status(500).json({ error: 'Failed to load owner dashboard.' });
  }
});

// BATCHES CRUD & DETAILS
ownerRouter.get('/batches', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const [batchesRes, enrollmentsRes, assignmentsRes] = await Promise.all([
      admin
        .from('batches')
        .select('*')
        .eq('institute_id', instituteId)
        .order('created_at', { ascending: false }),
      admin
        .from('batch_students')
        .select('batch_id, student_id')
        .eq('institute_id', instituteId)
        .eq('is_active', true),
      admin
        .from('batch_teachers')
        .select('batch_id, teacher_id')
        .eq('institute_id', instituteId)
        .eq('is_active', true),
    ]);

    const studentCounts = new Map<string, number>();
    for (const row of enrollmentsRes.data ?? []) {
      studentCounts.set(row.batch_id, (studentCounts.get(row.batch_id) ?? 0) + 1);
    }
    const teacherSets = new Map<string, Set<string>>();
    for (const row of assignmentsRes.data ?? []) {
      const set = teacherSets.get(row.batch_id) ?? new Set<string>();
      set.add(row.teacher_id);
      teacherSets.set(row.batch_id, set);
    }

    res.json({
      batches: (batchesRes.data ?? []).map((b) => ({
        id: b.id,
        name: b.name,
        courseOrClass: b.course_or_class,
        description: b.description,
        timing: b.timing,
        status: b.status,
        studentCount: studentCounts.get(b.id) ?? 0,
        teacherCount: teacherSets.get(b.id)?.size ?? 0,
        createdAt: b.created_at,
      })),
    });
  } catch (err) {
    console.error('List batches error:', err);
    res.status(500).json({ error: 'Failed to load batches.' });
  }
});

ownerRouter.get('/batches/:batchId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { batchId } = req.params;

  try {
    const [batchRes, studentsRes, teachersRes] = await Promise.all([
      admin
        .from('batches')
        .select('*')
        .eq('id', batchId)
        .eq('institute_id', instituteId)
        .single(),
      admin
        .from('batch_students')
        .select('id, enrolled_at, students ( id, student_code, full_name, phone, parent_name, parent_phone, school_name, class_grade, is_active )')
        .eq('batch_id', batchId)
        .eq('institute_id', instituteId)
        .eq('is_active', true),
      admin
        .from('batch_teachers')
        .select('id, subject, assigned_at, teachers ( id, teacher_code, full_name, phone, subjects, is_active )')
        .eq('batch_id', batchId)
        .eq('institute_id', instituteId)
        .eq('is_active', true),
    ]);

    if (batchRes.error || !batchRes.data) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }

    res.json({
      batch: {
        id: batchRes.data.id,
        name: batchRes.data.name,
        courseOrClass: batchRes.data.course_or_class,
        description: batchRes.data.description,
        timing: batchRes.data.timing,
        status: batchRes.data.status,
      },
      students: (studentsRes.data ?? []).map((row) => {
        const s = Array.isArray(row.students) ? row.students[0] : row.students;
        return {
          enrollmentId: row.id,
          enrolledAt: row.enrolled_at,
          id: s?.id,
          studentCode: s?.student_code,
          fullName: s?.full_name,
          phone: s?.phone,
          parentName: s?.parent_name,
          parentPhone: s?.parent_phone,
          schoolName: s?.school_name ?? null,
          classGrade: s?.class_grade ?? null,
          isActive: s?.is_active,
        };
      }),
      teachers: (teachersRes.data ?? []).map((row) => {
        const t = Array.isArray(row.teachers) ? row.teachers[0] : row.teachers;
        return {
          assignmentId: row.id,
          subject: row.subject,
          assignedAt: row.assigned_at,
          teacherId: t?.id,
          teacherCode: t?.teacher_code,
          fullName: t?.full_name,
          phone: t?.phone,
          isActive: t?.is_active,
        };
      }),
    });
  } catch (err) {
    console.error('Batch detail error:', err);
    res.status(500).json({ error: 'Failed to load batch details.' });
  }
});

ownerRouter.post('/batches', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const parsed = batchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid batch data.' });
    return;
  }

  try {
    const { data, error } = await admin
      .from('batches')
      .insert({
        institute_id: req.authUser!.instituteId,
        name: parsed.data.name,
        course_or_class: parsed.data.courseOrClass,
        description: parsed.data.description || null,
        timing: parsed.data.timing,
        status: parsed.data.status ?? 'ACTIVE',
      })
      .select('*')
      .single();

    if (error || !data) {
      res.status(400).json({ error: error?.message || 'Unable to create batch.' });
      return;
    }

    await recordAuditLog(admin, {
      instituteId: req.authUser!.instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'CREATE_BATCH',
      entityType: 'batches',
      entityId: data.id,
      afterData: { name: data.name, course: data.course_or_class },
    });

    res.status(201).json({ batch: data });
  } catch (err) {
    console.error('Create batch error:', err);
    res.status(500).json({ error: 'Failed to create batch.' });
  }
});

ownerRouter.patch('/batches/:batchId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const parsed = batchSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid batch update.' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.courseOrClass !== undefined) updates.course_or_class = parsed.data.courseOrClass;
  if (parsed.data.description !== undefined) updates.description = parsed.data.description;
  if (parsed.data.timing !== undefined) updates.timing = parsed.data.timing;
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;

  try {
    const { data, error } = await admin
      .from('batches')
      .update(updates)
      .eq('id', req.params.batchId)
      .eq('institute_id', req.authUser!.instituteId)
      .select('*')
      .single();

    if (error || !data) {
      res.status(404).json({ error: 'Batch not found or could not be updated.' });
      return;
    }

    await recordAuditLog(admin, {
      instituteId: req.authUser!.instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'UPDATE_BATCH',
      entityType: 'batches',
      entityId: data.id,
      afterData: updates,
    });

    res.json({ batch: data });
  } catch (err) {
    console.error('Update batch error:', err);
    res.status(500).json({ error: 'Failed to update batch.' });
  }
});

ownerRouter.delete('/batches/:batchId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { batchId } = req.params;

  try {
    const { data: existing } = await admin
      .from('batches')
      .select('id, name')
      .eq('id', batchId)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }

    const [{ count: classCount }, { count: testCount }, { count: feeCount }] = await Promise.all([
      admin.from('classes').select('id', { count: 'exact', head: true }).eq('batch_id', batchId),
      admin.from('tests').select('id', { count: 'exact', head: true }).eq('batch_id', batchId),
      admin.from('fee_records').select('id', { count: 'exact', head: true }).eq('batch_id', batchId),
    ]);

    if ((classCount ?? 0) > 0 || (testCount ?? 0) > 0 || (feeCount ?? 0) > 0) {
      await admin
        .from('batches')
        .update({ status: 'ARCHIVED' })
        .eq('id', batchId)
        .eq('institute_id', instituteId);

      res.json({
        archived: true,
        message: 'Batch has historical classes, tests, or fee records, so it was archived to preserve records.',
      });
      return;
    }

    await admin.from('batch_students').delete().eq('batch_id', batchId);
    await admin.from('batch_teachers').delete().eq('batch_id', batchId);
    await admin.from('batches').delete().eq('id', batchId).eq('institute_id', instituteId);

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'DELETE_BATCH',
      entityType: 'batches',
      entityId: batchId,
      beforeData: { name: existing.name },
    });

    res.json({ deleted: true, message: 'Batch deleted.' });
  } catch (err) {
    console.error('Delete batch error:', err);
    res.status(500).json({ error: 'Failed to delete or archive batch.' });
  }
});

// STUDENTS CRUD & BATCH ENROLLMENT
ownerRouter.get('/students', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const [studentsRes, enrollmentsRes] = await Promise.all([
      admin
        .from('students')
        .select('*')
        .eq('institute_id', instituteId)
        .order('created_at', { ascending: false }),
      admin
        .from('batch_students')
        .select('student_id, batch_id, batches ( name )')
        .eq('institute_id', instituteId)
        .eq('is_active', true),
    ]);

    const batchesByStudent = new Map<string, Array<{ id: string; name: string }>>();
    for (const row of enrollmentsRes.data ?? []) {
      const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
      const list = batchesByStudent.get(row.student_id) ?? [];
      if (!list.some((item) => item.id === row.batch_id)) {
        list.push({
          id: row.batch_id,
          name: b?.name ?? 'Assigned Batch',
        });
      }
      batchesByStudent.set(row.student_id, list);
    }

    res.json({
      students: (studentsRes.data ?? []).map((s) => {
        const activeBatches = batchesByStudent.get(s.id) ?? [];
        return {
          id: s.id,
          profileId: s.profile_id,
          studentCode: s.student_code,
          fullName: s.full_name,
          phone: s.phone,
          parentName: s.parent_name,
          parentPhone: s.parent_phone,
          email: s.email,
          schoolName: s.school_name ?? null,
          classGrade: s.class_grade ?? null,
          admissionDate: s.admission_date,
          isActive: s.is_active,
          activeBatchId: activeBatches[0]?.id ?? null,
          activeBatchName:
            activeBatches.length > 0 ? activeBatches.map((b) => b.name).join(', ') : null,
          activeBatchIds: activeBatches.map((b) => b.id),
          activeBatches,
        };
      }),
    });
  } catch (err) {
    console.error('List students error:', err);
    res.status(500).json({ error: 'Failed to fetch students.' });
  }
});

ownerRouter.get('/students/:studentId/overall-report', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const report = await buildOverallStudentReport({
      admin,
      instituteId,
      studentId: req.params.studentId,
      includeFees: true,
    });

    if (!report) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    res.json({ report });
  } catch (err) {
    console.error('Owner overall student report error:', err);
    res.status(500).json({ error: 'Failed to compile overall student report.' });
  }
});

ownerRouter.post('/students', async (req: AuthenticatedRequest, res) => {
  const parsed = createStudentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid student details.' });
    return;
  }

  try {
    const result = await createUserAndStudent({
      instituteId: req.authUser!.instituteId,
      instituteSlug: req.authUser!.institute.slug,
      actorId: req.authUser!.id,
      ...parsed.data,
    });
    res.status(201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create student.';
    res.status(400).json({ error: message });
  }
});

ownerRouter.patch('/students/:studentId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = updateStudentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid student update.' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.fullName !== undefined) updates.full_name = parsed.data.fullName;
  if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
  if (parsed.data.parentName !== undefined) updates.parent_name = parsed.data.parentName;
  if (parsed.data.parentPhone !== undefined) updates.parent_phone = parsed.data.parentPhone;
  if (parsed.data.email !== undefined) updates.email = parsed.data.email || null;
  if (parsed.data.schoolName !== undefined) updates.school_name = parsed.data.schoolName?.trim() || null;
  if (parsed.data.classGrade !== undefined) updates.class_grade = parsed.data.classGrade?.trim() || null;
  if (parsed.data.admissionDate !== undefined) updates.admission_date = parsed.data.admissionDate;
  if (parsed.data.isActive !== undefined) updates.is_active = parsed.data.isActive;

  try {
    const queryResult =
      Object.keys(updates).length > 0
        ? await admin
            .from('students')
            .update(updates)
            .eq('id', req.params.studentId)
            .eq('institute_id', instituteId)
            .select('*')
            .single()
        : await admin
            .from('students')
            .select('*')
            .eq('id', req.params.studentId)
            .eq('institute_id', instituteId)
            .single();

    const { data: student, error } = queryResult;
    if (error || !student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    if (student.profile_id) {
      const profileUpdates: Record<string, unknown> = {};
      if (parsed.data.fullName !== undefined) profileUpdates.full_name = parsed.data.fullName;
      if (parsed.data.phone !== undefined) profileUpdates.phone = parsed.data.phone;
      if (parsed.data.isActive !== undefined) profileUpdates.is_active = parsed.data.isActive;
      if (Object.keys(profileUpdates).length > 0) {
        await admin
          .from('profiles')
          .update(profileUpdates)
          .eq('id', String(student.profile_id));
      }
    }

    if (parsed.data.batchIds !== undefined) {
      const targetIds = Array.from(new Set(parsed.data.batchIds));
      const { data: currentEnrollments } = await admin
        .from('batch_students')
        .select('id, batch_id')
        .eq('institute_id', instituteId)
        .eq('student_id', String(student.id))
        .eq('is_active', true);

      const currentIds = new Set((currentEnrollments ?? []).map((e) => e.batch_id));
      const toRemove = (currentEnrollments ?? [])
        .filter((e) => !targetIds.includes(e.batch_id))
        .map((e) => e.id);
      const toAdd = targetIds.filter((bId) => !currentIds.has(bId));

      if (toRemove.length > 0) {
        await admin
          .from('batch_students')
          .update({ is_active: false, left_at: new Date().toISOString() })
          .in('id', toRemove);
      }

      if (toAdd.length > 0) {
        await admin.from('batch_students').insert(
          toAdd.map((bId) => ({
            institute_id: instituteId,
            batch_id: bId,
            student_id: String(student!.id),
            is_active: true,
          })),
        );
      }
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'UPDATE_STUDENT',
      entityType: 'students',
      entityId: String(student.id),
      afterData: {
        ...updates,
        ...(parsed.data.batchIds !== undefined ? { batch_ids: parsed.data.batchIds } : {}),
      },
    });

    res.json({ student });
  } catch (err) {
    console.error('Update student error:', err);
    res.status(500).json({ error: 'Failed to update student.' });
  }
});

ownerRouter.delete('/students/:studentId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { studentId } = req.params;

  try {
    const { data: student } = await admin
      .from('students')
      .select('id, full_name, student_code, profile_id')
      .eq('id', studentId)
      .eq('institute_id', instituteId)
      .single();

    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    // Delete dependent student records in topological order to respect RESTRICT FKs
    await admin.from('payments').delete().eq('student_id', studentId).eq('institute_id', instituteId);
    await admin.from('fee_records').delete().eq('student_id', studentId).eq('institute_id', instituteId);
    try {
      await admin
        .from('monthly_fee_plans')
        .delete()
        .eq('student_id', studentId)
        .eq('institute_id', instituteId);
    } catch {
      // Ignore if optional monthly_fee_plans table is not provisioned yet
    }
    await admin.from('attendance').delete().eq('student_id', studentId).eq('institute_id', instituteId);
    await admin.from('test_results').delete().eq('student_id', studentId).eq('institute_id', instituteId);
    await admin.from('batch_students').delete().eq('student_id', studentId).eq('institute_id', instituteId);

    const { error: deleteStudentErr } = await admin
      .from('students')
      .delete()
      .eq('id', studentId)
      .eq('institute_id', instituteId);

    if (deleteStudentErr) {
      res.status(400).json({ error: deleteStudentErr.message || 'Unable to delete student.' });
      return;
    }

    if (student.profile_id) {
      await admin.from('notifications').delete().eq('recipient_profile_id', student.profile_id);
      await admin.from('profiles').delete().eq('id', student.profile_id);
      try {
        await admin.auth.admin.deleteUser(student.profile_id);
      } catch {
        // Best-effort auth cleanup
      }
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'DELETE_STUDENT',
      entityType: 'students',
      entityId: studentId,
      beforeData: { full_name: student.full_name, student_code: student.student_code },
    });

    res.json({ deleted: true, message: `${student.full_name} removed permanently.` });
  } catch (err) {
    console.error('Delete student error:', err);
    res.status(500).json({ error: 'Failed to delete student.' });
  }
});

// Add existing students (OPTION A) or create new student (OPTION B) to a batch
ownerRouter.post('/batches/:batchId/students', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { batchId } = req.params;

  try {
    if (req.body?.mode === 'EXISTING') {
      const idsSchema = z.object({
        mode: z.literal('EXISTING'),
        studentIds: z.array(z.string().uuid()).min(1),
      });
      const parsed = idsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Select at least one student to add.' });
        return;
      }

      let added = 0;
      for (const studentId of parsed.data.studentIds) {
        const { data: existing } = await admin
          .from('batch_students')
          .select('id')
          .eq('batch_id', batchId)
          .eq('student_id', studentId)
          .eq('is_active', true)
          .maybeSingle();

        if (!existing) {
          await admin.from('batch_students').insert({
            institute_id: instituteId,
            batch_id: batchId,
            student_id: studentId,
            is_active: true,
          });
          added += 1;
        }
      }

      res.json({
        added,
        message:
          added > 0
            ? `${added} student(s) assigned to batch.`
            : 'Selected student(s) are already active in this batch.',
      });
      return;
    }

    const parsedNew = createStudentSchema.safeParse(req.body);
    if (!parsedNew.success) {
      res.status(400).json({ error: parsedNew.error.issues[0]?.message ?? 'Invalid student data.' });
      return;
    }

    const created = await createUserAndStudent({
      instituteId,
      instituteSlug: req.authUser!.institute.slug,
      actorId: req.authUser!.id,
      ...parsedNew.data,
      batchId,
    });
    res.status(201).json(created);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to add student to batch.';
    res.status(400).json({ error: message });
  }
});

// Move student between batches while preserving all historical records
ownerRouter.post('/students/:studentId/move-batch', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { studentId } = req.params;
  const schema = z.object({ targetBatchId: z.string().uuid() });
  const parsed = schema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Select a valid destination batch.' });
    return;
  }

  try {
    const nowIso = new Date().toISOString();
    await admin
      .from('batch_students')
      .update({ is_active: false, left_at: nowIso })
      .eq('institute_id', instituteId)
      .eq('student_id', studentId)
      .eq('is_active', true);

    await admin.from('batch_students').insert({
      institute_id: instituteId,
      batch_id: parsed.data.targetBatchId,
      student_id: studentId,
      is_active: true,
    });

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'MOVE_STUDENT_BATCH',
      entityType: 'batch_students',
      entityId: studentId,
      afterData: { target_batch_id: parsed.data.targetBatchId },
      reason: 'Student moved between batches with history preserved',
    });

    res.json({ message: 'Student moved to new batch. All historical attendance, fee, and test records were preserved.' });
  } catch (err) {
    console.error('Move student batch error:', err);
    res.status(500).json({ error: 'Failed to move student batch.' });
  }
});

// TEACHERS CRUD & BATCH ASSIGNMENTS
ownerRouter.get('/teachers', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const [teachersRes, assignmentsRes] = await Promise.all([
      admin
        .from('teachers')
        .select('*')
        .eq('institute_id', instituteId)
        .order('created_at', { ascending: false }),
      admin
        .from('batch_teachers')
        .select('id, teacher_id, batch_id, subject, batches ( name )')
        .eq('institute_id', instituteId)
        .eq('is_active', true),
    ]);

    const assignmentsByTeacher = new Map<
      string,
      Array<{ assignmentId: string; batchId: string; batchName: string; subject: string }>
    >();

    for (const row of assignmentsRes.data ?? []) {
      const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
      const list = assignmentsByTeacher.get(row.teacher_id) ?? [];
      list.push({
        assignmentId: row.id,
        batchId: row.batch_id,
        batchName: b?.name ?? 'Batch',
        subject: row.subject,
      });
      assignmentsByTeacher.set(row.teacher_id, list);
    }

    res.json({
      teachers: (teachersRes.data ?? []).map((t) => ({
        id: t.id,
        profileId: t.profile_id,
        teacherCode: t.teacher_code,
        fullName: t.full_name,
        phone: t.phone,
        email: t.email,
        subjects: t.subjects ?? [],
        isActive: t.is_active,
        assignedBatches: assignmentsByTeacher.get(t.id) ?? [],
      })),
    });
  } catch (err) {
    console.error('List teachers error:', err);
    res.status(500).json({ error: 'Failed to load teachers.' });
  }
});

ownerRouter.post('/teachers', async (req: AuthenticatedRequest, res) => {
  const parsed = createTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid teacher details.' });
    return;
  }

  try {
    const result = await createUserAndTeacher({
      instituteId: req.authUser!.instituteId,
      instituteSlug: req.authUser!.institute.slug,
      actorId: req.authUser!.id,
      ...parsed.data,
    });
    res.status(201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create teacher.';
    res.status(400).json({ error: message });
  }
});

ownerRouter.patch('/teachers/:teacherId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = updateTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid teacher update.' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.fullName !== undefined) updates.full_name = parsed.data.fullName;
  if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
  if (parsed.data.email !== undefined) updates.email = parsed.data.email || null;
  if (parsed.data.subjects !== undefined) updates.subjects = parsed.data.subjects;
  if (parsed.data.isActive !== undefined) updates.is_active = parsed.data.isActive;

  try {
    const { data: teacher, error } = await admin
      .from('teachers')
      .update(updates)
      .eq('id', req.params.teacherId)
      .eq('institute_id', instituteId)
      .select('*')
      .single();

    if (error || !teacher) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }

    if (teacher.profile_id) {
      const profileUpdates: Record<string, unknown> = {};
      if (parsed.data.fullName !== undefined) profileUpdates.full_name = parsed.data.fullName;
      if (parsed.data.phone !== undefined) profileUpdates.phone = parsed.data.phone;
      if (parsed.data.isActive !== undefined) profileUpdates.is_active = parsed.data.isActive;
      if (Object.keys(profileUpdates).length > 0) {
        await admin.from('profiles').update(profileUpdates).eq('id', teacher.profile_id);
      }
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'UPDATE_TEACHER',
      entityType: 'teachers',
      entityId: teacher.id,
      afterData: updates,
    });

    res.json({ teacher });
  } catch (err) {
    console.error('Update teacher error:', err);
    res.status(500).json({ error: 'Failed to update teacher.' });
  }
});

ownerRouter.delete('/teachers/:teacherId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { teacherId } = req.params;

  try {
    const { data: teacher } = await admin
      .from('teachers')
      .select('id, full_name, teacher_code, profile_id')
      .eq('id', teacherId)
      .eq('institute_id', instituteId)
      .single();

    if (!teacher) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }

    const [{ count: classCount }, { count: testCount }] = await Promise.all([
      admin.from('classes').select('id', { count: 'exact', head: true }).eq('teacher_id', teacherId),
      admin.from('tests').select('id', { count: 'exact', head: true }).eq('teacher_id', teacherId),
    ]);

    if ((classCount ?? 0) > 0 || (testCount ?? 0) > 0) {
      await admin
        .from('teachers')
        .update({ is_active: false })
        .eq('id', teacherId)
        .eq('institute_id', instituteId);
      if (teacher.profile_id) {
        await admin.from('profiles').update({ is_active: false }).eq('id', teacher.profile_id);
      }
      res.json({
        deactivated: true,
        message: `${teacher.full_name} has scheduled classes or tests, so the account was deactivated to preserve academic history.`,
      });
      return;
    }

    await admin.from('batch_teachers').delete().eq('teacher_id', teacherId).eq('institute_id', instituteId);
    const { error: delErr } = await admin
      .from('teachers')
      .delete()
      .eq('id', teacherId)
      .eq('institute_id', instituteId);

    if (delErr) {
      res.status(400).json({ error: delErr.message || 'Unable to delete teacher.' });
      return;
    }

    if (teacher.profile_id) {
      await admin.from('notifications').delete().eq('recipient_profile_id', teacher.profile_id);
      await admin.from('profiles').delete().eq('id', teacher.profile_id);
      try {
        await admin.auth.admin.deleteUser(teacher.profile_id);
      } catch {
        // Best-effort auth cleanup
      }
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'DELETE_TEACHER',
      entityType: 'teachers',
      entityId: teacherId,
      beforeData: { full_name: teacher.full_name, teacher_code: teacher.teacher_code },
    });

    res.json({ deleted: true, message: `${teacher.full_name} removed permanently.` });
  } catch (err) {
    console.error('Delete teacher error:', err);
    res.status(500).json({ error: 'Failed to delete teacher.' });
  }
});

// Assign existing teacher (OPTION A) or quick-create new teacher (OPTION B) to a batch
ownerRouter.post('/batches/:batchId/teachers', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { batchId } = req.params;
  const parsed = assignBatchTeacherSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid teacher assignment.' });
    return;
  }

  try {
    let teacherId: string;
    let teacherProfileId: string | null = null;
    let teacherName = '';
    let generatedCredentials: { loginId: string } | null = null;

    if (parsed.data.mode === 'EXISTING') {
      const { data: teacher } = await admin
        .from('teachers')
        .select('id, profile_id, full_name')
        .eq('id', parsed.data.teacherId)
        .eq('institute_id', instituteId)
        .single();
      if (!teacher) {
        res.status(404).json({ error: 'Selected teacher was not found.' });
        return;
      }
      teacherId = teacher.id;
      teacherProfileId = teacher.profile_id;
      teacherName = teacher.full_name;
    } else {
      const tempPassword = parsed.data.password?.trim() || 'Yagpal@123';
      const created = await createUserAndTeacher({
        instituteId,
        instituteSlug: req.authUser!.institute.slug,
        actorId: req.authUser!.id,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        subjects: [parsed.data.subject],
        password: tempPassword,
      });
      teacherId = created.teacher.id;
      teacherProfileId = created.teacher.profile_id;
      teacherName = created.teacher.full_name;
      generatedCredentials = { loginId: created.loginId };
    }

    // Prevent duplicate assignment for same batch + teacher + subject (case-insensitive)
    const { data: existingAssignments } = await admin
      .from('batch_teachers')
      .select('id, subject')
      .eq('batch_id', batchId)
      .eq('teacher_id', teacherId)
      .eq('is_active', true);

    const duplicate = (existingAssignments ?? []).find(
      (a) => a.subject.trim().toLowerCase() === parsed.data.subject.trim().toLowerCase(),
    );

    if (duplicate) {
      res.status(409).json({
        error: `${teacherName} is already assigned to teach ${parsed.data.subject} in this batch.`,
      });
      return;
    }

    const { data: batchRow } = await admin
      .from('batches')
      .select('name')
      .eq('id', batchId)
      .single();

    const { data: assignment, error: assignError } = await admin
      .from('batch_teachers')
      .insert({
        institute_id: instituteId,
        batch_id: batchId,
        teacher_id: teacherId,
        subject: parsed.data.subject.trim(),
        is_active: true,
      })
      .select('*')
      .single();

    if (assignError || !assignment) {
      res.status(400).json({ error: assignError?.message || 'Unable to assign teacher.' });
      return;
    }

    if (teacherProfileId) {
      await createNotification(admin, {
        instituteId,
        recipientProfileId: teacherProfileId,
        recipientRole: 'TEACHER',
        type: 'BATCH_ASSIGNED',
        title: 'New Batch Assigned',
        message: `You have been assigned to ${batchRow?.name ?? 'a batch'} for ${parsed.data.subject}.`,
        linkPath: '/teacher',
      });
    }

    res.status(201).json({
      assignment,
      generatedCredentials,
      message: `${teacherName} assigned to ${batchRow?.name ?? 'batch'} for ${parsed.data.subject}.`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to assign teacher.';
    res.status(400).json({ error: message });
  }
});

ownerRouter.delete(
  '/batches/:batchId/teachers/:assignmentId',
  async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseAdmin()!;
    await admin
      .from('batch_teachers')
      .update({ is_active: false })
      .eq('id', req.params.assignmentId)
      .eq('batch_id', req.params.batchId)
      .eq('institute_id', req.authUser!.instituteId);
    res.json({ removed: true });
  },
);

// FEES, MONTHLY CYCLES & PAYMENTS MANAGEMENT
ownerRouter.get('/fees', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const today = todayIstDate();

  try {
    const renewal = await renewMonthlyFeeCycles(instituteId);

    const [feesRes, paymentsRes, plansRes] = await Promise.all([
      admin
        .from('fee_records')
        .select('*, students ( full_name, student_code ), batches ( name )')
        .eq('institute_id', instituteId)
        .order('due_date', { ascending: false }),
      admin
        .from('payments')
        .select('*')
        .eq('institute_id', instituteId)
        .order('payment_date', { ascending: false }),
      admin
        .from('monthly_fee_plans')
        .select('*, students ( full_name, student_code ), batches ( name )')
        .eq('institute_id', instituteId)
        .order('created_at', { ascending: false }),
    ]);

    const schemaSupportsPlans =
      renewal.schemaAvailable !== false && !isMissingMonthlyPlanSchemaError(plansRes.error);

    const paymentsByFee = new Map<string, Array<{
      id: string;
      feeRecordId: string;
      studentId: string;
      amount: number;
      paymentDate: string;
      paymentMethod: string;
      referenceNote: string | null;
    }>>();

    for (const p of paymentsRes.data ?? []) {
      const list = paymentsByFee.get(p.fee_record_id) ?? [];
      list.push({
        id: p.id,
        feeRecordId: p.fee_record_id,
        studentId: p.student_id,
        amount: Number(p.amount),
        paymentDate: p.payment_date,
        paymentMethod: p.payment_method,
        referenceNote: p.reference_note,
      });
      paymentsByFee.set(p.fee_record_id, list);
    }

    const fees = (feesRes.data ?? []).map((f) => {
      const totalAmount = Number(f.total_amount);
      const amountPaid = Number(f.amount_paid);
      const remainingBalance = calculateRemainingBalance(totalAmount, amountPaid);
      const status = computeFeeStatus(totalAmount, amountPaid, f.due_date, today);
      const s = Array.isArray(f.students) ? f.students[0] : f.students;
      const b = Array.isArray(f.batches) ? f.batches[0] : f.batches;
      const billingMonth =
        typeof f.billing_month === 'string' && /^\d{4}-\d{2}$/.test(f.billing_month)
          ? f.billing_month
          : inferBillingMonth(f.billing_period, f.due_date);

      return {
        id: f.id,
        studentId: f.student_id,
        studentName: s?.full_name ?? 'Student',
        studentCode: s?.student_code ?? '',
        batchId: f.batch_id,
        batchName: b?.name ?? null,
        feePlanId: f.fee_plan_id ?? null,
        billingMonth,
        billingPeriod: f.billing_period,
        feeType: f.fee_type,
        totalAmount,
        amountPaid,
        remainingBalance,
        dueDate: f.due_date,
        status,
        notes: f.notes,
        payments: paymentsByFee.get(f.id) ?? [],
      };
    });

    const feePlans = plansRes.error
      ? []
      : (plansRes.data ?? []).map((p) => {
          const s = Array.isArray(p.students) ? p.students[0] : p.students;
          const b = Array.isArray(p.batches) ? p.batches[0] : p.batches;
          return {
            id: p.id,
            studentId: p.student_id,
            studentName: s?.full_name ?? 'Student',
            studentCode: s?.student_code ?? '',
            batchId: p.batch_id,
            batchName: b?.name ?? null,
            monthlyAmount: Number(p.monthly_amount),
            billingDay: Number(p.billing_day),
            startMonth: p.start_month,
            lastGeneratedMonth: p.last_generated_month ?? null,
            isActive: Boolean(p.is_active),
            notes: p.notes ?? null,
            createdAt: p.created_at,
          };
        });

    res.json({
      fees,
      feePlans,
      schemaSupportsPlans,
      autoRenewedCount: renewal.generatedInvoices,
    });
  } catch (err) {
    console.error('List fees error:', err);
    res.status(500).json({ error: 'Failed to load fee records.' });
  }
});

ownerRouter.post('/fees', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = feeCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid fee record.' });
    return;
  }

  const today = todayIstDate();
  const initialStatus = computeFeeStatus(parsed.data.totalAmount, 0, parsed.data.dueDate, today);
  const resolvedBillingMonth =
    parsed.data.billingMonth || inferBillingMonth(parsed.data.billingPeriod, parsed.data.dueDate);

  try {
    const basePayload = {
      institute_id: instituteId,
      student_id: parsed.data.studentId,
      batch_id: parsed.data.batchId ?? null,
      billing_period: parsed.data.billingPeriod,
      fee_type: parsed.data.feeType,
      total_amount: parsed.data.totalAmount,
      amount_paid: 0,
      due_date: parsed.data.dueDate,
      status: initialStatus,
      notes: parsed.data.notes ?? null,
      created_by: req.authUser!.id,
    };

    let insertResult = await admin
      .from('fee_records')
      .insert({ ...basePayload, billing_month: resolvedBillingMonth })
      .select('*')
      .single();

    if (insertResult.error && isMissingMonthlyPlanSchemaError(insertResult.error)) {
      insertResult = await admin.from('fee_records').insert(basePayload).select('*').single();
    }

    const { data, error } = insertResult;
    if (error || !data) {
      res.status(400).json({ error: error?.message || 'Unable to create fee record.' });
      return;
    }

    const { data: student } = await admin
      .from('students')
      .select('profile_id, full_name')
      .eq('id', parsed.data.studentId)
      .single();

    if (student?.profile_id) {
      await createNotification(admin, {
        instituteId,
        recipientProfileId: student.profile_id,
        recipientRole: 'STUDENT',
        type: 'FEE_DUE_REMINDER',
        title: `New Fee Issued — ${parsed.data.billingPeriod}`,
        message: `Fee of ${formatInr(parsed.data.totalAmount)} is due on ${formatIstDate(parsed.data.dueDate)}.`,
        linkPath: '/student',
      });
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'CREATE_FEE_RECORD',
      entityType: 'fee_records',
      entityId: data.id,
      afterData: {
        student_id: parsed.data.studentId,
        billing_period: parsed.data.billingPeriod,
        billing_month: resolvedBillingMonth,
        total_amount: parsed.data.totalAmount,
      },
    });

    res.status(201).json({ feeRecord: data });
  } catch (err) {
    console.error('Create fee error:', err);
    res.status(500).json({ error: 'Failed to create fee record.' });
  }
});

ownerRouter.patch('/fees/:feeId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = feeUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid fee update.' });
    return;
  }

  try {
    const { data: existing } = await admin
      .from('fee_records')
      .select('*, students ( full_name, profile_id )')
      .eq('id', req.params.feeId)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Fee record not found.' });
      return;
    }

    const amountPaid = Number(existing.amount_paid);
    const nextTotal =
      parsed.data.totalAmount !== undefined ? parsed.data.totalAmount : Number(existing.total_amount);

    if (nextTotal < amountPaid) {
      res.status(400).json({
        error: `Updated total fee (${formatInr(nextTotal)}) cannot be less than amount already paid (${formatInr(amountPaid)}).`,
      });
      return;
    }

    const nextDueDate = parsed.data.dueDate ?? existing.due_date;
    const nextBillingPeriod = parsed.data.billingPeriod ?? existing.billing_period;
    const nextBillingMonth =
      parsed.data.billingMonth !== undefined
        ? parsed.data.billingMonth || inferBillingMonth(nextBillingPeriod, nextDueDate)
        : inferBillingMonth(nextBillingPeriod, nextDueDate);
    const nextStatus = computeFeeStatus(nextTotal, amountPaid, nextDueDate, todayIstDate());

    const baseUpdates: Record<string, unknown> = {
      total_amount: nextTotal,
      due_date: nextDueDate,
      billing_period: nextBillingPeriod,
      status: nextStatus,
    };
    if (parsed.data.batchId !== undefined) baseUpdates.batch_id = parsed.data.batchId;
    if (parsed.data.feeType !== undefined) baseUpdates.fee_type = parsed.data.feeType;
    if (parsed.data.notes !== undefined) baseUpdates.notes = parsed.data.notes ?? null;

    let updateRes = await admin
      .from('fee_records')
      .update({ ...baseUpdates, billing_month: nextBillingMonth })
      .eq('id', existing.id)
      .select('*')
      .single();

    if (updateRes.error && isMissingMonthlyPlanSchemaError(updateRes.error)) {
      updateRes = await admin
        .from('fee_records')
        .update(baseUpdates)
        .eq('id', existing.id)
        .select('*')
        .single();
    }

    if (updateRes.error || !updateRes.data) {
      res.status(400).json({ error: updateRes.error?.message || 'Unable to update fee record.' });
      return;
    }

    const student = Array.isArray(existing.students) ? existing.students[0] : existing.students;
    if (student?.profile_id) {
      await createNotification(admin, {
        instituteId,
        recipientProfileId: student.profile_id,
        recipientRole: 'STUDENT',
        type: 'FEE_UPDATED',
        title: `Fee Updated — ${nextBillingPeriod}`,
        message: `Fee record updated to ${formatInr(nextTotal)} (due ${formatIstDate(nextDueDate)}).`,
        linkPath: '/student',
      });
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'UPDATE_FEE_RECORD',
      entityType: 'fee_records',
      entityId: existing.id,
      beforeData: {
        total_amount: Number(existing.total_amount),
        due_date: existing.due_date,
        billing_period: existing.billing_period,
        status: existing.status,
      },
      afterData: { ...baseUpdates, billing_month: nextBillingMonth },
    });

    res.json({ feeRecord: updateRes.data });
  } catch (err) {
    console.error('Update fee error:', err);
    res.status(500).json({ error: 'Failed to update fee record.' });
  }
});

ownerRouter.delete('/fees/:feeId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const { data: existing } = await admin
      .from('fee_records')
      .select('id, billing_period, total_amount, amount_paid')
      .eq('id', req.params.feeId)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Fee record not found.' });
      return;
    }

    await admin
      .from('payments')
      .delete()
      .eq('fee_record_id', existing.id)
      .eq('institute_id', instituteId);

    const { error: deleteErr } = await admin
      .from('fee_records')
      .delete()
      .eq('id', existing.id)
      .eq('institute_id', instituteId);

    if (deleteErr) {
      res.status(400).json({ error: deleteErr.message || 'Could not remove fee entry.' });
      return;
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'DELETE_FEE_RECORD',
      entityType: 'fee_records',
      entityId: existing.id,
      beforeData: {
        billing_period: existing.billing_period,
        total_amount: Number(existing.total_amount),
        amount_paid: Number(existing.amount_paid),
      },
    });

    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete fee error:', err);
    res.status(500).json({ error: 'Failed to delete fee record.' });
  }
});

// MONTHLY FEE CYCLE PLANS CRUD & RENEWAL
ownerRouter.post('/fee-plans', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = feePlanCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid monthly fee cycle.' });
    return;
  }

  try {
    const { data: plan, error } = await admin
      .from('monthly_fee_plans')
      .insert({
        institute_id: instituteId,
        student_id: parsed.data.studentId,
        batch_id: parsed.data.batchId ?? null,
        monthly_amount: parsed.data.monthlyAmount,
        billing_day: parsed.data.billingDay,
        start_month: parsed.data.startMonth,
        is_active: parsed.data.isActive,
        notes: parsed.data.notes ?? null,
        created_by: req.authUser!.id,
      })
      .select('*')
      .single();

    if (error) {
      if (isMissingMonthlyPlanSchemaError(error)) {
        res.status(503).json({
          error:
            'Monthly fee cycle table is not yet enabled in Supabase. Run supabase/migrations/003_yagpal_enhancements.sql in Supabase SQL Editor.',
        });
        return;
      }
      if (error.code === '23505') {
        res.status(409).json({
          error: 'An active monthly cycle already exists for this student and batch.',
        });
        return;
      }
      res.status(400).json({ error: error.message || 'Unable to create monthly fee cycle.' });
      return;
    }

    const renewal = await renewMonthlyFeeCycles(instituteId);

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'CREATE_MONTHLY_FEE_PLAN',
      entityType: 'monthly_fee_plans',
      entityId: plan.id,
      afterData: {
        student_id: parsed.data.studentId,
        batch_id: parsed.data.batchId ?? null,
        monthly_amount: parsed.data.monthlyAmount,
        billing_day: parsed.data.billingDay,
        start_month: parsed.data.startMonth,
      },
    });

    res.status(201).json({ plan, renewal });
  } catch (err) {
    console.error('Create fee plan error:', err);
    res.status(500).json({ error: 'Failed to create monthly fee cycle.' });
  }
});

ownerRouter.patch('/fee-plans/:planId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = feePlanUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid plan update.' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.batchId !== undefined) updates.batch_id = parsed.data.batchId;
  if (parsed.data.monthlyAmount !== undefined) updates.monthly_amount = parsed.data.monthlyAmount;
  if (parsed.data.billingDay !== undefined) updates.billing_day = parsed.data.billingDay;
  if (parsed.data.startMonth !== undefined) updates.start_month = parsed.data.startMonth;
  if (parsed.data.isActive !== undefined) updates.is_active = parsed.data.isActive;
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes ?? null;

  try {
    const { data: plan, error } = await admin
      .from('monthly_fee_plans')
      .update(updates)
      .eq('id', req.params.planId)
      .eq('institute_id', instituteId)
      .select('*')
      .single();

    if (error || !plan) {
      if (error?.code === '23505') {
        res.status(409).json({
          error: 'Another active monthly cycle already exists for this student and batch.',
        });
        return;
      }
      res.status(404).json({ error: error?.message || 'Monthly fee cycle not found.' });
      return;
    }

    const renewal = plan.is_active ? await renewMonthlyFeeCycles(instituteId) : null;

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'UPDATE_MONTHLY_FEE_PLAN',
      entityType: 'monthly_fee_plans',
      entityId: plan.id,
      afterData: updates,
    });

    res.json({ plan, renewal });
  } catch (err) {
    console.error('Update fee plan error:', err);
    res.status(500).json({ error: 'Failed to update monthly fee cycle.' });
  }
});

ownerRouter.delete('/fee-plans/:planId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const { error } = await admin
      .from('monthly_fee_plans')
      .delete()
      .eq('id', req.params.planId)
      .eq('institute_id', instituteId);

    if (error) {
      res.status(400).json({ error: error.message || 'Unable to delete monthly fee cycle.' });
      return;
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'DELETE_MONTHLY_FEE_PLAN',
      entityType: 'monthly_fee_plans',
      entityId: req.params.planId,
    });

    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete fee plan error:', err);
    res.status(500).json({ error: 'Failed to delete monthly fee cycle.' });
  }
});

ownerRouter.post('/fees/renew-monthly-cycle', async (req: AuthenticatedRequest, res) => {
  try {
    const summary = await renewMonthlyFeeCycles(req.authUser!.instituteId);
    res.json(summary);
  } catch (err) {
    console.error('Manual monthly fee renewal error:', err);
    res.status(500).json({ error: 'Failed to renew monthly fee cycles.' });
  }
});

ownerRouter.post('/fees/:feeId/payments', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = paymentCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment input.' });
    return;
  }

  try {
    const { data: fee } = await admin
      .from('fee_records')
      .select('*, students ( full_name, profile_id )')
      .eq('id', req.params.feeId)
      .eq('institute_id', instituteId)
      .single();

    if (!fee) {
      res.status(404).json({ error: 'Fee record not found.' });
      return;
    }

    const totalAmount = Number(fee.total_amount);
    const currentPaid = Number(fee.amount_paid);
    const remaining = calculateRemainingBalance(totalAmount, currentPaid);
    if (parsed.data.amount > remaining) {
      res.status(400).json({
        error: `Payment (${formatInr(parsed.data.amount)}) exceeds remaining balance (${formatInr(remaining)}).`,
      });
      return;
    }

    const { data: payment, error: payError } = await admin
      .from('payments')
      .insert({
        institute_id: instituteId,
        fee_record_id: fee.id,
        student_id: fee.student_id,
        amount: parsed.data.amount,
        payment_date: parsed.data.paymentDate || new Date().toISOString(),
        payment_method: parsed.data.paymentMethod,
        reference_note: parsed.data.referenceNote ?? null,
        recorded_by: req.authUser!.id,
      })
      .select('*')
      .single();

    if (payError || !payment) {
      res.status(400).json({ error: 'Failed to record payment.' });
      return;
    }

    const newPaid = Number((currentPaid + parsed.data.amount).toFixed(2));
    const nextStatus = computeFeeStatus(totalAmount, newPaid, fee.due_date, todayIstDate());

    await admin
      .from('fee_records')
      .update({ amount_paid: newPaid, status: nextStatus })
      .eq('id', fee.id);

    const student = Array.isArray(fee.students) ? fee.students[0] : fee.students;
    await notifyInstituteOwners(admin, {
      instituteId,
      type: 'PAYMENT_RECORDED',
      title: `Payment Recorded — ${student?.full_name ?? 'Student'}`,
      message: `${formatInr(parsed.data.amount)} received via ${parsed.data.paymentMethod} for ${fee.billing_period}.`,
      linkPath: '/owner',
    });

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'RECORD_PAYMENT',
      entityType: 'payments',
      entityId: payment.id,
      beforeData: { amount_paid: currentPaid, status: fee.status },
      afterData: { amount_paid: newPaid, status: nextStatus, payment_amount: parsed.data.amount },
    });

    res.status(201).json({ payment, newStatus: nextStatus, amountPaid: newPaid });
  } catch (err) {
    console.error('Record payment error:', err);
    res.status(500).json({ error: 'Failed to record payment.' });
  }
});

ownerRouter.patch('/payments/:paymentId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = paymentEditSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Reason and valid amount are required.' });
    return;
  }

  try {
    const { data: existing } = await admin
      .from('payments')
      .select('*')
      .eq('id', req.params.paymentId)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    const { data: fee } = await admin
      .from('fee_records')
      .select('*')
      .eq('id', existing.fee_record_id)
      .single();

    if (!fee) {
      res.status(404).json({ error: 'Associated fee record not found.' });
      return;
    }

    const { data: allPayments } = await admin
      .from('payments')
      .select('id, amount')
      .eq('fee_record_id', fee.id);

    const otherSum = (allPayments ?? [])
      .filter((p) => p.id !== existing.id)
      .reduce((acc, p) => acc + Number(p.amount), 0);

    const nextTotalPaid = Number((otherSum + parsed.data.amount).toFixed(2));
    const totalFee = Number(fee.total_amount);

    if (nextTotalPaid > totalFee) {
      res.status(400).json({
        error: `Edited total paid (${formatInr(nextTotalPaid)}) cannot exceed total fee (${formatInr(totalFee)}).`,
      });
      return;
    }

    await admin
      .from('payments')
      .update({
        amount: parsed.data.amount,
        payment_method: parsed.data.paymentMethod,
        reference_note: parsed.data.referenceNote ?? null,
      })
      .eq('id', existing.id);

    const nextStatus = computeFeeStatus(totalFee, nextTotalPaid, fee.due_date, todayIstDate());
    await admin
      .from('fee_records')
      .update({ amount_paid: nextTotalPaid, status: nextStatus })
      .eq('id', fee.id);

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'EDIT_PAYMENT',
      entityType: 'payments',
      entityId: existing.id,
      beforeData: {
        amount: Number(existing.amount),
        payment_method: existing.payment_method,
      },
      afterData: {
        amount: parsed.data.amount,
        payment_method: parsed.data.paymentMethod,
      },
      reason: parsed.data.reason,
    });

    res.json({ message: 'Payment updated with audit log.' });
  } catch (err) {
    console.error('Edit payment error:', err);
    res.status(500).json({ error: 'Failed to update payment.' });
  }
});

ownerRouter.delete('/payments/:paymentId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const { data: existing } = await admin
      .from('payments')
      .select('*')
      .eq('id', req.params.paymentId)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Payment entry not found.' });
      return;
    }

    const { data: fee } = await admin
      .from('fee_records')
      .select('*')
      .eq('id', existing.fee_record_id)
      .single();

    await admin
      .from('payments')
      .delete()
      .eq('id', existing.id)
      .eq('institute_id', instituteId);

    if (fee) {
      const { data: remainingPayments } = await admin
        .from('payments')
        .select('amount')
        .eq('fee_record_id', fee.id);

      const nextPaid = Number(
        (remainingPayments ?? []).reduce((acc, row) => acc + Number(row.amount), 0).toFixed(2),
      );
      const nextStatus = computeFeeStatus(
        Number(fee.total_amount),
        nextPaid,
        fee.due_date,
        todayIstDate(),
      );

      await admin
        .from('fee_records')
        .update({ amount_paid: nextPaid, status: nextStatus })
        .eq('id', fee.id);
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'DELETE_PAYMENT',
      entityType: 'payments',
      entityId: existing.id,
      beforeData: {
        amount: Number(existing.amount),
        payment_method: existing.payment_method,
        fee_record_id: existing.fee_record_id,
      },
    });

    res.json({ deleted: true, message: 'Payment entry removed and balance updated.' });
  } catch (err) {
    console.error('Delete payment error:', err);
    res.status(500).json({ error: 'Failed to delete payment entry.' });
  }
});

ownerRouter.post('/fees/:feeId/mark-paid', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const { data: fee } = await admin
      .from('fee_records')
      .select('*')
      .eq('id', req.params.feeId)
      .eq('institute_id', instituteId)
      .single();

    if (!fee) {
      res.status(404).json({ error: 'Fee record not found.' });
      return;
    }

    const remaining = calculateRemainingBalance(Number(fee.total_amount), Number(fee.amount_paid));
    if (remaining <= 0) {
      res.json({ message: 'Fee record is already fully paid.' });
      return;
    }

    await admin.from('payments').insert({
      institute_id: instituteId,
      fee_record_id: fee.id,
      student_id: fee.student_id,
      amount: remaining,
      payment_method: 'CASH',
      reference_note: 'Marked paid manually by Owner',
      recorded_by: req.authUser!.id,
    });

    await admin
      .from('fee_records')
      .update({ amount_paid: fee.total_amount, status: 'PAID' })
      .eq('id', fee.id);

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'MARK_FEE_PAID',
      entityType: 'fee_records',
      entityId: fee.id,
      beforeData: { amount_paid: Number(fee.amount_paid), status: fee.status },
      afterData: { amount_paid: Number(fee.total_amount), status: 'PAID' },
    });

    res.json({ message: 'Fee marked as Paid.' });
  } catch (err) {
    console.error('Mark paid error:', err);
    res.status(500).json({ error: 'Failed to mark fee as paid.' });
  }
});

ownerRouter.post('/fees/run-overdue-check', async (req: AuthenticatedRequest, res) => {
  try {
    const summary = await runAutomatedFeeReminderCheck(req.authUser!.instituteId);
    res.json(summary);
  } catch (err) {
    console.error('Overdue check error:', err);
    res.status(500).json({ error: 'Failed to run overdue fee check.' });
  }
});

// ATTENDANCE VIEW & AUDIT-LOGGED CORRECTION
ownerRouter.get('/attendance', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const { batchId, studentId, teacherId, subject, date, month, startDate, endDate } =
    req.query as Record<string, string | undefined>;

  try {
    let query = admin
      .from('attendance')
      .select(
        'id, class_id, batch_id, student_id, status, marked_at, students ( full_name, student_code, admission_date ), batches ( name ), classes!inner ( class_date, start_time, end_time, subject, teacher_id, status, teachers ( full_name ) )',
      )
      .eq('institute_id', instituteId)
      .order('marked_at', { ascending: false });

    if (batchId) query = query.eq('batch_id', batchId);
    if (studentId) query = query.eq('student_id', studentId);

    const { data, error } = await query;
    if (error) {
      res.status(500).json({ error: 'Failed to query attendance records.' });
      return;
    }

    const mapped = (data ?? [])
      .map((row) => {
        const s = Array.isArray(row.students) ? row.students[0] : row.students;
        const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
        const c = Array.isArray(row.classes) ? row.classes[0] : row.classes;
        const t = c ? (Array.isArray(c.teachers) ? c.teachers[0] : c.teachers) : null;
        return {
          id: row.id,
          classId: row.class_id,
          batchId: row.batch_id,
          batchName: b?.name ?? 'Batch',
          studentId: row.student_id,
          studentName: s?.full_name ?? 'Student',
          studentCode: s?.student_code ?? '',
          admissionDate: s?.admission_date ?? '',
          subject: c?.subject ?? '',
          teacherId: c?.teacher_id ?? '',
          teacherName: t?.full_name ?? 'Teacher',
          classDate: c?.class_date ?? '',
          startTime: c?.start_time ?? '',
          endTime: c?.end_time ?? '',
          classStatus: c?.status ?? 'COMPLETED',
          status: row.status,
          markedAt: row.marked_at,
        };
      })
      .filter((r) => {
        if (teacherId && r.teacherId !== teacherId) return false;
        if (subject && r.subject.toLowerCase() !== subject.toLowerCase()) return false;
        if (date && r.classDate !== date) return false;
        if (month && !r.classDate.startsWith(month)) return false;
        if (startDate && r.classDate < startDate) return false;
        if (endDate && r.classDate > endDate) return false;
        return true;
      });

    const summary = calculateAttendanceSummary(
      mapped.map((m) => ({
        status: m.status as 'PRESENT' | 'ABSENT',
        classStatus: m.classStatus,
      })),
    );

    res.json({ records: mapped, summary });
  } catch (err) {
    console.error('Owner attendance error:', err);
    res.status(500).json({ error: 'Failed to fetch attendance.' });
  }
});

ownerRouter.patch('/attendance/:attendanceId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = attendanceCorrectionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Reason is required.' });
    return;
  }

  try {
    const { data: existing } = await admin
      .from('attendance')
      .select('id, status')
      .eq('id', req.params.attendanceId)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }

    await admin
      .from('attendance')
      .update({ status: parsed.data.status, marked_by: req.authUser!.id })
      .eq('id', existing.id);

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'CORRECT_ATTENDANCE',
      entityType: 'attendance',
      entityId: existing.id,
      beforeData: { status: existing.status },
      afterData: { status: parsed.data.status },
      reason: parsed.data.reason,
    });

    res.json({ message: 'Attendance corrected and logged.' });
  } catch (err) {
    console.error('Correct attendance error:', err);
    res.status(500).json({ error: 'Failed to correct attendance.' });
  }
});

// OVERALL SCHEDULE & TESTS OVERVIEW
ownerRouter.get('/schedule', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const [classesRes, testsRes, assignmentsRes] = await Promise.all([
      admin
        .from('classes')
        .select('*, batches ( name ), teachers ( full_name )')
        .eq('institute_id', instituteId)
        .order('class_date', { ascending: true })
        .order('start_time', { ascending: true }),
      admin
        .from('tests')
        .select('*, batches ( name ), teachers ( full_name )')
        .eq('institute_id', instituteId)
        .order('test_date', { ascending: true }),
      admin
        .from('batch_teachers')
        .select('id, subject, batches ( name ), teachers ( full_name, teacher_code )')
        .eq('institute_id', instituteId)
        .eq('is_active', true),
    ]);

    res.json({
      classes: (classesRes.data ?? []).map((c) => {
        const b = Array.isArray(c.batches) ? c.batches[0] : c.batches;
        const t = Array.isArray(c.teachers) ? c.teachers[0] : c.teachers;
        return {
          id: c.id,
          batchId: c.batch_id,
          batchName: b?.name ?? 'Batch',
          teacherId: c.teacher_id,
          teacherName: t?.full_name ?? 'Teacher',
          subject: c.subject,
          classDate: c.class_date,
          startTime: c.start_time,
          endTime: c.end_time,
          topic: c.topic,
          description: c.description,
          meetLink: c.meet_link,
          status: c.status,
          actualStartAt: c.actual_start_at,
          actualEndAt: c.actual_end_at,
          actualDurationMinutes: c.actual_duration_minutes,
        };
      }),
      tests: (testsRes.data ?? []).map((t) => {
        const b = Array.isArray(t.batches) ? t.batches[0] : t.batches;
        const te = Array.isArray(t.teachers) ? t.teachers[0] : t.teachers;
        return {
          id: t.id,
          batchId: t.batch_id,
          batchName: b?.name ?? 'Batch',
          teacherId: t.teacher_id,
          teacherName: te?.full_name ?? 'Teacher',
          subject: t.subject,
          title: t.title,
          testDate: t.test_date,
          startTime: t.start_time,
          maxMarks: Number(t.max_marks),
          status: t.status,
          resultsPublished: t.results_published,
        };
      }),
      assignments: (assignmentsRes.data ?? []).map((a) => {
        const b = Array.isArray(a.batches) ? a.batches[0] : a.batches;
        const te = Array.isArray(a.teachers) ? a.teachers[0] : a.teachers;
        return {
          id: a.id,
          subject: a.subject,
          batchName: b?.name ?? 'Batch',
          teacherName: te?.full_name ?? 'Teacher',
          teacherCode: te?.teacher_code ?? '',
        };
      }),
    });
  } catch (err) {
    console.error('Owner schedule error:', err);
    res.status(500).json({ error: 'Failed to load institute schedule.' });
  }
});

const ownerCreateClassSchema = z.object({
  batchId: z.string().uuid(),
  teacherId: z.string().uuid(),
  subject: z.string().trim().min(1).max(80),
  classDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  topic: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().nullable(),
  meetLink: z.string().trim().max(400).optional().nullable(),
});

const ownerWeeklyClassSchema = z.object({
  batchId: z.string().uuid(),
  teacherId: z.string().uuid(),
  subject: z.string().trim().min(1).max(80),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  weeks: z.number().int().min(1).max(16).optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  topic: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().nullable(),
  meetLink: z.string().trim().max(400).optional().nullable(),
});

const ownerUpdateClassSchema = z.object({
  teacherId: z.string().uuid().optional(),
  subject: z.string().trim().min(1).max(80).optional(),
  classDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  topic: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  meetLink: z.string().trim().max(400).optional().nullable(),
  status: z.enum(['SCHEDULED', 'CANCELLED']).optional(),
});

ownerRouter.post('/classes', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = ownerCreateClassSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid class details.' });
    return;
  }
  if (parsed.data.endTime <= parsed.data.startTime) {
    res.status(400).json({ error: 'End time must be after start time.' });
    return;
  }
  if (!validateMeetUrl(parsed.data.meetLink)) {
    res.status(400).json({ error: 'Google Meet link must be a valid http(s) URL.' });
    return;
  }

  try {
    const [{ data: batchRow }, { data: teacherRow }, { data: teacherClasses }, { data: batchClasses }] =
      await Promise.all([
        admin
          .from('batches')
          .select('id, name')
          .eq('id', parsed.data.batchId)
          .eq('institute_id', instituteId)
          .single(),
        admin
          .from('teachers')
          .select('id, profile_id, full_name')
          .eq('id', parsed.data.teacherId)
          .eq('institute_id', instituteId)
          .single(),
        admin
          .from('classes')
          .select('id, class_date, start_time, end_time, status')
          .eq('teacher_id', parsed.data.teacherId)
          .eq('class_date', parsed.data.classDate),
        admin
          .from('classes')
          .select('id, class_date, start_time, end_time, status')
          .eq('batch_id', parsed.data.batchId)
          .eq('class_date', parsed.data.classDate),
      ]);

    if (!batchRow || !teacherRow) {
      res.status(404).json({ error: 'Selected batch or teacher not found.' });
      return;
    }

    const pool = [...(teacherClasses ?? []), ...(batchClasses ?? [])].map((c) => ({
      id: c.id,
      classDate: c.class_date,
      startTime: c.start_time,
      endTime: c.end_time,
      status: c.status,
    }));

    if (
      hasScheduleOverlap(pool, {
        classDate: parsed.data.classDate,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
      })
    ) {
      res.status(409).json({
        error: 'Schedule conflict detected: selected teacher or batch already has a class in this time window.',
      });
      return;
    }

    const { data: created, error } = await admin
      .from('classes')
      .insert({
        institute_id: instituteId,
        batch_id: parsed.data.batchId,
        teacher_id: parsed.data.teacherId,
        subject: parsed.data.subject,
        class_date: parsed.data.classDate,
        start_time: parsed.data.startTime,
        end_time: parsed.data.endTime,
        topic: parsed.data.topic,
        description: parsed.data.description || null,
        meet_link: parsed.data.meetLink?.trim() || null,
        status: 'SCHEDULED',
      })
      .select('*')
      .single();

    if (error || !created) {
      res.status(400).json({ error: error?.message || 'Unable to schedule class.' });
      return;
    }

    await notifyBatchStudents(admin, {
      instituteId,
      batchId: parsed.data.batchId,
      type: 'UPCOMING_CLASS',
      title: `Class Scheduled — ${parsed.data.subject}`,
      message: `${parsed.data.topic} for ${batchRow.name} on ${parsed.data.classDate} (${parsed.data.startTime}).`,
      linkPath: '/student',
    });

    if (teacherRow.profile_id) {
      await createNotification(admin, {
        instituteId,
        recipientProfileId: teacherRow.profile_id,
        recipientRole: 'TEACHER',
        type: 'UPCOMING_CLASS',
        title: `Class Assigned — ${parsed.data.subject}`,
        message: `Owner scheduled ${parsed.data.topic} (${batchRow.name}) on ${parsed.data.classDate} (${parsed.data.startTime}).`,
        linkPath: '/teacher',
      });
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'SCHEDULE_CLASS',
      entityType: 'classes',
      entityId: created.id,
      afterData: {
        batch_id: parsed.data.batchId,
        teacher_id: parsed.data.teacherId,
        class_date: parsed.data.classDate,
      },
    });

    res.status(201).json({ classRecord: created });
  } catch (err) {
    console.error('Owner schedule class error:', err);
    res.status(500).json({ error: 'Failed to schedule class.' });
  }
});

ownerRouter.post('/classes/weekly-batch', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = ownerWeeklyClassSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid weekly schedule request.' });
    return;
  }
  if (parsed.data.endTime <= parsed.data.startTime) {
    res.status(400).json({ error: 'End time must be after start time.' });
    return;
  }
  if (!validateMeetUrl(parsed.data.meetLink)) {
    res.status(400).json({ error: 'Google Meet link must be a valid http(s) URL.' });
    return;
  }

  const occurrences = generateWeeklyClassOccurrences({
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    weeks: parsed.data.weeks,
    daysOfWeek: parsed.data.daysOfWeek,
  });

  if (occurrences.length === 0) {
    res.status(400).json({ error: 'No matching weekdays fall inside the selected range.' });
    return;
  }

  try {
    const [{ data: batchRow }, { data: teacherRow }] = await Promise.all([
      admin
        .from('batches')
        .select('id, name')
        .eq('id', parsed.data.batchId)
        .eq('institute_id', instituteId)
        .single(),
      admin
        .from('teachers')
        .select('id, profile_id, full_name')
        .eq('id', parsed.data.teacherId)
        .eq('institute_id', instituteId)
        .single(),
    ]);

    if (!batchRow || !teacherRow) {
      res.status(404).json({ error: 'Selected batch or teacher not found.' });
      return;
    }

    const dates = occurrences.map((o) => o.classDate);
    const [{ data: teacherClasses }, { data: batchClasses }] = await Promise.all([
      admin
        .from('classes')
        .select('id, class_date, start_time, end_time, status')
        .eq('teacher_id', parsed.data.teacherId)
        .in('class_date', dates),
      admin
        .from('classes')
        .select('id, class_date, start_time, end_time, status')
        .eq('batch_id', parsed.data.batchId)
        .in('class_date', dates),
    ]);

    const pool = [...(teacherClasses ?? []), ...(batchClasses ?? [])].map((c) => ({
      id: c.id,
      classDate: c.class_date,
      startTime: c.start_time,
      endTime: c.end_time,
      status: c.status,
    }));

    const rowsToInsert: Array<Record<string, unknown>> = [];
    const skippedConflicts: Array<{ classDate: string; reason: string }> = [];

    for (const occ of occurrences) {
      const candidate = {
        classDate: occ.classDate,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
      };
      if (hasScheduleOverlap(pool, candidate)) {
        skippedConflicts.push({
          classDate: occ.classDate,
          reason: `Overlaps with an existing class on ${occ.dayLabel} ${occ.classDate}`,
        });
      } else {
        rowsToInsert.push({
          institute_id: instituteId,
          batch_id: parsed.data.batchId,
          teacher_id: parsed.data.teacherId,
          subject: parsed.data.subject,
          class_date: occ.classDate,
          start_time: parsed.data.startTime,
          end_time: parsed.data.endTime,
          topic: parsed.data.topic,
          description: parsed.data.description || null,
          meet_link: parsed.data.meetLink?.trim() || null,
          status: 'SCHEDULED',
        });
        pool.push({
          id: `pending-${occ.classDate}`,
          classDate: occ.classDate,
          startTime: parsed.data.startTime,
          endTime: parsed.data.endTime,
          status: 'SCHEDULED',
        });
      }
    }

    if (rowsToInsert.length === 0) {
      res.status(409).json({
        error: 'All selected weekly slots conflict with existing classes.',
        skippedConflicts,
      });
      return;
    }

    const { error: insertErr } = await admin.from('classes').insert(rowsToInsert);
    if (insertErr) {
      res.status(400).json({ error: insertErr.message || 'Failed to schedule weekly classes.' });
      return;
    }

    await notifyBatchStudents(admin, {
      instituteId,
      batchId: parsed.data.batchId,
      type: 'UPCOMING_CLASS',
      title: `Weekly Classes Scheduled — ${parsed.data.subject}`,
      message: `${rowsToInsert.length} ${parsed.data.subject} session(s) scheduled for ${batchRow.name} starting ${occurrences[0].classDate}.`,
      linkPath: '/student',
    });

    if (teacherRow.profile_id) {
      await createNotification(admin, {
        instituteId,
        recipientProfileId: teacherRow.profile_id,
        recipientRole: 'TEACHER',
        type: 'UPCOMING_CLASS',
        title: `Weekly Timetable Added — ${parsed.data.subject}`,
        message: `Owner scheduled ${rowsToInsert.length} weekly session(s) for ${batchRow.name}.`,
        linkPath: '/teacher',
      });
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: 'SCHEDULE_WEEKLY_CLASSES',
      entityType: 'classes',
      afterData: {
        batch_id: parsed.data.batchId,
        teacher_id: parsed.data.teacherId,
        created_count: rowsToInsert.length,
        skipped_count: skippedConflicts.length,
      },
    });

    res.status(201).json({
      createdCount: rowsToInsert.length,
      skippedConflicts,
      message: `Scheduled ${rowsToInsert.length} class(es) for ${batchRow.name}${
        skippedConflicts.length > 0 ? ` (${skippedConflicts.length} conflicting slot skipped)` : ''
      }.`,
    });
  } catch (err) {
    console.error('Owner weekly schedule error:', err);
    res.status(500).json({ error: 'Failed to schedule weekly classes.' });
  }
});

ownerRouter.patch('/classes/:classId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const parsed = ownerUpdateClassSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid class update.' });
    return;
  }
  if (parsed.data.meetLink !== undefined && !validateMeetUrl(parsed.data.meetLink)) {
    res.status(400).json({ error: 'Google Meet link must be a valid http(s) URL.' });
    return;
  }

  try {
    const { data: existing } = await admin
      .from('classes')
      .select('*, batches ( name ), teachers ( profile_id, full_name )')
      .eq('id', req.params.classId)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    const nextTeacherId = parsed.data.teacherId ?? existing.teacher_id;
    const nextDate = parsed.data.classDate ?? existing.class_date;
    const nextStart = parsed.data.startTime ?? existing.start_time;
    const nextEnd = parsed.data.endTime ?? existing.end_time;
    const nextStatus = parsed.data.status ?? existing.status;

    if (nextEnd <= nextStart) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    if (nextStatus !== 'CANCELLED') {
      const [{ data: teacherClasses }, { data: batchClasses }] = await Promise.all([
        admin
          .from('classes')
          .select('id, class_date, start_time, end_time, status')
          .eq('teacher_id', nextTeacherId)
          .eq('class_date', nextDate),
        admin
          .from('classes')
          .select('id, class_date, start_time, end_time, status')
          .eq('batch_id', existing.batch_id)
          .eq('class_date', nextDate),
      ]);

      const pool = [...(teacherClasses ?? []), ...(batchClasses ?? [])].map((c) => ({
        id: c.id,
        classDate: c.class_date,
        startTime: c.start_time,
        endTime: c.end_time,
        status: c.status,
      }));

      if (
        hasScheduleOverlap(pool, {
          id: existing.id,
          classDate: nextDate,
          startTime: nextStart,
          endTime: nextEnd,
        })
      ) {
        res.status(409).json({
          error: 'Schedule conflict detected with another class for this batch or teacher.',
        });
        return;
      }
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.teacherId !== undefined) updates.teacher_id = parsed.data.teacherId;
    if (parsed.data.subject !== undefined) updates.subject = parsed.data.subject;
    if (parsed.data.classDate !== undefined) updates.class_date = parsed.data.classDate;
    if (parsed.data.startTime !== undefined) updates.start_time = parsed.data.startTime;
    if (parsed.data.endTime !== undefined) updates.end_time = parsed.data.endTime;
    if (parsed.data.topic !== undefined) updates.topic = parsed.data.topic;
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.meetLink !== undefined) updates.meet_link = parsed.data.meetLink?.trim() || null;
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;

    const { data: updated, error } = await admin
      .from('classes')
      .update(updates)
      .eq('id', existing.id)
      .select('*')
      .single();

    if (error || !updated) {
      res.status(400).json({ error: error?.message || 'Failed to update class.' });
      return;
    }

    const batchName =
      (Array.isArray(existing.batches) ? existing.batches[0] : existing.batches)?.name ?? 'Batch';

    if (parsed.data.status === 'CANCELLED') {
      await notifyBatchStudents(admin, {
        instituteId,
        batchId: existing.batch_id,
        type: 'CLASS_CANCELLED',
        title: `Class Cancelled — ${updated.subject}`,
        message: `${updated.topic} (${batchName}) on ${existing.class_date} was cancelled by administration.`,
        linkPath: '/student',
      });
    } else if (
      parsed.data.classDate !== undefined ||
      parsed.data.startTime !== undefined ||
      parsed.data.endTime !== undefined
    ) {
      await notifyBatchStudents(admin, {
        instituteId,
        batchId: existing.batch_id,
        type: 'CLASS_RESCHEDULED',
        title: `Class Updated — ${updated.subject}`,
        message: `${updated.topic} (${batchName}) is now on ${nextDate} (${nextStart} - ${nextEnd}).`,
        linkPath: '/student',
      });
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'OWNER',
      action: parsed.data.status === 'CANCELLED' ? 'CANCEL_CLASS' : 'UPDATE_CLASS',
      entityType: 'classes',
      entityId: existing.id,
      beforeData: {
        class_date: existing.class_date,
        start_time: existing.start_time,
        status: existing.status,
      },
      afterData: updates,
    });

    res.json({ classRecord: updated });
  } catch (err) {
    console.error('Owner update class error:', err);
    res.status(500).json({ error: 'Failed to update class.' });
  }
});

ownerRouter.get('/tests', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;

  try {
    const [testsRes, resultsRes] = await Promise.all([
      admin
        .from('tests')
        .select('*, batches ( name ), teachers ( full_name )')
        .eq('institute_id', instituteId)
        .order('test_date', { ascending: false }),
      admin
        .from('test_results')
        .select('*, students ( full_name, student_code, school_name, class_grade )')
        .eq('institute_id', instituteId),
    ]);

    const resultsByTest = new Map<string, Array<{
      id: string;
      studentId: string;
      studentName: string;
      studentCode: string;
      schoolName: string | null;
      classGrade: string | null;
      marksObtained: number;
      status: string;
      remarks: string | null;
    }>>();

    for (const r of resultsRes.data ?? []) {
      const s = Array.isArray(r.students) ? r.students[0] : r.students;
      const list = resultsByTest.get(r.test_id) ?? [];
      list.push({
        id: r.id,
        studentId: r.student_id,
        studentName: s?.full_name ?? 'Student',
        studentCode: s?.student_code ?? '',
        schoolName: s?.school_name ?? null,
        classGrade: s?.class_grade ?? null,
        marksObtained: Number(r.marks_obtained),
        status: r.status,
        remarks: r.remarks,
      });
      resultsByTest.set(r.test_id, list);
    }

    res.json({
      tests: (testsRes.data ?? []).map((t) => {
        const b = Array.isArray(t.batches) ? t.batches[0] : t.batches;
        const te = Array.isArray(t.teachers) ? t.teachers[0] : t.teachers;
        const results = resultsByTest.get(t.id) ?? [];
        const maxMarks = Number(t.max_marks);
        const avgMarks =
          results.length > 0
            ? Number(
                (results.reduce((acc, r) => acc + r.marksObtained, 0) / results.length).toFixed(1),
              )
            : null;
        return {
          id: t.id,
          batchId: t.batch_id,
          batchName: b?.name ?? 'Batch',
          teacherId: t.teacher_id,
          teacherName: te?.full_name ?? 'Teacher',
          subject: t.subject,
          title: t.title,
          testDate: t.test_date,
          startTime: t.start_time,
          maxMarks,
          syllabus: t.syllabus,
          instructions: t.instructions,
          status: t.status,
          resultsPublished: t.results_published,
          resultsCount: results.length,
          averageMarks: avgMarks,
          results: results.map((r) => ({
            ...r,
            maxMarks,
            percentage: maxMarks > 0 ? Number(((r.marksObtained / maxMarks) * 100).toFixed(1)) : 0,
          })),
        };
      }),
    });
  } catch (err) {
    console.error('Owner tests error:', err);
    res.status(500).json({ error: 'Failed to load tests.' });
  }
});

// NOTIFICATIONS & AUDIT LOGS
ownerRouter.get('/notifications', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data, error } = await admin
    .from('notifications')
    .select('*')
    .eq('recipient_profile_id', req.authUser!.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    res.status(500).json({ error: 'Failed to fetch notifications.' });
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

ownerRouter.patch('/notifications/:id/read', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('id', req.params.id)
    .eq('recipient_profile_id', req.authUser!.id);
  res.json({ ok: true });
});

ownerRouter.post('/notifications/read-all', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('recipient_profile_id', req.authUser!.id)
    .eq('is_read', false);
  res.json({ ok: true });
});

ownerRouter.get('/audit-logs', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data, error } = await admin
    .from('audit_logs')
    .select('*, profiles ( full_name )')
    .eq('institute_id', req.authUser!.instituteId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    res.status(500).json({ error: 'Failed to fetch audit logs.' });
    return;
  }

  res.json({
    logs: (data ?? []).map((l) => {
      const p = Array.isArray(l.profiles) ? l.profiles[0] : l.profiles;
      return {
        id: l.id,
        actorRole: l.actor_role,
        actorName: p?.full_name ?? 'System',
        action: l.action,
        entityType: l.entity_type,
        entityId: l.entity_id,
        beforeData: l.before_data,
        afterData: l.after_data,
        reason: l.reason,
        createdAt: l.created_at,
      };
    }),
  });
});
