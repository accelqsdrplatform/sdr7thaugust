import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { MAIN_APP_URL } from '../lib/team';

// Team apps only. The main site redirects here with a single-use magic-link
// token_hash. Exchanging it creates a session on this origin.
export default function AuthHandoff() {
  const [params] = useSearchParams();
  const [error, setError] = useState(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // token is single-use; never verify twice
    started.current = true;
    const tokenHash = params.get('token_hash');
    const type = params.get('type') || 'magiclink';
    if (!tokenHash) { window.location.replace('/login'); return; }
    (async () => {
      const { error: vErr } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (vErr) { const { data: sd } = await supabase.auth.getSession(); if (sd?.session) { window.location.replace("/"); return; } const rk = "accelq_handoff_retry"; let tried = false; try { tried = !!sessionStorage.getItem(rk); } catch {} if (MAIN_APP_URL && !tried) { try { sessionStorage.setItem(rk, "1"); } catch {} window.location.replace(MAIN_APP_URL + "/"); return; } setError("This sign-in link has expired. Please sign in again."); return; }
      // Full page load (not client-side navigate): the session is then read
      // from storage before any route guard runs, so the app doesn't see a
      // signed-out state and bounce back to the main site's /login.
      try { sessionStorage.removeItem('accelq_handoff_retry'); } catch {} window.location.replace('/');
    })();
  }, [params]);

  if (error) {
    return (
      <div style={{ padding: 40, textAlign: 'center', fontSize: 14 }}>
        <p>{error}</p>
        {MAIN_APP_URL && <a href={`${MAIN_APP_URL}/login`}>Go to sign in</a>}
      </div>
    );
  }
  return <div style={{ padding: 40, textAlign: 'center', fontSize: 14, color: '#888' }}>Signing you in…</div>;
}
