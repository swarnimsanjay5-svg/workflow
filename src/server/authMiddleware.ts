import type { NextFunction, Request, Response } from 'express';
import type { AuthUserProfile, UserRole } from '../shared/types.js';
import { getSupabaseAdmin } from './supabaseAdmin.js';

export interface AuthenticatedRequest extends Request {
  accessToken?: string;
  authUser?: AuthUserProfile;
  authEmail?: string;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({
      error: 'Supabase environment variables are not configured on the server.',
    });
    return;
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData.user) {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }

    const { data: profileRow, error: profileError } = await admin
      .from('profiles')
      .select(
        'id, institute_id, role, login_id, auth_email, full_name, phone, is_active, institutes ( id, name, slug, timezone, phone, email, address )',
      )
      .eq('id', userData.user.id)
      .single();

    if (profileError || !profileRow) {
      res.status(403).json({ error: 'User profile is not provisioned in Work Flow.' });
      return;
    }

    if (!profileRow.is_active) {
      res.status(403).json({ error: 'This account has been deactivated by the institute owner.' });
      return;
    }

    const instituteRaw = Array.isArray(profileRow.institutes)
      ? profileRow.institutes[0]
      : profileRow.institutes;

    if (!instituteRaw) {
      res.status(403).json({ error: 'Institute record not found for this account.' });
      return;
    }

    req.accessToken = token;
    req.authEmail = profileRow.auth_email;
    req.authUser = {
      id: profileRow.id,
      instituteId: profileRow.institute_id,
      role: profileRow.role as UserRole,
      loginId: profileRow.login_id,
      fullName: profileRow.full_name,
      phone: profileRow.phone,
      email: userData.user.email ?? null,
      isActive: profileRow.is_active,
      institute: {
        id: instituteRaw.id,
        name: instituteRaw.name,
        slug: instituteRaw.slug,
        timezone: instituteRaw.timezone,
        phone: instituteRaw.phone,
        email: instituteRaw.email,
        address: instituteRaw.address,
      },
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Unable to verify user session.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: 'Access denied: you do not have permission for this portal.',
      });
      return;
    }
    next();
  };
}
