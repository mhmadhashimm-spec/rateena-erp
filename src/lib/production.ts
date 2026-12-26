/**
 * Production mode (RATEENA_PRODUCTION=1).
 *
 * The demo/preview environments rely on a `?sidt=` token fallback because
 * some browsers drop cookies inside embedded preview iframes. Production
 * mode removes that fallback channel entirely:
 *  - proxy.ts ignores ?sidt= (no x-sidt header, no sidt cookies)
 *  - auth accepts only the httpOnly `sid` cookie (no Bearer, no x-sidt)
 *  - login/MFA endpoints do not return a JS-readable token
 *  - the session cookie uses SameSite=Lax (not None) and the client hides
 *    demo hints; session-token.ts refuses token storage when flagged.
 * Nothing else changes: features, design and data behave identically.
 */
export function isProductionMode(): boolean {
  return process.env.RATEENA_PRODUCTION === "1";
}
