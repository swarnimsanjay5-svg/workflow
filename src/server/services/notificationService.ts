import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserRole } from '../../shared/types.js';

export async function createNotification(
  admin: SupabaseClient,
  params: {
    instituteId: string;
    recipientProfileId: string;
    recipientRole: UserRole;
    type: string;
    title: string;
    message: string;
    linkPath?: string;
  },
): Promise<void> {
  await admin.from('notifications').insert({
    institute_id: params.instituteId,
    recipient_profile_id: params.recipientProfileId,
    recipient_role: params.recipientRole,
    type: params.type,
    title: params.title,
    message: params.message,
    link_path: params.linkPath ?? null,
    is_read: false,
  });
}

export async function notifyInstituteOwners(
  admin: SupabaseClient,
  params: {
    instituteId: string;
    type: string;
    title: string;
    message: string;
    linkPath?: string;
  },
): Promise<void> {
  const { data: owners } = await admin
    .from('profiles')
    .select('id')
    .eq('institute_id', params.instituteId)
    .eq('role', 'OWNER')
    .eq('is_active', true);

  if (!owners || owners.length === 0) return;

  await admin.from('notifications').insert(
    owners.map((owner) => ({
      institute_id: params.instituteId,
      recipient_profile_id: owner.id,
      recipient_role: 'OWNER',
      type: params.type,
      title: params.title,
      message: params.message,
      link_path: params.linkPath ?? '/owner',
      is_read: false,
    })),
  );
}

export async function notifyBatchStudents(
  admin: SupabaseClient,
  params: {
    instituteId: string;
    batchId: string;
    type: string;
    title: string;
    message: string;
    linkPath?: string;
  },
): Promise<void> {
  const { data: enrollments } = await admin
    .from('batch_students')
    .select('students ( profile_id )')
    .eq('institute_id', params.instituteId)
    .eq('batch_id', params.batchId)
    .eq('is_active', true);

  if (!enrollments || enrollments.length === 0) return;

  const profileIds = new Set<string>();
  for (const row of enrollments) {
    const student = Array.isArray(row.students) ? row.students[0] : row.students;
    if (student?.profile_id) {
      profileIds.add(student.profile_id);
    }
  }

  if (profileIds.size === 0) return;

  await admin.from('notifications').insert(
    Array.from(profileIds).map((profileId) => ({
      institute_id: params.instituteId,
      recipient_profile_id: profileId,
      recipient_role: 'STUDENT',
      type: params.type,
      title: params.title,
      message: params.message,
      link_path: params.linkPath ?? '/student',
      is_read: false,
    })),
  );
}

export async function recordAuditLog(
  admin: SupabaseClient,
  params: {
    instituteId: string;
    actorProfileId: string;
    actorRole: UserRole;
    action: string;
    entityType: string;
    entityId?: string | null;
    beforeData?: Record<string, unknown> | null;
    afterData?: Record<string, unknown> | null;
    reason?: string | null;
  },
): Promise<void> {
  await admin.from('audit_logs').insert({
    institute_id: params.instituteId,
    actor_profile_id: params.actorProfileId,
    actor_role: params.actorRole,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    before_data: params.beforeData ?? null,
    after_data: params.afterData ?? null,
    reason: params.reason ?? null,
  });
}
