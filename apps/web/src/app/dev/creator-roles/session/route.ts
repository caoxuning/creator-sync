import 'server-only';
import {createDevRolesHandler} from '../../roles/_server/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const handle = createDevRolesHandler({kind: 'creator'});
export const GET = handle;
export const POST = handle;
export const HEAD = handle;
export const OPTIONS = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
