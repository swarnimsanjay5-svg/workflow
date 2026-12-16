/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { LoginPage } from './components/auth/LoginPage.tsx';
import { OwnerPortal } from './components/owner/OwnerPortal.tsx';
import { ErrorBoundary } from './components/shared/ErrorBoundary.tsx';
import { ToastProvider } from './components/shared/ToastProvider.tsx';
import { StudentPortal } from './components/student/StudentPortal.tsx';
import { TeacherPortal } from './components/teacher/TeacherPortal.tsx';
import { AuthProvider, useAuth } from './hooks/useAuth.tsx';
import { ThemeProvider } from './hooks/useTheme.tsx';

function WorkFlowRouter() {
  const { user } = useAuth();

  if (!user) {
    return <LoginPage />;
  }

  switch (user.role) {
    case 'OWNER':
      return <OwnerPortal />;
    case 'TEACHER':
      return <TeacherPortal />;
    case 'STUDENT':
      return <StudentPortal />;
  }
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <ErrorBoundary fallbackTitle="Work Flow encountered a display error">
            <WorkFlowRouter />
          </ErrorBoundary>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
