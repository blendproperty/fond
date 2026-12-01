import type { Metadata } from 'next';
import {TeamPortal} from '@/components/team-portal';
import {hubEnabled} from '@/lib/hub-config';
import { AdminPanel } from '@/components/admin-panel';

export const metadata: Metadata = { title: 'Midpoint Hub Team', robots: { index: false, follow: false } };

export default async function AdminPage({searchParams}:{searchParams:Promise<{section?:string}>}) {
  const {section}=await searchParams;
  const initialSection=section==='loyalty'||section==='notifications'?section:undefined;
  return hubEnabled()?<TeamPortal initialSection={initialSection}/>:<AdminPanel initialSection={initialSection}/>;
}
