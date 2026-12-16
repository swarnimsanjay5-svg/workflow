import { useState } from 'react';
import {
  Bell,
  CalendarClock,
  ClipboardCheck,
  FileSpreadsheet,
  IndianRupee,
  LayoutDashboard,
  User,
} from 'lucide-react';
import { NotificationsPanel } from '../shared/NotificationsPanel.tsx';
import { PortalLayout, type SidebarNavItem } from '../shared/PortalLayout.tsx';
import {
  StudentAttendanceView,
  StudentTestsView,
} from './StudentAttendanceAndTestsView.tsx';
import {
  StudentClassesView,
  StudentDashboardView,
} from './StudentDashboardAndClassesView.tsx';
import {
  StudentFeesView,
  StudentProfileView,
} from './StudentFeesAndProfileView.tsx';

const STUDENT_NAV: SidebarNavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'classes', label: 'Upcoming Classes', icon: CalendarClock },
  { id: 'tests', label: 'Tests & Results', icon: FileSpreadsheet },
  { id: 'fees', label: 'Monthly Cycles & Fees', icon: IndianRupee },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Student Profile', icon: User },
];

export function StudentPortal() {
  const [activeSection, setActiveSection] = useState('overview');

  return (
    <PortalLayout
      portalLabel="Student Portal"
      navItems={STUDENT_NAV}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      {activeSection === 'overview' && (
        <StudentDashboardView onNavigateTab={setActiveSection} />
      )}
      {activeSection === 'attendance' && <StudentAttendanceView />}
      {activeSection === 'classes' && <StudentClassesView />}
      {activeSection === 'tests' && <StudentTestsView />}
      {activeSection === 'fees' && <StudentFeesView />}
      {activeSection === 'notifications' && (
        <NotificationsPanel apiBasePath="/api/student" />
      )}
      {activeSection === 'profile' && <StudentProfileView />}
    </PortalLayout>
  );
}
