import type { SupabaseClient } from '@supabase/supabase-js';
import {
  calculateAttendanceSummary,
  calculateRemainingBalance,
  computeFeeStatus,
  computeOverallAcademicSummary,
  todayIstDate,
} from '../../shared/coachflowRules.js';
import type {
  ClassStatus,
  OverallReportTestRow,
  OverallStudentReport,
  ResultStatus,
} from '../../shared/types.js';

export async function buildOverallStudentReport(params: {
  admin: SupabaseClient;
  instituteId: string;
  studentId: string;
  includeFees: boolean;
}): Promise<OverallStudentReport | null> {
  const { admin, instituteId, studentId, includeFees } = params;

  const [instituteRes, studentRes, enrollmentsRes, attendanceRes, resultsRes, feesRes] =
    await Promise.all([
      admin
        .from('institutes')
        .select('name, phone, email, address')
        .eq('id', instituteId)
        .single(),
      admin
        .from('students')
        .select('*')
        .eq('id', studentId)
        .eq('institute_id', instituteId)
        .maybeSingle(),
      admin
        .from('batch_students')
        .select('is_active, batches ( id, name, course_or_class, timing )')
        .eq('student_id', studentId)
        .eq('institute_id', instituteId)
        .order('enrolled_at', { ascending: false }),
      admin
        .from('attendance')
        .select('status, classes!inner ( subject, status, class_date )')
        .eq('student_id', studentId)
        .eq('institute_id', instituteId),
      admin
        .from('test_results')
        .select(
          'id, test_id, marks_obtained, remarks, status, tests!inner ( id, title, subject, test_date, max_marks, status, batches ( name ), teachers ( full_name ) )',
        )
        .eq('student_id', studentId)
        .eq('institute_id', instituteId),
      includeFees
        ? admin
            .from('fee_records')
            .select('total_amount, amount_paid, due_date')
            .eq('student_id', studentId)
            .eq('institute_id', instituteId)
        : Promise.resolve({ data: null }),
    ]);

  const student = studentRes.data;
  if (!student) return null;

  const institute = instituteRes.data ?? {
    name: 'Work Flow Institute',
    phone: null,
    email: null,
    address: null,
  };

  const batches = (enrollmentsRes.data ?? []).map((row) => {
    const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
    return {
      id: b?.id ?? '',
      name: b?.name ?? 'Batch',
      courseOrClass: b?.course_or_class ?? '',
      timing: b?.timing ?? '',
      isActive: Boolean(row.is_active),
    };
  });

  const attendanceFlat = (attendanceRes.data ?? []).map((row) => {
    const cls = Array.isArray(row.classes) ? row.classes[0] : row.classes;
    return {
      subject: cls?.subject ?? 'General',
      status: row.status as 'PRESENT' | 'ABSENT',
      classStatus: (cls?.status ?? 'COMPLETED') as ClassStatus,
    };
  });

  const attendanceOverall = calculateAttendanceSummary(
    attendanceFlat.map((a) => ({ status: a.status, classStatus: a.classStatus })),
  );

  const testDetails: OverallReportTestRow[] = (resultsRes.data ?? [])
    .map((r) => {
      const t = Array.isArray(r.tests) ? r.tests[0] : r.tests;
      if (!t || t.status === 'CANCELLED') return null;
      const b = t.batches ? (Array.isArray(t.batches) ? t.batches[0] : t.batches) : null;
      const te = t.teachers ? (Array.isArray(t.teachers) ? t.teachers[0] : t.teachers) : null;
      const maxMarks = Number(t.max_marks ?? 100);
      const marksObtained = Number(r.marks_obtained ?? 0);
      const percentage =
        maxMarks > 0 ? Number(((marksObtained / maxMarks) * 100).toFixed(1)) : 0;

      return {
        id: r.id,
        testId: t.id,
        title: t.title ?? 'Test',
        subject: t.subject ?? 'General',
        batchName: b?.name ?? 'Batch',
        teacherName: te?.full_name ?? 'Teacher',
        testDate: t.test_date ?? '',
        marksObtained,
        maxMarks,
        percentage,
        status: r.status as ResultStatus,
        remarks: r.remarks ?? null,
      };
    })
    .filter((row): row is OverallReportTestRow => Boolean(row))
    .sort((a, b) => b.testDate.localeCompare(a.testDate));

  const { academicOverall, subjectSummaries } = computeOverallAcademicSummary(
    testDetails.map((t) => ({
      subject: t.subject,
      marksObtained: t.marksObtained,
      maxMarks: t.maxMarks,
      status: t.status,
    })),
    attendanceFlat,
  );

  let feeSummary: OverallStudentReport['feeSummary'] = null;
  if (includeFees && feesRes.data) {
    const today = todayIstDate();
    let totalBilled = 0;
    let totalPaid = 0;
    let remainingBalance = 0;
    let overdueCount = 0;

    for (const f of feesRes.data) {
      const total = Number(f.total_amount ?? 0);
      const paid = Number(f.amount_paid ?? 0);
      const rem = calculateRemainingBalance(total, paid);
      totalBilled += total;
      totalPaid += paid;
      remainingBalance += rem;
      if (rem > 0 && computeFeeStatus(total, paid, f.due_date, today) === 'OVERDUE') {
        overdueCount += 1;
      }
    }

    feeSummary = {
      totalBilled: Number(totalBilled.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      remainingBalance: Number(remainingBalance.toFixed(2)),
      overdueCount,
    };
  }

  return {
    institute: {
      name: institute.name,
      phone: institute.phone ?? null,
      email: institute.email ?? null,
      address: institute.address ?? null,
    },
    student: {
      id: student.id,
      studentCode: student.student_code,
      fullName: student.full_name,
      phone: student.phone,
      parentName: student.parent_name,
      parentPhone: student.parent_phone,
      email: student.email ?? null,
      schoolName: student.school_name ?? null,
      classGrade: student.class_grade ?? null,
      admissionDate: student.admission_date,
      isActive: Boolean(student.is_active),
      batches,
    },
    attendanceOverall,
    academicOverall,
    subjectSummaries,
    testDetails,
    feeSummary,
  };
}
