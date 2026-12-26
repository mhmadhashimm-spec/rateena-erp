/**
 * Client-side session-token store with three layers, checked in this order:
 * 1) an in-memory variable (survives SPA navigations in the same document,
 *    works even when a browser blocks localStorage in embedded iframes)
 * 2) the `?sidt=` landing URL (read synchronously — see init below)
 * 3) localStorage (survives full page reloads where storage is allowed)
 *
 * This is only a fallback for environments that drop cookies in embedded
 * preview iframes; the httpOnly cookie remains the primary mechanism.
 *
 * IMPORTANT (effect-order race): React runs child effects BEFORE parent
 * effects, so page components fire their first API calls before an AppShell
 * useEffect could capture the token. Capturing `?sidt=` here at module-init
 * time (this module is imported by the API helper, so it loads before any
 * component effect) — plus reading it again in getSessionToken() — ensures
 * the very first API calls already carry the Bearer token.
 */
let memoryToken: string | null = null;

/** Production mode (flag injected by root layout): never store/read JS tokens. */
function isProdMode(): boolean {
  try { return !!(window as any).__RATEENA_PROD__; } catch { return false; }
}

function tokenFromUrl(): string | null {
  try {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("sidt");
  } catch {
    return null;
  }
}

function tokenFromCookie(): string | null {
  try {
    const m = document.cookie.match(/(?:^|;\s*)sidt=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch { return null; }
}

// Module-init capture: runs when this module is first imported in the browser,
// before React renders/effects of the landing page.
function hintFromWindow(): string | null {
  try {
    const v = (window as any).__SIDT__;
    return typeof v === "string" && v ? v : null;
  } catch { return null; }
}

try {
  if (!isProdMode()) {
    const fromHint = hintFromWindow() ?? tokenFromCookie() ?? tokenFromUrl();
    if (fromHint) {
      memoryToken = fromHint;
      try { localStorage.setItem("sid_token", fromHint); } catch {}
    }
  }
} catch {}

export function setSessionToken(t: string | null): void {
  if (isProdMode()) { memoryToken = null; return; }
  memoryToken = t;
  try {
    if (t) localStorage.setItem("sid_token", t);
    else localStorage.removeItem("sid_token");
  } catch {
    // Storage blocked (e.g. third-party iframe in some browsers) — memoryToken still holds it.
  }
}

export function getSessionToken(): string | null {
  if (isProdMode()) return null;
  if (memoryToken) return memoryToken;
  const fromHint = hintFromWindow();
  if (fromHint) {
    memoryToken = fromHint;
    return fromHint;
  }
  const fromCookie = tokenFromCookie();
  if (fromCookie) {
    memoryToken = fromCookie;
    return fromCookie;
  }
  const fromUrl = tokenFromUrl();
  if (fromUrl) {
    memoryToken = fromUrl;
    return fromUrl;
  }
  try {
    return localStorage.getItem("sid_token");
  } catch {
    return null;
  }
}
