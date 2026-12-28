import { SITE_URL } from "@/i18n/alternates";
import { api } from "@/lib/api";
import { buildLlmsTxt } from "@/lib/seo/llms";

// Plain-text guide for AI assistants (llmstxt.org): what Jeparla is and where things are.
export async function GET() {
  // Without the API the guide is still there, only the repair page is not promised.
  const stores = await api.listStores().catch(() => []);
  return new Response(buildLlmsTxt(SITE_URL, stores), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
