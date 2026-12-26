import { route } from "@/lib/api";
import { q } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  const users = await q("SELECT id, email, name, role_key, phone, is_active, grants, denies, last_login_at, failed_attempts, locked_until, created_at FROM users ORDER BY id");
  const roles = await q("SELECT key, name, name_ar, permissions, is_system FROM roles ORDER BY id");
  return { users, roles };
}, { perm: "admin.read" });
