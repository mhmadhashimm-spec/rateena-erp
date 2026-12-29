import { route, ApiError } from "@/lib/api";
import { q } from "@/lib/sql";
import { can } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Cash/bank accounts for payment pickers. Sellers recording quick cash sales
 * don't hold finance permissions, so this minimal endpoint (id/code/name/
 * subtype only) is available to anyone who can create sales or payments.
 */
export const GET = route(async ({ user }) => {
  if (!can(user, "sales.create") && !can(user, "finance.create")) throw new ApiError(403, "Forbidden", "forbidden");
  const rows = await q(
    "SELECT id, code, name, name_ar, subtype FROM accounts WHERE subtype IN ('cash','bank') ORDER BY code");
  return { accounts: rows };
});
