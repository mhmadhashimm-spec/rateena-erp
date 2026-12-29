import { route, ApiError } from "@/lib/api";
import { getRes, optionRows } from "@/lib/crud";

export const dynamic = "force-dynamic";

export const GET = route(async ({ req, params, user }) => {
  const r = getRes(params.resource);
  if (r.module === "admin" && r.key !== "users" && r.key !== "branches") throw new ApiError(403, "Forbidden", "forbidden");
  const sp = req.nextUrl.searchParams;
  const ids = sp.get("ids")?.split(",").map((x) => parseInt(x, 10)).filter(Number.isFinite) ?? null;
  return { options: await optionRows(r, sp.get("q") ?? "", ids, user) };
});
