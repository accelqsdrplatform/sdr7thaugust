import { useEffect, useState, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';
import PlaybooksPanel from '../components/PlaybooksPanel';

// Outreach Community: Ideas in, Roadmap out, Shipped announced, Best Practices alongside.
// An idea is raised from the page where the friction happened, so the route is
// attached rather than asked for - which turns the board into a map of where
// the product hurts. Before posting we search what already exists: an idea for
// something we already built is a discoverability problem worth counting, not a
// nuisance to reject.

const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: 16 };
const label = { fontSize: 11, color: '#999', marginBottom: 4, display: 'block' };
const input = {
  width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0e0e0',
  fontSize: 13, color: '#111', background: '#fff', outline: 'none', boxSizing: 'border-box',
};
const btnPrimary = {
  padding: '7px 14px', background: '#2563eb', color: '#fff', border: 'none',
  borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
};
const btnQuiet = {
  padding: '7px 14px', background: '#fff', color: '#374151', border: '1px solid #e0e0e0',
  borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
};

const STATUS = {
  open:        { label: 'Open',        bg: '#f1f5f9', fg: '#6b7280' },
  reviewing:   { label: 'Reviewing',   bg: '#eff6ff', fg: '#2563eb' },
  planned:     { label: 'Planned',     bg: '#ede9fe', fg: '#7c3aed' },
  building:    { label: 'In build',    bg: '#fef3c7', fg: '#b45309' },
  shipped:     { label: 'Shipped',     bg: '#ecfdf5', fg: '#059669' },
  not_planned: { label: 'Not planned', bg: '#f1f5f9', fg: '#9ca3af' },
  exists:      { label: 'Already there', bg: '#eff6ff', fg: '#2563eb' },
};

const TABS = [
  { key: 'ideas',     label: 'Ideas' },
  { key: 'roadmap',   label: 'Roadmap' },
  { key: 'shipped',   label: 'Shipped' },
  { key: 'practices', label: 'Best Practices' },
  { key: 'playbooks', label: 'Playbooks' },
];

const FREQUENCY = [
  ['daily', 'Every day'], ['weekly', 'Most weeks'],
  ['monthly', 'Now and then'], ['rarely', 'Rarely, but it hurt'],
];

// Routes a rep might be on when something annoys them, so an idea raised from
// the page carries a readable name rather than a URL.
const PAGE_LABELS = {
  '/': 'Dashboard', '/accounts': 'Accounts', '/contacts': 'Contacts',
  '/followups': 'Follow-ups', '/lists': 'Lists', '/templates': 'Templates',
  '/apollo-import': 'Apollo Import', '/prospect-discovery': 'Account Discovery',
  '/mailboxes': 'Mailboxes', '/settings': 'Settings', '/reports': 'Reports',
  '/analytics': 'Analytics', '/portfolio': 'Portfolio', '/community': 'Outreach Community',
};

function Chip({ text, bg, fg }) {
  return <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
                        background: bg, color: fg, whiteSpace: 'nowrap' }}>{text}</span>;
}

function when(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return days + ' days ago';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function Loop() {
  // In view-as, useAuth().user is the person being viewed while auth.uid() is
  // still the signed-in admin - writing author_id from it fails the row-level
  // policy, and would credit the post to the wrong person anyway. A post
  // belongs to whoever actually typed it.
  const { realUser, realProfile } = useAuth();
  const isAdmin = realProfile?.role === 'admin';
  const location = useLocation();

  const [tab, setTab] = useState('ideas');
  const [ideas, setIdeas] = useState([]);
  const [practices, setPractices] = useState([]);
  const [releases, setReleases] = useState([]);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [composing, setComposing] = useState(false);
  // Surfaced as a badge on the tab so a submission cannot sit unreviewed
  // because nobody thought to look. Admin-only; it reads 0 for everyone else.
  const [pendingPlaybooks, setPendingPlaybooks] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const [i, p, r, h] = await Promise.all([
      supabase.rpc('loop_board', { p_kind: 'idea' }),
      supabase.rpc('loop_board', { p_kind: 'practice' }),
      supabase.rpc('loop_board', { p_kind: 'release' }),
      supabase.rpc('loop_health'),
    ]);
    if (i.error) toast.error('Could not load the community');
    setIdeas(i.data || []); setPractices(p.data || []); setReleases(r.data || []);
    setHealth((h.data && h.data[0]) || null);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openIdeas = useMemo(
    () => ideas.filter(x => ['open', 'reviewing', 'exists', 'not_planned'].includes(x.status)), [ideas]);
  const roadmap = useMemo(
    () => ideas.filter(x => ['planned', 'building'].includes(x.status)), [ideas]);
  const shipped = useMemo(
    () => [...ideas.filter(x => x.status === 'shipped'), ...releases]
            .sort((a, b) => new Date(b.shipped_at || b.created_at) - new Date(a.shipped_at || a.created_at)),
    [ideas, releases]);

  async function vote(post) {
    if (post.voted) {
      const { error } = await supabase.from('loop_votes').delete()
        .eq('post_id', post.id).eq('user_id', realUser.id);
      if (error) { toast.error(error.message); return; }
    } else {
      const { error } = await supabase.from('loop_votes').insert({ post_id: post.id, user_id: realUser.id });
      if (error) { toast.error(error.message); return; }
    }
    load();
  }

  async function setStatus(post, status) {
    let note = null;
    if (status === 'not_planned' || status === 'exists') {
      note = window.prompt(status === 'exists'
        ? 'Where does this already live? This is shown to whoever asked.'
        : 'Why not? This is shown to whoever asked.');
      if (!note || !note.trim()) { toast.message('Needs a reason - nothing changed'); return; }
    }
    const { error } = await supabase.rpc('loop_set_status', { p_post: post.id, p_status: status, p_note: note });
    if (error) { toast.error(error.message); return; }
    toast.success('Moved to ' + (STATUS[status]?.label || status));
    load();
  }

  const list = tab === 'ideas' ? openIdeas : tab === 'roadmap' ? roadmap
             : tab === 'shipped' ? shipped : practices;

  return (
    <div style={{ padding: '22px 26px', maxWidth: 1000 }}>
      <div style={{ marginBottom: 4, fontSize: 20, fontWeight: 600, color: '#111' }}>Outreach Community</div>
      <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 18 }}>
        What we should build, what we are building, what we shipped - and what is working out there.
      </div>

      {health && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
          {[['Open ideas', health.open_ideas], ['On the roadmap', health.on_roadmap],
            ['Shipped', health.shipped], ['Already existed', health.already_existed]].map(([t, v]) => (
            <div key={t} style={card}>
              <div style={{ fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.3, fontWeight: 600 }}>{t}</div>
              <div style={{ fontSize: 20, fontWeight: 600, color: '#111', marginTop: 6 }}>{v}</div>
            </div>
          ))}
        </div>
      )}
      {health?.already_existed > 0 && (
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10,
                      padding: '10px 12px', fontSize: 12.5, color: '#1d4ed8', marginBottom: 16 }}>
          {health.already_existed} {health.already_existed === 1 ? 'idea was' : 'ideas were'} for something the
          platform already does{health.top_page ? ', and most ideas come from ' + health.top_page : ''}. That is a
          sign to make it easier to find, not that the ideas were wrong.
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 4, background: '#f5f5f3', borderRadius: 8, padding: 3 }}>
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              style={{ padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500, cursor: 'pointer',
                       background: tab === t.key ? '#fff' : 'transparent', color: tab === t.key ? '#111' : '#888',
                       boxShadow: tab === t.key ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
              {t.label}
              {t.key === 'playbooks' && pendingPlaybooks > 0 && (
                <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 600, color: '#fff',
                               background: '#d97706', borderRadius: 9, padding: '1px 6px' }}>
                  {pendingPlaybooks}
                </span>
              )}
            </button>
          ))}
        </div>
        {tab !== 'playbooks' && (tab === 'ideas' || tab === 'practices' || (tab === 'shipped' && isAdmin)) && (
          <button onClick={() => setComposing(true)} style={{ ...btnPrimary, marginLeft: 'auto' }}>
            {tab === 'practices' ? 'Share what worked' : tab === 'shipped' ? 'Post an update' : 'Raise an idea'}
          </button>
        )}
      </div>

      {composing && (
        <Compose kind={tab === 'practices' ? 'practice' : tab === 'shipped' ? 'release' : 'idea'}
                 route={location.pathname} profile={realProfile} user={realUser}
                 onClose={() => setComposing(false)}
                 onDone={() => { setComposing(false); load(); }} />
      )}

      {tab === 'playbooks' ? (
        <PlaybooksPanel onPendingCount={setPendingPlaybooks} />
      ) : loading ? (
        <div style={{ padding: '24px 4px', color: '#aaa', fontSize: 13 }}>Loading...</div>
      ) : list.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '28px 16px' }}>
          {tab === 'ideas' && 'No open ideas. If something slows you down, raise it here.'}
          {tab === 'roadmap' && 'Nothing on the roadmap yet. Approved ideas appear here.'}
          {tab === 'shipped' && 'Nothing shipped yet.'}
          {tab === 'practices' && 'No practices shared yet. Post what is working for you.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {list.map(p => (
            <Post key={p.id} post={p} isAdmin={isAdmin} onVote={() => vote(p)}
                  onStatus={s => setStatus(p, s)} />
          ))}
        </div>
      )}

      {tab !== 'playbooks' && (
      <p style={{ fontSize: 11, color: '#bbb', marginTop: 14 }}>
        Votes tell us how many people hit a problem and how often - they inform what gets built, they do not decide it.
        Every idea that is declined says why.
      </p>
      )}
    </div>
  );
}

function Post({ post, isAdmin, onVote, onStatus }) {
  const [open, setOpen] = useState(false);
  const s = STATUS[post.status] || STATUS.open;
  const isIdea = post.kind === 'idea';

  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        {isIdea && (
          <button onClick={onVote} title="I have this problem too"
            style={{ minWidth: 62, padding: '6px 8px', borderRadius: 8, cursor: 'pointer',
                     border: post.voted ? '1px solid #2563eb' : '1px solid #e0e0e0',
                     background: post.voted ? '#eff6ff' : '#fff',
                     color: post.voted ? '#2563eb' : '#6b7280', fontSize: 11, fontWeight: 600 }}>
            <div style={{ fontSize: 15, lineHeight: 1.1 }}>{post.votes}</div>
            Me too
          </button>
        )}
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: '#111' }}>{post.title}</span>
            {isIdea && <Chip text={s.label} bg={s.bg} fg={s.fg} />}
            {post.page_label && <Chip text={post.page_label} bg="#ede9fe" fg="#7c3aed" />}
          </div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3 }}>
            {post.author_name}{post.author_team ? ' / ' + post.author_team : ''} / {when(post.created_at)}
            {post.frequency ? ' / hits them ' + (FREQUENCY.find(f => f[0] === post.frequency)?.[1] || post.frequency).toLowerCase() : ''}
          </div>

          {post.status_note && (
            <div style={{ marginTop: 8, background: '#f8f9fa', borderRadius: 8, padding: '8px 10px',
                          fontSize: 12.5, color: '#374151' }}>
              {post.status_note}
            </div>
          )}

          {open && (
            <div style={{ marginTop: 10, fontSize: 12.5, color: '#374151', lineHeight: 1.55 }}>
              {post.problem && <p style={{ margin: '0 0 6px' }}><b>Trying to:</b> {post.problem}</p>}
              {post.today && <p style={{ margin: '0 0 6px' }}><b>Today:</b> {post.today}</p>}
              {post.wish && <p style={{ margin: '0 0 6px' }}><b>Would like:</b> {post.wish}</p>}
              {post.body && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{post.body}</p>}
            </div>
          )}

          <div style={{ marginTop: 8, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            {(post.problem || post.today || post.wish || post.body) && (
              <button onClick={() => setOpen(!open)}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 12,
                               fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                {open ? 'Show less' : 'Show more'}
              </button>
            )}
            {isAdmin && isIdea && (
              <select value={post.status} onChange={e => onStatus(e.target.value)}
                      style={{ ...input, width: 150, padding: '4px 6px', fontSize: 11.5 }}>
                <option value="open">Open</option>
                <option value="reviewing">Reviewing</option>
                <option value="planned">Planned</option>
                <option value="building">In build</option>
                <option value="shipped">Shipped</option>
                <option value="exists">Already there</option>
                <option value="not_planned">Not planned</option>
              </select>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Compose({ kind, route, profile, user, onClose, onDone }) {
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [today, setToday] = useState('');
  const [wish, setWish] = useState('');
  const [body, setBody] = useState('');
  const [frequency, setFrequency] = useState('weekly');
  const [page, setPage] = useState(route && PAGE_LABELS[route] ? route : '');
  const [matches, setMatches] = useState([]);
  const [saving, setSaving] = useState(false);

  // Search what already exists while the title is being written. Concentrating
  // votes on one entry beats five near-identical ideas nobody can rank.
  useEffect(() => {
    if (kind !== 'idea' || title.trim().length < 3) { setMatches([]); return; }
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('loop_search', { p_q: title.trim() });
      setMatches(data || []);
    }, 350);
    return () => clearTimeout(t);
  }, [title, kind]);

  async function save() {
    if (!title.trim()) return;
    setSaving(true);
    const { error } = await supabase.from('loop_posts').insert({
      kind,
      title: title.trim(),
      problem: problem.trim() || null,
      today: today.trim() || null,
      wish: wish.trim() || null,
      body: body.trim() || null,
      page_route: kind === 'idea' ? (page || null) : null,
      page_label: kind === 'idea' && page ? PAGE_LABELS[page] : null,
      frequency: kind === 'idea' ? frequency : null,
      author_id: user.id,
      author_team: profile?.region || null,
    });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(kind === 'idea' ? 'Idea raised' : 'Posted');
    onDone();
  }

  return (
    <div style={{ ...card, marginBottom: 14, borderColor: '#bfdbfe' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#111', marginBottom: 10 }}>
        {kind === 'idea' ? 'Raise an idea' : kind === 'practice' ? 'Share what worked' : 'Post an update'}
      </div>

      <label style={label}>{kind === 'idea' ? 'In one line, what would help?' : 'Title'} *</label>
      <input value={title} onChange={e => setTitle(e.target.value)} style={input}
             placeholder={kind === 'idea' ? 'e.g. Exporting a list takes too many steps' : 'e.g. Subject lines that get replies in Banking'} />

      {matches.length > 0 && (
        <div style={{ marginTop: 10, background: '#eff6ff', border: '1px solid #bfdbfe',
                      borderRadius: 10, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: '#1d4ed8', marginBottom: 6 }}>
            This may already exist - have a look before posting
          </div>
          {matches.map(m => (
            <div key={m.id} style={{ fontSize: 12.5, color: '#374151', padding: '4px 0' }}>
              <b>{m.title}</b>
              <span style={{ color: '#6b7280' }}>
                {' '}/ {(STATUS[m.status] || STATUS.open).label}
                {m.status === 'shipped' ? ' - if you cannot see it, reload with Ctrl+Shift+R' : ''}
                {m.votes ? ' / ' + m.votes + ' already said me too' : ''}
              </span>
              {m.status_note && <div style={{ color: '#6b7280', fontSize: 12 }}>{m.status_note}</div>}
            </div>
          ))}
        </div>
      )}

      {kind === 'idea' ? (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div>
            <label style={label}>What are you trying to do?</label>
            <input value={problem} onChange={e => setProblem(e.target.value)} style={input}
                   placeholder="e.g. send my manager a weekly list of warm contacts" />
          </div>
          <div>
            <label style={label}>What happens today?</label>
            <input value={today} onChange={e => setToday(e.target.value)} style={input}
                   placeholder="e.g. I export twice and paste the columns together by hand" />
          </div>
          <div>
            <label style={label}>What would good look like? (optional)</label>
            <input value={wish} onChange={e => setWish(e.target.value)} style={input} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={label}>How often does this hit you?</label>
              <select value={frequency} onChange={e => setFrequency(e.target.value)} style={input}>
                {FREQUENCY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div>
              <label style={label}>Which page?</label>
              <select value={page} onChange={e => setPage(e.target.value)} style={input}>
                <option value="">Not about one page</option>
                {Object.entries(PAGE_LABELS).map(([r, l]) => <option key={r} value={r}>{l}</option>)}
              </select>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <label style={label}>Details</label>
          <textarea value={body} onChange={e => setBody(e.target.value)} rows={5}
                    style={{ ...input, resize: 'vertical', fontFamily: 'inherit' }}
                    placeholder={kind === 'practice'
                      ? 'What did you do, who was it for, and what happened?'
                      : 'What changed, and what should people do differently?'} />
        </div>
      )}

      <div style={{ marginTop: 12, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button onClick={onClose} style={btnQuiet}>Cancel</button>
        <button onClick={save} disabled={saving || !title.trim()}
                style={{ ...btnPrimary, opacity: (saving || !title.trim()) ? 0.5 : 1,
                         cursor: (saving || !title.trim()) ? 'not-allowed' : 'pointer' }}>
          {saving ? 'Posting...' : 'Post'}
        </button>
      </div>
    </div>
  );
}
