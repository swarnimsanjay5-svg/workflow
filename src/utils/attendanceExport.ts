import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatIstDate, formatTime12h } from '../shared/coachflowRules.ts';
import type { AttendanceRow } from '../shared/types.ts';

export interface AttendanceExportMeta {
  instituteName: string;
  filterSummary: string;
  totalEligible: number;
  presentCount: number;
  absentCount: number;
  attendancePercentage: number;
}

export function exportAttendanceToExcel(
  rows: AttendanceRow[],
  meta: AttendanceExportMeta,
  filename = 'work-flow-attendance.xlsx',
): void {
  const sheetRows = rows.map((row) => ({
    Date: formatIstDate(row.classDate),
    Time: `${formatTime12h(row.startTime)} - ${formatTime12h(row.endTime)}`,
    'Student ID': row.studentCode,
    'Student Name': row.studentName,
    Batch: row.batchName,
    Subject: row.subject,
    Teacher: row.teacherName,
    'Class Status': row.classStatus,
    Attendance: row.status,
  }));

  const summaryRows = [
    { Metric: 'Institute', Value: meta.instituteName },
    { Metric: 'Platform', Value: 'Work Flow' },
    { Metric: 'Filter Scope', Value: meta.filterSummary },
    { Metric: 'Total Eligible Classes', Value: meta.totalEligible },
    { Metric: 'Present', Value: meta.presentCount },
    { Metric: 'Absent', Value: meta.absentCount },
    { Metric: 'Attendance Percentage', Value: `${meta.attendancePercentage}%` },
  ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(sheetRows);
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');
  XLSX.utils.book_append_sheet(wb, wsData, 'Attendance Records');
  XLSX.writeFile(wb, filename);
}

export function exportAttendanceToPdf(
  rows: AttendanceRow[],
  meta: AttendanceExportMeta,
  filename = 'work-flow-attendance.pdf',
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`${meta.instituteName} — Attendance Report`, 40, 42);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(meta.filterSummary, 40, 60);
  doc.text(
    `Eligible Records: ${meta.totalEligible}   |   Present: ${meta.presentCount}   |   Absent: ${meta.absentCount}   |   Attendance: ${meta.attendancePercentage}%`,
    40,
    76,
  );

  autoTable(doc, {
    startY: 94,
    head: [['Date', 'Time', 'Student ID', 'Student Name', 'Batch', 'Subject', 'Teacher', 'Attendance']],
    body: rows.map((r) => [
      formatIstDate(r.classDate),
      `${formatTime12h(r.startTime)}-${formatTime12h(r.endTime)}`,
      r.studentCode,
      r.studentName,
      r.batchName,
      r.subject,
      r.teacherName,
      r.status,
    ]),
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(filename);
}
