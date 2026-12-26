import { route } from "@/lib/api";
import { q } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async () => ({ rows: await q("SELECT id, name, entity_type, min_amount, steps, is_active FROM approval_flows ORDER BY entity_type, min_amount") }), { perm: "admin.read" });
