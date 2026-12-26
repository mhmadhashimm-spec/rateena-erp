import { route } from "@/lib/api";
import { listBackups } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";
export const GET = route(async () => ({ rows: listBackups() }), { perm: "admin.read" });
