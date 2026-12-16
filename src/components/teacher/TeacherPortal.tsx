import { useState } from 'react';
import {
  Bell,
  CalendarClock,
  FileBarChart2,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
} from 'lucide-react';
import type { ClassRecord } from '../../shared/types.ts';
import { NotificationsPanel } from '../shared/NotificationsPanel.tsx';
import { OverallStudentReportView } from '../shared/OverallStudentReportView.tsx';
import { PortalLayout, type SidebarNavItem } from '../shared/PortalLayout.tsx';
import { TeacherClassesView } from './TeacherClassesView.tsx';
import {
  TeacherBatchesView,
  TeacherDashboardView,
} from './TeacherDashboardAndBatchesView.tsx';
import { TeacherTestsView } from './TeacherTestsView.tsx';

const TEACHER_NAV: SidebarNavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'batches', label: 'Assigned Batches', icon: Layers },
  { id: 'classes', label: 'Classes & Attendance', icon: CalendarClock },
  { id: 'tests', label: 'Tests & Marks', icon: FileSpreadsheet },
  { id: 'reports', label: 'Overall Student Report', icon: FileBarChart2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

export function TeacherPortal() {
  const [activeSection, setActiveSection] = useState('overview');
  const [pendingStartClassId, setPendingStartClassId] = useState<string | null>(null);
  const [reportStudentId, setReportStudentId] = useState<string | null>(null);

  const handleStartFromDashboard = (cls: ClassRecord) => {
    setPendingStartClassId(cls.id);
    setActiveSection('classes');
  };

  const openStudentReport = (studentId: string) => {
    setReportStudentId(studentId);
    setActiveSection('reports');
  };

  return (
    <PortalLayout
      portalLabel="Teacher Portal"
      navItems={TEACHER_NAV}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      {activeSection === 'overview' && (
        <TeacherDashboardView
          onStartClassFromDashboard={handleStartFromDashboard}
          onNavigateTab={setActiveSection}
        />
      )}
      {activeSection === 'batches' && (
        <TeacherBatchesView onOpenStudentReport={openStudentReport} />
      )}
      {activeSection === 'classes' && (
        <TeacherClassesView
          initialStartClassId={pendingStartClassId}
          onClearInitialStart={() => setPendingStartClassId(null)}
        />
      )}
      {activeSection === 'tests' && <TeacherTestsView />}
      {activeSection === 'reports' && (
        <OverallStudentReportView role="TEACHER" initialStudentId={reportStudentId} />
      )}
      {activeSection === 'notifications' && <NotificationsPanel apiBasePath="/api/teacher" />}
    </PortalLayout>
  );
}
