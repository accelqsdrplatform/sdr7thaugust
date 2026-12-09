// Build-time team lock. Each team's Cloudflare Pages project sets
// VITE_TEAM_CODE (ROW, ANZ, EVENTS, ACCT_DEV, PARTNER). Leave it unset on NA/production
// so the app behaves exactly as before.
export const TEAM_CODE = (import.meta.env.VITE_TEAM_CODE || '').trim().toUpperCase() || null;
