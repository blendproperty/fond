import {canManageOrderIntake,currentAdmin} from '@/lib/admin-request';
import {saveDocument,settings} from '@/lib/management';
import {validRequestOrigin} from '@/lib/request-origin';

const headers = {'Cache-Control': 'no-store'};

export async function GET() {
  if (!canManageOrderIntake(await currentAdmin())) {
    return Response.json({message: 'Order intake permission required.'}, {status: 403, headers});
  }
  return Response.json({orderingEnabled: settings().orderingEnabled}, {headers});
}

export async function POST(request: Request) {
  const admin = await currentAdmin();
  if (!validRequestOrigin(request) || !admin || !canManageOrderIntake(admin)) {
    return Response.json({message: 'Order intake permission required.'}, {status: 403, headers});
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.orderingEnabled !== 'boolean' || Object.keys(body).length !== 1) {
    return Response.json({message: 'Choose whether to accept new orders.'}, {status: 400, headers});
  }

  const current = settings();
  if (current.orderingEnabled !== body.orderingEnabled) {
    saveDocument('trading', {...current, orderingEnabled: body.orderingEnabled}, admin.actor);
  }
  return Response.json({orderingEnabled: body.orderingEnabled}, {headers});
}
