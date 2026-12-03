// @ts-check
import { config } from '../config.js';

/** Cloudflare Turnstile verification (skipped when TURNSTILE_SECRET is not configured). */
export async function verifyTurnstile(token, ip) {
  if (!config.TURNSTILE_SECRET) return true;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ secret: config.TURNSTILE_SECRET, response: token || '', remoteip: ip || '' }), signal: AbortSignal.timeout(5000) });
    return Boolean((await res.json().catch(() => ({}))).success);
  } catch { return false; }
}
