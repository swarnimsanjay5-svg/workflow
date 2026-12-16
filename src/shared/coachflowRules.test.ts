import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAttendanceSummary,
  calculateDurationMinutes,
  calculateRemainingBalance,
  computeDueDateForMonth,
  computeFeeStatus,
  computeOverallAcademicSummary,
  daysUntilDue,
  enumerateMonthsBetween,
  formatBillingPeriodLabel,
  generateWeeklyClassOccurrences,
  hasScheduleOverlap,
  inferBillingMonth,
  shiftYearMonth,
  validateMeetUrl,
  validateTestMarks,
} from './coachflowRules.ts';

test('attendance calculation excludes cancelled classes from denominator', () => {
  const summary = calculateAttendanceSummary([
    { status: 'PRESENT', classStatus: 'COMPLETED' },
    { status: 'ABSENT', classStatus: 'COMPLETED' },
    { status: 'PRESENT', classStatus: 'COMPLETED' },
    { status: 'ABSENT', classStatus: 'CANCELLED' },
  ]);
  assert.equal(summary.totalEligibleClasses, 3);
  assert.equal(summary.presentClasses, 2);
  assert.equal(summary.absentClasses, 1);
  assert.equal(summary.percentage, 66.7);
});

test('fee status handles Paid, Partially Paid, Pending, and Overdue states accurately', () => {
  assert.equal(calculateRemainingBalance(2500, 1000), 1500);
  assert.equal(calculateRemainingBalance(2500, 3000), 0);

  assert.equal(computeFeeStatus(2500, 2500, '2026-12-01', '2026-12-16'), 'PAID');
  assert.equal(computeFeeStatus(2500, 1000, '2026-12-20', '2026-12-16'), 'PARTIALLY_PAID');
  assert.equal(computeFeeStatus(2500, 0, '2026-12-20', '2026-12-16'), 'PENDING');
  assert.equal(computeFeeStatus(2500, 1000, '2026-12-10', '2026-12-16'), 'OVERDUE');
  assert.equal(daysUntilDue('2026-12-19', '2026-12-16'), 3);
});

test('class duration calculation computes positive rounded minutes', () => {
  assert.equal(
    calculateDurationMinutes('2026-12-16T10:00:00Z', '2026-12-16T11:15:00Z'),
    75,
  );
  assert.equal(
    calculateDurationMinutes('2026-12-16T10:00:00Z', '2026-12-16T09:50:00Z'),
    0,
  );
});

test('test marks validation rejects negative and over-max scores', () => {
  assert.equal(validateTestMarks(-1, 100).valid, false);
  assert.equal(validateTestMarks(101, 100).valid, false);
  assert.equal(validateTestMarks(87.5, 100).valid, true);
});

test('schedule conflict detector catches overlaps and ignores cancelled or different dates', () => {
  const classes = [
    {
      id: 'c1',
      classDate: '2026-12-18',
      startTime: '10:00',
      endTime: '11:30',
      status: 'SCHEDULED' as const,
    },
    {
      id: 'c2',
      classDate: '2026-12-18',
      startTime: '12:00',
      endTime: '13:00',
      status: 'CANCELLED' as const,
    },
  ];

  assert.equal(
    hasScheduleOverlap(classes, { classDate: '2026-12-18', startTime: '11:00', endTime: '12:00' }),
    true,
  );
  assert.equal(
    hasScheduleOverlap(classes, { classDate: '2026-12-18', startTime: '12:00', endTime: '13:00' }),
    false,
  );
  assert.equal(
    hasScheduleOverlap(classes, {
      id: 'c1',
      classDate: '2026-12-18',
      startTime: '10:00',
      endTime: '11:30',
    }),
    false,
  );
});

test('validateMeetUrl restricts links to http/https', () => {
  assert.equal(validateMeetUrl('https://meet.google.com/abc-defg-hij'), true);
  assert.equal(validateMeetUrl('javascript:alert(1)'), false);
  assert.equal(validateMeetUrl(''), true);
});

test('generateWeeklyClassOccurrences generates accurate sorted dates across selected weekdays', () => {
  // 2026-12-14 is Monday
  const occurrences = generateWeeklyClassOccurrences({
    startDate: '2026-12-14',
    weeks: 2,
    daysOfWeek: [1, 3, 5], // Mon, Wed, Fri
  });

  assert.equal(occurrences.length, 6);
  assert.deepEqual(
    occurrences.map((o) => o.classDate),
    ['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25'],
  );
  assert.equal(occurrences[0].dayLabel, 'Mon');
  assert.equal(occurrences[1].dayLabel, 'Wed');
});

test('computeOverallAcademicSummary combines subject-wise attendance and marks cleanly', () => {
  const result = computeOverallAcademicSummary(
    [
      { subject: 'Physics', marksObtained: 80, maxMarks: 100, status: 'PUBLISHED' },
      { subject: 'Physics', marksObtained: 45, maxMarks: 50, status: 'PUBLISHED' },
      { subject: 'Maths', marksObtained: 70, maxMarks: 100, status: 'DRAFT' },
    ],
    [
      { subject: 'Physics', status: 'PRESENT', classStatus: 'COMPLETED' },
      { subject: 'Physics', status: 'ABSENT', classStatus: 'COMPLETED' },
      { subject: 'Chemistry', status: 'PRESENT', classStatus: 'COMPLETED' },
      { subject: 'Chemistry', status: 'ABSENT', classStatus: 'CANCELLED' },
    ],
  );

  assert.equal(result.academicOverall.testsEvaluated, 3);
  assert.equal(result.academicOverall.publishedTestsCount, 2);
  assert.equal(result.academicOverall.totalMarksObtained, 195);
  assert.equal(result.academicOverall.totalMaxMarks, 250);
  assert.equal(result.academicOverall.overallPercentage, 78);
  assert.equal(result.academicOverall.highestPercentage, 90);
  assert.equal(result.academicOverall.lowestPercentage, 70);

  const physics = result.subjectSummaries.find((s) => s.subject === 'Physics');
  assert.ok(physics);
  assert.equal(physics.attendancePercentage, 50);
  assert.equal(physics.averagePercentage, 83.3);

  const chem = result.subjectSummaries.find((s) => s.subject === 'Chemistry');
  assert.ok(chem);
  assert.equal(chem.eligibleClasses, 1);
  assert.equal(chem.attendancePercentage, 100);
  assert.equal(chem.testsCount, 0);
  assert.equal(chem.averagePercentage, null);
});

test('monthly fee cycle helpers handle rollover, labels, due dates, and billingMonth inference', () => {
  assert.equal(formatBillingPeriodLabel('2026-12'), 'December 2026');
  assert.equal(shiftYearMonth('2026-12', 1), '2027-01');
  assert.equal(shiftYearMonth('2027-01', -1), '2026-12');
  assert.equal(computeDueDateForMonth('2027-02', 31), '2027-02-28');
  assert.equal(computeDueDateForMonth('2026-12', 5), '2026-12-05');
  assert.deepEqual(enumerateMonthsBetween('2026-11', '2027-02'), [
    '2026-11',
    '2026-12',
    '2027-01',
    '2027-02',
  ]);
  assert.equal(inferBillingMonth('December 2026', '2026-12-05'), '2026-12');
  assert.equal(inferBillingMonth('Jan 2027 Tuition', '2027-01-10'), '2027-01');
  assert.equal(inferBillingMonth('Admission Package', '2026-09-14'), '2026-09');
});
