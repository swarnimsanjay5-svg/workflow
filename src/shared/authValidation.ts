import type { PortalPath, UserRole } from './types.ts';

export function normalizeLoginId(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

export function slugifyInstituteName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'institute';
}

export function buildInternalAuthEmail(loginId: string, instituteSlug: string): string {
  const cleanId = loginId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  const cleanSlug = instituteSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return `${cleanId}@${cleanSlug}.yagpal.internal`;
}

export function resolvePortalPath(role: UserRole): PortalPath {
  switch (role) {
    case 'OWNER':
      return '/owner';
    case 'TEACHER':
      return '/teacher';
    case 'STUDENT':
      return '/student';
  }
}

export function extractPortalFromPath(pathname: string): UserRole | null {
  const normalized = pathname.toLowerCase().split('?')[0];
  if (normalized === '/owner' || normalized.startsWith('/owner/')) {
    return 'OWNER';
  }
  if (normalized === '/teacher' || normalized.startsWith('/teacher/')) {
    return 'TEACHER';
  }
  if (normalized === '/student' || normalized.startsWith('/student/')) {
    return 'STUDENT';
  }
  return null;
}

export function canAccessPortalPath(role: UserRole | null, pathname: string): boolean {
  if (!role) return false;
  const requiredRole = extractPortalFromPath(pathname);
  if (!requiredRole) return true;
  return role === requiredRole;
}

export function validateLoginInput(
  role: UserRole,
  identifier: string,
  password: string,
): { valid: boolean; error?: string } {
  const trimmedId = identifier.trim();
  if (!trimmedId && !password) {
    if (role === 'STUDENT') {
      return { valid: false, error: 'Please enter your Student ID and password.' };
    }
    if (role === 'TEACHER') {
      return { valid: false, error: 'Please enter your Teacher ID and password.' };
    }
    return { valid: false, error: 'Please enter your Owner email or ID and password.' };
  }
  if (!trimmedId) {
    if (role === 'STUDENT') {
      return { valid: false, error: 'Student ID is required.' };
    }
    if (role === 'TEACHER') {
      return { valid: false, error: 'Teacher ID or email is required.' };
    }
    return { valid: false, error: 'Owner email or login ID is required.' };
  }
  if (!password) {
    return { valid: false, error: 'Password is required.' };
  }
  if (password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters.' };
  }
  return { valid: true };
}

export interface OwnerBootstrapInput {
  instituteName: string;
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export function validateOwnerBootstrapInput(
  input: OwnerBootstrapInput,
): { valid: boolean; error?: string } {
  if (input.instituteName.trim().length < 2) {
    return { valid: false, error: 'Institute name must be at least 2 characters.' };
  }
  if (input.fullName.trim().length < 2) {
    return { valid: false, error: 'Owner full name is required.' };
  }
  const email = input.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Please enter a valid owner email address.' };
  }
  if (input.phone.trim().length < 7) {
    return { valid: false, error: 'Please enter a valid phone number.' };
  }
  if (input.password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters.' };
  }
  if (input.password !== input.confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  return { valid: true };
}

export function validatePasswordChange(
  newPassword: string,
  confirmPassword: string,
): { valid: boolean; error?: string } {
  if (newPassword.length < 8) {
    return { valid: false, error: 'New password must be at least 8 characters.' };
  }
  if (newPassword !== confirmPassword) {
    return { valid: false, error: 'New passwords do not match.' };
  }
  return { valid: true };
}
