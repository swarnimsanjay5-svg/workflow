import { useState } from 'react';
import {
  Bell,
  CalendarDays,
  ClipboardCheck,
  FileBarChart2,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Users,
} from 'lucide-react';
import { NotificationsPanel } from '../shared/NotificationsPanel.tsx';
import { OverallStudentReportView } from '../shared/OverallStudentReportView.tsx';
import { PortalLayout, type SidebarNavItem } from '../shared/PortalLayout.tsx';
import { OwnerAttendanceView } from './OwnerAttendanceView.tsx';
import { OwnerBatchesView } from './OwnerBatchesView.tsx';
import { OwnerDashboardView } from './OwnerDashboardView.tsx';
import { OwnerFeesView } from './OwnerFeesView.tsx';
import { OwnerStudentsView, OwnerTeachersView } from './OwnerPeopleView.tsx';
import {
  OwnerAuditLogsPanel,
  OwnerScheduleView,
  OwnerTestsView,
} from './OwnerScheduleAndTestsView.tsx';

const OWNER_NAV: SidebarNavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'batches', label: 'Batches', icon: Layers },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'fees', label: 'Monthly Cycles', icon: IndianRupee },
  { id: 'attendance', label: 'Attendance & Exports', icon: ClipboardCheck },
  { id: 'schedule', label: 'Schedule', icon: CalendarDays },
  { id: 'tests', label: 'Tests & Results', icon: FileSpreadsheet },
  { id: 'reports', label: 'Overall Student Report', icon: FileBarChart2 },
  { id: 'notifications', label: 'Notifications & Audit', icon: Bell },
];

export function OwnerPortal() {
  const [activeSection, setActiveSection] = useState('overview');
  const [reportStudentId, setReportStudentId] = useState<string | null>(null);

  const openStudentReport = (studentId: string) => {
    setReportStudentId(studentId);
    setActiveSection('reports');
  };

  return (
    <PortalLayout
      portalLabel="Owner Portal"
      navItems={OWNER_NAV}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      {activeSection === 'overview' && (
        <OwnerDashboardView onNavigateTab={setActiveSection} />
      )}
      {activeSection === 'batches' && <OwnerBatchesView />}
      {activeSection === 'students' && (
        <OwnerStudentsView onOpenStudentReport={openStudentReport} />
      )}
      {activeSection === 'teachers' && <OwnerTeachersView />}
      {activeSection === 'fees' && <OwnerFeesView />}
      {activeSection === 'attendance' && <OwnerAttendanceView />}
      {activeSection === 'schedule' && <OwnerScheduleView />}
      {activeSection === 'tests' && <OwnerTestsView />}
      {activeSection === 'reports' && (
        <OverallStudentReportView role="OWNER" initialStudentId={reportStudentId} />
      )}
      {activeSection === 'notifications' && (
        <div className="space-y-6">
          <NotificationsPanel apiBasePath="/api/owner" />
          <OwnerAuditLogsPanel />
        </div>
      )}
    </PortalLayout>
  );
}
