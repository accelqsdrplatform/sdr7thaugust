import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { MAIN_APP_URL } from '../lib/team';

// Team apps only. The main site redirects here with a single-use magic-link
// token_hash. Exchanging it creates a session on this origin.
export default function AuthHandoff() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // token is single-use; never verify twice
    started.current = true;
    const tokenHash = params.get('token_hash');
    const type = params.get('type') || 'magiclink';
    if (!tokenHash) { navigate('/login', { replace: true }); return; }
    (async () => {
      const { error: vErr } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (vErr) { setError('This sign-in link has expired. Please sign in again.'); return; }
      navigate('/', { replace: true });
    })();
  }, [params, navigate]);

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
