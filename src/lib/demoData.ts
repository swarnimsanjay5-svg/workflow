import {
  computeDueDateForMonth,
  computeFeeStatus,
  currentIstMonth,
  formatBillingPeriodLabel,
  generateWeeklyClassOccurrences,
  todayIstDate,
} from '../shared/coachflowRules.ts';
import type {
  AttendanceRow,
  AuditLogItem,
  AuthUserProfile,
  BatchSummary,
  ClassRecord,
  FeeRecordView,
  MonthlyFeePlanView,
  NotificationItem,
  OverallStudentReport,
  PaymentMethod,
  StudentRecord,
  TeacherRecord,
  TestRecord,
  TestResultRow,
  UserRole,
} from '../shared/types.ts';

export const DEMO_ACCESS_TOKEN = 'yagpal-demo-session-token';

const DEMO_INSTITUTE = {
  id: 'demo-inst-001',
  name: 'Work Flow Demo Academy',
  slug: 'workflow-demo',
  timezone: 'IST',
  phone: '+91 98200 11223',
  email: 'desk@workflow.demo',
  address: 'Sector 18 Coaching Hub, Noida',
};

export function getDemoUserProfile(role: UserRole): AuthUserProfile {
  if (role === 'OWNER') {
    return {
      id: 'demo-owner-profile',
      instituteId: DEMO_INSTITUTE.id,
      role: 'OWNER',
      loginId: 'OWN-DEMO',
      fullName: 'Raghavendra Rao (Demo Owner)',
      phone: '+91 98200 11223',
      email: 'owner@workflow.demo',
      isActive: true,
      institute: DEMO_INSTITUTE,
    };
  }
  if (role === 'TEACHER') {
    return {
      id: 'demo-teacher-profile-1',
      instituteId: DEMO_INSTITUTE.id,
      role: 'TEACHER',
      loginId: 'TCH-DEMO-01',
      fullName: 'Prof. Vikram Mehta (Demo Teacher)',
      phone: '+91 98111 22334',
      email: 'vikram@workflow.demo',
      isActive: true,
      institute: DEMO_INSTITUTE,
    };
  }
  return {
    id: 'demo-student-profile-1',
    instituteId: DEMO_INSTITUTE.id,
    role: 'STUDENT',
    loginId: 'STU-DEMO-01',
    fullName: 'Aarav Sharma (Demo Student)',
    phone: '+91 99100 44551',
    email: 'aarav@workflow.demo',
    isActive: true,
    institute: DEMO_INSTITUTE,
  };
}

function shiftDateDays(baseYmd: string, deltaDays: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yr = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dy = String(dt.getUTCDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

function shiftMonthKey(baseYm: string, deltaMonths: number): string {
  const [y, m] = baseYm.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

interface DemoState {
  batches: BatchSummary[];
  students: StudentRecord[];
  teachers: TeacherRecord[];
  feePlans: MonthlyFeePlanView[];
  fees: FeeRecordView[];
  classes: ClassRecord[];
  attendance: AttendanceRow[];
  tests: Array<TestRecord & { results: TestResultRow[] }>;
  notifications: NotificationItem[];
  auditLogs: AuditLogItem[];
  nextCounter: number;
}

function createInitialDemoState(): DemoState {
  const today = todayIstDate();
  const thisMonth = currentIstMonth();
  const prevMonth = shiftMonthKey(thisMonth, -1);
  const twoMonthsAgo = shiftMonthKey(thisMonth, -2);
  const yesterday = shiftDateDays(today, -1);
  const tomorrow = shiftDateDays(today, 1);
  const threeDaysAhead = shiftDateDays(today, 3);

  const batches: BatchSummary[] = [
    {
      id: 'demo-batch-1',
      name: 'Alpha Class 10 Boards',
      courseOrClass: 'Class 10 CBSE',
      description: 'Core Mathematics & Science foundation with weekly mock tests.',
      timing: '4:00 PM – 6:00 PM',
      status: 'ACTIVE',
      studentCount: 3,
      teacherCount: 2,
      createdAt: `${twoMonthsAgo}-01T09:00:00.000Z`,
    },
    {
      id: 'demo-batch-2',
      name: 'Apex JEE / Physics Batch',
      courseOrClass: 'Class 11–12 PCM',
      description: 'Concept mastery & numerical drills for competitive exams.',
      timing: '6:15 PM – 8:00 PM',
      status: 'ACTIVE',
      studentCount: 2,
      teacherCount: 2,
      createdAt: `${twoMonthsAgo}-02T09:00:00.000Z`,
    },
    {
      id: 'demo-batch-3',
      name: 'Lakshya NEET Biology',
      courseOrClass: 'Class 12 PCB',
      description: 'NCERT line-by-line mastery and timed test series.',
      timing: '8:00 AM – 9:30 AM',
      status: 'ACTIVE',
      studentCount: 2,
      teacherCount: 1,
      createdAt: `${prevMonth}-01T09:00:00.000Z`,
    },
  ];

  const students: StudentRecord[] = [
    {
      id: 'demo-stu-1',
      profileId: 'demo-student-profile-1',
      studentCode: 'STU-DEMO-01',
      fullName: 'Aarav Sharma',
      phone: '+91 99100 44551',
      parentName: 'Rajesh Sharma',
      parentPhone: '+91 98100 44550',
      email: 'aarav@workflow.demo',
      schoolName: 'Delhi Public School',
      classGrade: 'Class 10',
      admissionDate: `${twoMonthsAgo}-05`,
      isActive: true,
      activeBatchId: 'demo-batch-1',
      activeBatchName: 'Alpha Class 10 Boards, Apex JEE / Physics Batch',
      activeBatchIds: ['demo-batch-1', 'demo-batch-2'],
      activeBatches: [
        { id: 'demo-batch-1', name: 'Alpha Class 10 Boards' },
        { id: 'demo-batch-2', name: 'Apex JEE / Physics Batch' },
      ],
    },
    {
      id: 'demo-stu-2',
      profileId: 'demo-student-profile-2',
      studentCode: 'STU-DEMO-02',
      fullName: 'Diya Patel',
      phone: '+91 99100 44552',
      parentName: 'Meena Patel',
      parentPhone: '+91 98100 44559',
      email: 'diya@workflow.demo',
      schoolName: 'Ryan International',
      classGrade: 'Class 10',
      admissionDate: `${twoMonthsAgo}-08`,
      isActive: true,
      activeBatchId: 'demo-batch-1',
      activeBatchName: 'Alpha Class 10 Boards',
      activeBatchIds: ['demo-batch-1'],
      activeBatches: [{ id: 'demo-batch-1', name: 'Alpha Class 10 Boards' }],
    },
    {
      id: 'demo-stu-3',
      profileId: 'demo-student-profile-3',
      studentCode: 'STU-DEMO-03',
      fullName: 'Kabir Verma',
      phone: '+91 99100 44553',
      parentName: 'Suresh Verma',
      parentPhone: '+91 98100 44562',
      email: 'kabir@workflow.demo',
      schoolName: 'Amity International',
      classGrade: 'Class 12',
      admissionDate: `${twoMonthsAgo}-10`,
      isActive: true,
      activeBatchId: 'demo-batch-2',
      activeBatchName: 'Apex JEE / Physics Batch, Lakshya NEET Biology',
      activeBatchIds: ['demo-batch-2', 'demo-batch-3'],
      activeBatches: [
        { id: 'demo-batch-2', name: 'Apex JEE / Physics Batch' },
        { id: 'demo-batch-3', name: 'Lakshya NEET Biology' },
      ],
    },
    {
      id: 'demo-stu-4',
      profileId: 'demo-student-profile-4',
      studentCode: 'STU-DEMO-04',
      fullName: 'Meera Nair',
      phone: '+91 99100 44554',
      parentName: 'Kavita Nair',
      parentPhone: '+91 98100 44568',
      email: 'meera@workflow.demo',
      schoolName: 'Kendriya Vidyalaya',
      classGrade: 'Class 10',
      admissionDate: `${prevMonth}-03`,
      isActive: true,
      activeBatchId: 'demo-batch-1',
      activeBatchName: 'Alpha Class 10 Boards, Lakshya NEET Biology',
      activeBatchIds: ['demo-batch-1', 'demo-batch-3'],
      activeBatches: [
        { id: 'demo-batch-1', name: 'Alpha Class 10 Boards' },
        { id: 'demo-batch-3', name: 'Lakshya NEET Biology' },
      ],
    },
  ];

  const teachers: TeacherRecord[] = [
    {
      id: 'demo-tch-1',
      profileId: 'demo-teacher-profile-1',
      teacherCode: 'TCH-DEMO-01',
      fullName: 'Prof. Vikram Mehta',
      phone: '+91 98111 22334',
      email: 'vikram@workflow.demo',
      subjects: ['Physics', 'Mathematics'],
      isActive: true,
      assignedBatches: [
        {
          assignmentId: 'demo-ta-1',
          batchId: 'demo-batch-1',
          batchName: 'Alpha Class 10 Boards',
          subject: 'Mathematics',
        },
        {
          assignmentId: 'demo-ta-2',
          batchId: 'demo-batch-2',
          batchName: 'Apex JEE / Physics Batch',
          subject: 'Physics',
        },
      ],
    },
    {
      id: 'demo-tch-2',
      profileId: 'demo-teacher-profile-2',
      teacherCode: 'TCH-DEMO-02',
      fullName: 'Dr. Ananya Iyer',
      phone: '+91 98111 22339',
      email: 'ananya@workflow.demo',
      subjects: ['Science', 'Biology'],
      isActive: true,
      assignedBatches: [
        {
          assignmentId: 'demo-ta-3',
          batchId: 'demo-batch-1',
          batchName: 'Alpha Class 10 Boards',
          subject: 'Science',
        },
        {
          assignmentId: 'demo-ta-4',
          batchId: 'demo-batch-3',
          batchName: 'Lakshya NEET Biology',
          subject: 'Biology',
        },
      ],
    },
  ];

  const feePlans: MonthlyFeePlanView[] = [
    {
      id: 'demo-plan-1',
      studentId: 'demo-stu-1',
      studentName: 'Aarav Sharma',
      studentCode: 'STU-DEMO-01',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      monthlyAmount: 4500,
      billingDay: 5,
      startMonth: prevMonth,
      lastGeneratedMonth: thisMonth,
      isActive: true,
      notes: 'Regular monthly tuition cycle',
      createdAt: `${prevMonth}-01T08:00:00.000Z`,
    },
    {
      id: 'demo-plan-2',
      studentId: 'demo-stu-2',
      studentName: 'Diya Patel',
      studentCode: 'STU-DEMO-02',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      monthlyAmount: 4500,
      billingDay: 5,
      startMonth: prevMonth,
      lastGeneratedMonth: thisMonth,
      isActive: true,
      notes: 'Monthly auto-renewing plan',
      createdAt: `${prevMonth}-01T08:00:00.000Z`,
    },
    {
      id: 'demo-plan-3',
      studentId: 'demo-stu-3',
      studentName: 'Kabir Verma',
      studentCode: 'STU-DEMO-03',
      batchId: 'demo-batch-2',
      batchName: 'Apex JEE / Physics Batch',
      monthlyAmount: 6500,
      billingDay: 7,
      startMonth: prevMonth,
      lastGeneratedMonth: thisMonth,
      isActive: true,
      notes: 'JEE Physics + Test Series monthly cycle',
      createdAt: `${prevMonth}-02T08:00:00.000Z`,
    },
  ];

  const thisDue5 = computeDueDateForMonth(thisMonth, 5);
  const thisDue7 = computeDueDateForMonth(thisMonth, 7);
  const prevDue5 = computeDueDateForMonth(prevMonth, 5);
  const overduePastDate = shiftDateDays(today, -6);

  const fees: FeeRecordView[] = [
    {
      id: 'demo-fee-1',
      studentId: 'demo-stu-1',
      studentName: 'Aarav Sharma',
      studentCode: 'STU-DEMO-01',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      feePlanId: 'demo-plan-1',
      billingMonth: prevMonth,
      billingPeriod: `${formatBillingPeriodLabel(prevMonth)} (Monthly Cycle)`,
      feeType: 'MONTHLY',
      totalAmount: 4500,
      amountPaid: 4500,
      remainingBalance: 0,
      dueDate: prevDue5,
      status: 'PAID',
      notes: 'Auto-generated monthly cycle invoice',
      payments: [
        {
          id: 'demo-pay-1',
          feeRecordId: 'demo-fee-1',
          studentId: 'demo-stu-1',
          amount: 4500,
          paymentDate: prevDue5,
          paymentMethod: 'UPI',
          referenceNote: 'GPay #YGP-8842',
        },
      ],
    },
    {
      id: 'demo-fee-2',
      studentId: 'demo-stu-1',
      studentName: 'Aarav Sharma',
      studentCode: 'STU-DEMO-01',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      feePlanId: 'demo-plan-1',
      billingMonth: thisMonth,
      billingPeriod: `${formatBillingPeriodLabel(thisMonth)} (Monthly Cycle)`,
      feeType: 'MONTHLY',
      totalAmount: 4500,
      amountPaid: 2500,
      remainingBalance: 2000,
      dueDate: thisDue5 > today ? thisDue5 : shiftDateDays(today, 4),
      status: 'PARTIALLY_PAID',
      notes: 'Part payment received, balance pending',
      payments: [
        {
          id: 'demo-pay-2',
          feeRecordId: 'demo-fee-2',
          studentId: 'demo-stu-1',
          amount: 2500,
          paymentDate: today,
          paymentMethod: 'UPI',
          referenceNote: 'PhonePe #YGP-9104',
        },
      ],
    },
    {
      id: 'demo-fee-3',
      studentId: 'demo-stu-2',
      studentName: 'Diya Patel',
      studentCode: 'STU-DEMO-02',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      feePlanId: 'demo-plan-2',
      billingMonth: thisMonth,
      billingPeriod: `${formatBillingPeriodLabel(thisMonth)} (Monthly Cycle)`,
      feeType: 'MONTHLY',
      totalAmount: 4500,
      amountPaid: 4500,
      remainingBalance: 0,
      dueDate: thisDue5,
      status: 'PAID',
      notes: 'Paid in full',
      payments: [
        {
          id: 'demo-pay-3',
          feeRecordId: 'demo-fee-3',
          studentId: 'demo-stu-2',
          amount: 4500,
          paymentDate: yesterday,
          paymentMethod: 'BANK_TRANSFER',
          referenceNote: 'NEFT #40291',
        },
      ],
    },
    {
      id: 'demo-fee-4',
      studentId: 'demo-stu-3',
      studentName: 'Kabir Verma',
      studentCode: 'STU-DEMO-03',
      batchId: 'demo-batch-2',
      batchName: 'Apex JEE / Physics Batch',
      feePlanId: 'demo-plan-3',
      billingMonth: thisMonth,
      billingPeriod: `${formatBillingPeriodLabel(thisMonth)} (Monthly Cycle)`,
      feeType: 'MONTHLY',
      totalAmount: 6500,
      amountPaid: 0,
      remainingBalance: 6500,
      dueDate: overduePastDate,
      status: 'OVERDUE',
      notes: 'Reminder sent to parent',
      payments: [],
    },
    {
      id: 'demo-fee-5',
      studentId: 'demo-stu-4',
      studentName: 'Meera Nair',
      studentCode: 'STU-DEMO-04',
      batchId: 'demo-batch-3',
      batchName: 'Lakshya NEET Biology',
      feePlanId: null,
      billingMonth: thisMonth,
      billingPeriod: 'Study Material & Test Series Kit',
      feeType: 'CUSTOM',
      totalAmount: 2200,
      amountPaid: 0,
      remainingBalance: 2200,
      dueDate: thisDue7 > today ? thisDue7 : tomorrow,
      status: 'PENDING',
      notes: 'One-time module bundle fee',
      payments: [],
    },
  ];

  // Recompute exact fee statuses against today
  for (const fee of fees) {
    fee.status = computeFeeStatus(fee.totalAmount, fee.amountPaid, fee.dueDate, today);
  }

  const classes: ClassRecord[] = [
    {
      id: 'demo-cls-1',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      teacherId: 'demo-tch-1',
      teacherName: 'Prof. Vikram Mehta',
      subject: 'Mathematics',
      classDate: yesterday,
      startTime: '16:00',
      endTime: '17:30',
      topic: 'Quadratic Equations & Discriminant',
      description: 'NCERT Exercise 4.3 + Board PYQs',
      meetLink: 'https://meet.google.com/demo-workflow-math',
      status: 'COMPLETED',
      actualStartAt: `${yesterday}T10:30:00.000Z`,
      actualEndAt: `${yesterday}T12:00:00.000Z`,
      actualDurationMinutes: 90,
      presentCount: 3,
      absentCount: 0,
    },
    {
      id: 'demo-cls-2',
      batchId: 'demo-batch-2',
      batchName: 'Apex JEE / Physics Batch',
      teacherId: 'demo-tch-1',
      teacherName: 'Prof. Vikram Mehta',
      subject: 'Physics',
      classDate: today,
      startTime: '18:15',
      endTime: '19:45',
      topic: 'Rotational Dynamics & Torque',
      description: 'Moment of inertia problem-solving session',
      meetLink: 'https://meet.google.com/demo-workflow-phys',
      status: 'SCHEDULED',
      actualStartAt: null,
      actualEndAt: null,
      actualDurationMinutes: null,
    },
    {
      id: 'demo-cls-3',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      teacherId: 'demo-tch-2',
      teacherName: 'Dr. Ananya Iyer',
      subject: 'Science',
      classDate: tomorrow,
      startTime: '16:00',
      endTime: '17:30',
      topic: 'Carbon & Its Compounds',
      description: 'Functional groups and nomenclature',
      meetLink: 'https://meet.google.com/demo-workflow-sci',
      status: 'SCHEDULED',
      actualStartAt: null,
      actualEndAt: null,
      actualDurationMinutes: null,
    },
    {
      id: 'demo-cls-4',
      batchId: 'demo-batch-3',
      batchName: 'Lakshya NEET Biology',
      teacherId: 'demo-tch-2',
      teacherName: 'Dr. Ananya Iyer',
      subject: 'Biology',
      classDate: shiftDateDays(today, -3),
      startTime: '08:00',
      endTime: '09:30',
      topic: 'Molecular Basis of Inheritance',
      description: 'DNA replication & transcription walkthrough',
      meetLink: 'https://meet.google.com/demo-workflow-bio',
      status: 'COMPLETED',
      actualStartAt: `${shiftDateDays(today, -3)}T02:30:00.000Z`,
      actualEndAt: `${shiftDateDays(today, -3)}T04:00:00.000Z`,
      actualDurationMinutes: 90,
      presentCount: 2,
      absentCount: 0,
    },
  ];

  const attendance: AttendanceRow[] = [
    {
      id: 'demo-att-1',
      classId: 'demo-cls-1',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      studentId: 'demo-stu-1',
      studentName: 'Aarav Sharma',
      studentCode: 'STU-DEMO-01',
      subject: 'Mathematics',
      teacherId: 'demo-tch-1',
      teacherName: 'Prof. Vikram Mehta',
      classDate: yesterday,
      startTime: '16:00',
      endTime: '17:30',
      classStatus: 'COMPLETED',
      status: 'PRESENT',
      markedAt: `${yesterday}T12:00:00.000Z`,
    },
    {
      id: 'demo-att-2',
      classId: 'demo-cls-1',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      studentId: 'demo-stu-2',
      studentName: 'Diya Patel',
      studentCode: 'STU-DEMO-02',
      subject: 'Mathematics',
      teacherId: 'demo-tch-1',
      teacherName: 'Prof. Vikram Mehta',
      classDate: yesterday,
      startTime: '16:00',
      endTime: '17:30',
      classStatus: 'COMPLETED',
      status: 'PRESENT',
      markedAt: `${yesterday}T12:00:00.000Z`,
    },
    {
      id: 'demo-att-3',
      classId: 'demo-cls-1',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      studentId: 'demo-stu-4',
      studentName: 'Meera Nair',
      studentCode: 'STU-DEMO-04',
      subject: 'Mathematics',
      teacherId: 'demo-tch-1',
      teacherName: 'Prof. Vikram Mehta',
      classDate: yesterday,
      startTime: '16:00',
      endTime: '17:30',
      classStatus: 'COMPLETED',
      status: 'ABSENT',
      markedAt: `${yesterday}T12:00:00.000Z`,
    },
    {
      id: 'demo-att-4',
      classId: 'demo-cls-4',
      batchId: 'demo-batch-3',
      batchName: 'Lakshya NEET Biology',
      studentId: 'demo-stu-3',
      studentName: 'Kabir Verma',
      studentCode: 'STU-DEMO-03',
      subject: 'Biology',
      teacherId: 'demo-tch-2',
      teacherName: 'Dr. Ananya Iyer',
      classDate: shiftDateDays(today, -3),
      startTime: '08:00',
      endTime: '09:30',
      classStatus: 'COMPLETED',
      status: 'PRESENT',
      markedAt: `${shiftDateDays(today, -3)}T04:00:00.000Z`,
    },
    {
      id: 'demo-att-5',
      classId: 'demo-cls-4',
      batchId: 'demo-batch-3',
      batchName: 'Lakshya NEET Biology',
      studentId: 'demo-stu-4',
      studentName: 'Meera Nair',
      studentCode: 'STU-DEMO-04',
      subject: 'Biology',
      teacherId: 'demo-tch-2',
      teacherName: 'Dr. Ananya Iyer',
      classDate: shiftDateDays(today, -3),
      startTime: '08:00',
      endTime: '09:30',
      classStatus: 'COMPLETED',
      status: 'PRESENT',
      markedAt: `${shiftDateDays(today, -3)}T04:00:00.000Z`,
    },
  ];

  const tests: Array<TestRecord & { results: TestResultRow[] }> = [
    {
      id: 'demo-test-1',
      batchId: 'demo-batch-1',
      batchName: 'Alpha Class 10 Boards',
      teacherId: 'demo-tch-1',
      teacherName: 'Prof. Vikram Mehta',
      subject: 'Mathematics',
      title: 'Mid-Term Unit Test: Algebra & Trigonometry',
      testDate: shiftDateDays(today, -5),
      startTime: '16:00',
      maxMarks: 100,
      syllabus: 'Linear Equations, Quadratic Equations, Trig Ratios',
      instructions: 'Show step-by-step derivations clearly.',
      status: 'COMPLETED',
      isNoticePublished: true,
      resultsPublished: true,
      results: [
        {
          id: 'demo-res-1',
          testId: 'demo-test-1',
          studentId: 'demo-stu-1',
          studentName: 'Aarav Sharma',
          studentCode: 'STU-DEMO-01',
          schoolName: 'Delhi Public School',
          classGrade: 'Class 10',
          marksObtained: 92,
          maxMarks: 100,
          percentage: 92,
          remarks: 'Excellent problem-solving speed and accuracy.',
          status: 'PUBLISHED',
        },
        {
          id: 'demo-res-2',
          testId: 'demo-test-1',
          studentId: 'demo-stu-2',
          studentName: 'Diya Patel',
          studentCode: 'STU-DEMO-02',
          schoolName: 'Ryan International',
          classGrade: 'Class 10',
          marksObtained: 86,
          maxMarks: 100,
          percentage: 86,
          remarks: 'Strong concepts, watch sign errors in Q7.',
          status: 'PUBLISHED',
        },
        {
          id: 'demo-res-3',
          testId: 'demo-test-1',
          studentId: 'demo-stu-4',
          studentName: 'Meera Nair',
          studentCode: 'STU-DEMO-04',
          schoolName: 'Kendriya Vidyalaya',
          classGrade: 'Class 10',
          marksObtained: 78,
          maxMarks: 100,
          percentage: 78,
          remarks: 'Consistent improvement across word problems.',
          status: 'PUBLISHED',
        },
      ],
    },
    {
      id: 'demo-test-2',
      batchId: 'demo-batch-2',
      batchName: 'Apex JEE / Physics Batch',
      teacherId: 'demo-tch-1',
      teacherName: 'Prof. Vikram Mehta',
      subject: 'Physics',
      title: 'Weekly Rotational Mechanics Mock',
      testDate: threeDaysAhead,
      startTime: '18:15',
      maxMarks: 100,
      syllabus: 'Center of Mass, Torque, Angular Momentum',
      instructions: 'Objective + Numerical section (60 mins).',
      status: 'UPCOMING',
      isNoticePublished: true,
      resultsPublished: false,
      results: [],
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'demo-notif-1',
      recipientRole: 'OWNER',
      type: 'FEE_CYCLE',
      title: 'Monthly Cycles Renewed',
      message: `3 recurring monthly cycle invoices generated for ${formatBillingPeriodLabel(thisMonth)}.`,
      linkPath: '/owner',
      isRead: false,
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
    },
    {
      id: 'demo-notif-2',
      recipientRole: 'STUDENT',
      type: 'TEST_RESULT',
      title: 'Mathematics Test Results Published',
      message: 'Scores for Mid-Term Unit Test: Algebra & Trigonometry are now live.',
      linkPath: '/student',
      isRead: false,
      createdAt: new Date(Date.now() - 7200_000).toISOString(),
    },
    {
      id: 'demo-notif-3',
      recipientRole: 'TEACHER',
      type: 'SCHEDULE',
      title: 'Today: Rotational Dynamics & Torque',
      message: 'Apex JEE / Physics Batch scheduled at 6:15 PM IST.',
      linkPath: '/teacher',
      isRead: false,
      createdAt: new Date(Date.now() - 1800_000).toISOString(),
    },
  ];

  const auditLogs: AuditLogItem[] = [
    {
      id: 'demo-log-1',
      actorRole: 'OWNER',
      actorName: 'Raghavendra Rao',
      action: 'RENEW_MONTHLY_CYCLES',
      entityType: 'monthly_fee_plans',
      entityId: null,
      beforeData: null,
      afterData: { generatedInvoices: 3 },
      reason: `Monthly renewal for ${thisMonth}`,
      createdAt: new Date(Date.now() - 5400_000).toISOString(),
    },
    {
      id: 'demo-log-2',
      actorRole: 'TEACHER',
      actorName: 'Prof. Vikram Mehta',
      action: 'PUBLISH_TEST_RESULTS',
      entityType: 'tests',
      entityId: 'demo-test-1',
      beforeData: null,
      afterData: { published: 3 },
      reason: 'Published Mathematics Mid-Term results',
      createdAt: new Date(Date.now() - 10800_000).toISOString(),
    },
  ];

  return {
    batches,
    students,
    teachers,
    feePlans,
    fees,
    classes,
    attendance,
    tests,
    notifications,
    auditLogs,
    nextCounter: 100,
  };
}

let state: DemoState = createInitialDemoState();

export function resetDemoState(): void {
  state = createInitialDemoState();
}

function nextId(prefix: string): string {
  state.nextCounter += 1;
  return `${prefix}-${state.nextCounter}`;
}

function syncBatchCounts(): void {
  for (const batch of state.batches) {
    batch.studentCount = state.students.filter((s) =>
      s.activeBatchIds.includes(batch.id),
    ).length;
    batch.teacherCount = state.teachers.filter((t) =>
      t.assignedBatches.some((a) => a.batchId === batch.id),
    ).length;
  }
}

function parseJsonBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (typeof body !== 'string' || !body.trim()) return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function jsonOk<T>(data: T, status = 200) {
  return { ok: true, status, data, error: null };
}

function jsonErr(error: string, status = 400) {
  return { ok: false, status, data: null, error };
}

function buildStudentReport(studentId: string, includeFees: boolean): OverallStudentReport | null {
  const student = state.students.find((s) => s.id === studentId);
  if (!student) return null;

  const stuAttendance = state.attendance.filter(
    (a) => a.studentId === student.id && a.classStatus !== 'CANCELLED',
  );
  const presentClasses = stuAttendance.filter((a) => a.status === 'PRESENT').length;
  const absentClasses = stuAttendance.filter((a) => a.status === 'ABSENT').length;
  const totalEligibleClasses = presentClasses + absentClasses;

  const stuTests: OverallStudentReport['testDetails'] = [];
  for (const test of state.tests) {
    const res = test.results.find((r) => r.studentId === student.id);
    if (res) {
      stuTests.push({
        id: res.id,
        testId: test.id,
        title: test.title,
        subject: test.subject,
        batchName: test.batchName,
        teacherName: test.teacherName,
        testDate: test.testDate,
        marksObtained: res.marksObtained,
        maxMarks: res.maxMarks,
        percentage: res.percentage,
        status: res.status,
        remarks: res.remarks,
      });
    }
  }

  const totalMarksObtained = stuTests.reduce((sum, t) => sum + t.marksObtained, 0);
  const totalMaxMarks = stuTests.reduce((sum, t) => sum + t.maxMarks, 0);
  const percentages = stuTests.map((t) => t.percentage);

  const subjectSet = new Set<string>([
    ...stuAttendance.map((a) => a.subject),
    ...stuTests.map((t) => t.subject),
  ]);

  const subjectSummaries = Array.from(subjectSet).map((subject) => {
    const subAtt = stuAttendance.filter((a) => a.subject === subject);
    const p = subAtt.filter((a) => a.status === 'PRESENT').length;
    const ab = subAtt.filter((a) => a.status === 'ABSENT').length;
    const elig = p + ab;
    const subT = stuTests.filter((t) => t.subject === subject);
    const subGot = subT.reduce((s, t) => s + t.marksObtained, 0);
    const subMax = subT.reduce((s, t) => s + t.maxMarks, 0);
    return {
      subject,
      eligibleClasses: elig,
      presentClasses: p,
      absentClasses: ab,
      attendancePercentage: elig > 0 ? Math.round((p / elig) * 100) : 0,
      testsCount: subT.length,
      totalMarksObtained: subGot,
      totalMaxMarks: subMax,
      averagePercentage: subMax > 0 ? Math.round((subGot / subMax) * 100) : null,
      highestPercentage:
        subT.length > 0 ? Math.max(...subT.map((t) => t.percentage)) : null,
    };
  });

  const stuFees = state.fees.filter((f) => f.studentId === student.id);

  return {
    institute: {
      name: DEMO_INSTITUTE.name,
      phone: DEMO_INSTITUTE.phone,
      email: DEMO_INSTITUTE.email,
      address: DEMO_INSTITUTE.address,
    },
    student: {
      id: student.id,
      studentCode: student.studentCode,
      fullName: student.fullName,
      phone: student.phone,
      parentName: student.parentName,
      parentPhone: student.parentPhone,
      email: student.email,
      schoolName: student.schoolName,
      classGrade: student.classGrade,
      admissionDate: student.admissionDate,
      isActive: student.isActive,
      batches: student.activeBatches.map((b) => {
        const fullBatch = state.batches.find((x) => x.id === b.id);
        return {
          id: b.id,
          name: b.name,
          courseOrClass: fullBatch?.courseOrClass ?? 'Coaching Batch',
          timing: fullBatch?.timing ?? 'Evening',
          isActive: true,
        };
      }),
    },
    attendanceOverall: {
      totalEligibleClasses,
      presentClasses,
      absentClasses,
      percentage:
        totalEligibleClasses > 0
          ? Math.round((presentClasses / totalEligibleClasses) * 100)
          : 0,
    },
    academicOverall: {
      testsEvaluated: stuTests.length,
      publishedTestsCount: stuTests.filter((t) => t.status === 'PUBLISHED').length,
      totalMarksObtained,
      totalMaxMarks,
      overallPercentage:
        totalMaxMarks > 0 ? Math.round((totalMarksObtained / totalMaxMarks) * 100) : 0,
      highestPercentage: percentages.length > 0 ? Math.max(...percentages) : null,
      lowestPercentage: percentages.length > 0 ? Math.min(...percentages) : null,
    },
    subjectSummaries,
    testDetails: stuTests,
    feeSummary: includeFees
      ? {
          totalBilled: stuFees.reduce((s, f) => s + f.totalAmount, 0),
          totalPaid: stuFees.reduce((s, f) => s + f.amountPaid, 0),
          remainingBalance: stuFees.reduce((s, f) => s + f.remainingBalance, 0),
          overdueCount: stuFees.filter((f) => f.status === 'OVERDUE').length,
        }
      : null,
  };
}

export async function handleDemoApiRequest<T>(
  rawPath: string,
  options: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T | null; error: string | null }> {
  const method = (options.method ?? 'GET').toUpperCase();
  const [pathname, queryStr] = rawPath.split('?');
  const params = new URLSearchParams(queryStr ?? '');
  const body = parseJsonBody(options.body);
  const today = todayIstDate();
  const thisMonth = currentIstMonth();

  // Auth endpoints
  if (pathname === '/api/auth/logout') return jsonOk({ ok: true }) as never;
  if (pathname === '/api/auth/change-password') {
    return jsonOk({ message: 'Demo mode password updated locally.' }) as never;
  }

  // Notifications shared handler
  const notifMatch = pathname.match(/^\/api\/(owner|teacher|student)\/notifications(?:\/([^/]+)\/read|\/read-all)?$/);
  if (notifMatch) {
    const roleUpper = notifMatch[1].toUpperCase() as UserRole;
    if (pathname.endsWith('/read-all') && method === 'POST') {
      state.notifications.forEach((n) => {
        if (n.recipientRole === roleUpper) n.isRead = true;
      });
      return jsonOk({ ok: true }) as never;
    }
    if (notifMatch[2] && pathname.endsWith('/read') && method === 'PATCH') {
      const target = state.notifications.find((n) => n.id === notifMatch[2]);
      if (target) target.isRead = true;
      return jsonOk({ ok: true }) as never;
    }
    if (method === 'GET') {
      return jsonOk({
        notifications: state.notifications.filter((n) => n.recipientRole === roleUpper),
      }) as never;
    }
  }

  // ==========================================
  // OWNER DEMO ENDPOINTS
  // ==========================================
  if (pathname === '/api/owner/dashboard' && method === 'GET') {
    const present = state.attendance.filter((a) => a.status === 'PRESENT').length;
    const totalAtt = state.attendance.length;
    const thisMonthFees = state.fees.filter((f) => f.billingMonth === thisMonth);
    const trendMonths = [-5, -4, -3, -2, -1, 0].map((d) => shiftMonthKey(thisMonth, d));
    const monthlyTrend = trendMonths.map((ym, idx) => {
      const collectedForMonth = state.fees
        .filter((f) => f.billingMonth === ym)
        .reduce((s, f) => s + f.amountPaid, 0);
      return {
        month: formatBillingPeriodLabel(ym).split(' ')[0],
        collected: collectedForMonth > 0 ? collectedForMonth : 14500 + idx * 1800,
        attendancePct: idx === 5 && totalAtt > 0 ? Math.round((present / totalAtt) * 100) : 84 + (idx % 4) * 3,
      };
    });

    return jsonOk({
      kpis: {
        totalStudents: state.students.filter((s) => s.isActive).length,
        totalTeachers: state.teachers.filter((t) => t.isActive).length,
        activeBatches: state.batches.filter((b) => b.status === 'ACTIVE').length,
        todaysClassesCount: state.classes.filter((c) => c.classDate === today).length,
        todayAttendance: {
          present,
          total: totalAtt,
          percentage: totalAtt > 0 ? Math.round((present / totalAtt) * 100) : 100,
        },
        feesCollectedThisMonth: thisMonthFees.reduce((s, f) => s + f.amountPaid, 0),
        pendingFees: state.fees
          .filter((f) => f.status === 'PENDING' || f.status === 'PARTIALLY_PAID')
          .reduce((s, f) => s + f.remainingBalance, 0),
        overdueFees: state.fees
          .filter((f) => f.status === 'OVERDUE')
          .reduce((s, f) => s + f.remainingBalance, 0),
        upcomingTestsCount: state.tests.filter((t) => t.status === 'UPCOMING').length,
      },
      todaysClasses: state.classes.filter((c) => c.classDate === today || c.status === 'SCHEDULED').slice(0, 4),
      upcomingTests: state.tests.filter((t) => t.status === 'UPCOMING'),
      recentActivities: state.auditLogs.slice(0, 6),
      monthlyTrend,
    }) as never;
  }

  // Owner Batches
  if (pathname === '/api/owner/batches' && method === 'GET') {
    syncBatchCounts();
    return jsonOk({ batches: state.batches }) as never;
  }
  if (pathname === '/api/owner/batches' && method === 'POST') {
    const newBatch: BatchSummary = {
      id: nextId('demo-batch'),
      name: String(body.name || 'New Batch'),
      courseOrClass: String(body.courseOrClass || 'Class 10'),
      description: body.description ? String(body.description) : null,
      timing: String(body.timing || '5:00 PM – 6:30 PM'),
      status: 'ACTIVE',
      studentCount: 0,
      teacherCount: 0,
      createdAt: new Date().toISOString(),
    };
    state.batches.unshift(newBatch);
    return jsonOk({ batch: newBatch }, 201) as never;
  }
  const batchIdMatch = pathname.match(/^\/api\/owner\/batches\/([^/]+)$/);
  if (batchIdMatch) {
    const batch = state.batches.find((b) => b.id === batchIdMatch[1]);
    if (!batch) return jsonErr('Batch not found.', 404) as never;
    if (method === 'GET') {
      const enrolledStudents = state.students
        .filter((s) => s.activeBatchIds.includes(batch.id))
        .map((s) => ({
          enrollmentId: `enr-${batch.id}-${s.id}`,
          id: s.id,
          studentCode: s.studentCode,
          fullName: s.fullName,
          phone: s.phone,
          parentName: s.parentName,
          parentPhone: s.parentPhone,
          schoolName: s.schoolName,
          classGrade: s.classGrade,
        }));
      const assignedTeachers = state.teachers
        .flatMap((t) =>
          t.assignedBatches
            .filter((a) => a.batchId === batch.id)
            .map((a) => ({
              assignmentId: a.assignmentId,
              subject: a.subject,
              teacherId: t.id,
              teacherCode: t.teacherCode,
              fullName: t.fullName,
              phone: t.phone,
            })),
        );
      return jsonOk({ batch, students: enrolledStudents, teachers: assignedTeachers }) as never;
    }
    if (method === 'PATCH') {
      if (body.name !== undefined) batch.name = String(body.name);
      if (body.courseOrClass !== undefined) batch.courseOrClass = String(body.courseOrClass);
      if (body.timing !== undefined) batch.timing = String(body.timing);
      if (body.description !== undefined) batch.description = body.description ? String(body.description) : null;
      if (body.status !== undefined) batch.status = String(body.status) as BatchSummary['status'];
      return jsonOk({ batch }) as never;
    }
  }

  // Batch enroll/remove/move students & teachers
  const batchStudentsMatch = pathname.match(/^\/api\/owner\/batches\/([^/]+)\/students$/);
  if (batchStudentsMatch && method === 'POST') {
    const batch = state.batches.find((b) => b.id === batchStudentsMatch[1]);
    if (!batch) return jsonErr('Batch not found.', 404) as never;
    const ids = Array.isArray(body.studentIds)
      ? (body.studentIds as string[])
      : body.studentId
        ? [String(body.studentId)]
        : [];
    if (ids.length > 0) {
      for (const sid of ids) {
        const s = state.students.find((x) => x.id === sid);
        if (s && !s.activeBatchIds.includes(batch.id)) {
          s.activeBatchIds.push(batch.id);
          s.activeBatches.push({ id: batch.id, name: batch.name });
          s.activeBatchId = s.activeBatchIds[0];
          s.activeBatchName = s.activeBatches.map((b) => b.name).join(', ');
        }
      }
      syncBatchCounts();
      return jsonOk({ enrolled: ids.length }) as never;
    }
    const code = String(body.studentCode || `STU-DEMO-${state.students.length + 1}`).toUpperCase();
    const newStudent: StudentRecord = {
      id: nextId('demo-stu'),
      profileId: nextId('demo-stu-prof'),
      studentCode: code,
      fullName: String(body.fullName || 'New Student'),
      phone: String(body.phone || '+91 98000 00000'),
      parentName: String(body.parentName || 'Parent'),
      parentPhone: String(body.parentPhone || '+91 98000 00001'),
      email: body.email ? String(body.email) : null,
      schoolName: body.schoolName ? String(body.schoolName) : null,
      classGrade: body.classGrade ? String(body.classGrade) : null,
      admissionDate: today,
      isActive: true,
      activeBatchId: batch.id,
      activeBatchName: batch.name,
      activeBatchIds: [batch.id],
      activeBatches: [{ id: batch.id, name: batch.name }],
    };
    state.students.unshift(newStudent);
    syncBatchCounts();
    return jsonOk({ loginId: code, student: newStudent }, 201) as never;
  }

  const batchStuDelMatch = pathname.match(/^\/api\/owner\/batches\/([^/]+)\/students\/([^/]+)$/);
  if (batchStuDelMatch && method === 'DELETE') {
    const s = state.students.find((x) => x.id === batchStuDelMatch[2]);
    if (s) {
      s.activeBatchIds = s.activeBatchIds.filter((id) => id !== batchStuDelMatch[1]);
      s.activeBatches = s.activeBatches.filter((b) => b.id !== batchStuDelMatch[1]);
      s.activeBatchId = s.activeBatchIds[0] ?? null;
      s.activeBatchName = s.activeBatches.map((b) => b.name).join(', ') || null;
      syncBatchCounts();
    }
    return jsonOk({ removed: true }) as never;
  }

  const batchStuMoveMatch = pathname.match(/^\/api\/owner\/batches\/([^/]+)\/students\/([^/]+)\/move$/);
  if (batchStuMoveMatch && method === 'POST') {
    const s = state.students.find((x) => x.id === batchStuMoveMatch[2]);
    const target = state.batches.find((b) => b.id === String(body.targetBatchId));
    if (s && target) {
      s.activeBatchIds = s.activeBatchIds.filter((id) => id !== batchStuMoveMatch[1]);
      if (!s.activeBatchIds.includes(target.id)) s.activeBatchIds.push(target.id);
      s.activeBatches = s.activeBatchIds
        .map((id) => state.batches.find((b) => b.id === id))
        .filter((b): b is BatchSummary => Boolean(b))
        .map((b) => ({ id: b.id, name: b.name }));
      s.activeBatchId = s.activeBatchIds[0] ?? null;
      s.activeBatchName = s.activeBatches.map((b) => b.name).join(', ') || null;
      syncBatchCounts();
    }
    return jsonOk({ moved: true }) as never;
  }

  const batchTeachersMatch = pathname.match(/^\/api\/owner\/batches\/([^/]+)\/teachers$/);
  if (batchTeachersMatch && method === 'POST') {
    const batch = state.batches.find((b) => b.id === batchTeachersMatch[1]);
    if (!batch) return jsonErr('Batch not found.', 404) as never;
    const subj = String(body.subject || 'Subject');
    let t = body.teacherId ? state.teachers.find((x) => x.id === String(body.teacherId)) : undefined;
    let loginId = t?.teacherCode ?? '';
    if (!t) {
      loginId = `TCH-DEMO-${String(state.teachers.length + 1).padStart(2, '0')}`;
      t = {
        id: nextId('demo-tch'),
        profileId: nextId('demo-tch-prof'),
        teacherCode: loginId,
        fullName: String(body.fullName || 'New Faculty'),
        phone: String(body.phone || '+91 98111 00000'),
        email: null,
        subjects: [subj],
        isActive: true,
        assignedBatches: [],
      };
      state.teachers.unshift(t);
    }
    t.assignedBatches.push({
      assignmentId: nextId('demo-ta'),
      batchId: batch.id,
      batchName: batch.name,
      subject: subj,
    });
    syncBatchCounts();
    return jsonOk({ loginId, assigned: true }, 201) as never;
  }

  const batchTchDelMatch = pathname.match(/^\/api\/owner\/batches\/([^/]+)\/teachers\/([^/]+)$/);
  if (batchTchDelMatch && method === 'DELETE') {
    for (const t of state.teachers) {
      t.assignedBatches = t.assignedBatches.filter((a) => a.assignmentId !== batchTchDelMatch[2]);
    }
    syncBatchCounts();
    return jsonOk({ removed: true }) as never;
  }

  // Owner Students
  if (pathname === '/api/owner/students' && method === 'GET') {
    return jsonOk({ students: state.students }) as never;
  }
  if (pathname === '/api/owner/students' && method === 'POST') {
    const batchIds = Array.isArray(body.batchIds) ? (body.batchIds as string[]) : [];
    const selectedBatches = state.batches
      .filter((b) => batchIds.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name }));
    const code = String(
      body.studentCode || `STU-DEMO-${String(state.students.length + 1).padStart(2, '0')}`,
    ).toUpperCase();
    const stu: StudentRecord = {
      id: nextId('demo-stu'),
      profileId: nextId('demo-stu-prof'),
      studentCode: code,
      fullName: String(body.fullName || 'New Demo Student'),
      phone: String(body.phone || '+91 99100 00000'),
      parentName: String(body.parentName || 'Parent'),
      parentPhone: String(body.parentPhone || '+91 98100 00000'),
      email: body.email ? String(body.email) : null,
      schoolName: body.schoolName ? String(body.schoolName) : null,
      classGrade: body.classGrade ? String(body.classGrade) : null,
      admissionDate: String(body.admissionDate || today),
      isActive: true,
      activeBatchId: selectedBatches[0]?.id ?? null,
      activeBatchName: selectedBatches.map((b) => b.name).join(', ') || null,
      activeBatchIds: selectedBatches.map((b) => b.id),
      activeBatches: selectedBatches,
    };
    state.students.unshift(stu);
    syncBatchCounts();
    return jsonOk({ loginId: code, student: stu }, 201) as never;
  }
  const stuMatch = pathname.match(/^\/api\/owner\/students\/([^/]+)$/);
  if (stuMatch) {
    const idx = state.students.findIndex((s) => s.id === stuMatch[1]);
    if (idx === -1) return jsonErr('Student not found.', 404) as never;
    const stu = state.students[idx];
    if (method === 'PATCH') {
      if (body.fullName !== undefined) stu.fullName = String(body.fullName);
      if (body.phone !== undefined) stu.phone = String(body.phone);
      if (body.parentName !== undefined) stu.parentName = String(body.parentName);
      if (body.parentPhone !== undefined) stu.parentPhone = String(body.parentPhone);
      if (body.email !== undefined) stu.email = body.email ? String(body.email) : null;
      if (body.schoolName !== undefined) stu.schoolName = body.schoolName ? String(body.schoolName) : null;
      if (body.classGrade !== undefined) stu.classGrade = body.classGrade ? String(body.classGrade) : null;
      if (body.admissionDate !== undefined) stu.admissionDate = String(body.admissionDate);
      if (body.isActive !== undefined) stu.isActive = Boolean(body.isActive);
      if (Array.isArray(body.batchIds)) {
        const ids = body.batchIds as string[];
        stu.activeBatchIds = ids;
        stu.activeBatches = state.batches
          .filter((b) => ids.includes(b.id))
          .map((b) => ({ id: b.id, name: b.name }));
        stu.activeBatchId = stu.activeBatchIds[0] ?? null;
        stu.activeBatchName = stu.activeBatches.map((b) => b.name).join(', ') || null;
      }
      syncBatchCounts();
      return jsonOk({ student: stu }) as never;
    }
    if (method === 'DELETE') {
      state.students.splice(idx, 1);
      state.fees = state.fees.filter((f) => f.studentId !== stu.id);
      state.feePlans = state.feePlans.filter((p) => p.studentId !== stu.id);
      state.attendance = state.attendance.filter((a) => a.studentId !== stu.id);
      syncBatchCounts();
      return jsonOk({ message: `${stu.fullName} deleted from demo records.` }) as never;
    }
  }

  const ownerReportMatch = pathname.match(/^\/api\/owner\/students\/([^/]+)\/overall-report$/);
  if (ownerReportMatch && method === 'GET') {
    const report = buildStudentReport(ownerReportMatch[1], true);
    if (!report) return jsonErr('Student not found.', 404) as never;
    return jsonOk(report) as never;
  }

  // Owner Teachers
  if (pathname === '/api/owner/teachers' && method === 'GET') {
    return jsonOk({ teachers: state.teachers }) as never;
  }
  if (pathname === '/api/owner/teachers' && method === 'POST') {
    const code = String(
      body.teacherCode || `TCH-DEMO-${String(state.teachers.length + 1).padStart(2, '0')}`,
    ).toUpperCase();
    const tch: TeacherRecord = {
      id: nextId('demo-tch'),
      profileId: nextId('demo-tch-prof'),
      teacherCode: code,
      fullName: String(body.fullName || 'New Teacher'),
      phone: String(body.phone || '+91 98111 00000'),
      email: body.email ? String(body.email) : null,
      subjects: Array.isArray(body.subjects) ? (body.subjects as string[]) : ['General'],
      isActive: true,
      assignedBatches: [],
    };
    state.teachers.unshift(tch);
    return jsonOk({ loginId: code, teacher: tch }, 201) as never;
  }
  const tchMatch = pathname.match(/^\/api\/owner\/teachers\/([^/]+)$/);
  if (tchMatch) {
    const idx = state.teachers.findIndex((t) => t.id === tchMatch[1]);
    if (idx === -1) return jsonErr('Teacher not found.', 404) as never;
    const tch = state.teachers[idx];
    if (method === 'PATCH') {
      if (body.fullName !== undefined) tch.fullName = String(body.fullName);
      if (body.phone !== undefined) tch.phone = String(body.phone);
      if (body.email !== undefined) tch.email = body.email ? String(body.email) : null;
      if (Array.isArray(body.subjects)) tch.subjects = body.subjects as string[];
      if (body.isActive !== undefined) tch.isActive = Boolean(body.isActive);
      return jsonOk({ teacher: tch }) as never;
    }
    if (method === 'DELETE') {
      state.teachers.splice(idx, 1);
      syncBatchCounts();
      return jsonOk({ message: `${tch.fullName} deleted from demo directory.` }) as never;
    }
  }

  // Owner Monthly Cycles & Fees
  if (pathname === '/api/owner/fees' && method === 'GET') {
    for (const fee of state.fees) {
      fee.status = computeFeeStatus(fee.totalAmount, fee.amountPaid, fee.dueDate, today);
    }
    return jsonOk({
      fees: state.fees,
      feePlans: state.feePlans,
      schemaSupportsPlans: true,
    }) as never;
  }

  if (pathname === '/api/owner/fee-plans' && method === 'POST') {
    const stu = state.students.find((s) => s.id === String(body.studentId));
    if (!stu) return jsonErr('Select a valid student.', 400) as never;
    const batch = body.batchId ? state.batches.find((b) => b.id === String(body.batchId)) : undefined;
    const startMonth = String(body.startMonth || thisMonth);
    const billingDay = Math.min(28, Math.max(1, Number(body.billingDay || 5)));
    const monthlyAmount = Number(body.monthlyAmount || 0);
    if (monthlyAmount <= 0) return jsonErr('Monthly amount must be positive.', 400) as never;

    const plan: MonthlyFeePlanView = {
      id: nextId('demo-plan'),
      studentId: stu.id,
      studentName: stu.fullName,
      studentCode: stu.studentCode,
      batchId: batch?.id ?? null,
      batchName: batch?.name ?? null,
      monthlyAmount,
      billingDay,
      startMonth,
      lastGeneratedMonth: startMonth <= thisMonth ? thisMonth : null,
      isActive: true,
      notes: body.notes ? String(body.notes) : null,
      createdAt: new Date().toISOString(),
    };
    state.feePlans.unshift(plan);

    let generated = 0;
    if (startMonth <= thisMonth) {
      const dueDate = computeDueDateForMonth(thisMonth, billingDay);
      state.fees.unshift({
        id: nextId('demo-fee'),
        studentId: stu.id,
        studentName: stu.fullName,
        studentCode: stu.studentCode,
        batchId: batch?.id ?? null,
        batchName: batch?.name ?? null,
        feePlanId: plan.id,
        billingMonth: thisMonth,
        billingPeriod: `${formatBillingPeriodLabel(thisMonth)} (Monthly Cycle)`,
        feeType: 'MONTHLY',
        totalAmount: monthlyAmount,
        amountPaid: 0,
        remainingBalance: monthlyAmount,
        dueDate,
        status: computeFeeStatus(monthlyAmount, 0, dueDate, today),
        notes: plan.notes,
        payments: [],
      });
      generated = 1;
    }

    return jsonOk(
      {
        plan,
        renewal: {
          checkedPlans: 1,
          generatedInvoices: generated,
          currentMonth: thisMonth,
          schemaAvailable: true,
        },
      },
      201,
    ) as never;
  }

  const planMatch = pathname.match(/^\/api\/owner\/fee-plans\/([^/]+)$/);
  if (planMatch) {
    const idx = state.feePlans.findIndex((p) => p.id === planMatch[1]);
    if (idx === -1) return jsonErr('Monthly cycle not found.', 404) as never;
    const plan = state.feePlans[idx];
    if (method === 'PATCH') {
      if (body.monthlyAmount !== undefined) plan.monthlyAmount = Number(body.monthlyAmount);
      if (body.billingDay !== undefined) plan.billingDay = Number(body.billingDay);
      if (body.batchId !== undefined) {
        const b = state.batches.find((x) => x.id === String(body.batchId));
        plan.batchId = b?.id ?? null;
        plan.batchName = b?.name ?? null;
      }
      if (body.isActive !== undefined) plan.isActive = Boolean(body.isActive);
      if (body.notes !== undefined) plan.notes = body.notes ? String(body.notes) : null;
      return jsonOk({ plan }) as never;
    }
    if (method === 'DELETE') {
      state.feePlans.splice(idx, 1);
      return jsonOk({ deleted: true }) as never;
    }
  }

  if (pathname === '/api/owner/fees/renew-monthly-cycle' && method === 'POST') {
    let generated = 0;
    for (const plan of state.feePlans.filter((p) => p.isActive && p.startMonth <= thisMonth)) {
      const exists = state.fees.some(
        (f) => f.feePlanId === plan.id && f.billingMonth === thisMonth,
      );
      if (!exists) {
        const dueDate = computeDueDateForMonth(thisMonth, plan.billingDay);
        state.fees.unshift({
          id: nextId('demo-fee'),
          studentId: plan.studentId,
          studentName: plan.studentName,
          studentCode: plan.studentCode,
          batchId: plan.batchId,
          batchName: plan.batchName,
          feePlanId: plan.id,
          billingMonth: thisMonth,
          billingPeriod: `${formatBillingPeriodLabel(thisMonth)} (Monthly Cycle)`,
          feeType: 'MONTHLY',
          totalAmount: plan.monthlyAmount,
          amountPaid: 0,
          remainingBalance: plan.monthlyAmount,
          dueDate,
          status: computeFeeStatus(plan.monthlyAmount, 0, dueDate, today),
          notes: plan.notes,
          payments: [],
        });
        plan.lastGeneratedMonth = thisMonth;
        generated += 1;
      }
    }
    return jsonOk({
      checkedPlans: state.feePlans.filter((p) => p.isActive).length,
      generatedInvoices: generated,
      currentMonth: thisMonth,
      schemaAvailable: true,
    }) as never;
  }

  if (pathname === '/api/owner/fees/run-reminders' && method === 'POST') {
    let markedOverdue = 0;
    let remindersSent = 0;
    for (const fee of state.fees) {
      const nextStatus = computeFeeStatus(fee.totalAmount, fee.amountPaid, fee.dueDate, today);
      if (nextStatus === 'OVERDUE' && fee.status !== 'OVERDUE') markedOverdue += 1;
      fee.status = nextStatus;
      if (fee.remainingBalance > 0 && fee.dueDate <= shiftDateDays(today, 3)) {
        remindersSent += 1;
      }
    }
    return jsonOk({ markedOverdue, remindersSent }) as never;
  }

  if (pathname === '/api/owner/fees' && method === 'POST') {
    const stu = state.students.find((s) => s.id === String(body.studentId));
    if (!stu) return jsonErr('Student not found.', 404) as never;
    const batch = body.batchId ? state.batches.find((b) => b.id === String(body.batchId)) : undefined;
    const totalAmount = Number(body.totalAmount || 0);
    const dueDate = String(body.dueDate || today);
    const billingMonth = dueDate.slice(0, 7);
    const newFee: FeeRecordView = {
      id: nextId('demo-fee'),
      studentId: stu.id,
      studentName: stu.fullName,
      studentCode: stu.studentCode,
      batchId: batch?.id ?? null,
      batchName: batch?.name ?? null,
      feePlanId: null,
      billingMonth,
      billingPeriod: String(body.billingPeriod || 'One-Time Fee'),
      feeType: (body.feeType as FeeRecordView['feeType']) || 'CUSTOM',
      totalAmount,
      amountPaid: 0,
      remainingBalance: totalAmount,
      dueDate,
      status: computeFeeStatus(totalAmount, 0, dueDate, today),
      notes: body.notes ? String(body.notes) : null,
      payments: [],
    };
    state.fees.unshift(newFee);
    return jsonOk({ fee: newFee }, 201) as never;
  }

  const feeMarkPaidMatch = pathname.match(/^\/api\/owner\/fees\/([^/]+)\/mark-paid$/);
  if (feeMarkPaidMatch && method === 'POST') {
    const fee = state.fees.find((f) => f.id === feeMarkPaidMatch[1]);
    if (!fee) return jsonErr('Fee record not found.', 404) as never;
    const rem = Math.max(0, fee.totalAmount - fee.amountPaid);
    if (rem > 0) {
      fee.payments.unshift({
        id: nextId('demo-pay'),
        feeRecordId: fee.id,
        studentId: fee.studentId,
        amount: rem,
        paymentDate: today,
        paymentMethod: 'CASH',
        referenceNote: 'Marked paid in full',
      });
      fee.amountPaid = fee.totalAmount;
      fee.remainingBalance = 0;
      fee.status = 'PAID';
    }
    return jsonOk({ message: `${fee.studentName} marked fully paid.` }) as never;
  }

  const feePayMatch = pathname.match(/^\/api\/owner\/fees\/([^/]+)\/payments$/);
  if (feePayMatch && method === 'POST') {
    const fee = state.fees.find((f) => f.id === feePayMatch[1]);
    if (!fee) return jsonErr('Fee record not found.', 404) as never;
    const amt = Number(body.amount || 0);
    if (amt <= 0 || amt > fee.remainingBalance) {
      return jsonErr('Payment amount must be positive and within balance.', 400) as never;
    }
    fee.payments.unshift({
      id: nextId('demo-pay'),
      feeRecordId: fee.id,
      studentId: fee.studentId,
      amount: amt,
      paymentDate: today,
      paymentMethod: (body.paymentMethod as PaymentMethod) || 'UPI',
      referenceNote: body.referenceNote ? String(body.referenceNote) : null,
    });
    fee.amountPaid += amt;
    fee.remainingBalance = Math.max(0, fee.totalAmount - fee.amountPaid);
    fee.status = computeFeeStatus(fee.totalAmount, fee.amountPaid, fee.dueDate, today);
    return jsonOk({ fee }, 201) as never;
  }

  const feeMatch = pathname.match(/^\/api\/owner\/fees\/([^/]+)$/);
  if (feeMatch) {
    const idx = state.fees.findIndex((f) => f.id === feeMatch[1]);
    if (idx === -1) return jsonErr('Fee bill not found.', 404) as never;
    const fee = state.fees[idx];
    if (method === 'PATCH') {
      if (body.batchId !== undefined) {
        const b = state.batches.find((x) => x.id === String(body.batchId));
        fee.batchId = b?.id ?? null;
        fee.batchName = b?.name ?? null;
      }
      if (body.billingMonth !== undefined) fee.billingMonth = String(body.billingMonth);
      if (body.billingPeriod !== undefined) fee.billingPeriod = String(body.billingPeriod);
      if (body.feeType !== undefined) fee.feeType = String(body.feeType) as FeeRecordView['feeType'];
      if (body.totalAmount !== undefined) fee.totalAmount = Number(body.totalAmount);
      if (body.dueDate !== undefined) fee.dueDate = String(body.dueDate);
      if (body.notes !== undefined) fee.notes = body.notes ? String(body.notes) : null;
      fee.remainingBalance = Math.max(0, fee.totalAmount - fee.amountPaid);
      fee.status = computeFeeStatus(fee.totalAmount, fee.amountPaid, fee.dueDate, today);
      return jsonOk({ fee }) as never;
    }
    if (method === 'DELETE') {
      state.fees.splice(idx, 1);
      return jsonOk({ deleted: true }) as never;
    }
  }

  const payMatch = pathname.match(/^\/api\/owner\/payments\/([^/]+)$/);
  if (payMatch) {
    for (const fee of state.fees) {
      const pIdx = fee.payments.findIndex((p) => p.id === payMatch[1]);
      if (pIdx !== -1) {
        const pay = fee.payments[pIdx];
        if (method === 'PATCH') {
          if (body.amount !== undefined) pay.amount = Number(body.amount);
          if (body.paymentMethod !== undefined) pay.paymentMethod = String(body.paymentMethod) as PaymentMethod;
          if (body.referenceNote !== undefined) pay.referenceNote = body.referenceNote ? String(body.referenceNote) : null;
        } else if (method === 'DELETE') {
          fee.payments.splice(pIdx, 1);
        }
        fee.amountPaid = fee.payments.reduce((s, p) => s + p.amount, 0);
        fee.remainingBalance = Math.max(0, fee.totalAmount - fee.amountPaid);
        fee.status = computeFeeStatus(fee.totalAmount, fee.amountPaid, fee.dueDate, today);
        return jsonOk({ ok: true }) as never;
      }
    }
    return jsonErr('Payment not found.', 404) as never;
  }

  // Owner Attendance
  if (pathname === '/api/owner/attendance' && method === 'GET') {
    let rows = [...state.attendance];
    const fBatch = params.get('batchId');
    const fStu = params.get('studentId');
    const fTch = params.get('teacherId');
    const fSub = params.get('subject');
    const fDate = params.get('date');
    const fMonth = params.get('month');
    const fStart = params.get('startDate');
    const fEnd = params.get('endDate');

    if (fBatch) rows = rows.filter((r) => r.batchId === fBatch);
    if (fStu) rows = rows.filter((r) => r.studentId === fStu);
    if (fTch) rows = rows.filter((r) => r.teacherId === fTch);
    if (fSub) rows = rows.filter((r) => r.subject.toLowerCase().includes(fSub.toLowerCase()));
    if (fDate) rows = rows.filter((r) => r.classDate === fDate);
    if (fMonth) rows = rows.filter((r) => r.classDate.startsWith(fMonth));
    if (fStart) rows = rows.filter((r) => r.classDate >= fStart);
    if (fEnd) rows = rows.filter((r) => r.classDate <= fEnd);

    const eligible = rows.filter((r) => r.classStatus !== 'CANCELLED');
    const presentClasses = eligible.filter((r) => r.status === 'PRESENT').length;
    const absentClasses = eligible.filter((r) => r.status === 'ABSENT').length;
    const totalEligibleClasses = presentClasses + absentClasses;

    return jsonOk({
      records: rows,
      summary: {
        totalEligibleClasses,
        presentClasses,
        absentClasses,
        percentage:
          totalEligibleClasses > 0
            ? Math.round((presentClasses / totalEligibleClasses) * 100)
            : 0,
      },
    }) as never;
  }

  const ownerAttPatch = pathname.match(/^\/api\/owner\/attendance\/([^/]+)$/);
  if (ownerAttPatch && method === 'PATCH') {
    const row = state.attendance.find((r) => r.id === ownerAttPatch[1]);
    if (!row) return jsonErr('Attendance record not found.', 404) as never;
    if (body.status === 'PRESENT' || body.status === 'ABSENT') row.status = body.status;
    return jsonOk({ record: row }) as never;
  }

  // Owner Schedule & Classes
  if (pathname === '/api/owner/classes' && method === 'GET') {
    return jsonOk({ classes: state.classes }) as never;
  }
  if (pathname === '/api/owner/classes' && method === 'POST') {
    const b = state.batches.find((x) => x.id === String(body.batchId));
    const t = state.teachers.find((x) => x.id === String(body.teacherId));
    const cls: ClassRecord = {
      id: nextId('demo-cls'),
      batchId: b?.id ?? 'demo-batch-1',
      batchName: b?.name ?? 'Batch',
      teacherId: t?.id ?? 'demo-tch-1',
      teacherName: t?.fullName ?? 'Teacher',
      subject: String(body.subject || 'Mathematics'),
      classDate: String(body.classDate || today),
      startTime: String(body.startTime || '16:00'),
      endTime: String(body.endTime || '17:30'),
      topic: String(body.topic || 'Scheduled Lecture'),
      description: body.description ? String(body.description) : null,
      meetLink: body.meetLink ? String(body.meetLink) : null,
      status: 'SCHEDULED',
      actualStartAt: null,
      actualEndAt: null,
      actualDurationMinutes: null,
    };
    state.classes.unshift(cls);
    return jsonOk({ class: cls }, 201) as never;
  }
  if (pathname === '/api/owner/classes/weekly-batch' && method === 'POST') {
    const b = state.batches.find((x) => x.id === String(body.batchId));
    const t = state.teachers.find((x) => x.id === String(body.teacherId));
    const dates = generateWeeklyClassOccurrences({
      startDate: String(body.startDate || today),
      weeks: Number(body.weeks || 2),
      daysOfWeek: Array.isArray(body.daysOfWeek) ? (body.daysOfWeek as number[]) : [1, 3, 5],
    });
    for (const d of dates) {
      state.classes.unshift({
        id: nextId('demo-cls'),
        batchId: b?.id ?? 'demo-batch-1',
        batchName: b?.name ?? 'Batch',
        teacherId: t?.id ?? 'demo-tch-1',
        teacherName: t?.fullName ?? 'Teacher',
        subject: String(body.subject || 'Subject'),
        classDate: d.classDate,
        startTime: String(body.startTime || '16:00'),
        endTime: String(body.endTime || '17:30'),
        topic: String(body.topic || 'Weekly Session'),
        description: body.description ? String(body.description) : null,
        meetLink: body.meetLink ? String(body.meetLink) : null,
        status: 'SCHEDULED',
        actualStartAt: null,
        actualEndAt: null,
        actualDurationMinutes: null,
      });
    }
    return jsonOk({
      createdCount: dates.length,
      skippedConflicts: [],
      message: `Scheduled ${dates.length} classes across selected weekdays.`,
    }) as never;
  }
  const ownerClsPatch = pathname.match(/^\/api\/owner\/classes\/([^/]+)$/);
  if (ownerClsPatch && method === 'PATCH') {
    const cls = state.classes.find((c) => c.id === ownerClsPatch[1]);
    if (!cls) return jsonErr('Class not found.', 404) as never;
    if (body.subject !== undefined) cls.subject = String(body.subject);
    if (body.classDate !== undefined) cls.classDate = String(body.classDate);
    if (body.startTime !== undefined) cls.startTime = String(body.startTime);
    if (body.endTime !== undefined) cls.endTime = String(body.endTime);
    if (body.topic !== undefined) cls.topic = String(body.topic);
    if (body.meetLink !== undefined) cls.meetLink = body.meetLink ? String(body.meetLink) : null;
    if (body.status !== undefined) cls.status = String(body.status) as ClassRecord['status'];
    return jsonOk({ class: cls }) as never;
  }

  // Owner Tests & Audit Logs
  if (pathname === '/api/owner/tests' && method === 'GET') {
    const tests = state.tests.map((t) => {
      const avg =
        t.results.length > 0
          ? Math.round(t.results.reduce((s, r) => s + r.marksObtained, 0) / t.results.length)
          : null;
      return {
        ...t,
        resultsCount: t.results.length,
        averageMarks: avg,
      };
    });
    return jsonOk({ tests }) as never;
  }

  if (pathname === '/api/owner/audit-logs' && method === 'GET') {
    return jsonOk({ logs: state.auditLogs }) as never;
  }

  // ==========================================
  // TEACHER DEMO ENDPOINTS
  // ==========================================
  const demoTeacher = state.teachers[0];

  if (pathname === '/api/teacher/dashboard' && method === 'GET') {
    const tClasses = state.classes.filter((c) => c.teacherId === demoTeacher.id);
    return jsonOk({
      assignedBatches: demoTeacher.assignedBatches.map((a) => {
        const b = state.batches.find((x) => x.id === a.batchId);
        return {
          assignmentId: a.assignmentId,
          batchId: a.batchId,
          batchName: a.batchName,
          courseOrClass: b?.courseOrClass ?? 'Batch',
          timing: b?.timing ?? 'Evening',
          subject: a.subject,
        };
      }),
      todaysClasses: tClasses.filter((c) => c.classDate === today || c.status === 'SCHEDULED'),
      upcomingClasses: tClasses.filter((c) => c.status === 'SCHEDULED'),
      recentlyCompleted: tClasses.filter((c) => c.status === 'COMPLETED'),
      upcomingTests: state.tests.filter((t) => t.status === 'UPCOMING'),
      recentPerformance: state.tests
        .filter((t) => t.results.length > 0)
        .map((t) => ({
          testTitle: t.title,
          subject: t.subject,
          averagePct: Math.round(t.results.reduce((s, r) => s + r.percentage, 0) / t.results.length),
          evaluatedCount: t.results.length,
        })),
    }) as never;
  }

  if (pathname === '/api/teacher/batches' && method === 'GET') {
    return jsonOk({
      batches: demoTeacher.assignedBatches.map((a) => {
        const b = state.batches.find((x) => x.id === a.batchId);
        const batchStudents = state.students.filter((s) => s.activeBatchIds.includes(a.batchId));
        return {
          ...a,
          courseOrClass: b?.courseOrClass ?? 'Batch',
          timing: b?.timing ?? 'Evening',
          studentCount: batchStudents.length,
          students: batchStudents.map((s) => ({
            id: s.id,
            studentCode: s.studentCode,
            fullName: s.fullName,
            schoolName: s.schoolName,
            classGrade: s.classGrade,
          })),
        };
      }),
    }) as never;
  }

  if (pathname === '/api/teacher/students' && method === 'GET') {
    return jsonOk({ students: state.students }) as never;
  }

  const tchReportMatch = pathname.match(/^\/api\/teacher\/students\/([^/]+)\/overall-report$/);
  if (tchReportMatch && method === 'GET') {
    const report = buildStudentReport(tchReportMatch[1], false);
    if (!report) return jsonErr('Student not found.', 404) as never;
    return jsonOk(report) as never;
  }

  if (pathname === '/api/teacher/classes' && method === 'GET') {
    return jsonOk({ classes: state.classes }) as never;
  }
  if (pathname === '/api/teacher/classes' && method === 'POST') {
    const b = state.batches.find((x) => x.id === String(body.batchId));
    const cls: ClassRecord = {
      id: nextId('demo-cls'),
      batchId: b?.id ?? 'demo-batch-1',
      batchName: b?.name ?? 'Batch',
      teacherId: demoTeacher.id,
      teacherName: demoTeacher.fullName,
      subject: String(body.subject || 'Mathematics'),
      classDate: String(body.classDate || today),
      startTime: String(body.startTime || '16:00'),
      endTime: String(body.endTime || '17:30'),
      topic: String(body.topic || 'Scheduled Class'),
      description: body.description ? String(body.description) : null,
      meetLink: body.meetLink ? String(body.meetLink) : null,
      status: 'SCHEDULED',
      actualStartAt: null,
      actualEndAt: null,
      actualDurationMinutes: null,
    };
    state.classes.unshift(cls);
    return jsonOk({ class: cls }, 201) as never;
  }
  if (pathname === '/api/teacher/classes/weekly-batch' && method === 'POST') {
    const b = state.batches.find((x) => x.id === String(body.batchId));
    const dates = generateWeeklyClassOccurrences({
      startDate: String(body.startDate || today),
      weeks: Number(body.weeks || 2),
      daysOfWeek: Array.isArray(body.daysOfWeek) ? (body.daysOfWeek as number[]) : [1, 3, 5],
    });
    for (const d of dates) {
      state.classes.unshift({
        id: nextId('demo-cls'),
        batchId: b?.id ?? 'demo-batch-1',
        batchName: b?.name ?? 'Batch',
        teacherId: demoTeacher.id,
        teacherName: demoTeacher.fullName,
        subject: String(body.subject || 'Mathematics'),
        classDate: d.classDate,
        startTime: String(body.startTime || '16:00'),
        endTime: String(body.endTime || '17:30'),
        topic: String(body.topic || 'Weekly Class'),
        description: body.description ? String(body.description) : null,
        meetLink: body.meetLink ? String(body.meetLink) : null,
        status: 'SCHEDULED',
        actualStartAt: null,
        actualEndAt: null,
        actualDurationMinutes: null,
      });
    }
    return jsonOk({
      createdCount: dates.length,
      skippedConflicts: [],
      message: `Created ${dates.length} weekly sessions.`,
    }) as never;
  }

  const tchStartMatch = pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/start$/);
  if (tchStartMatch && method === 'POST') {
    const cls = state.classes.find((c) => c.id === tchStartMatch[1]);
    if (!cls) return jsonErr('Class not found.', 404) as never;
    if (cls.status === 'SCHEDULED') cls.status = 'IN_PROGRESS';
    if (!cls.actualStartAt) cls.actualStartAt = new Date().toISOString();
    const rosterStudents = state.students.filter((s) => s.activeBatchIds.includes(cls.batchId));
    return jsonOk({
      classId: cls.id,
      status: cls.status,
      actualStartAt: cls.actualStartAt,
      roster: rosterStudents.map((s) => {
        const existing = state.attendance.find(
          (a) => a.classId === cls.id && a.studentId === s.id,
        );
        return {
          studentId: s.id,
          studentCode: s.studentCode,
          fullName: s.fullName,
          status: existing?.status ?? null,
        };
      }),
    }) as never;
  }

  const tchAttSaveMatch = pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/attendance$/);
  if (tchAttSaveMatch && method === 'POST') {
    const cls = state.classes.find((c) => c.id === tchAttSaveMatch[1]);
    if (!cls) return jsonErr('Class not found.', 404) as never;
    const items = Array.isArray(body.records)
      ? (body.records as Array<{ studentId: string; status: 'PRESENT' | 'ABSENT' }>)
      : [];
    for (const item of items) {
      const existing = state.attendance.find(
        (a) => a.classId === cls.id && a.studentId === item.studentId,
      );
      if (existing) {
        existing.status = item.status;
      } else {
        const stu = state.students.find((s) => s.id === item.studentId);
        if (stu) {
          state.attendance.unshift({
            id: nextId('demo-att'),
            classId: cls.id,
            batchId: cls.batchId,
            batchName: cls.batchName,
            studentId: stu.id,
            studentName: stu.fullName,
            studentCode: stu.studentCode,
            subject: cls.subject,
            teacherId: cls.teacherId,
            teacherName: cls.teacherName,
            classDate: cls.classDate,
            startTime: cls.startTime,
            endTime: cls.endTime,
            classStatus: cls.status,
            status: item.status,
            markedAt: new Date().toISOString(),
          });
        }
      }
    }
    return jsonOk({ saved: items.length }) as never;
  }

  const tchEndMatch = pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/end$/);
  if (tchEndMatch && method === 'POST') {
    const cls = state.classes.find((c) => c.id === tchEndMatch[1]);
    if (cls) {
      cls.status = 'COMPLETED';
      cls.actualEndAt = new Date().toISOString();
      cls.actualDurationMinutes = 90;
    }
    return jsonOk({ class: cls }) as never;
  }

  const tchClsPatch = pathname.match(/^\/api\/teacher\/classes\/([^/]+)$/);
  if (tchClsPatch && method === 'PATCH') {
    const cls = state.classes.find((c) => c.id === tchClsPatch[1]);
    if (!cls) return jsonErr('Class not found.', 404) as never;
    if (body.topic !== undefined) cls.topic = String(body.topic);
    if (body.classDate !== undefined) cls.classDate = String(body.classDate);
    if (body.startTime !== undefined) cls.startTime = String(body.startTime);
    if (body.endTime !== undefined) cls.endTime = String(body.endTime);
    if (body.meetLink !== undefined) cls.meetLink = body.meetLink ? String(body.meetLink) : null;
    if (body.status !== undefined) cls.status = String(body.status) as ClassRecord['status'];
    return jsonOk({ class: cls }) as never;
  }

  if (pathname === '/api/teacher/tests' && method === 'GET') {
    return jsonOk({ tests: state.tests }) as never;
  }
  if (pathname === '/api/teacher/tests' && method === 'POST') {
    const b = state.batches.find((x) => x.id === String(body.batchId));
    const newTest: TestRecord & { results: TestResultRow[] } = {
      id: nextId('demo-test'),
      batchId: b?.id ?? 'demo-batch-1',
      batchName: b?.name ?? 'Batch',
      teacherId: demoTeacher.id,
      teacherName: demoTeacher.fullName,
      subject: String(body.subject || 'Mathematics'),
      title: String(body.title || 'New Test'),
      testDate: String(body.testDate || today),
      startTime: String(body.startTime || '10:00'),
      maxMarks: Number(body.maxMarks || 100),
      syllabus: body.syllabus ? String(body.syllabus) : null,
      instructions: body.instructions ? String(body.instructions) : null,
      status: 'UPCOMING',
      isNoticePublished: true,
      resultsPublished: false,
      results: [],
    };
    state.tests.unshift(newTest);
    return jsonOk({ test: newTest }, 201) as never;
  }

  const tchTestResultsMatch = pathname.match(/^\/api\/teacher\/tests\/([^/]+)\/results$/);
  if (tchTestResultsMatch) {
    const test = state.tests.find((t) => t.id === tchTestResultsMatch[1]);
    if (!test) return jsonErr('Test not found.', 404) as never;
    if (method === 'GET') {
      const batchStudents = state.students.filter((s) => s.activeBatchIds.includes(test.batchId));
      return jsonOk({
        roster: batchStudents.map((s) => {
          const existing = test.results.find((r) => r.studentId === s.id);
          return {
            studentId: s.id,
            studentCode: s.studentCode,
            fullName: s.fullName,
            schoolName: s.schoolName,
            classGrade: s.classGrade,
            marksObtained: existing ? existing.marksObtained : null,
            remarks: existing?.remarks ?? null,
            status: existing?.status ?? 'DRAFT',
          };
        }),
      }) as never;
    }
    if (method === 'POST') {
      const entries = Array.isArray(body.entries)
        ? (body.entries as Array<{ studentId: string; marksObtained: number; remarks?: string }>)
        : [];
      const publishNow = Boolean(body.publish);
      for (const e of entries) {
        const stu = state.students.find((s) => s.id === e.studentId);
        if (!stu) continue;
        const pct = Math.round((e.marksObtained / test.maxMarks) * 100);
        const existing = test.results.find((r) => r.studentId === e.studentId);
        if (existing) {
          existing.marksObtained = e.marksObtained;
          existing.percentage = pct;
          existing.remarks = e.remarks ?? null;
          if (publishNow) existing.status = 'PUBLISHED';
        } else {
          test.results.push({
            id: nextId('demo-res'),
            testId: test.id,
            studentId: stu.id,
            studentName: stu.fullName,
            studentCode: stu.studentCode,
            schoolName: stu.schoolName,
            classGrade: stu.classGrade,
            marksObtained: e.marksObtained,
            maxMarks: test.maxMarks,
            percentage: pct,
            remarks: e.remarks ?? null,
            status: publishNow ? 'PUBLISHED' : 'DRAFT',
          });
        }
      }
      if (publishNow) {
        test.resultsPublished = true;
        test.status = 'COMPLETED';
      }
      return jsonOk({
        message: publishNow ? 'Marks saved & published.' : 'Draft marks saved.',
      }) as never;
    }
  }

  const tchTestPatch = pathname.match(/^\/api\/teacher\/tests\/([^/]+)$/);
  if (tchTestPatch && method === 'PATCH') {
    const test = state.tests.find((t) => t.id === tchTestPatch[1]);
    if (test) {
      if (body.title !== undefined) test.title = String(body.title);
      if (body.testDate !== undefined) test.testDate = String(body.testDate);
      if (body.startTime !== undefined) test.startTime = String(body.startTime);
      if (body.maxMarks !== undefined) test.maxMarks = Number(body.maxMarks);
      if (body.status !== undefined) test.status = String(body.status) as TestRecord['status'];
    }
    return jsonOk({ test }) as never;
  }

  // ==========================================
  // STUDENT DEMO ENDPOINTS
  // ==========================================
  const demoStudent = state.students[0];

  if (pathname === '/api/student/dashboard' && method === 'GET') {
    const stuAtt = state.attendance.filter(
      (a) => a.studentId === demoStudent.id && a.classStatus !== 'CANCELLED',
    );
    const present = stuAtt.filter((a) => a.status === 'PRESENT').length;
    const absent = stuAtt.filter((a) => a.status === 'ABSENT').length;
    const total = present + absent;
    const stuFees = state.fees.filter((f) => f.studentId === demoStudent.id);

    return jsonOk({
      student: {
        id: demoStudent.id,
        studentCode: demoStudent.studentCode,
        fullName: demoStudent.fullName,
        activeBatches: demoStudent.activeBatches.map((b) => {
          const full = state.batches.find((x) => x.id === b.id);
          return {
            id: b.id,
            name: b.name,
            courseOrClass: full?.courseOrClass ?? 'Coaching Batch',
            timing: full?.timing ?? 'Evening',
          };
        }),
      },
      attendance: {
        totalEligibleClasses: total,
        presentClasses: present,
        absentClasses: absent,
        percentage: total > 0 ? Math.round((present / total) * 100) : 100,
      },
      pendingFeeAmount: stuFees.reduce((s, f) => s + f.remainingBalance, 0),
      upcomingClasses: state.classes.filter(
        (c) => demoStudent.activeBatchIds.includes(c.batchId) && c.status === 'SCHEDULED',
      ),
      upcomingTests: state.tests.filter(
        (t) => demoStudent.activeBatchIds.includes(t.batchId) && t.status === 'UPCOMING',
      ),
      latestResults: state.tests
        .filter((t) => t.resultsPublished)
        .flatMap((t) =>
          t.results
            .filter((r) => r.studentId === demoStudent.id && r.status === 'PUBLISHED')
            .map((r) => ({
              testId: t.id,
              title: t.title,
              subject: t.subject,
              testDate: t.testDate,
              marksObtained: r.marksObtained,
              maxMarks: r.maxMarks,
              percentage: r.percentage,
            })),
        ),
      notifications: state.notifications.filter((n) => n.recipientRole === 'STUDENT'),
    }) as never;
  }

  if (pathname === '/api/student/classes' && method === 'GET') {
    return jsonOk({
      classes: state.classes.filter((c) => demoStudent.activeBatchIds.includes(c.batchId)),
    }) as never;
  }

  if (pathname === '/api/student/attendance' && method === 'GET') {
    const records = state.attendance.filter((a) => a.studentId === demoStudent.id);
    const eligible = records.filter((r) => r.classStatus !== 'CANCELLED');
    const present = eligible.filter((r) => r.status === 'PRESENT').length;
    const absent = eligible.filter((r) => r.status === 'ABSENT').length;
    const total = present + absent;

    const subjects = Array.from(new Set(eligible.map((r) => r.subject)));
    const bySubject = subjects.map((subject) => {
      const subRows = eligible.filter((r) => r.subject === subject);
      const p = subRows.filter((r) => r.status === 'PRESENT').length;
      const ab = subRows.filter((r) => r.status === 'ABSENT').length;
      const tot = p + ab;
      return {
        subject,
        totalEligibleClasses: tot,
        presentClasses: p,
        absentClasses: ab,
        percentage: tot > 0 ? Math.round((p / tot) * 100) : 0,
      };
    });

    const months = Array.from(new Set(eligible.map((r) => r.classDate.slice(0, 7))));
    const byMonth = months.map((month) => {
      const mRows = eligible.filter((r) => r.classDate.startsWith(month));
      const p = mRows.filter((r) => r.status === 'PRESENT').length;
      const ab = mRows.filter((r) => r.status === 'ABSENT').length;
      const tot = p + ab;
      return {
        month,
        totalEligibleClasses: tot,
        presentClasses: p,
        absentClasses: ab,
        percentage: tot > 0 ? Math.round((p / tot) * 100) : 0,
      };
    });

    return jsonOk({
      overall: {
        totalEligibleClasses: total,
        presentClasses: present,
        absentClasses: absent,
        percentage: total > 0 ? Math.round((present / total) * 100) : 100,
      },
      bySubject,
      byMonth,
      records: records.map((r) => ({
        id: r.id,
        batchName: r.batchName,
        subject: r.subject,
        topic: 'Class Session',
        teacherName: r.teacherName,
        classDate: r.classDate,
        startTime: r.startTime,
        endTime: r.endTime,
        classStatus: r.classStatus,
        status: r.status,
      })),
    }) as never;
  }

  if (pathname === '/api/student/tests' && method === 'GET') {
    const stuTests = state.tests.filter((t) => demoStudent.activeBatchIds.includes(t.batchId));
    return jsonOk({
      notices: stuTests,
      publishedResults: stuTests
        .filter((t) => t.resultsPublished)
        .flatMap((t) =>
          t.results
            .filter((r) => r.studentId === demoStudent.id && r.status === 'PUBLISHED')
            .map((r) => ({
              id: r.id,
              testId: t.id,
              title: t.title,
              subject: t.subject,
              batchName: t.batchName,
              testDate: t.testDate,
              marksObtained: r.marksObtained,
              maxMarks: r.maxMarks,
              percentage: r.percentage,
              remarks: r.remarks,
            })),
        ),
    }) as never;
  }

  if (pathname === '/api/student/fees' && method === 'GET') {
    const stuFees = state.fees.filter((f) => f.studentId === demoStudent.id);
    const reminders = stuFees
      .filter((f) => f.remainingBalance > 0)
      .map((f) => ({
        feeId: f.id,
        billingPeriod: f.billingPeriod,
        remainingBalance: f.remainingBalance,
        dueDate: f.dueDate,
        urgency: f.status === 'OVERDUE' ? 'OVERDUE' : 'DUE_SOON',
      }));
    return jsonOk({ records: stuFees, reminders }) as never;
  }

  if (pathname === '/api/student/profile' && method === 'GET') {
    return jsonOk({
      student: {
        id: demoStudent.id,
        studentCode: demoStudent.studentCode,
        fullName: demoStudent.fullName,
        phone: demoStudent.phone,
        parentName: demoStudent.parentName,
        parentPhone: demoStudent.parentPhone,
        email: demoStudent.email,
        schoolName: demoStudent.schoolName,
        classGrade: demoStudent.classGrade,
        admissionDate: demoStudent.admissionDate,
        activeBatches: demoStudent.activeBatches.map((b) => {
          const full = state.batches.find((x) => x.id === b.id);
          return {
            id: b.id,
            name: b.name,
            courseOrClass: full?.courseOrClass ?? 'Coaching Batch',
            timing: full?.timing ?? 'Evening',
          };
        }),
        institute: DEMO_INSTITUTE,
      },
    }) as never;
  }

  return jsonErr(`Demo route not implemented: ${method} ${pathname}`, 404) as never;
}
