import { USING_MOCK } from "@/lib/api";
import { adminCall } from "@/lib/admin/live";
import { readAdmin } from "@/lib/admin/server";
import { holidaySchema } from "@/lib/admin/settings";

/** POST /api/v1/admin/holidays (#360). Demo: checks the role and the form; nothing is stored. */
export async function POST(request: Request) {
  const read = await readAdmin(request, holidaySchema, { live: true });
  if (read instanceof Response) return read;
  if (!USING_MOCK) return adminCall(request, "/admin/holidays", { body: read.data, status: 201 });
  return Response.json({ id: Date.now(), ...read.data }, { status: 201 });
}
