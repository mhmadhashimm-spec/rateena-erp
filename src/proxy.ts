import { NextRequest, NextResponse } from "next/server";
import { isProductionMode } from "@/lib/production";

/**
 * Session-token landing shim.
 *
 * Normal flow: login sets the httpOnly `sid` cookie and everything works.
 * Fallback flow (browsers that drop cookies inside embedded preview iframes):
 * login lands on `/dashboard?sidt=<token>`. This proxy forwards the token as
 * an `x-sidt` request header (read by getCurrentUser in src/lib/auth.ts) and
 * also tries to set the cookie for subsequent requests. The client AppShell
 * saves the token to localStorage and strips it from the visible URL.
 */
export default function proxy(req: NextRequest) {
  const sidt = req.nextUrl.searchParams.get("sidt");
  const headers = new Headers(req.headers);
  if (sidt && !isProductionMode()) {
    console.log(JSON.stringify({ at: "proxy-sidt", path: req.nextUrl.pathname, proto: req.headers.get("x-forwarded-proto"), host: req.headers.get("x-forwarded-host") ?? req.headers.get("host") }));
    headers.set("x-sidt", sidt);
  }
  const res = NextResponse.next({ request: { headers } });
  if (!req.nextUrl.pathname.startsWith("/api/")) res.headers.set("Cache-Control", "no-store");
  // Production: the sidt fallback channel is fully disabled (cookie-only auth).
  if (isProductionMode()) return res;
  if (!sidt) {
    // Replenish the JS-readable sidt cookie from any authenticated API call
    // so a later realm reset (reload/bfcache) can recover the token from it.
    const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (bearer) {
      const host2 = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
      const proto2 = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
      const secure2 = proto2 === "https" || host2.includes(".e2b.app") || /proto=https/i.test(req.headers.get("forwarded") ?? "");
      res.cookies.set("sidt", bearer, { httpOnly: false, path: "/", maxAge: 12 * 3600, sameSite: secure2 ? "none" : "lax", secure: secure2, partitioned: secure2 });
    }
    return res;
  }

  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const proto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const secure = proto === "https" || host.includes(".e2b.app") || /proto=https/i.test(req.headers.get("forwarded") ?? "");
  res.cookies.set("sid", sidt, {
    httpOnly: true,
    path: "/",
    maxAge: 12 * 3600,
    sameSite: secure ? "none" : "lax",
    secure,
    partitioned: secure,
  });
  // JS-readable copy: survives realm resets where localStorage is blocked in
  // embedded iframes; getSessionToken() reads it back and sends Bearer.
  res.cookies.set("sidt", sidt, { httpOnly: false, path: "/", maxAge: 12 * 3600, sameSite: secure ? "none" : "lax", secure, partitioned: secure });
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
