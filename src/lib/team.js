// Build-time team lock. Each team's Cloudflare Pages project sets
// VITE_TEAM_CODE (ROW, ANZ, EVENTS, ACCT_DEV, PARTNER). Leave it unset on NA/production
// so the app behaves exactly as before.
export const TEAM_CODE = (import.meta.env.VITE_TEAM_CODE || '').trim().toUpperCase() || null;

// Main site URL (accelqsdr.co.in). Team apps send users here to sign in.
// Set VITE_MAIN_APP_URL on every team build; leave unset on the main build.
export const MAIN_APP_URL = (import.meta.env.VITE_MAIN_APP_URL || '').trim().replace(/\/$/, '') || null;
