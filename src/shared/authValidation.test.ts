import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInternalAuthEmail,
  canAccessPortalPath,
  extractPortalFromPath,
  normalizeLoginId,
  resolvePortalPath,
  slugifyInstituteName,
  validateLoginInput,
  validateOwnerBootstrapInput,
  validatePasswordChange,
} from './authValidation.ts';

test('normalizeLoginId trims whitespace and uppercases IDs', () => {
  assert.equal(normalizeLoginId('  stu-2026-001 '), 'STU-2026-001');
  assert.equal(normalizeLoginId('tch 009'), 'TCH009');
});

test('buildInternalAuthEmail creates deterministic synthetic auth email for ID-based logins', () => {
  assert.equal(
    buildInternalAuthEmail('STU-2026-001', 'Apex Academy'),
    'stu-2026-001@apex-academy.yagpal.internal',
  );
  assert.equal(slugifyInstituteName('  Apex JEE & NEET Academy! '), 'apex-jee-neet-academy');
});

test('resolvePortalPath maps each role to its strict portal root', () => {
  assert.equal(resolvePortalPath('OWNER'), '/owner');
  assert.equal(resolvePortalPath('TEACHER'), '/teacher');
  assert.equal(resolvePortalPath('STUDENT'), '/student');
});

test('canAccessPortalPath prevents cross-role URL tampering', () => {
  assert.equal(canAccessPortalPath('STUDENT', '/student'), true);
  assert.equal(canAccessPortalPath('STUDENT', '/student/fees'), true);
  assert.equal(canAccessPortalPath('STUDENT', '/owner'), false);
  assert.equal(canAccessPortalPath('STUDENT', '/teacher/classes'), false);
  assert.equal(canAccessPortalPath('TEACHER', '/owner'), false);
  assert.equal(canAccessPortalPath('OWNER', '/owner'), true);
  assert.equal(canAccessPortalPath('OWNER', '/teacher'), false);
  assert.equal(canAccessPortalPath(null, '/owner'), false);
  assert.equal(extractPortalFromPath('/owner/batches'), 'OWNER');
});

test('validateLoginInput validates role-specific fields cleanly', () => {
  assert.deepEqual(validateLoginInput('STUDENT', '', ''), {
    valid: false,
    error: 'Please enter your Student ID and password.',
  });
  assert.deepEqual(validateLoginInput('TEACHER', 'TCH-01', '123'), {
    valid: false,
    error: 'Password must be at least 6 characters.',
  });
  assert.deepEqual(validateLoginInput('OWNER', 'owner@apex.in', 'secret123'), {
    valid: true,
  });
});

test('validateOwnerBootstrapInput enforces email, institute name, and matching 8+ char passwords', () => {
  const mismatch = validateOwnerBootstrapInput({
    instituteName: 'Apex Academy',
    fullName: 'Rohan Sharma',
    email: 'rohan@apex.in',
    phone: '9876543210',
    password: 'Password123',
    confirmPassword: 'Password456',
  });
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.error, 'Passwords do not match.');

  const valid = validateOwnerBootstrapInput({
    instituteName: 'Apex Academy',
    fullName: 'Rohan Sharma',
    email: 'rohan@apex.in',
    phone: '9876543210',
    password: 'Password123',
    confirmPassword: 'Password123',
  });
  assert.deepEqual(valid, { valid: true });
});

test('validatePasswordChange enforces minimum length and confirmation match', () => {
  assert.equal(validatePasswordChange('short', 'short').valid, false);
  assert.equal(validatePasswordChange('StrongPass1', 'StrongPass2').valid, false);
  assert.deepEqual(validatePasswordChange('StrongPass1', 'StrongPass1'), { valid: true });
});
