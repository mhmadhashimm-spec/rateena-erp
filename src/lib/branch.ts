import { q1, num, type Db } from "@/lib/sql";
import { ApiError } from "@/lib/auth";
import { bad } from "@/lib/posting";
import { getFxRates, convertPrice } from "@/lib/fx";

/**
 * Branch model (Phase 1 — branches):
 * - Users with an HQ role (super_admin / owner / general_manager) are NOT
 *   branch-scoped: they see every branch. Their login branch choice is only
 *   a display context (recorded on the session).
 * - Everyone else is scoped to ONE branch: their home branch (users.branch_id)
 *   if set, otherwise the branch chosen at login (sessions.branch_id).
 *   Server-side enforcement lives here + crud.ts + actions.ts — the login
 *   branch picker alone is never trusted.
 * - Sales documents (quotes/orders/invoices/proformas) are STRICT: a scoped
 *   user only sees rows of their own branch (NULL branch = HQ/global, hidden).
 * - Customers & warehouses are SHARED: NULL branch rows stay visible to all
 *   staff; assigning a branch locks the row to that branch (+ HQ roles).
 * - Pricing: holders of the "*" permission (super_admin/owner) are unlimited.
 *   Everyone else may not go BELOW the product list price, and may exceed it
 *   by at most users.price_increase_pct percent (set per-seller by the admin).
 *   Free/manual lines (no product) are unlimited-users only.
 */
export const HQ_ROLES = ["super_admin", "owner", "general_manager"];
export const isHqRole = (roleKey: string) => HQ_ROLES.includes(roleKey);

export interface BranchUser {
  id: number; name: string; roleKey?: string; perms?: string[];
  branchId?: number | null; sessionBranchId?: number | null; priceIncreasePct?: number | null;
}

export const effectiveBranch = (u: BranchUser): number | null => u.sessionBranchId ?? u.branchId ?? null;
export const isBranchScoped = (u: BranchUser): boolean => !!u.roleKey && !isHqRole(u.roleKey) && effectiveBranch(u) != null;
export const scopedBranchId = (u: BranchUser): number | null => (isBranchScoped(u) ? effectiveBranch(u) : null);
export const priceUnlimited = (u: BranchUser): boolean => !!u.perms?.includes("*");

export interface PriceBand { floor: number | null; cap: number | null; pct: number }
export function priceBand(u: BranchUser, listPrice: number): PriceBand {
  if (priceUnlimited(u)) return { floor: null, cap: null, pct: 0 };
  const pct = Math.max(0, num(u.priceIncreasePct ?? 0));
  return { floor: listPrice, cap: Math.round(listPrice * (1 + pct / 100) * 100) / 100, pct };
}

export async function branchById(c: Db, id: number | null | undefined) {
  if (!id) return null;
  return q1("SELECT id, code, name, name_ar, is_hq, is_active, sort_order FROM branches WHERE id=$1", [id], c);
}

/** Resolves + validates the branch chosen at login. Returns the branch id to stamp on the session. */
export async function resolveLoginBranch(c: Db, userRow: any, requested: unknown): Promise<number | null> {
  const reqId = requested == null || requested === "" ? null : parseInt(String(requested), 10);
  const home: number | null = userRow.branchId ?? null;
  // Branch-bound roles (everyone except HQ roles) must belong to a home
  // branch: without one they could pick ANY branch at sign-in and roam.
  if (!isHqRole(userRow.roleKey) && home == null)
    throw new ApiError(403, "هذا الحساب غير مرتبط بفرع — تواصل مع الإدارة لربط حسابك بفرعك قبل الدخول", "branch_unbound");
  if (reqId != null) {
    if (!Number.isFinite(reqId) || reqId <= 0) throw bad("Invalid branch selection");
    const b = await branchById(c, reqId);
    if (!b || !b.isActive) throw new ApiError(404, "Selected branch not found", "branch_not_found");
    if (home != null && reqId !== home && !isHqRole(userRow.roleKey)) {
      const hb = await branchById(c, home);
      throw new ApiError(403, `هذا الحساب مرتبط بفرع «${hb?.nameAr ?? hb?.name ?? ""}» فقط — اختر فرعك عند تسجيل الدخول`, "branch_mismatch");
    }
    return reqId;
  }
  return home;
}

/** Strict/shared visibility check for a single row. Throws 403 when a scoped user reaches outside their branch. */
export function assertCanSeeBranch(u: BranchUser, rowBranchId: number | null | undefined, mode: "strict" | "shared") {
  const b = scopedBranchId(u);
  if (b == null) return;
  const rb = rowBranchId ?? null;
  if (mode === "strict" ? rb !== b : (rb != null && rb !== b))
    throw new ApiError(403, "This record belongs to another branch", "branch_forbidden");
}

/** Branch id to stamp on a NEW document created by this user. Scoped users are forced to their branch. */
export function stampBranch(u: BranchUser, explicit?: number | null): number | null {
  const scoped = scopedBranchId(u);
  const exp = explicit == null ? null : Number(explicit);
  if (scoped != null) {
    if (exp != null && exp !== scoped) throw new ApiError(403, "You can only create documents in your own branch", "branch_forbidden");
    return scoped;
  }
  return exp != null && Number.isFinite(exp) ? exp : null;
}

/** Warehouse access for stock-moving operations: scoped users need their branch's (or an unassigned/shared) warehouse. */
export async function assertWarehouseAccess(c: Db, u: BranchUser, warehouseId: number) {
  const w = await q1("SELECT id, branch_id, name FROM warehouses WHERE id=$1", [warehouseId], c);
  if (!w) throw new ApiError(404, "Warehouse not found");
  const scoped = scopedBranchId(u);
  if (scoped != null && w.branchId != null && w.branchId !== scoped)
    throw new ApiError(403, `Warehouse "${w.name}" belongs to another branch`, "branch_forbidden");
  return w;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Validates sales lines against the acting user's price band and attaches the
 * current list price snapshot (listPrice) to each product line.
 * Returns the sum of list-price floors (Σ list×qty over product lines) so the
 * caller can also police the header-level discount.
 */
export async function assertPriceBand(c: Db, u: BranchUser, lines: any[]): Promise<{ floorsTotal: number }> {
  const unlimited = priceUnlimited(u);
  const rates = await getFxRates(c);
  let floorsTotal = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const qty = num(l.quantity), price = num(l.unitPrice), disc = num(l.discountPct);
    if (!l.productId) {
      if (!unlimited) throw new ApiError(403, `Line ${i + 1}: free/manual lines can only be added by the admin`, "price_forbidden");
      continue;
    }
    const p = await q1("SELECT sku, name, sale_price, price_currency, is_active FROM products WHERE id=$1", [intId(l.productId)], c);
    if (!p) throw bad(`Line ${i + 1}: product not found`);
    // List price converted into document currency at today's board rate.
    const list = convertPrice(num(p.salePrice), p.priceCurrency, rates);
    l.listPrice = r2(list);
    floorsTotal += list * qty;
    if (unlimited) continue;
    const eff = price * (1 - disc / 100);
    const band = priceBand(u, list);
    const label = `Line ${i + 1} (${p.sku})`;
    if (eff < (band.floor ?? 0) - 0.005)
      throw bad(`${label}: effective price ${r2(eff)} is below the list price ${band.floor}. Sellers cannot sell below the list price.`);
    if (band.cap != null && eff > band.cap + 0.005)
      throw bad(`${label}: effective price ${r2(eff)} exceeds your allowed maximum ${band.cap} (list ${list} + ${band.pct}%). Ask the admin to raise your limit.`);
  }
  return { floorsTotal: r2(floorsTotal) };
}

function intId(v: any): number {
  const n = parseInt(String(v), 10);
  if (!Number.isFinite(n)) throw bad("Invalid product selection");
  return n;
}

/** Finds (or creates) the walk-in cash customer for a branch. Code: WALKIN-<branchId|HQ>. */
export async function walkinCustomer(c: Db, branchId: number | null): Promise<{ id: number; code: string }> {
  const code = `WALKIN-${branchId ?? "HQ"}`;
  const found = await q1("SELECT id, code FROM customers WHERE code=$1", [code], c);
  if (found) return found;
  const b = branchId ? await branchById(c, branchId) : null;
  const name = b ? `Cash customer — ${b.nameAr ?? b.name}` : "Cash customer — Head Office";
  const row = await q1(
    "INSERT INTO customers (code, name, type, status, source, branch_id) VALUES ($1,$2,'individual','active','walk_in',$3) RETURNING id, code",
    [code, name, branchId], c);
  return row;
}

// A branch-bound user (non-HQ role with a home branch) may only ever act
// in their own branch: return their branch id, or null when unrestricted.
export function boundBranchId(u: BranchUser | null | undefined): number | null {
  if (!u || isHqRole(u.roleKey ?? "")) return null;
  return u.branchId ?? null;
}

// Scope a query to the caller's branch (strict resources and any table that
// carries branch_id). Returns "" when the caller is unrestricted (HQ) or no
// user was supplied. `col` defaults to a bare branch_id column.
export function branchScopeWhere(u: BranchUser | null | undefined, col = "branch_id"): string {
  const b = boundBranchId(u);
  return b != null ? `${col} = ${b}` : "";
}
