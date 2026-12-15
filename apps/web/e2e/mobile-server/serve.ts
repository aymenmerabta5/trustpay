/**
 * Serves the Expo web export for the mobile Playwright project and proxies
 * `/api/*` to the Next app on the same origin.
 *
 * The mobile bundle is a static export, so the browser sees one origin
 * (http://localhost:8081): cookies stay host-scoped, there is no CORS
 * preflight, and the forwarded Origin matches Better Auth's trusted origin.
 */
import { join, normalize, sep } from "node:path";

const webUrl = process.env.E2E_WEB_URL ?? "http://localhost:3000";
const port = Number(process.env.E2E_MOBILE_PORT ?? 8081);
const appUrl = `http://localhost:${port}`;
const mobileDir = join(import.meta.dir, "../../../mobile");
const outputDir = join(mobileDir, "dist/e2e-web");
const markerPath = join(outputDir, ".e2e-build.json");

async function ensureWebExport(): Promise<void> {
  const marker = Bun.file(markerPath);
  if (await marker.exists()) {
    const previous = (await marker.json().catch(() => null)) as { appUrl?: string } | null;
    if (previous?.appUrl === appUrl) return;
  }
  console.log(`[e2e-mobile] exporting Expo web bundle for ${appUrl}`);
  const startedAt = Date.now();
  const build = Bun.spawn(
    [
      process.execPath,
      "x",
      "expo",
      "export",
      "--platform",
      "web",
      "--output-dir",
      "dist/e2e-web",
      "--clear",
    ],
    {
      cwd: mobileDir,
      env: { ...process.env, EXPO_PUBLIC_API_URL: appUrl, EXPO_PUBLIC_APP_URL: appUrl },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  const code = await build.exited;
  const index = Bun.file(join(outputDir, "index.html"));
  const fresh = (await index.exists()) && (await index.stat()).mtimeMs >= startedAt - 2_000;
  if (code !== 0 && !fresh) throw new Error(`expo export failed with exit code ${code}`);
  if (code !== 0)
    console.warn(`[e2e-mobile] expo export exited ${code} after writing a fresh bundle`);
  await Bun.write(markerPath, JSON.stringify({ appUrl }));
}

await ensureWebExport();

const webOrigin = new URL(webUrl).origin;

async function proxy(request: Request, url: URL): Promise<Response> {
  const target = new URL(url.pathname + url.search, webOrigin);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");
  headers.set("origin", webOrigin);
  const referer = headers.get("referer");
  if (referer) {
    try {
      const parsed = new URL(referer);
      headers.set("referer", new URL(parsed.pathname + parsed.search, webOrigin).toString());
    } catch {
      headers.delete("referer");
    }
  }
  const init: RequestInit = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }
  let response: Response;
  try {
    response = await fetch(target, init);
  } catch (error) {
    return Response.json(
      { error: `e2e proxy could not reach ${target.origin}`, detail: String(error) },
      { status: 502 },
    );
  }
  const responseHeaders = new Headers(response.headers);
  // fetch already decoded the body, so the original framing headers no longer apply.
  responseHeaders.delete("content-encoding");
  responseHeaders.delete("content-length");
  responseHeaders.delete("transfer-encoding");
  const setCookies = response.headers.getSetCookie();
  if (setCookies.length > 0) {
    responseHeaders.delete("set-cookie");
    for (const cookie of setCookies) responseHeaders.append("set-cookie", cookie);
  }
  const location = responseHeaders.get("location");
  if (location?.startsWith(webOrigin)) {
    responseHeaders.set("location", appUrl + location.slice(webOrigin.length));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}

function staticFile(pathname: string): Response {
  const safePath = normalize(pathname)
    .replace(/^([/\\])+/, "")
    .replaceAll(sep, "/");
  const candidate = join(outputDir, safePath === "" ? "index.html" : safePath);
  if (!candidate.startsWith(outputDir)) return new Response("Not found", { status: 404 });
  const file = Bun.file(candidate);
  if (file.size > 0) return new Response(file, { headers: { "content-type": file.type } });
  const index = Bun.file(join(outputDir, "index.html"));
  return new Response(index, { headers: { "content-type": "text/html; charset=utf-8" } });
}

Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return proxy(request, url);
    return staticFile(decodeURIComponent(url.pathname));
  },
});

console.log(`[e2e-mobile] serving ${outputDir} on ${appUrl} (API proxy -> ${webOrigin})`);
