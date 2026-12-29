import { q1, num, type Db } from "@/lib/sql";

/**
 * Exchange board (Phase 2): settings hold SDG per 1 USD (`usd_rate_sdg`) and
 * per 1 AED (`aed_rate_sdg`), updated manually in Admin > Settings.
 * Product prices are entered in their own currency (`products.price_currency`);
 * documents are stored in the company document currency (settings `currency`,
 * USD by default). Conversion goes via SDG:
 *   amount_doc = amount_price × rate(price) / rate(doc)
 * If either rate is 0 (board not set yet), the raw amount is used unchanged —
 * fully backward compatible with pre-FX data. Issued/posted documents never
 * change: they store the converted price from the day they were issued.
 * Editable (draft) documents reprice to today's board when reopened in the
 * UI (DocDetail scales each line by newList/storedList, preserving its
 * ratio over the list price), and product prices are always displayed
 * converted at today's rate (ResourceList Cell).
 */
export interface FxRates { usd: number; aed: number; doc: string; basis: string }

export async function getFxRates(c: Db): Promise<FxRates> {
  const [u, a, cur, bas] = await Promise.all([
    q1("SELECT value FROM settings WHERE key='usd_rate_sdg'", [], c),
    q1("SELECT value FROM settings WHERE key='aed_rate_sdg'", [], c),
    q1("SELECT value FROM settings WHERE key='currency'", [], c),
    q1("SELECT value FROM settings WHERE key='fx_basis'", [], c),
  ]);
  const basis = String(bas?.value ?? "per").toUpperCase();
  return { usd: num(u?.value), aed: num(a?.value), doc: String(cur?.value ?? "USD").toUpperCase(), basis: ["USD", "AED"].includes(basis) ? basis : "per" };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function rateOf(cur: string, rates: FxRates): number {
  if (cur === "SDG") return 1;
  if (cur === "USD") return rates.usd;
  if (cur === "AED") return rates.aed;
  return 0;
}

export function convertPrice(amount: number, priceCurrency: string | null | undefined, rates: FxRates): number {
  const pc = (priceCurrency || rates.doc || "USD").toUpperCase();
  const dc = (rates.doc || "USD").toUpperCase();
  if (pc === dc) return r2(amount);
  const toSdg = rateOf(pc, rates);
  const fromSdg = rateOf(dc, rates);
  if (!toSdg || !fromSdg) return r2(amount); // no board rate yet → raw amount
  return r2(amount * (toSdg / fromSdg));
}
