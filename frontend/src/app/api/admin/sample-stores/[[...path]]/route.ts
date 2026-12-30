import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { sampleCall } from "@/lib/admin/samples";
import { notFound, readAdmin } from "@/lib/admin/server";
import { SAMPLES_TAG } from "@/lib/api/live";
import { forwardJson } from "@/lib/api/forward";

/** Longer than any page takes to render. */
const RENDERS_OVER_MS = 10_000;

/**
 * The sample store calls of the panel (#646), those in `sampleCall` and no others. The public pages are renewed at once:
 * a page that was hidden or deleted must not stay in the cache.
 */
async function pass(request: Request, ctx: RouteContext<"/api/admin/sample-stores/[[...path]]">) {
  const read = await readAdmin(request, z.unknown(), { live: true });
  if (read instanceof Response) return read;
  const method = request.method as "POST" | "PUT" | "DELETE";
  const path = sampleCall(method, (await ctx.params).path ?? []);
  if (path === null) return notFound();
  const answer = await forwardJson(request, path, {
    method,
    ...(method !== "DELETE" && { body: read.data ?? {} }),
    // Reading a large catalog PDF takes a while.
    timeoutMs: path.endsWith("/pdf") ? 60_000 : 30_000,
  });
  if (answer.ok) {
    revalidateTag(SAMPLES_TAG, { expire: 0 });
    // A page whose render began before this change and ends after it is kept as a fresh one: it goes too, once such
    // renders are over.
    after(async () => {
      await new Promise((done) => setTimeout(done, RENDERS_OVER_MS));
      revalidateTag(SAMPLES_TAG, { expire: 0 });
    });
  }
  // A take-over link is shown once and kept nowhere.
  answer.headers.set("Cache-Control", "no-store");
  return answer;
}

export { pass as DELETE, pass as POST, pass as PUT };
