import { USING_MOCK } from "@/lib/api";
import { adminCall } from "@/lib/admin/live";
import { readSession } from "@/lib/auth/server";

const unavailable = () => Response.json({ errors: { form: "unavailable" } }, { status: 503 });

/**
 * Demo showcase (#320), on the real API only: GET reads how many demo stores and products are
 * loaded, POST loads the showcase, DELETE removes all of it. The backend checks the ADMIN role
 * and writes DEMO_SHOWCASE_LOADED / DEMO_SHOWCASE_REMOVED to the audit log.
 */
async function forward(request: Request, method: "GET" | "POST" | "DELETE") {
  if (USING_MOCK) return unavailable();
  const session = await readSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (session.role !== "ADMIN") return Response.json({ error: "forbidden" }, { status: 403 });
  return adminCall(request, "/admin/demo-showcase", { method });
}

export const GET = (request: Request) => forward(request, "GET");
export const POST = (request: Request) => forward(request, "POST");
export const DELETE = (request: Request) => forward(request, "DELETE");
