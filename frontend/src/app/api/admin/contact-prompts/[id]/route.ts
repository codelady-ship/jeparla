import { USING_MOCK } from "@/lib/api";
import { adminCall } from "@/lib/admin/live";
import { notFound, readAdmin, readId } from "@/lib/admin/server";
import { promptSchema } from "@/lib/admin/settings";

/** PUT /api/v1/admin/contact-prompts/{id} (#361): the whole question with its answers. Demo: nothing is stored. */
export async function PUT(request: Request, ctx: RouteContext<"/api/admin/contact-prompts/[id]">) {
  const read = await readAdmin(request, promptSchema, { live: true });
  if (read instanceof Response) return read;
  const id = readId((await ctx.params).id);
  if (id === null) return notFound();
  if (!USING_MOCK)
    return adminCall(request, `/admin/contact-prompts/${id}`, { method: "PUT", body: read.data });
  const at = Date.now();
  const options = read.data.options.map((o, i) => ({ ...o, id: o.id ?? at + i }));
  return Response.json({ id, ...read.data, options });
}
