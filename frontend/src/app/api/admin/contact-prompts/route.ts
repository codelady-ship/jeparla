import { USING_MOCK } from "@/lib/api";
import { adminCall } from "@/lib/admin/live";
import { readAdmin } from "@/lib/admin/server";
import { promptSchema } from "@/lib/admin/settings";

/** POST /api/v1/admin/contact-prompts (#361). Demo: checks the role and the form; nothing is stored. */
export async function POST(request: Request) {
  const read = await readAdmin(request, promptSchema, { live: true });
  if (read instanceof Response) return read;
  if (!USING_MOCK)
    return adminCall(request, "/admin/contact-prompts", { body: read.data, status: 201 });
  const at = Date.now();
  const options = read.data.options.map((o, i) => ({ ...o, id: o.id ?? at + i + 1 }));
  return Response.json({ id: at, ...read.data, options }, { status: 201 });
}
