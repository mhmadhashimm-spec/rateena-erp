import { route } from "@/lib/api";
import { q } from "@/lib/sql";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const runId = parseInt(req.nextUrl.searchParams.get("runId") ?? "", 10);
  const rows = await q("SELECT p.*, e.code, e.name FROM payslips p JOIN employees e ON e.id=p.employee_id WHERE p.run_id=$1 ORDER BY e.name", [runId]);
  return { rows };
}, { perm: "hr.read" });
