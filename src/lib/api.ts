import { NextRequest } from "next/server";
import { ApiError, getCurrentUser, can, type SessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/security";

export { ApiError };

export interface Ctx {
  req: NextRequest; user: SessionUser; params: Record<string, string>; body: any; ip: string;
}
type Opts = { perm?: string | ((c: Ctx) => string); anon?: boolean };

export function route(handler: (c: Ctx) => Promise<unknown>, opts: Opts = {}) {
  return async (req: NextRequest, rc: { params: Promise<Record<string, string>> }) => {
    const started = Date.now();
    try {
      const params = (await rc?.params) ?? {};
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        // A Bearer token is not ambient credentials and cannot be attached by a
        // cross-site form/fetch without a CORS preflight, so it is CSRF-safe.
        const hasBearer = (req.headers.get("authorization") ?? "").toLowerCase().startsWith("bearer ");
        if (!hasBearer && req.headers.get("sec-fetch-site") === "cross-site") throw new ApiError(403, "Cross-site request blocked", "csrf");
      }
      const user = (opts.anon ? null : await getCurrentUser()) as SessionUser;
      if (!opts.anon && !user) {
        console.log(JSON.stringify({ at: "api-401", path: req.nextUrl.pathname, hasCookie: !!req.headers.get("cookie")?.includes("sid="), hasSidt: !!req.headers.get("x-sidt"), hasBearer: !!req.headers.get("authorization"), fetchSite: req.headers.get("sec-fetch-site") }));
        throw new ApiError(401, "Authentication required", "unauthenticated");
      }
      if (user && !rateLimit(`api:${user.id}`, 1200, 60_000)) throw new ApiError(429, "Too many requests. Please slow down.", "rate_limited");
      let body: any = null;
      if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && (req.headers.get("content-type") ?? "").includes("json")) {
        const raw = await req.text();
        try { body = raw.trim() ? JSON.parse(raw) : {}; } catch { throw new ApiError(400, "Invalid JSON body", "bad_json"); }
      }
      const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
      const ctx: Ctx = { req, user, params, body, ip };
      if (opts.perm) {
        const p = typeof opts.perm === "function" ? opts.perm(ctx) : opts.perm;
        if (!can(user, p)) throw new ApiError(403, "You do not have permission: " + p, "forbidden");
      }
      const out = await handler(ctx);
      if (out instanceof Response) return out;
      return Response.json(out ?? { ok: true });
    } catch (e: any) {
      if (e instanceof ApiError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
      if (e?.code === "23505") return Response.json({ error: "Duplicate value: a record with the same unique value already exists", code: "duplicate", detail: e.detail }, { status: 409 });
      if (e?.code === "23503") return Response.json({ error: "Operation blocked: record is referenced by other records (or references a missing record)", code: "reference", detail: e.detail }, { status: 409 });
      if (e?.code === "23502") return Response.json({ error: "Missing required value: " + (e.column ?? ""), code: "required" }, { status: 400 });
      if (e?.code === "22P02" || e?.code === "22007" || e?.code === "22003") return Response.json({ error: "Invalid value format", code: "invalid" }, { status: 400 });
      console.error(JSON.stringify({ level: "error", at: new Date().toISOString(), method: req.method, url: req.url, ms: Date.now() - started, message: e?.message, stack: e?.stack?.split("\n").slice(0, 4) }));
      return Response.json({ error: "Internal server error", code: "internal" }, { status: 500 });
    }
  };
}

export const bad = (msg: string, code = "validation") => new ApiError(400, msg, code);
