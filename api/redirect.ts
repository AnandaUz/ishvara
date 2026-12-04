export const config = {
  runtime: "edge",
};

interface EdgeRedirectItem {
  targetUrl: string;
  projectId: number;
}

interface EdgeContext {
  waitUntil: (promise: Promise<unknown>) => void;
}

async function readEdgeRedirect(slug: string): Promise<EdgeRedirectItem | null> {
  const edgeConfigUrl = (process.env.EDGE_CONFIG || process.env.GLOBAL_CONFIG)?.trim();
  if (!edgeConfigUrl) return null;

  try {
    const parsed = new URL(edgeConfigUrl);
    const token = parsed.searchParams.get("token");
    const basePath = parsed.pathname.replace(/\/+$/, "");
    const itemUrl = `${parsed.origin}${basePath}/item/${encodeURIComponent(slug)}${
      token ? `?token=${encodeURIComponent(token)}` : ""
    }`;

    const res = await fetch(itemUrl, { cache: "no-store" });
    if (!res.ok) return null;

    const data = (await res.json()) as Partial<EdgeRedirectItem> | null;
    if (!data?.targetUrl || !data?.projectId) return null;
    return { targetUrl: data.targetUrl, projectId: Number(data.projectId) };
  } catch {
    return null;
  }
}

async function sendTrackEvent(
  req: Request,
  slug: string,
  item: EdgeRedirectItem,
  query: string,
): Promise<void> {
  const serverUrl = (
    process.env.ISHVARA_SERVER_URL ||
    process.env.VITE_API_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  if (!serverUrl) return;

  const secret = process.env.REDIRECT_TRACK_SECRET?.trim();
  const forwardedFor = req.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || undefined;

  try {
    await fetch(`${serverUrl}/api/redirects/track`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(secret && { "x-redirect-secret": secret }),
      },
      body: JSON.stringify({
        slug,
        projectId: item.projectId,
        userAgent: req.headers.get("user-agent") || undefined,
        referer: req.headers.get("referer") || undefined,
        ip,
        query: query || undefined,
      }),
    });
  } catch (err) {
    console.error("[EdgeRedirect] track error:", err);
  }
}

export default async function handler(req: Request, context: EdgeContext): Promise<Response> {
  const url = new URL(req.url);
  const slug = (url.searchParams.get("slug") || "").trim().toLowerCase();

  if (!slug) {
    return new Response("Redirect slug not specified", { status: 400 });
  }

  const item = await readEdgeRedirect(slug);
  if (!item) {
    return new Response("Redirect not found", { status: 404 });
  }

  const rawParams = new URLSearchParams(url.search);
  rawParams.delete("slug");
  const query = rawParams.toString();

  context.waitUntil(sendTrackEvent(req, slug, item, query));

  return new Response(null, {
    status: 302,
    headers: {
      Location: item.targetUrl,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
