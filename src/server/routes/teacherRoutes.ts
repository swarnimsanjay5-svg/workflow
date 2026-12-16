import { Router } from 'express';
import { z } from 'zod';
import {
  calculateDurationMinutes,
  generateWeeklyClassOccurrences,
  hasScheduleOverlap,
  todayIstDate,
  validateMeetUrl,
  validateTestMarks,
} from '../../shared/coachflowRules.ts';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../authMiddleware.ts';
import {
  notifyBatchStudents,
  notifyInstituteOwners,
  recordAuditLog,
} from '../services/notificationService.ts';
import { buildOverallStudentReport } from '../services/studentReportService.ts';
import { getSupabaseAdmin } from '../supabaseAdmin.ts';

export const teacherRouter = Router();

teacherRouter.use(requireAuth, requireRole('TEACHER'));

async function resolveTeacherRecord(profileId: string, instituteId: string) {
  const admin = getSupabaseAdmin()!;
  const { data } = await admin
    .from('teachers')
    .select('id, teacher_code, full_name, subjects, is_active')
    .eq('profile_id', profileId)
    .eq('institute_id', instituteId)
    .single();
  return data;
}

const createClassSchema = z.object({
  batchId: z.string().uuid(),
  subject: z.string().trim().min(1).max(80),
  classDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  topic: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().nullable(),
  meetLink: z.string().trim().max(400).optional().nullable(),
});

const weeklyClassSchema = z.object({
  batchId: z.string().uuid(),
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

const updateClassSchema = z.object({
  classDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  topic: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  meetLink: z.string().trim().max(400).optional().nullable(),
  status: z.enum(['SCHEDULED', 'CANCELLED']).optional(),
});

const attendancePayloadSchema = z.object({
  entries: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        status: z.enum(['PRESENT', 'ABSENT']),
      }),
    )
    .min(1),
  correctionReason: z.string().trim().max(250).optional(),
});

const createTestSchema = z.object({
  batchId: z.string().uuid(),
  subject: z.string().trim().min(1).max(80),
  title: z.string().trim().min(2).max(140),
  testDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  maxMarks: z.number().positive(),
  syllabus: z.string().trim().max(1000).optional().nullable(),
  instructions: z.string().trim().max(1000).optional().nullable(),
});

const updateTestSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  testDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  maxMarks: z.number().positive().optional(),
  syllabus: z.string().trim().max(1000).optional().nullable(),
  instructions: z.string().trim().max(1000).optional().nullable(),
  status: z.enum(['UPCOMING', 'COMPLETED', 'CANCELLED']).optional(),
});

const marksEntrySchema = z.object({
  publish: z.boolean().default(false),
  results: z.array(
    z.object({
      studentId: z.string().uuid(),
      marksObtained: z.number().min(0),
      remarks: z.string().trim().max(240).optional().nullable(),
    }),
  ),
});

// TEACHER DASHBOARD
teacherRouter.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);

  if (!teacher) {
    res.status(403).json({ error: 'Teacher record not linked to this profile.' });
    return;
  }

  const today = todayIstDate();

  try {
    const [assignmentsRes, classesRes, testsRes] = await Promise.all([
      admin
        .from('batch_teachers')
        .select('id, batch_id, subject, batches ( id, name, course_or_class, timing, status )')
        .eq('teacher_id', teacher.id)
        .eq('institute_id', instituteId)
        .eq('is_active', true),
      admin
        .from('classes')
        .select('*, batches ( name )')
        .eq('teacher_id', teacher.id)
        .eq('institute_id', instituteId)
        .order('class_date', { ascending: true })
        .order('start_time', { ascending: true }),
      admin
        .from('tests')
        .select('*, batches ( name )')
        .eq('teacher_id', teacher.id)
        .eq('institute_id', instituteId)
        .order('test_date', { ascending: true }),
    ]);

    const classes = (classesRes.data ?? []).map((c) => {
      const b = Array.isArray(c.batches) ? c.batches[0] : c.batches;
      return {
        id: c.id,
        batchId: c.batch_id,
        batchName: b?.name ?? 'Batch',
        teacherId: c.teacher_id,
        teacherName: teacher.full_name,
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
    });

    const todaysClasses = classes.filter((c) => c.classDate === today && c.status !== 'CANCELLED');
    const upcomingClasses = classes.filter(
      (c) => (c.classDate >= today && (c.status === 'SCHEDULED' || c.status === 'IN_PROGRESS')),
    );
    const recentlyCompleted = classes
      .filter((c) => c.status === 'COMPLETED')
      .slice(-5)
      .reverse();

    const tests = (testsRes.data ?? []).map((t) => {
      const b = Array.isArray(t.batches) ? t.batches[0] : t.batches;
      return {
        id: t.id,
        batchId: t.batch_id,
        batchName: b?.name ?? 'Batch',
        teacherId: t.teacher_id,
        teacherName: teacher.full_name,
        subject: t.subject,
        title: t.title,
        testDate: t.test_date,
        startTime: t.start_time,
        maxMarks: Number(t.max_marks),
        status: t.status,
        resultsPublished: t.results_published,
      };
    });

    const publishedTestIds = tests.filter((t) => t.resultsPublished).map((t) => t.id);
    let recentPerformance: Array<{
      testTitle: string;
      subject: string;
      averagePct: number;
      evaluatedCount: number;
    }> = [];

    if (publishedTestIds.length > 0) {
      const { data: resultsData } = await admin
        .from('test_results')
        .select('test_id, marks_obtained')
        .in('test_id', publishedTestIds);

      recentPerformance = tests
        .filter((t) => t.resultsPublished)
        .slice(0, 4)
        .map((t) => {
          const rows = (resultsData ?? []).filter((r) => r.test_id === t.id);
          const avg =
            rows.length > 0
              ? rows.reduce((acc, r) => acc + (Number(r.marks_obtained) / t.maxMarks) * 100, 0) /
                rows.length
              : 0;
          return {
            testTitle: t.title,
            subject: t.subject,
            averagePct: Number(avg.toFixed(1)),
            evaluatedCount: rows.length,
          };
        });
    }

    res.json({
      teacher,
      assignedBatches: (assignmentsRes.data ?? []).map((a) => {
        const b = Array.isArray(a.batches) ? a.batches[0] : a.batches;
        return {
          assignmentId: a.id,
          batchId: a.batch_id,
          batchName: b?.name ?? 'Batch',
          courseOrClass: b?.course_or_class ?? '',
          timing: b?.timing ?? '',
          subject: a.subject,
        };
      }),
      todaysClasses,
      upcomingClasses,
      recentlyCompleted,
      upcomingTests: tests.filter((t) => t.status === 'UPCOMING'),
      recentPerformance,
    });
  } catch (err) {
    console.error('Teacher dashboard error:', err);
    res.status(500).json({ error: 'Failed to load teacher dashboard.' });
  }
});

// ASSIGNED BATCHES WITH ROSTER
teacherRouter.get('/batches', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const { data: assignments } = await admin
      .from('batch_teachers')
      .select('id, batch_id, subject, batches ( id, name, course_or_class, timing, status )')
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .eq('is_active', true);

    const batchIds = Array.from(new Set((assignments ?? []).map((a) => a.batch_id)));
    const studentsByBatch = new Map<
      string,
      Array<{
        id: string;
        studentCode: string;
        fullName: string;
        schoolName: string | null;
        classGrade: string | null;
      }>
    >();

    if (batchIds.length > 0) {
      const { data: enrollments } = await admin
        .from('batch_students')
        .select('batch_id, students ( id, student_code, full_name, school_name, class_grade, is_active )')
        .in('batch_id', batchIds)
        .eq('is_active', true);

      for (const row of enrollments ?? []) {
        const s = Array.isArray(row.students) ? row.students[0] : row.students;
        if (!s || !s.is_active) continue;
        const list = studentsByBatch.get(row.batch_id) ?? [];
        list.push({
          id: s.id,
          studentCode: s.student_code,
          fullName: s.full_name,
          schoolName: s.school_name ?? null,
          classGrade: s.class_grade ?? null,
        });
        studentsByBatch.set(row.batch_id, list);
      }
    }

    res.json({
      batches: (assignments ?? []).map((a) => {
        const b = Array.isArray(a.batches) ? a.batches[0] : a.batches;
        return {
          assignmentId: a.id,
          batchId: a.batch_id,
          batchName: b?.name ?? 'Batch',
          courseOrClass: b?.course_or_class ?? '',
          timing: b?.timing ?? '',
          subject: a.subject,
          students: studentsByBatch.get(a.batch_id) ?? [],
        };
      }),
    });
  } catch (err) {
    console.error('Teacher batches error:', err);
    res.status(500).json({ error: 'Failed to load assigned batches.' });
  }
});

// STUDENTS IN ASSIGNED BATCHES & OVERALL REPORT (NO FEE DATA)
teacherRouter.get('/students', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const { data: assignments } = await admin
      .from('batch_teachers')
      .select('batch_id, batches ( name )')
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .eq('is_active', true);

    const batchIds = Array.from(new Set((assignments ?? []).map((a) => a.batch_id)));
    if (batchIds.length === 0) {
      res.json({ students: [] });
      return;
    }

    const { data: enrollments } = await admin
      .from('batch_students')
      .select(
        'batch_id, batches ( name ), students ( id, student_code, full_name, school_name, class_grade, parent_name, parent_phone, is_active )',
      )
      .in('batch_id', batchIds)
      .eq('institute_id', instituteId)
      .eq('is_active', true);

    const map = new Map<
      string,
      {
        id: string;
        studentCode: string;
        fullName: string;
        schoolName: string | null;
        classGrade: string | null;
        parentName: string;
        parentPhone: string;
        activeBatchName: string | null;
      }
    >();

    for (const row of enrollments ?? []) {
      const s = Array.isArray(row.students) ? row.students[0] : row.students;
      if (!s || !s.is_active) continue;
      if (map.has(s.id)) continue;
      const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
      map.set(s.id, {
        id: s.id,
        studentCode: s.student_code,
        fullName: s.full_name,
        schoolName: s.school_name ?? null,
        classGrade: s.class_grade ?? null,
        parentName: s.parent_name,
        parentPhone: s.parent_phone,
        activeBatchName: b?.name ?? null,
      });
    }

    const students = Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
    res.json({ students });
  } catch (err) {
    console.error('Teacher students error:', err);
    res.status(500).json({ error: 'Failed to load students.' });
  }
});

teacherRouter.get('/students/:studentId/overall-report', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const [{ data: teacherBatches }, { data: studentBatches }] = await Promise.all([
      admin
        .from('batch_teachers')
        .select('batch_id')
        .eq('teacher_id', teacher.id)
        .eq('institute_id', instituteId)
        .eq('is_active', true),
      admin
        .from('batch_students')
        .select('batch_id')
        .eq('student_id', req.params.studentId)
        .eq('institute_id', instituteId)
        .eq('is_active', true),
    ]);

    const allowedBatchIds = new Set((teacherBatches ?? []).map((b) => b.batch_id));
    const sharesBatch = (studentBatches ?? []).some((b) => allowedBatchIds.has(b.batch_id));

    if (!sharesBatch) {
      res.status(403).json({
        error: 'You can only view overall academic reports for students in your assigned batches.',
      });
      return;
    }

    // Strict RBAC: Teachers never see student fee data
    const report = await buildOverallStudentReport({
      admin,
      instituteId,
      studentId: req.params.studentId,
      includeFees: false,
    });

    if (!report) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    res.json({ report });
  } catch (err) {
    console.error('Teacher overall student report error:', err);
    res.status(500).json({ error: 'Failed to load overall student report.' });
  }
});

// CLASSES & ATTENDANCE
teacherRouter.get('/classes', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const [classesRes, attendanceRes] = await Promise.all([
      admin
        .from('classes')
        .select('*, batches ( name )')
        .eq('teacher_id', teacher.id)
        .eq('institute_id', instituteId)
        .order('class_date', { ascending: false })
        .order('start_time', { ascending: true }),
      admin
        .from('attendance')
        .select('class_id, status')
        .eq('institute_id', instituteId),
    ]);

    const attCounts = new Map<string, { present: number; absent: number }>();
    for (const a of attendanceRes.data ?? []) {
      const c = attCounts.get(a.class_id) ?? { present: 0, absent: 0 };
      if (a.status === 'PRESENT') c.present += 1;
      else c.absent += 1;
      attCounts.set(a.class_id, c);
    }

    res.json({
      classes: (classesRes.data ?? []).map((c) => {
        const b = Array.isArray(c.batches) ? c.batches[0] : c.batches;
        const counts = attCounts.get(c.id) ?? { present: 0, absent: 0 };
        return {
          id: c.id,
          batchId: c.batch_id,
          batchName: b?.name ?? 'Batch',
          teacherId: c.teacher_id,
          teacherName: teacher.full_name,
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
          presentCount: counts.present,
          absentCount: counts.absent,
        };
      }),
    });
  } catch (err) {
    console.error('Teacher list classes error:', err);
    res.status(500).json({ error: 'Failed to fetch classes.' });
  }
});

teacherRouter.post('/classes', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  const parsed = createClassSchema.safeParse(req.body);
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
    // Verify teacher is assigned to this batch
    const { data: assignment } = await admin
      .from('batch_teachers')
      .select('id, batches ( name )')
      .eq('batch_id', parsed.data.batchId)
      .eq('teacher_id', teacher.id)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (!assignment) {
      res.status(403).json({ error: 'You are not assigned to this batch.' });
      return;
    }

    // Conflict check for teacher OR batch on that date
    const [{ data: teacherClasses }, { data: batchClasses }] = await Promise.all([
      admin
        .from('classes')
        .select('id, class_date, start_time, end_time, status')
        .eq('teacher_id', teacher.id)
        .eq('class_date', parsed.data.classDate),
      admin
        .from('classes')
        .select('id, class_date, start_time, end_time, status')
        .eq('batch_id', parsed.data.batchId)
        .eq('class_date', parsed.data.classDate),
    ]);

    const existingPool = [...(teacherClasses ?? []), ...(batchClasses ?? [])].map((c) => ({
      id: c.id,
      classDate: c.class_date,
      startTime: c.start_time,
      endTime: c.end_time,
      status: c.status,
    }));

    if (
      hasScheduleOverlap(existingPool, {
        classDate: parsed.data.classDate,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
      })
    ) {
      res.status(409).json({
        error: 'Schedule conflict detected: either you or this batch already has a class in that time window.',
      });
      return;
    }

    const { data: created, error } = await admin
      .from('classes')
      .insert({
        institute_id: instituteId,
        batch_id: parsed.data.batchId,
        teacher_id: teacher.id,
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

    const batchName =
      (Array.isArray(assignment.batches) ? assignment.batches[0] : assignment.batches)?.name ??
      'Batch';

    await notifyBatchStudents(admin, {
      instituteId,
      batchId: parsed.data.batchId,
      type: 'UPCOMING_CLASS',
      title: `Class Scheduled — ${parsed.data.subject}`,
      message: `${parsed.data.topic} for ${batchName} on ${parsed.data.classDate} (${parsed.data.startTime}).`,
      linkPath: '/student',
    });

    res.status(201).json({ classRecord: created });
  } catch (err) {
    console.error('Schedule class error:', err);
    res.status(500).json({ error: 'Failed to schedule class.' });
  }
});

teacherRouter.post('/classes/weekly-batch', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  const parsed = weeklyClassSchema.safeParse(req.body);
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
    const { data: assignment } = await admin
      .from('batch_teachers')
      .select('id, batches ( name )')
      .eq('batch_id', parsed.data.batchId)
      .eq('teacher_id', teacher.id)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (!assignment) {
      res.status(403).json({ error: 'You are not assigned to this batch.' });
      return;
    }

    const dates = occurrences.map((o) => o.classDate);
    const [{ data: teacherClasses }, { data: batchClasses }] = await Promise.all([
      admin
        .from('classes')
        .select('id, class_date, start_time, end_time, status')
        .eq('teacher_id', teacher.id)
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
          teacher_id: teacher.id,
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
      res.status(400).json({ error: insertErr.message || 'Unable to schedule weekly classes.' });
      return;
    }

    const batchName =
      (Array.isArray(assignment.batches) ? assignment.batches[0] : assignment.batches)?.name ??
      'Batch';

    await notifyBatchStudents(admin, {
      instituteId,
      batchId: parsed.data.batchId,
      type: 'UPCOMING_CLASS',
      title: `Weekly Classes Scheduled — ${parsed.data.subject}`,
      message: `${rowsToInsert.length} ${parsed.data.subject} session(s) scheduled for ${batchName} starting ${occurrences[0].classDate}.`,
      linkPath: '/student',
    });

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'TEACHER',
      action: 'SCHEDULE_WEEKLY_CLASSES',
      entityType: 'classes',
      afterData: {
        batch_id: parsed.data.batchId,
        created_count: rowsToInsert.length,
        skipped_count: skippedConflicts.length,
      },
    });

    res.status(201).json({
      createdCount: rowsToInsert.length,
      skippedConflicts,
      message: `Scheduled ${rowsToInsert.length} class(es) for ${batchName}${
        skippedConflicts.length > 0 ? ` (${skippedConflicts.length} conflicting slot skipped)` : ''
      }.`,
    });
  } catch (err) {
    console.error('Weekly schedule class error:', err);
    res.status(500).json({ error: 'Failed to schedule weekly classes.' });
  }
});

teacherRouter.patch('/classes/:classId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  const parsed = updateClassSchema.safeParse(req.body);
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
      .select('*, batches ( name )')
      .eq('id', req.params.classId)
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Class not found or unauthorized.' });
      return;
    }

    const nextDate = parsed.data.classDate ?? existing.class_date;
    const nextStart = parsed.data.startTime ?? existing.start_time;
    const nextEnd = parsed.data.endTime ?? existing.end_time;
    const nextStatus = parsed.data.status ?? existing.status;

    if (nextEnd <= nextStart) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    if (
      nextStatus !== 'CANCELLED' &&
      (parsed.data.classDate !== undefined ||
        parsed.data.startTime !== undefined ||
        parsed.data.endTime !== undefined)
    ) {
      const [{ data: teacherClasses }, { data: batchClasses }] = await Promise.all([
        admin
          .from('classes')
          .select('id, class_date, start_time, end_time, status')
          .eq('teacher_id', teacher.id)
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
          error: 'Schedule conflict detected: either you or this batch already has another class in that time window.',
        });
        return;
      }
    }

    const updates: Record<string, unknown> = {};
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
      res.status(400).json({ error: 'Failed to update class.' });
      return;
    }

    const batchName =
      (Array.isArray(existing.batches) ? existing.batches[0] : existing.batches)?.name ?? 'Batch';

    if (parsed.data.status === 'CANCELLED') {
      await notifyInstituteOwners(admin, {
        instituteId,
        type: 'CLASS_CANCELLED',
        title: `Class Cancelled — ${existing.subject}`,
        message: `${teacher.full_name} cancelled ${existing.topic} (${batchName}) on ${existing.class_date}.`,
        linkPath: '/owner',
      });
      await notifyBatchStudents(admin, {
        instituteId,
        batchId: existing.batch_id,
        type: 'CLASS_CANCELLED',
        title: `Class Cancelled — ${existing.subject}`,
        message: `${existing.topic} scheduled on ${existing.class_date} has been cancelled.`,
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
        title: `Class Rescheduled — ${existing.subject}`,
        message: `${existing.topic} moved to ${nextDate} (${nextStart} - ${nextEnd}).`,
        linkPath: '/student',
      });
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'TEACHER',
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
    console.error('Update class error:', err);
    res.status(500).json({ error: 'Failed to update class.' });
  }
});

// START CLASS -> LOAD STUDENT ROSTER + EXISTING ATTENDANCE
teacherRouter.post('/classes/:classId/start', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const { data: cls } = await admin
      .from('classes')
      .select('*, batches ( name )')
      .eq('id', req.params.classId)
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .single();

    if (!cls) {
      res.status(404).json({ error: 'Class not found or unauthorized.' });
      return;
    }

    if (cls.status === 'CANCELLED') {
      res.status(400).json({ error: 'Cancelled classes cannot be started.' });
      return;
    }

    const startTimestamp = cls.actual_start_at ?? new Date().toISOString();
    const nextStatus = cls.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS';

    if (cls.status === 'SCHEDULED') {
      await admin
        .from('classes')
        .update({ status: 'IN_PROGRESS', actual_start_at: startTimestamp })
        .eq('id', cls.id);
    }

    const [{ data: enrollments }, { data: existingAtt }] = await Promise.all([
      admin
        .from('batch_students')
        .select('students ( id, student_code, full_name, is_active )')
        .eq('batch_id', cls.batch_id)
        .eq('is_active', true),
      admin
        .from('attendance')
        .select('student_id, status')
        .eq('class_id', cls.id),
    ]);

    const attMap = new Map<string, 'PRESENT' | 'ABSENT'>();
    for (const row of existingAtt ?? []) {
      attMap.set(row.student_id, row.status);
    }

    const roster = (enrollments ?? [])
      .map((e) => {
        const s = Array.isArray(e.students) ? e.students[0] : e.students;
        if (!s || !s.is_active) return null;
        return {
          studentId: s.id,
          studentCode: s.student_code,
          fullName: s.full_name,
          status: attMap.get(s.id) ?? null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    res.json({
      classId: cls.id,
      status: nextStatus,
      actualStartAt: startTimestamp,
      roster,
    });
  } catch (err) {
    console.error('Start class error:', err);
    res.status(500).json({ error: 'Failed to start class.' });
  }
});

// SAVE / CORRECT ATTENDANCE FOR CLASS
teacherRouter.post('/classes/:classId/attendance', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  const parsed = attendancePayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid attendance entries are required.' });
    return;
  }

  try {
    const { data: cls } = await admin
      .from('classes')
      .select('id, batch_id, status')
      .eq('id', req.params.classId)
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .single();

    if (!cls) {
      res.status(404).json({ error: 'Class not found or unauthorized.' });
      return;
    }

    if (cls.status === 'CANCELLED') {
      res.status(400).json({ error: 'Cannot mark attendance for a cancelled class.' });
      return;
    }

    // Verify all students belong to this batch
    const { data: enrollments } = await admin
      .from('batch_students')
      .select('student_id')
      .eq('batch_id', cls.batch_id)
      .eq('is_active', true);

    const allowedStudentIds = new Set((enrollments ?? []).map((e) => e.student_id));
    const filteredEntries = parsed.data.entries.filter((e) => allowedStudentIds.has(e.studentId));

    if (filteredEntries.length === 0) {
      res.status(400).json({ error: 'No valid enrolled students for this batch.' });
      return;
    }

    if (cls.status === 'COMPLETED' && (!parsed.data.correctionReason || parsed.data.correctionReason.length < 3)) {
      res.status(400).json({
        error: 'A brief reason is required when correcting attendance of a completed class.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const { error: upsertError } = await admin.from('attendance').upsert(
      filteredEntries.map((entry) => ({
        institute_id: instituteId,
        class_id: cls.id,
        batch_id: cls.batch_id,
        student_id: entry.studentId,
        status: entry.status,
        marked_by: req.authUser!.id,
        marked_at: nowIso,
      })),
      { onConflict: 'class_id,student_id' },
    );

    if (upsertError) {
      res.status(400).json({ error: upsertError.message || 'Failed to save attendance.' });
      return;
    }

    if (cls.status === 'COMPLETED') {
      await recordAuditLog(admin, {
        instituteId,
        actorProfileId: req.authUser!.id,
        actorRole: 'TEACHER',
        action: 'TEACHER_CORRECT_ATTENDANCE',
        entityType: 'attendance',
        entityId: cls.id,
        afterData: { updated_count: filteredEntries.length },
        reason: parsed.data.correctionReason ?? null,
      });
    }

    res.json({ saved: filteredEntries.length });
  } catch (err) {
    console.error('Mark attendance error:', err);
    res.status(500).json({ error: 'Failed to save attendance.' });
  }
});

// END CLASS
teacherRouter.post('/classes/:classId/end', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const { data: cls } = await admin
      .from('classes')
      .select('id, batch_id, status, actual_start_at')
      .eq('id', req.params.classId)
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .single();

    if (!cls) {
      res.status(404).json({ error: 'Class not found or unauthorized.' });
      return;
    }

    if (Array.isArray(req.body?.entries) && req.body.entries.length > 0) {
      const parsedAtt = attendancePayloadSchema.safeParse({ entries: req.body.entries });
      if (parsedAtt.success) {
        const nowIso = new Date().toISOString();
        await admin.from('attendance').upsert(
          parsedAtt.data.entries.map((entry) => ({
            institute_id: instituteId,
            class_id: cls.id,
            batch_id: cls.batch_id,
            student_id: entry.studentId,
            status: entry.status,
            marked_by: req.authUser!.id,
            marked_at: nowIso,
          })),
          { onConflict: 'class_id,student_id' },
        );
      }
    }

    const startIso = cls.actual_start_at ?? new Date().toISOString();
    const endIso = new Date().toISOString();
    const durationMinutes = calculateDurationMinutes(startIso, endIso);

    const { data: updated, error } = await admin
      .from('classes')
      .update({
        status: 'COMPLETED',
        actual_start_at: startIso,
        actual_end_at: endIso,
        actual_duration_minutes: durationMinutes,
      })
      .eq('id', cls.id)
      .select('*')
      .single();

    if (error || !updated) {
      res.status(400).json({ error: 'Unable to end class.' });
      return;
    }

    await recordAuditLog(admin, {
      instituteId,
      actorProfileId: req.authUser!.id,
      actorRole: 'TEACHER',
      action: 'END_CLASS',
      entityType: 'classes',
      entityId: cls.id,
      afterData: { duration_minutes: durationMinutes },
    });

    res.json({
      classRecord: updated,
      actualEndAt: endIso,
      actualDurationMinutes: durationMinutes,
    });
  } catch (err) {
    console.error('End class error:', err);
    res.status(500).json({ error: 'Failed to end class.' });
  }
});

// TESTS & MARKS ENTRY
teacherRouter.get('/tests', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const { data, error } = await admin
      .from('tests')
      .select('*, batches ( name )')
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .order('test_date', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to fetch tests.' });
      return;
    }

    res.json({
      tests: (data ?? []).map((t) => {
        const b = Array.isArray(t.batches) ? t.batches[0] : t.batches;
        return {
          id: t.id,
          batchId: t.batch_id,
          batchName: b?.name ?? 'Batch',
          teacherId: t.teacher_id,
          teacherName: teacher.full_name,
          subject: t.subject,
          title: t.title,
          testDate: t.test_date,
          startTime: t.start_time,
          maxMarks: Number(t.max_marks),
          syllabus: t.syllabus,
          instructions: t.instructions,
          status: t.status,
          isNoticePublished: t.is_notice_published,
          resultsPublished: t.results_published,
        };
      }),
    });
  } catch (err) {
    console.error('Teacher tests error:', err);
    res.status(500).json({ error: 'Failed to fetch tests.' });
  }
});

teacherRouter.post('/tests', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  const parsed = createTestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid test data.' });
    return;
  }

  try {
    const { data: assignment } = await admin
      .from('batch_teachers')
      .select('id, batches ( name )')
      .eq('batch_id', parsed.data.batchId)
      .eq('teacher_id', teacher.id)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (!assignment) {
      res.status(403).json({ error: 'You are not assigned to this batch.' });
      return;
    }

    const { data: created, error } = await admin
      .from('tests')
      .insert({
        institute_id: instituteId,
        batch_id: parsed.data.batchId,
        teacher_id: teacher.id,
        subject: parsed.data.subject,
        title: parsed.data.title,
        test_date: parsed.data.testDate,
        start_time: parsed.data.startTime,
        max_marks: parsed.data.maxMarks,
        syllabus: parsed.data.syllabus || null,
        instructions: parsed.data.instructions || null,
        status: 'UPCOMING',
        is_notice_published: true,
        results_published: false,
      })
      .select('*')
      .single();

    if (error || !created) {
      res.status(400).json({ error: error?.message || 'Unable to create test.' });
      return;
    }

    const batchName =
      (Array.isArray(assignment.batches) ? assignment.batches[0] : assignment.batches)?.name ??
      'Batch';

    await notifyBatchStudents(admin, {
      instituteId,
      batchId: parsed.data.batchId,
      type: 'NEW_TEST_NOTICE',
      title: `New Test: ${parsed.data.title}`,
      message: `${parsed.data.subject} test for ${batchName} scheduled on ${parsed.data.testDate} (${parsed.data.maxMarks} marks).`,
      linkPath: '/student',
    });

    await notifyInstituteOwners(admin, {
      instituteId,
      type: 'TEST_SCHEDULED',
      title: `Test Scheduled: ${parsed.data.title}`,
      message: `${teacher.full_name} scheduled ${parsed.data.title} (${parsed.data.subject}) for ${batchName}.`,
      linkPath: '/owner',
    });

    res.status(201).json({ test: created });
  } catch (err) {
    console.error('Create test error:', err);
    res.status(500).json({ error: 'Failed to create test.' });
  }
});

teacherRouter.patch('/tests/:testId', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  const parsed = updateTestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid test update.' });
    return;
  }

  try {
    const { data: existing } = await admin
      .from('tests')
      .select('*')
      .eq('id', req.params.testId)
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'Test not found or unauthorized.' });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) updates.title = parsed.data.title;
    if (parsed.data.testDate !== undefined) updates.test_date = parsed.data.testDate;
    if (parsed.data.startTime !== undefined) updates.start_time = parsed.data.startTime;
    if (parsed.data.maxMarks !== undefined) updates.max_marks = parsed.data.maxMarks;
    if (parsed.data.syllabus !== undefined) updates.syllabus = parsed.data.syllabus;
    if (parsed.data.instructions !== undefined) updates.instructions = parsed.data.instructions;
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;

    const { data: updated, error } = await admin
      .from('tests')
      .update(updates)
      .eq('id', existing.id)
      .select('*')
      .single();

    if (error || !updated) {
      res.status(400).json({ error: 'Failed to update test.' });
      return;
    }

    if (
      parsed.data.status === 'CANCELLED' ||
      parsed.data.testDate !== undefined ||
      parsed.data.startTime !== undefined
    ) {
      await notifyBatchStudents(admin, {
        instituteId,
        batchId: existing.batch_id,
        type: 'TEST_UPDATED',
        title:
          parsed.data.status === 'CANCELLED'
            ? `Test Cancelled: ${existing.title}`
            : `Test Rescheduled: ${updated.title}`,
        message:
          parsed.data.status === 'CANCELLED'
            ? `${existing.title} (${existing.subject}) has been cancelled.`
            : `${updated.title} is now on ${updated.test_date} at ${updated.start_time}.`,
        linkPath: '/student',
      });
    }

    res.json({ test: updated });
  } catch (err) {
    console.error('Update test error:', err);
    res.status(500).json({ error: 'Failed to update test.' });
  }
});

teacherRouter.get('/tests/:testId/results', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  try {
    const { data: testRow } = await admin
      .from('tests')
      .select('*, batches ( name )')
      .eq('id', req.params.testId)
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .single();

    if (!testRow) {
      res.status(404).json({ error: 'Test not found or unauthorized.' });
      return;
    }

    const [{ data: enrollments }, { data: existingResults }] = await Promise.all([
      admin
        .from('batch_students')
        .select('students ( id, student_code, full_name, school_name, class_grade, is_active )')
        .eq('batch_id', testRow.batch_id)
        .eq('is_active', true),
      admin
        .from('test_results')
        .select('*')
        .eq('test_id', testRow.id),
    ]);

    const resMap = new Map<
      string,
      { marksObtained: number; remarks: string | null; status: 'DRAFT' | 'PUBLISHED' }
    >();
    for (const r of existingResults ?? []) {
      resMap.set(r.student_id, {
        marksObtained: Number(r.marks_obtained),
        remarks: r.remarks,
        status: r.status,
      });
    }

    const students = (enrollments ?? [])
      .map((e) => {
        const s = Array.isArray(e.students) ? e.students[0] : e.students;
        if (!s || !s.is_active) return null;
        const found = resMap.get(s.id);
        return {
          studentId: s.id,
          studentCode: s.student_code,
          fullName: s.full_name,
          schoolName: s.school_name ?? null,
          classGrade: s.class_grade ?? null,
          marksObtained: found?.marksObtained ?? null,
          remarks: found?.remarks ?? '',
          status: found?.status ?? 'DRAFT',
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    res.json({
      test: {
        id: testRow.id,
        title: testRow.title,
        subject: testRow.subject,
        maxMarks: Number(testRow.max_marks),
        resultsPublished: testRow.results_published,
      },
      students,
    });
  } catch (err) {
    console.error('Get test results error:', err);
    res.status(500).json({ error: 'Failed to load test roster.' });
  }
});

teacherRouter.post('/tests/:testId/results', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const instituteId = req.authUser!.instituteId;
  const teacher = await resolveTeacherRecord(req.authUser!.id, instituteId);
  if (!teacher) {
    res.status(403).json({ error: 'Teacher profile not found.' });
    return;
  }

  const parsed = marksEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid marks data.' });
    return;
  }

  try {
    const { data: testRow } = await admin
      .from('tests')
      .select('*')
      .eq('id', req.params.testId)
      .eq('teacher_id', teacher.id)
      .eq('institute_id', instituteId)
      .single();

    if (!testRow) {
      res.status(404).json({ error: 'Test not found or unauthorized.' });
      return;
    }

    const maxMarks = Number(testRow.max_marks);
    for (const item of parsed.data.results) {
      const check = validateTestMarks(item.marksObtained, maxMarks);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
    }

    const nextResultStatus = parsed.data.publish ? 'PUBLISHED' : 'DRAFT';

    if (parsed.data.results.length > 0) {
      const { error: upsertErr } = await admin.from('test_results').upsert(
        parsed.data.results.map((r) => ({
          institute_id: instituteId,
          test_id: testRow.id,
          student_id: r.studentId,
          marks_obtained: r.marksObtained,
          remarks: r.remarks || null,
          status: nextResultStatus,
          entered_by: req.authUser!.id,
        })),
        { onConflict: 'test_id,student_id' },
      );

      if (upsertErr) {
        res.status(400).json({ error: upsertErr.message || 'Failed to save marks.' });
        return;
      }
    }

    if (parsed.data.publish) {
      await admin
        .from('tests')
        .update({ results_published: true, status: 'COMPLETED' })
        .eq('id', testRow.id);

      await notifyBatchStudents(admin, {
        instituteId,
        batchId: testRow.batch_id,
        type: 'RESULTS_PUBLISHED',
        title: `Results Published: ${testRow.title}`,
        message: `Your marks for ${testRow.title} (${testRow.subject}) are now available.`,
        linkPath: '/student',
      });
    }

    res.json({
      published: parsed.data.publish,
      savedCount: parsed.data.results.length,
      message: parsed.data.publish
        ? 'Results published to students.'
        : 'Marks saved as draft.',
    });
  } catch (err) {
    console.error('Save marks error:', err);
    res.status(500).json({ error: 'Failed to save test marks.' });
  }
});

// TEACHER NOTIFICATIONS
teacherRouter.get('/notifications', async (req: AuthenticatedRequest, res) => {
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

teacherRouter.patch('/notifications/:id/read', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('id', req.params.id)
    .eq('recipient_profile_id', req.authUser!.id);
  res.json({ ok: true });
});

teacherRouter.post('/notifications/read-all', async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('recipient_profile_id', req.authUser!.id)
    .eq('is_read', false);
  res.json({ ok: true });
});
