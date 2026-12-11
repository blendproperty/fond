import {cookies} from 'next/headers';
import {ADMIN_COOKIE,adminRole,isValidAdminToken} from './admin-auth';
import {teamSession} from './team';
import {document} from './management';

export function canManageOrderIntake(admin: Awaited<ReturnType<typeof currentAdmin>>) {
  if (!admin) return false;
  if (admin.role === 'owner' || admin.role === 'super-admin') return true;
  return admin.role === 'manager' &&
    (admin.actor === document<string | null>('order-intake-manager', null) ||
     document<string[]>('order-intake-additional-managers', []).includes(admin.actor));
}

export async function currentAdmin(){
  const token=(await cookies()).get(ADMIN_COOKIE)?.value;
  if(!isValidAdminToken(token))return null;
  const member=teamSession(token);
  return {actor:member?`team:${member.id}`:'shared-admin',role:adminRole(token)};
}
