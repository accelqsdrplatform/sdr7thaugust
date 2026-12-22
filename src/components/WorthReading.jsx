import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';

// "Worth reading from Sham" - hand-picked articles and industry notes, pinned
// above the automated region news further down Portfolio Overview. Curated sits
// first on purpose: if it looked like the RSS block it would be read as noise.
//
// Global by design. Every rep sees every pick, so posting costs the author no
// decision about who the audience is - the friction that stops people posting.

const HEADING = 'Worth reading from Sham';
const SHOW = 4;

const box = {
  background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12,
  padding: 16, marginBottom: 16,
};
const input = {
  width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0e0e0',
  fontSize: 13, color: '#111', background: '#fff', outline: 'none', boxSizing: 'border-box',
};
const labelStyle = { fontSize: 11, color: '#999', marginBottom: 4, display: 'block' };
const btnPrimary = {
  padding: '7px 14px', borderRadius: 8, border: 'none', background: '#111', color: '#fff',
  fontSize: 12, fontWeight: 500, cursor: 'pointer',
};
const btnQuiet = {
  padding: '5px 10px', borderRadius: 7, border: '0.5px solid #e0e0dd', background: '#fff',
  color: '#444', fontSize: 11.5, cursor: 'pointer',
};

function when(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return days + ' days ago';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// A link typed without a scheme still has to open somewhere sensible.
function normalizeUrl(raw) {
  const u = (raw || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return 'https://' + u;
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export default function WorthReading() {
  // In view-as, useAuth().user is the person being viewed while auth.uid() is
  // the signed-in admin. RLS keys off auth.uid(), so writes must use realUser.
  const { realUser, realProfile } = useAuth();
  const isAdmin = realProfile?.role === 'admin';

  const [picks, setPicks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('reading_picks').select('*')
      .eq('archived', false)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) console.error('Worth reading load failed', error);
    setPicks(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function archive(pick) {
    const { error } = await supabase.from('reading_picks').update({ archived: true }).eq('id', pick.id);
    if (error) { toast.error(error.message); return; }
    toast.success('Removed from the list');
    load();
  }

  // Nothing to show and nothing to add: stay out of the way entirely rather
  // than leaving an empty card at the top of the page.
  if (!loading && picks.length === 0 && !isAdmin) return null;

  const visible = showAll ? picks : picks.slice(0, SHOW);

  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111' }}>{HEADING}</div>
        {isAdmin && (
          <button onClick={() => setAdding(v => !v)} style={{ ...btnQuiet, marginLeft: 'auto' }}>
            {adding ? 'Cancel' : 'Add a link'}
          </button>
        )}
      </div>

      {adding && (
        <Compose user={realUser} onClose={() => setAdding(false)}
                 onDone={() => { setAdding(false); load(); }} />
      )}

      {loading ? (
        <div style={{ fontSize: 12, color: '#bbb' }}>Loading...</div>
      ) : picks.length === 0 ? (
        <div style={{ fontSize: 12.5, color: '#9ca3af' }}>
          Nothing here yet. Add an article or a piece of industry news the team should see.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {visible.map(p => (
            <div key={p.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#2563eb', marginTop: 7, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <a href={p.url} target="_blank" rel="noreferrer"
                   style={{ fontSize: 13, fontWeight: 500, color: '#2563eb', textDecoration: 'none' }}>
                  {p.title}
                </a>
                <div style={{ fontSize: 12.5, color: '#555', marginTop: 3, lineHeight: 1.5 }}>{p.why}</div>
                <div style={{ fontSize: 11, color: '#bbb', marginTop: 3 }}>
                  {p.source || hostOf(p.url)}{(p.source || hostOf(p.url)) ? ' · ' : ''}{when(p.created_at)}
                </div>
              </div>
              {isAdmin && (
                <button onClick={() => archive(p)} style={{ ...btnQuiet, flexShrink: 0 }}>Remove</button>
              )}
            </div>
          ))}
          {picks.length > SHOW && (
            <button onClick={() => setShowAll(v => !v)}
                    style={{ ...btnQuiet, justifySelf: 'start', marginTop: 2 }}>
              {showAll ? 'Show less' : 'Show ' + (picks.length - SHOW) + ' more'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Compose({ user, onClose, onDone }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [why, setWhy] = useState('');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    const link = normalizeUrl(url);
    if (!title.trim()) { toast.error('Give it a title'); return; }
    if (!link) { toast.error('Add the link'); return; }
    if (!why.trim()) { toast.error('Add one line on why it matters'); return; }
    setBusy(true);
    const { error } = await supabase.from('reading_picks').insert({
      title: title.trim(), url: link, why: why.trim(),
      source: source.trim() || null, created_by: user.id,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Posted to the team');
    onDone();
  }

  return (
    <div style={{ borderBottom: '0.5px solid #f0f0ee', paddingBottom: 14, marginBottom: 14, display: 'grid', gap: 10 }}>
      <div>
        <span style={labelStyle}>Title</span>
        <input style={input} value={title} onChange={e => setTitle(e.target.value)}
               placeholder="Gartner names test automation a 2027 priority" />
      </div>
      <div>
        <span style={labelStyle}>Link</span>
        <input style={input} value={url} onChange={e => setUrl(e.target.value)}
               placeholder="https://..." />
      </div>
      <div>
        <span style={labelStyle}>Why it matters to us</span>
        <input style={input} value={why} onChange={e => setWhy(e.target.value)}
               placeholder="Use this when a QA lead says automation is not budgeted this year" />
      </div>
      <div>
        <span style={labelStyle}>Source (optional)</span>
        <input style={{ ...input, maxWidth: 260 }} value={source} onChange={e => setSource(e.target.value)}
               placeholder="Gartner" />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={save} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Posting...' : 'Post to the team'}
        </button>
        <button onClick={onClose} style={btnQuiet}>Cancel</button>
      </div>
    </div>
  );
}
