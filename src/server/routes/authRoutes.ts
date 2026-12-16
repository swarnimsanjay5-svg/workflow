import { Router } from 'express';
import { z } from 'zod';
import {
  normalizeLoginId,
  slugifyInstituteName,
} from '../../shared/authValidation.ts';
import type { AuthStatusResponse, UserRole } from '../../shared/types.ts';
import { requireAuth, type AuthenticatedRequest } from '../authMiddleware.ts';
import {
  createSupabaseAuthClient,
  getSupabaseAdmin,
  getSupabaseEnvStatus,
} from '../supabaseAdmin.ts';

export const authRouter = Router();

const loginSchema = z.object({
  portalRole: z.enum(['OWNER', 'TEACHER', 'STUDENT']),
  identifier: z.string().trim().min(1).max(160),
  password: z.string().min(6).max(128),
});

const bootstrapOwnerSchema = z.object({
  instituteName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(7).max(24),
  password: z.string().min(8).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(6).max(128),
  newPassword: z.string().min(8).max(128),
});

authRouter.get('/status', async (_req, res) => {
  const env = getSupabaseEnvStatus();
  const baseStatus: AuthStatusResponse = {
    supabaseConfigured: env.configured,
    missingClientVars: env.missingClientVars,
    missingServerVars: env.missingServerVars,
    hasOwner: false,
    schemaReady: false,
  };

  if (!env.configured) {
    res.json(baseStatus);
    return;
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    res.json(baseStatus);
    return;
  }

  try {
    const [profilesCheck, institutesCheck, authAdminCheck] = await Promise.all([
      admin.from('profiles').select('id', { count: 'exact' }).eq('role', 'OWNER').limit(1),
      admin.from('institutes').select('id', { count: 'exact' }).limit(1),
      admin.auth.admin.listUsers({ page: 1, perPage: 1 }),
    ]);

    if (authAdminCheck.error || env.serviceRoleKey.startsWith('sb_publishable_')) {
      res.json({
        ...baseStatus,
        schemaReady: !profilesCheck.error && !institutesCheck.error,
        hasOwner: (profilesCheck.count ?? 0) > 0,
        serviceRoleInvalid: true,
        diagnosticHint:
          'SUPABASE_SERVICE_ROLE_KEY does not have admin permissions. Set it to your Supabase Secret key (sb_secret_... or service_role JWT), not the publishable/anon key.',
      });
      return;
    }

    if (profilesCheck.error || institutesCheck.error) {
      res.json({
        ...baseStatus,
        schemaReady: false,
        hasOwner: false,
        diagnosticHint:
          institutesCheck.error?.message || profilesCheck.error?.message || undefined,
      });
      return;
    }

    res.json({
      ...baseStatus,
      schemaReady: true,
      hasOwner: (profilesCheck.count ?? 0) > 0,
    });
  } catch {
    res.json(baseStatus);
  }
});

authRouter.post('/bootstrap-owner', async (req, res) => {
  const admin = getSupabaseAdmin();
  const authClient = createSupabaseAuthClient();
  if (!admin || !authClient) {
    res.status(503).json({
      error: 'Supabase is not configured yet. Set the Supabase environment variables first.',
    });
    return;
  }

  const parsed = bootstrapOwnerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid owner setup details.',
    });
    return;
  }

  const { instituteName, fullName, email, phone, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  try {
    const { count: ownerCount, error: checkError } = await admin
      .from('profiles')
      .select('id', { count: 'exact' })
      .eq('role', 'OWNER')
      .limit(1);

    if (checkError) {
      console.error('Owner bootstrap schema check error:', checkError);
      res.status(500).json({
        error: `Database schema check failed: ${checkError.message}. Run 001_initial_schema.sql and 002_rls_policies.sql in Supabase SQL Editor.`,
      });
      return;
    }

    if ((ownerCount ?? 0) > 0) {
      res.status(403).json({
        error: 'An owner account already exists. Public registration is disabled.',
      });
      return;
    }

    const baseSlug = slugifyInstituteName(instituteName);
    const { data: existingInstitute } = await admin
      .from('institutes')
      .select('id')
      .eq('slug', baseSlug)
      .maybeSingle();

    const finalSlug = existingInstitute
      ? `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`
      : baseSlug;

    const { data: institute, error: instError } = await admin
      .from('institutes')
      .insert({
        name: instituteName,
        slug: finalSlug,
        phone,
        email: normalizedEmail,
        timezone: 'Asia/Kolkata',
      })
      .select('id, name, slug, timezone, phone, email, address')
      .single();

    if (instError || !institute) {
      console.error('Could not create institute record:', instError);
      const rawMessage = instError?.message ?? 'Unknown database error';
      const isRlsOrAuth =
        rawMessage.toLowerCase().includes('row-level security') ||
        rawMessage.toLowerCase().includes('permission denied') ||
        rawMessage.toLowerCase().includes('jwt') ||
        rawMessage.toLowerCase().includes('api key');

      res.status(500).json({
        error: isRlsOrAuth
          ? `Could not create institute record (${rawMessage}). Check that SUPABASE_SERVICE_ROLE_KEY in Secrets is your Supabase Secret key (sb_secret_... or service_role JWT), not the publishable key.`
          : `Could not create institute record: ${rawMessage}`,
      });
      return;
    }

    const { data: createdAuth, error: authError } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role: 'OWNER',
        institute_id: institute.id,
      },
    });

    if (authError || !createdAuth.user) {
      console.error('Owner auth user creation failed:', authError);
      await admin.from('institutes').delete().eq('id', institute.id);
      res.status(400).json({
        error: authError?.message || 'Unable to create owner authentication account.',
      });
      return;
    }

    const ownerLoginId = 'OWN-001';
    const { error: profileError } = await admin.from('profiles').insert({
      id: createdAuth.user.id,
      institute_id: institute.id,
      role: 'OWNER',
      login_id: ownerLoginId,
      auth_email: normalizedEmail,
      full_name: fullName,
      phone,
      is_active: true,
    });

    if (profileError) {
      console.error('Owner profile creation failed:', profileError);
      await admin.auth.admin.deleteUser(createdAuth.user.id);
      await admin.from('institutes').delete().eq('id', institute.id);
      res.status(500).json({ error: `Unable to create owner profile: ${profileError.message}` });
      return;
    }

    await admin.from('audit_logs').insert({
      institute_id: institute.id,
      actor_profile_id: createdAuth.user.id,
      actor_role: 'OWNER',
      action: 'BOOTSTRAP_OWNER',
      entity_type: 'profiles',
      entity_id: createdAuth.user.id,
      after_data: { login_id: ownerLoginId, full_name: fullName, institute_name: instituteName },
    });

    const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (signInError || !signInData.session) {
      res.status(201).json({
        created: true,
        message: 'Owner account created. Please sign in on the Owner Login tab.',
      });
      return;
    }

    res.status(201).json({
      accessToken: signInData.session.access_token,
      refreshToken: signInData.session.refresh_token,
      expiresAt: signInData.session.expires_at ?? 0,
      user: {
        id: createdAuth.user.id,
        instituteId: institute.id,
        role: 'OWNER' as UserRole,
        loginId: ownerLoginId,
        fullName,
        phone,
        email: normalizedEmail,
        isActive: true,
        institute,
      },
    });
  } catch (err) {
    console.error('Owner bootstrap error:', err);
    res.status(500).json({ error: 'Unexpected error creating owner account.' });
  }
});

authRouter.post('/login', async (req, res) => {
  const admin = getSupabaseAdmin();
  const authClient = createSupabaseAuthClient();
  if (!admin || !authClient) {
    res.status(503).json({
      error: 'Supabase connection is not configured yet. Add your Supabase environment variables first.',
    });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.',
    });
    return;
  }

  const { portalRole, identifier, password } = parsed.data;
  const trimmedIdentifier = identifier.trim();
  const normalizedId = normalizeLoginId(trimmedIdentifier);
  const lowerIdentifier = trimmedIdentifier.toLowerCase();

  try {
    let profileQuery = await admin
      .from('profiles')
      .select(
        'id, institute_id, role, login_id, auth_email, full_name, phone, is_active, institutes ( id, name, slug, timezone, phone, email, address )',
      )
      .eq('login_id', normalizedId)
      .maybeSingle();

    if (!profileQuery.data && lowerIdentifier.includes('@')) {
      profileQuery = await admin
        .from('profiles')
        .select(
          'id, institute_id, role, login_id, auth_email, full_name, phone, is_active, institutes ( id, name, slug, timezone, phone, email, address )',
        )
        .eq('auth_email', lowerIdentifier)
        .maybeSingle();
    }

    const profileRow = profileQuery.data;
    if (!profileRow) {
      res.status(401).json({ error: 'Invalid credentials. Please check your ID and password.' });
      return;
    }

    if (!profileRow.is_active) {
      res.status(403).json({ error: 'This account is inactive. Contact your institute owner.' });
      return;
    }

    if (profileRow.role !== portalRole) {
      res.status(403).json({
        error: `This account is registered for the ${profileRow.role.toLowerCase()} portal, not the ${portalRole.toLowerCase()} login.`,
      });
      return;
    }

    const { data: authData, error: signInError } = await authClient.auth.signInWithPassword({
      email: profileRow.auth_email,
      password,
    });

    if (signInError || !authData.session || !authData.user) {
      res.status(401).json({ error: 'Invalid credentials. Please check your ID and password.' });
      return;
    }

    const instituteRaw = Array.isArray(profileRow.institutes)
      ? profileRow.institutes[0]
      : profileRow.institutes;

    if (!instituteRaw) {
      res.status(403).json({ error: 'Institute configuration not found.' });
      return;
    }

    res.json({
      accessToken: authData.session.access_token,
      refreshToken: authData.session.refresh_token,
      expiresAt: authData.session.expires_at ?? 0,
      user: {
        id: profileRow.id,
        instituteId: profileRow.institute_id,
        role: profileRow.role as UserRole,
        loginId: profileRow.login_id,
        fullName: profileRow.full_name,
        phone: profileRow.phone,
        email: authData.user.email ?? null,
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
      },
    });
  } catch (err) {
    console.error('Login failed:', err);
    res.status(500).json({ error: 'Sign-in service failed. Please try again.' });
  }
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

authRouter.post('/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
  const admin = getSupabaseAdmin();
  const authClient = createSupabaseAuthClient();
  if (!admin || !authClient || !req.authUser || !req.authEmail) {
    res.status(503).json({ error: 'Authentication service unavailable.' });
    return;
  }

  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid password payload.',
    });
    return;
  }

  const { currentPassword, newPassword } = parsed.data;
  try {
    const { error: verifyError } = await authClient.auth.signInWithPassword({
      email: req.authEmail,
      password: currentPassword,
    });
    if (verifyError) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(req.authUser.id, {
      password: newPassword,
    });
    if (updateError) {
      res.status(400).json({ error: updateError.message || 'Unable to update password.' });
      return;
    }

    await admin.from('audit_logs').insert({
      institute_id: req.authUser.instituteId,
      actor_profile_id: req.authUser.id,
      actor_role: req.authUser.role,
      action: 'CHANGE_PASSWORD',
      entity_type: 'profiles',
      entity_id: req.authUser.id,
    });

    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

authRouter.post('/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.json({ ok: true, userId: req.authUser?.id ?? null });
});
