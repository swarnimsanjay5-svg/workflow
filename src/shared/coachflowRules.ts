import type { ClassStatus, FeeStatus } from './types.ts';

export function todayIstDate(reference: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(reference);
}

export function formatIstDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = isoOrDate.length === 10 ? new Date(`${isoOrDate}T00:00:00+05:30`) : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatIstDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date) + ' IST'
  );
}

export function formatTime12h(timeStr: string | null | undefined): string {
  if (!timeStr) return '—';
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const hour24 = Number(parts[0]);
  const minute = Number(parts[1]);
  if (Number.isNaN(hour24) || Number.isNaN(minute)) return timeStr;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function calculateRemainingBalance(totalAmount: number, amountPaid: number): number {
  const diff = Number((totalAmount - amountPaid).toFixed(2));
  return diff > 0 ? diff : 0;
}

export function computeFeeStatus(
  totalAmount: number,
  amountPaid: number,
  dueDate: string,
  referenceDateIst: string = todayIstDate(),
): FeeStatus {
  const remaining = calculateRemainingBalance(totalAmount, amountPaid);
  if (remaining <= 0 && totalAmount > 0) {
    return 'PAID';
  }
  if (remaining <= 0 && totalAmount === 0) {
    return 'PAID';
  }
  if (dueDate < referenceDateIst) {
    return 'OVERDUE';
  }
  if (amountPaid > 0) {
    return 'PARTIALLY_PAID';
  }
  return 'PENDING';
}

export function daysUntilDue(dueDate: string, referenceDateIst: string = todayIstDate()): number {
  const due = new Date(`${dueDate}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceDateIst}T00:00:00Z`).getTime();
  if (Number.isNaN(due) || Number.isNaN(ref)) return 0;
  return Math.round((due - ref) / (1000 * 60 * 60 * 24));
}

const MONTH_LONG_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTH_NAME_TO_NUM: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
};

export function currentIstMonth(reference: Date = new Date()): string {
  return todayIstDate(reference).slice(0, 7);
}

export function isValidYearMonth(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function formatBillingPeriodLabel(yearMonth: string): string {
  if (!isValidYearMonth(yearMonth)) return yearMonth;
  const year = yearMonth.slice(0, 4);
  const monthIdx = Number(yearMonth.slice(5, 7)) - 1;
  return `${MONTH_LONG_NAMES[monthIdx]} ${year}`;
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  if (!isValidYearMonth(yearMonth)) return currentIstMonth();
  const y = Number(yearMonth.slice(0, 4));
  const m = Number(yearMonth.slice(5, 7)) - 1;
  const total = y * 12 + m + Math.trunc(deltaMonths);
  const nextY = Math.floor(total / 12);
  const nextM = ((total % 12) + 12) % 12;
  return `${String(nextY).padStart(4, '0')}-${String(nextM + 1).padStart(2, '0')}`;
}

export function computeDueDateForMonth(yearMonth: string, billingDay: number): string {
  const safeMonth = isValidYearMonth(yearMonth) ? yearMonth : currentIstMonth();
  const clampedDay = Math.max(1, Math.min(28, Math.floor(billingDay || 5)));
  return `${safeMonth}-${String(clampedDay).padStart(2, '0')}`;
}

export function inferBillingMonth(
  billingPeriod: string | null | undefined,
  dueDate: string | null | undefined,
): string {
  const trimmed = (billingPeriod ?? '').trim();
  const isoMatch = trimmed.match(/\b(\d{4})-(\d{2})\b/);
  if (isoMatch && isValidYearMonth(`${isoMatch[1]}-${isoMatch[2]}`)) {
    return `${isoMatch[1]}-${isoMatch[2]}`;
  }

  const wordYearMatch = trimmed.match(/\b([a-zA-Z]{3,9})[\s,-]+(\d{4})\b/);
  if (wordYearMatch) {
    const mm = MONTH_NAME_TO_NUM[wordYearMatch[1].toLowerCase()];
    if (mm) return `${wordYearMatch[2]}-${mm}`;
  }

  if (dueDate && /^\d{4}-\d{2}/.test(dueDate)) {
    const candidate = dueDate.slice(0, 7);
    if (isValidYearMonth(candidate)) return candidate;
  }

  return currentIstMonth();
}

export function enumerateMonthsBetween(startMonth: string, endMonth: string): string[] {
  if (!isValidYearMonth(startMonth) || !isValidYearMonth(endMonth) || startMonth > endMonth) {
    return [];
  }
  const result: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (cursor <= endMonth && guard < 36) {
    result.push(cursor);
    cursor = shiftYearMonth(cursor, 1);
    guard += 1;
  }
  return result;
}

export function calculateAttendanceSummary(
  records: Array<{ status: 'PRESENT' | 'ABSENT'; classStatus: ClassStatus }>,
): {
  totalEligibleClasses: number;
  presentClasses: number;
  absentClasses: number;
  percentage: number;
} {
  const eligible = records.filter((r) => r.classStatus !== 'CANCELLED');
  const totalEligibleClasses = eligible.length;
  const presentClasses = eligible.filter((r) => r.status === 'PRESENT').length;
  const absentClasses = eligible.filter((r) => r.status === 'ABSENT').length;
  const percentage =
    totalEligibleClasses === 0
      ? 0
      : Number(((presentClasses / totalEligibleClasses) * 100).toFixed(1));
  return { totalEligibleClasses, presentClasses, absentClasses, percentage };
}

export function calculateDurationMinutes(startIso: string, endIso: string): number {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return 0;
  }
  return Math.max(1, Math.round((end - start) / 60000));
}

export function validateTestMarks(
  marksObtained: number,
  maxMarks: number,
): { valid: boolean; error?: string } {
  if (!Number.isFinite(marksObtained)) {
    return { valid: false, error: 'Marks must be a valid number.' };
  }
  if (marksObtained < 0) {
    return { valid: false, error: 'Marks cannot be negative.' };
  }
  if (marksObtained > maxMarks) {
    return { valid: false, error: `Marks cannot exceed maximum marks (${maxMarks}).` };
  }
  return { valid: true };
}

export function hasScheduleOverlap(
  existing: Array<{
    id?: string;
    classDate: string;
    startTime: string;
    endTime: string;
    status: ClassStatus;
  }>,
  candidate: { id?: string; classDate: string; startTime: string; endTime: string },
): boolean {
  const toMinutes = (t: string): number => {
    const [h, m] = t.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const candStart = toMinutes(candidate.startTime);
  const candEnd = toMinutes(candidate.endTime);

  return existing.some((item) => {
    if (candidate.id && item.id === candidate.id) return false;
    if (item.status === 'CANCELLED') return false;
    if (item.classDate !== candidate.classDate) return false;
    const itemStart = toMinutes(item.startTime);
    const itemEnd = toMinutes(item.endTime);
    return candStart < itemEnd && candEnd > itemStart;
  });
}

export function validateMeetUrl(url: string | null | undefined): boolean {
  if (!url || !url.trim()) return true;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function generateWeeklyClassOccurrences(input: {
  startDate: string;
  weeks?: number;
  endDate?: string;
  daysOfWeek: number[]; // 0=Sun .. 6=Sat
}): Array<{ classDate: string; dayOfWeek: number; dayLabel: string }> {
  const uniqueDays = Array.from(
    new Set(input.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  );
  if (uniqueDays.length === 0) return [];

  const startMs = Date.parse(`${input.startDate}T00:00:00Z`);
  if (Number.isNaN(startMs)) return [];

  let endMs: number;
  if (input.endDate) {
    endMs = Date.parse(`${input.endDate}T00:00:00Z`);
    if (Number.isNaN(endMs) || endMs < startMs) return [];
    // Cap span at 16 weeks (112 days) for safety
    const maxSpanMs = startMs + 111 * 86400000;
    if (endMs > maxSpanMs) endMs = maxSpanMs;
  } else {
    const clampedWeeks = Math.max(1, Math.min(16, Math.floor(input.weeks ?? 1)));
    endMs = startMs + (clampedWeeks * 7 - 1) * 86400000;
  }

  const daySet = new Set(uniqueDays);
  const results: Array<{ classDate: string; dayOfWeek: number; dayLabel: string }> = [];

  for (let ms = startMs; ms <= endMs; ms += 86400000) {
    const dt = new Date(ms);
    const dayOfWeek = dt.getUTCDay();
    if (daySet.has(dayOfWeek)) {
      results.push({
        classDate: dt.toISOString().slice(0, 10),
        dayOfWeek,
        dayLabel: WEEKDAY_NAMES[dayOfWeek],
      });
    }
  }

  return results;
}

export function computeAcademicStanding(percentage: number): string {
  if (percentage >= 90) return 'A+ (Distinction)';
  if (percentage >= 80) return 'A (Excellent)';
  if (percentage >= 70) return 'B+ (Very Good)';
  if (percentage >= 60) return 'B (Good)';
  if (percentage >= 50) return 'C (Satisfactory)';
  if (percentage >= 35) return 'D (Pass)';
  return 'Needs Improvement';
}

export function computeOverallAcademicSummary(
  tests: Array<{
    subject: string;
    marksObtained: number;
    maxMarks: number;
    status: 'DRAFT' | 'PUBLISHED';
  }>,
  attendanceByClass: Array<{
    subject: string;
    status: 'PRESENT' | 'ABSENT';
    classStatus: ClassStatus;
  }>,
): {
  academicOverall: {
    testsEvaluated: number;
    publishedTestsCount: number;
    totalMarksObtained: number;
    totalMaxMarks: number;
    overallPercentage: number;
    highestPercentage: number | null;
    lowestPercentage: number | null;
  };
  subjectSummaries: Array<{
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
  }>;
} {
  let totalMarksObtained = 0;
  let totalMaxMarks = 0;
  let publishedTestsCount = 0;
  const percentages: number[] = [];

  const testSubMap = new Map<
    string,
    { count: number; obtained: number; max: number; pcts: number[] }
  >();

  for (const t of tests) {
    if (t.maxMarks <= 0) continue;
    const pct = Number(((t.marksObtained / t.maxMarks) * 100).toFixed(1));
    totalMarksObtained += t.marksObtained;
    totalMaxMarks += t.maxMarks;
    if (t.status === 'PUBLISHED') publishedTestsCount += 1;
    percentages.push(pct);

    const key = t.subject.trim() || 'General';
    const entry = testSubMap.get(key) ?? { count: 0, obtained: 0, max: 0, pcts: [] };
    entry.count += 1;
    entry.obtained += t.marksObtained;
    entry.max += t.maxMarks;
    entry.pcts.push(pct);
    testSubMap.set(key, entry);
  }

  const attSubMap = new Map<
    string,
    Array<{ status: 'PRESENT' | 'ABSENT'; classStatus: ClassStatus }>
  >();
  for (const a of attendanceByClass) {
    const key = a.subject.trim() || 'General';
    const list = attSubMap.get(key) ?? [];
    list.push({ status: a.status, classStatus: a.classStatus });
    attSubMap.set(key, list);
  }

  const allSubjects = Array.from(new Set([...attSubMap.keys(), ...testSubMap.keys()])).sort((a, b) =>
    a.localeCompare(b),
  );

  const subjectSummaries = allSubjects.map((subject) => {
    const att = calculateAttendanceSummary(attSubMap.get(subject) ?? []);
    const tst = testSubMap.get(subject);
    return {
      subject,
      eligibleClasses: att.totalEligibleClasses,
      presentClasses: att.presentClasses,
      absentClasses: att.absentClasses,
      attendancePercentage: att.percentage,
      testsCount: tst?.count ?? 0,
      totalMarksObtained: Number((tst?.obtained ?? 0).toFixed(2)),
      totalMaxMarks: Number((tst?.max ?? 0).toFixed(2)),
      averagePercentage:
        tst && tst.max > 0 ? Number(((tst.obtained / tst.max) * 100).toFixed(1)) : null,
      highestPercentage: tst && tst.pcts.length > 0 ? Math.max(...tst.pcts) : null,
    };
  });

  return {
    academicOverall: {
      testsEvaluated: tests.length,
      publishedTestsCount,
      totalMarksObtained: Number(totalMarksObtained.toFixed(2)),
      totalMaxMarks: Number(totalMaxMarks.toFixed(2)),
      overallPercentage:
        totalMaxMarks > 0 ? Number(((totalMarksObtained / totalMaxMarks) * 100).toFixed(1)) : 0,
      highestPercentage: percentages.length > 0 ? Math.max(...percentages) : null,
      lowestPercentage: percentages.length > 0 ? Math.min(...percentages) : null,
    },
    subjectSummaries,
  };
}
