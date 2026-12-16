export type UserRole = 'OWNER' | 'TEACHER' | 'STUDENT';

export type PortalPath = '/owner' | '/teacher' | '/student';

export type BatchStatus = 'ACTIVE' | 'ARCHIVED';
export type FeeType = 'MONTHLY' | 'COURSE' | 'CUSTOM';
export type FeeStatus = 'PAID' | 'PARTIALLY_PAID' | 'PENDING' | 'OVERDUE';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CHEQUE' | 'OTHER';
export type ClassStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type AttendanceStatus = 'PRESENT' | 'ABSENT';
export type TestStatus = 'UPCOMING' | 'COMPLETED' | 'CANCELLED';
export type ResultStatus = 'DRAFT' | 'PUBLISHED';

export interface InstituteInfo {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

export interface AuthUserProfile {
  id: string;
  instituteId: string;
  role: UserRole;
  loginId: string;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  isActive: boolean;
  institute: InstituteInfo;
}

export interface AuthStatusResponse {
  supabaseConfigured: boolean;
  missingClientVars: string[];
  missingServerVars: string[];
  hasOwner: boolean;
  schemaReady: boolean;
  serviceRoleInvalid?: boolean;
  diagnosticHint?: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUserProfile;
}

export interface BatchSummary {
  id: string;
  name: string;
  courseOrClass: string;
  description: string | null;
  timing: string;
  status: BatchStatus;
  studentCount: number;
  teacherCount: number;
  createdAt: string;
}

export interface StudentRecord {
  id: string;
  profileId: string | null;
  studentCode: string;
  fullName: string;
  phone: string;
  parentName: string;
  parentPhone: string;
  email: string | null;
  schoolName: string | null;
  classGrade: string | null;
  admissionDate: string;
  isActive: boolean;
  activeBatchId: string | null;
  activeBatchName: string | null;
  activeBatchIds: string[];
  activeBatches: Array<{ id: string; name: string }>;
}

export interface TeacherRecord {
  id: string;
  profileId: string | null;
  teacherCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  subjects: string[];
  isActive: boolean;
  assignedBatches: Array<{
    assignmentId: string;
    batchId: string;
    batchName: string;
    subject: string;
  }>;
}

export interface PaymentRecord {
  id: string;
  feeRecordId: string;
  studentId: string;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  referenceNote: string | null;
}

export interface FeeRecordView {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  batchId: string | null;
  batchName: string | null;
  feePlanId: string | null;
  billingMonth: string;
  billingPeriod: string;
  feeType: FeeType;
  totalAmount: number;
  amountPaid: number;
  remainingBalance: number;
  dueDate: string;
  status: FeeStatus;
  notes: string | null;
  payments: PaymentRecord[];
}

export interface MonthlyFeePlanView {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  batchId: string | null;
  batchName: string | null;
  monthlyAmount: number;
  billingDay: number;
  startMonth: string;
  lastGeneratedMonth: string | null;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
}

export interface FeeCycleRenewalResult {
  checkedPlans: number;
  generatedInvoices: number;
  currentMonth: string;
  schemaAvailable?: boolean;
}

export interface ClassRecord {
  id: string;
  batchId: string;
  batchName: string;
  teacherId: string;
  teacherName: string;
  subject: string;
  classDate: string;
  startTime: string;
  endTime: string;
  topic: string;
  description: string | null;
  meetLink: string | null;
  status: ClassStatus;
  actualStartAt: string | null;
  actualEndAt: string | null;
  actualDurationMinutes: number | null;
  presentCount?: number;
  absentCount?: number;
}

export interface AttendanceRow {
  id: string;
  classId: string;
  batchId: string;
  batchName: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  subject: string;
  teacherId: string;
  teacherName: string;
  classDate: string;
  startTime: string;
  endTime: string;
  classStatus: ClassStatus;
  status: AttendanceStatus;
  markedAt: string;
}

export interface TestRecord {
  id: string;
  batchId: string;
  batchName: string;
  teacherId: string;
  teacherName: string;
  subject: string;
  title: string;
  testDate: string;
  startTime: string;
  maxMarks: number;
  syllabus: string | null;
  instructions: string | null;
  status: TestStatus;
  isNoticePublished: boolean;
  resultsPublished: boolean;
}

export interface TestResultRow {
  id: string;
  testId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  schoolName?: string | null;
  classGrade?: string | null;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  remarks: string | null;
  status: ResultStatus;
}

export interface SubjectReportSummary {
  subject: string;
  eligibleClasses: number;
  presentClasses: number;
  absentClasses: number;
  attendancePercentage: number;
  testsCount: number;
  totalMarksObtained: number;
  totalMaxMarks: number;
  averagePercentage: number | null;
  highestPercentage: number | null;
}

export interface OverallReportTestRow {
  id: string;
  testId: string;
  title: string;
  subject: string;
  batchName: string;
  teacherName: string;
  testDate: string;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  status: ResultStatus;
  remarks: string | null;
}

export interface OverallStudentReport {
  institute: {
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
  };
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    phone: string;
    parentName: string;
    parentPhone: string;
    email: string | null;
    schoolName: string | null;
    classGrade: string | null;
    admissionDate: string;
    isActive: boolean;
    batches: Array<{
      id: string;
      name: string;
      courseOrClass: string;
      timing: string;
      isActive: boolean;
    }>;
  };
  attendanceOverall: {
    totalEligibleClasses: number;
    presentClasses: number;
    absentClasses: number;
    percentage: number;
  };
  academicOverall: {
    testsEvaluated: number;
    publishedTestsCount: number;
    totalMarksObtained: number;
    totalMaxMarks: number;
    overallPercentage: number;
    highestPercentage: number | null;
    lowestPercentage: number | null;
  };
  subjectSummaries: SubjectReportSummary[];
  testDetails: OverallReportTestRow[];
  feeSummary: {
    totalBilled: number;
    totalPaid: number;
    remainingBalance: number;
    overdueCount: number;
  } | null;
}

export interface WeeklyScheduleResult {
  createdCount: number;
  skippedConflicts: Array<{
    classDate: string;
    reason: string;
  }>;
  message: string;
}

export interface NotificationItem {
  id: string;
  recipientRole: UserRole;
  type: string;
  title: string;
  message: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorRole: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}
