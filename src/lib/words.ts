// Arabic amount-in-words (تفقيط) for printed documents.
const ONES = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة"];
const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const TEENS = ["عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
const HUNDREDS = ["", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];
// [singular, dual, plural] per scale group (thousands, millions, billions, trillions)
const SCALES: [string, string, string][] = [
  ["", "", ""],
  ["ألف", "ألفان", "آلاف"],
  ["مليون", "مليونان", "ملايين"],
  ["مليار", "ملياران", "مليارات"],
  ["تريليون", "تريليونان", "تريليونات"],
];

function underThousand(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(HUNDREDS[h]);
  if (r >= 10 && r < 20) parts.push(TEENS[r - 10]);
  else {
    const t = Math.floor(r / 10), o = r % 10;
    if (t) parts.push(TENS[t]);
    if (o) parts.push(ONES[o]);
  }
  return parts.join(" و");
}

export function numberToArabicWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "صفر";
  const groups: number[] = [];
  let x = n;
  while (x > 0) { groups.push(x % 1000); x = Math.floor(x / 1000); }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g) continue;
    if (i === 0) { parts.push(underThousand(g)); continue; }
    const scale = g === 1 ? SCALES[i][0] : g === 2 ? SCALES[i][1] : SCALES[i][2];
    parts.push(g <= 2 ? scale : `${underThousand(g)} ${scale}`);
  }
  return parts.join(" و");
}

const CUR_WORDS: Record<string, [string, string]> = {
  SDG: ["جنيه سوداني", "قرش"],
  USD: ["دولار أمريكي", "سنت"],
  AED: ["درهم إماراتي", "فلس"],
};

/** e.g. amountInWords(4870, "SDG") → "فقط أربعة آلاف وثمانمائة وسبعون جنيه سوداني لا غير" */
export function amountInWords(amount: number, currency: string): string {
  const cur = (currency || "SDG").toUpperCase();
  const [cw, mw] = CUR_WORDS[cur] || [cur, ""];
  const abs = Math.abs(amount);
  const main = Math.floor(abs);
  const frac = Math.round((abs - main) * 100);
  let s = `فقط ${numberToArabicWords(main)} ${cw}`;
  if (frac > 0 && mw) s += ` و${numberToArabicWords(frac)} ${mw}`;
  return `${s} لا غير`;
}
