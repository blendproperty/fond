import {canManageOrderIntake,currentAdmin} from '@/lib/admin-request';
import {cafeOrderPause,DEFAULT_CAFE_PAUSE_REASON,saveDocument} from '@/lib/management';
import {validRequestOrigin} from '@/lib/request-origin';

const headers = {'Cache-Control': 'no-store'};

export async function GET() {
  if (!canManageOrderIntake(await currentAdmin())) {
    return Response.json({message: 'Café ordering permission required.'}, {status: 403, headers});
  }
  return Response.json(cafeOrderPause(), {headers});
}

export async function POST(request: Request) {
  const admin = await currentAdmin();
  if (!validRequestOrigin(request) || !admin || !canManageOrderIntake(admin)) {
    return Response.json({message: 'Café ordering permission required.'}, {status: 403, headers});
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.paused !== 'boolean' || typeof body.reason !== 'string' ||
      body.reason.length > 200 || Object.keys(body).length !== 2) {
    return Response.json({message: 'Choose a café ordering status and use up to 200 characters for the reason.'}, {status: 400, headers});
  }

  const next = {paused:body.paused,reason:body.paused?(body.reason.trim() || DEFAULT_CAFE_PAUSE_REASON):''};
  const current = cafeOrderPause();
  if (current.paused !== next.paused || current.reason !== next.reason) {
    saveDocument('cafe-order-pause', next, admin.actor);
  }
  return Response.json(next, {headers});
}
