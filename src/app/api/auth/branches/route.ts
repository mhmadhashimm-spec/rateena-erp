import { route } from "@/lib/api";
import { q } from "@/lib/sql";

export const dynamic = "force-dynamic";

/** Public list of active branches for the pre-sign-in branch picker. */
export const GET = route(async () => {
  const rows = await q(
    "SELECT id, code, name, name_ar, is_hq FROM branches WHERE is_active ORDER BY is_hq DESC, sort_order, id");
  return { branches: rows };
}, { anon: true });
