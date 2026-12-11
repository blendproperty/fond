import {canManageOrderIntake,currentAdmin} from '@/lib/admin-request';
import {cafeOrderPause,DEFAULT_CAFE_PAUSE_REASON,saveDocument,shisanyamaOrderPause} from '@/lib/management';
import {validRequestOrigin} from '@/lib/request-origin';

const headers = {'Cache-Control': 'no-store'};

export async function GET() {
  if (!canManageOrderIntake(await currentAdmin())) {
    return Response.json({message: 'Outlet ordering permission required.'}, {status: 403, headers});
  }
  return Response.json({cafe:cafeOrderPause(),shisanyama:shisanyamaOrderPause()}, {headers});
}

export async function POST(request: Request) {
  const admin = await currentAdmin();
  if (!validRequestOrigin(request) || !admin || !canManageOrderIntake(admin)) {
    return Response.json({message: 'Outlet ordering permission required.'}, {status: 403, headers});
  }
  const body = await request.json().catch(() => null);
  if (!['cafe','shisanyama'].includes(body?.outlet) || typeof body?.paused !== 'boolean' || typeof body.reason !== 'string' ||
      body.reason.length > 200 || Object.keys(body).length !== 3) {
    return Response.json({message: 'Choose an outlet and ordering status and use up to 200 characters for the reason.'}, {status: 400, headers});
  }

  const cafe=body.outlet==='cafe';
  const defaultReason=cafe?DEFAULT_CAFE_PAUSE_REASON:'Shisanyama is temporarily not taking online orders.';
  const next = {paused:body.paused,reason:body.paused?(body.reason.trim() || defaultReason):''};
  const current = cafe?cafeOrderPause():shisanyamaOrderPause();
  if (current.paused !== next.paused || current.reason !== next.reason) {
    saveDocument(cafe?'cafe-order-pause':'shisanyama-order-pause', next, admin.actor);
  }
  return Response.json(next, {headers});
}
