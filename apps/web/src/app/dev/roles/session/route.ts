import 'server-only';
import { createDevRolesHandler } from '../_server/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const handle = createDevRolesHandler();
export const GET = handle;
export const POST = handle;
// Keep Next's automatic HEAD/OPTIONS responses from advertising a disabled dev route.
export const HEAD = handle;
export const OPTIONS = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
