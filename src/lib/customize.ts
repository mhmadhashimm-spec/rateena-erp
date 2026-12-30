// Self-customization shared definitions: custom fields + custom reports.
// Used by both client components and server code (no DB imports here).
import type { L2 } from "@/lib/i18n";

/** Record types (generic CRUD resources) that support custom fields. */
export const CUSTOM_ENTITY_KEYS = [
  "customers", "leads", "products", "suppliers", "employees", "projects",
  "warehouses", "contracts", "vehicles", "tickets", "installed_systems",
] as const;

export type CfType = "text" | "textarea" | "number" | "date" | "select" | "bool";
export const CF_TYPES: CfType[] = ["text", "textarea", "number", "date", "select", "bool"];
export const CF_TYPE_LABELS: Record<CfType, L2> = {
  text: ["Text", "نص"], textarea: ["Long text", "نص طويل"], number: ["Number", "رقم"],
  date: ["Date", "تاريخ"], select: ["Choice list", "قائمة اختيارات"], bool: ["Yes / No", "نعم / لا"],
};

export interface CustomFieldDef {
  id: number; entity: string; labelEn: string; labelAr: string; type: CfType;
  options: string[]; required: boolean; showInList: boolean; isActive: boolean; sort: number;
}
export const cfKey = (id: number) => `cf_${id}`;
export const cfIdOf = (key: string): number | null => {
  const m = /^cf_(\d+)$/.exec(key); return m ? Number(m[1]) : null;
};
export const cfLabel = (d: Pick<CustomFieldDef, "labelEn" | "labelAr">): L2 => [d.labelEn || d.labelAr, d.labelAr || d.labelEn];

export interface CfStored { text: string | null; number: number | null; date: string | null }

/** Validate + coerce one submitted custom-field value into storage columns. Throws Error with message on invalid input. */
export function validateCfValue(def: CustomFieldDef, v: any): CfStored {
  const label = def.labelAr || def.labelEn || "field";
  const empty = v === undefined || v === null || v === "";
  if (empty) {
    if (def.required) throw new Error(`${label} مطلوب`);
    return { text: null, number: null, date: null };
  }
  switch (def.type) {
    case "number": {
      const n = typeof v === "number" ? v : parseFloat(String(v));
      if (!Number.isFinite(n)) throw new Error(`${label}: يجب أن يكون رقمًا`);
      return { text: null, number: n, date: null };
    }
    case "date": {
      const s = String(v).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) throw new Error(`${label}: تاريخ غير صحيح`);
      return { text: null, number: null, date: s };
    }
    case "bool": {
      const b = v === true || v === "true" || v === 1 || v === "1";
      return { text: b ? "true" : "false", number: null, date: null };
    }
    case "select": {
      const s = String(v);
      if (def.options?.length && !def.options.includes(s)) throw new Error(`${label}: اختيار غير ضمن القائمة`);
      return { text: s, number: null, date: null };
    }
    default: {
      const s = String(v);
      if (s.length > 2000) throw new Error(`${label}: النص طويل جدًا`);
      return { text: s, number: null, date: null };
    }
  }
}

/** Convert a stored EAV row back to a display/JSON value for a def. */
export function cfStoredValue(def: { type: CfType }, row: any): any {
  const text = row.valueText ?? row.value_text, numV = row.valueNumber ?? row.value_number, dateV = row.valueDate ?? row.value_date;
  if (def.type === "number") return numV == null ? null : Number(numV);
  if (def.type === "date") return dateV ? String(dateV).slice(0, 10) : null;
  if (def.type === "bool") return text === "true";
  return text;
}

// ---------- Custom reports ----------
export interface ReportFilter { field: string; op: string; value?: string; value2?: string }
export interface CustomReportConfig {
  columns: string[];
  filters?: ReportFilter[];
  groupBy?: string;
  aggregate?: { fn: "sum" | "count" | "avg"; field?: string };
  chart?: "table" | "bar";
}
export const REPORT_OPS: { key: string; label: L2 }[] = [
  { key: "eq", label: ["equals", "يساوي"] },
  { key: "ne", label: ["not equals", "لا يساوي"] },
  { key: "contains", label: ["contains", "يحتوي"] },
  { key: "gte", label: ["from (≥)", "من (≥)"] },
  { key: "lte", label: ["up to (≤)", "حتى (≤)"] },
  { key: "between", label: ["between", "بين"] },
  { key: "empty", label: ["empty", "فارغ"] },
  { key: "notempty", label: ["not empty", "غير فارغ"] },
];
/** Resources excluded from the report builder (infrastructure / sensitive). */
export const REPORT_EXCLUDED = new Set([
  "users", "sessions", "mfa_challenges", "login_logs", "audit_logs",
  "approval_flows", "approval_requests", "sequences", "settings", "integrations",
  "message_outbox", "custom_field_defs", "custom_field_values", "custom_reports",
]);
