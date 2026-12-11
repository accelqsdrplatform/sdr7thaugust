import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';

// The management view for one event: every contact on it in a single list,
// the phase each one sits in, and the controls to add, move and remove.
// Working the queue happens on the Follow-ups page; this page is for deciding
// who is on the event in the first place.

const PHASES = [
  { key: 'pre', label: 'Pre-event', color: '#2563eb' },
  { key: 'during', label: 'At the event', color: '#d97706' },
  { key: 'post', label: 'Post-event', color: '#059669' },
];

const AVATAR_PALETTE = ['#2563eb','#7c3aed','#059669','#d97706','#0891b2','#9333ea','#dc2626'];

function getInitials(name) {
  return (name || '').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
}

function avatarColor(str) {
  let h = 0;
  for (let i = 0; i < (str || '').length; i++) h = ((h << 5) - h) + str.charCodeAt(i);
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}

function fullName(c) {
  const n = [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim();
  return n || c?.email || 'Unnamed contact';
}

const today = () => new Date().toISOString().slice(0, 10);

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10 };
const muted = { fontSize: 12, color: '#6b7280' };
const selectStyle = {
  padding: '4px 8px', borderRadius: 7, border: '1px solid #e5e7eb',
  fontSize: 11.5, fontWeight: 600, cursor: 'pointer', background: '#fff',
};

export default function EventDetail() {
  const { id } = useParams();
  const { profile, user } = useAuth();

  const [event, setEvent] = useState(null);
  const [settings, setSettings] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const [search, setSearch] = useState('');
  const [phaseTab, setPhaseTab] = useState('all');

  const [adding, setAdding] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [addQuery, setAddQuery] = useState('');
  const [addPhase, setAddPhase] = useState('pre');
  const [picked, setPicked] = useState(() => new Set());

  const canManage = profile?.role === 'admin' || profile?.role === 'sub-admin'
    || (!!event?.owner_id && event.owner_id === user?.id);

  const load = useCallback(async () => {
    setLoading(true);

    const [{ data: ev }, { data: set }] = await Promise.all([
      supabase.from('events')
        .select('id, name, starts_on, ends_on, location, owner_id, status')
        .eq('id', id).maybeSingle(),
      supabase.rpc('event_phase_settings', { p_event_id: id }),
    ]);

    if (!ev) { setEvent(null); setLoading(false); return; }
    setEvent(ev);
    setSettings(set || null);

    const { data: ec } = await supabase.from('event_contacts')
      .select('contact_id, phase, phase_step, status, next_due_on, last_sent_on, contacts(id, first_name, last_name, email, title, company, linkedin_url, bounced, status)')
      .eq('event_id', id);

    setRows((ec || []).map(r => ({ ...r, contact: r.contacts })).filter(r => r.contact));
    setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const countFor = useCallback((phase) => {
    const n = settings?.[phase]?.count;
    return Number.isFinite(n) ? n : 3;
  }, [settings]);

  // ---- actions -------------------------------------------------------

  async function changePhase(row, phase) {
    if (phase === row.phase) return;
    setBusy(row.contact_id);
    // Moving someone by hand restarts that phase and makes them due now,
    // rather than carrying a step count across from a different phase.
    const { error } = await supabase.from('event_contacts')
      .update({ phase, phase_step: 0, status: 'active', next_due_on: today(), completed_at: null })
      .eq('event_id', id).eq('contact_id', row.contact_id);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    setRows(prev => prev.map(r => r.contact_id === row.contact_id
      ? { ...r, phase, phase_step: 0, status: 'active', next_due_on: today() } : r));
    toast.success(fullName(row.contact) + ' moved to ' + (PHASES.find(p => p.key === phase)?.label || phase));
  }

  async function removeContact(row) {
    setBusy(row.contact_id);
    const { error } = await supabase.from('event_contacts')
      .delete().eq('event_id', id).eq('contact_id', row.contact_id);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    setRows(prev => prev.filter(r => r.contact_id !== row.contact_id));
    toast.success(fullName(row.contact) + ' removed from this event');
  }

  async function openAdd() {
    setAdding(true);
    setPicked(new Set());
    // Row-level security limits this to contacts this person can see.
    const { data } = await supabase.from('contacts')
      .select('id, first_name, last_name, email, title, company, bounced')
      .order('first_name')
      .limit(500);
    const already = new Set(rows.map(r => r.contact_id));
    setCandidates((data || []).filter(c => !already.has(c.id) && !c.bounced));
  }

  async function addPicked() {
    if (picked.size === 0) return;
    const payload = [...picked].map(cid => ({
      event_id: id, contact_id: cid, phase: addPhase,
      phase_step: 0, status: 'active', next_due_on: today(),
    }));
    const { error } = await supabase.from('event_contacts')
      .upsert(payload, { onConflict: 'event_id,contact_id' });
    if (error) { toast.error(error.message); return; }
    toast.success(picked.size + (picked.size === 1 ? ' contact' : ' contacts')
      + ' added to ' + (PHASES.find(p => p.key === addPhase)?.label || addPhase));
    setAdding(false);
    setPicked(new Set());
    load();
  }

  // ---- derived -------------------------------------------------------

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(r => {
      if (phaseTab !== 'all' && r.phase !== phaseTab) return false;
      if (!q) return true;
      const c = r.contact || {};
      return (fullName(c).toLowerCase().includes(q)
        || (c.company || '').toLowerCase().includes(q)
        || (c.email || '').toLowerCase().includes(q));
    });
  }, [rows, search, phaseTab]);

  const counts = useMemo(() => {
    const out = { all: rows.length };
    PHASES.forEach(p => { out[p.key] = rows.filter(r => r.phase === p.key).length; });
    return out;
  }, [rows]);

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center', color: '#aaa', fontSize: 14 }}>Loading…</div>;
  }

  if (!event) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#777', fontSize: 14 }}>
        <div>This event isn’t available to you.</div>
        <Link to="/events" style={{ fontSize: 13, color: '#2563eb', marginTop: 10, display: 'inline-block' }}>Back to events</Link>
      </div>
    );
  }

  const filteredCandidates = candidates
    .filter(c => !addQuery || fullName(c).toLowerCase().includes(addQuery.toLowerCase())
      || (c.company || '').toLowerCase().includes(addQuery.toLowerCase()))
    .slice(0, 100);

  return (
    <div style={{ padding: 24, maxWidth: 1100 }}>
      <Link to="/events" style={{ fontSize: 12.5, color: '#777', textDecoration: 'none' }}>← Events</Link>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, margin: '8px 0 16px' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: '#111', margin: 0 }}>{event.name}</h1>
          <div style={{ ...muted, marginTop: 4 }}>
            {fmtDate(event.starts_on)}{event.ends_on && event.ends_on !== event.starts_on ? ' – ' + fmtDate(event.ends_on) : ''}
            {event.location ? ' · ' + event.location : ''}
            {' · '}{rows.length} contact{rows.length === 1 ? '' : 's'}
          </div>
        </div>
        {canManage && (
          <button onClick={adding ? () => setAdding(false) : openAdd}
                  style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #e0e0e0',
                           background: adding ? '#fff' : '#111', color: adding ? '#555' : '#fff',
                           fontSize: 13, cursor: 'pointer', flexShrink: 0 }}>
            {adding ? 'Cancel' : 'Add contacts'}
          </button>
        )}
      </div>

      {settings && (
        <div style={{ ...card, padding: '10px 14px', marginBottom: 14, display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          {PHASES.map(p => (
            <div key={p.key} style={{ fontSize: 12.5, color: '#555' }}>
              <span style={{ color: p.color, fontWeight: 600 }}>{p.label}</span>
              {': '}{settings[p.key]?.count ?? '—'} email{settings[p.key]?.count === 1 ? '' : 's'}
              {settings[p.key]?.spacing_days === 0
                ? ', same day'
                : ', ' + (settings[p.key]?.spacing_days ?? '—') + ' days apart'}
            </div>
          ))}
        </div>
      )}

      {adding && canManage && (
        <div style={{ ...card, padding: 14, marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
            <input value={addQuery} onChange={e => setAddQuery(e.target.value)}
                   placeholder="Search your contacts…"
                   style={{ flex: 1, minWidth: 200, padding: '8px 10px', borderRadius: 8,
                            border: '1px solid #e0e0e0', fontSize: 13, boxSizing: 'border-box' }} />
            <span style={{ ...muted }}>Add to</span>
            <select value={addPhase} onChange={e => setAddPhase(e.target.value)} style={{ ...selectStyle, padding: '7px 10px', fontSize: 12.5 }}>
              {PHASES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            <button onClick={addPicked} disabled={picked.size === 0}
                    style={{ padding: '7px 14px', borderRadius: 8, border: 'none',
                             background: picked.size ? '#111' : '#d1d5db', color: '#fff',
                             fontSize: 12.5, cursor: picked.size ? 'pointer' : 'default' }}>
              Add {picked.size || ''}
            </button>
          </div>
          <div style={{ maxHeight: 280, overflowY: 'auto' }}>
            {filteredCandidates.length === 0 && (
              <div style={muted}>Every contact you can see is already on this event.</div>
            )}
            {filteredCandidates.map(c => (
              <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0',
                                         borderTop: '0.5px solid #f0f0ee', cursor: 'pointer' }}>
                <input type="checkbox" checked={picked.has(c.id)}
                       onChange={() => setPicked(prev => {
                         const next = new Set(prev);
                         next.has(c.id) ? next.delete(c.id) : next.add(c.id);
                         return next;
                       })}
                       style={{ width: 15, height: 15, cursor: 'pointer' }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: '#111' }}>{fullName(c)}</div>
                  <div style={{ fontSize: 11.5, color: '#999' }}>
                    {[c.title, c.company].filter(Boolean).join(' · ') || 'No details on file'}
                  </div>
                </div>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Filter row, same shape as the contacts page */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <input value={search} onChange={e => setSearch(e.target.value)}
               placeholder="Name, company, email…"
               style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #e5e7eb',
                        fontSize: 12.5, width: 220, outline: 'none' }} />
        {[{ key: 'all', label: 'All', color: '#111' }, ...PHASES].map(t => (
          <button key={t.key} onClick={() => setPhaseTab(t.key)}
                  style={{ padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                           cursor: 'pointer',
                           border: phaseTab === t.key ? 'none' : '1px solid #e5e7eb',
                           background: phaseTab === t.key ? (t.color || '#111') : '#fff',
                           color: phaseTab === t.key ? '#fff' : '#6b7280' }}>
            {t.label} ({counts[t.key] ?? 0})
          </button>
        ))}
      </div>

      <div style={card}>
        {visible.length === 0 && (
          <div style={{ padding: 28, textAlign: 'center', ...muted }}>
            {rows.length === 0
              ? (canManage ? 'No contacts on this event yet — use Add contacts.' : 'No contacts on this event yet.')
              : 'No contacts match.'}
          </div>
        )}

        {visible.map(r => {
          const c = r.contact || {};
          const name = fullName(c);
          const total = countFor(r.phase);
          const done = r.status !== 'active';
          return (
            <div key={r.contact_id}
                 style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
                          borderTop: '0.5px solid #f0f0ee', opacity: busy === r.contact_id ? 0.5 : 1 }}>
              {c.linkedin_url
                ? <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" title="Open LinkedIn profile"
                     style={{ flexShrink: 0, textDecoration: 'none', display: 'flex', alignItems: 'center',
                              justifyContent: 'center', width: 18, height: 18, borderRadius: 4,
                              background: '#0a66c2', color: '#fff', fontSize: 9, fontWeight: 700 }}>in</a>
                : <span style={{ width: 18, flexShrink: 0 }} />}

              <div style={{ width: 36, height: 36, borderRadius: '50%', background: avatarColor(name),
                            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 12, fontWeight: 700, flexShrink: 0, userSelect: 'none' }}>
                {getInitials(name)}
              </div>

              <Link to={'/contacts/' + c.id}
                    style={{ flex: 1, minWidth: 0, textDecoration: 'none' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#111',
                              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</div>
                <div style={{ fontSize: 11, color: '#6b7280', marginTop: 1,
                              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {[c.title, c.company, c.email].filter(Boolean).join(' · ') || 'No details on file'}
                </div>
              </Link>

              {c.bounced && (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 6,
                               background: '#fef3c7', color: '#b45309', flexShrink: 0 }}>Bounced</span>
              )}

              <span style={{ fontSize: 11, color: '#9ca3af', flexShrink: 0, minWidth: 74, textAlign: 'right' }}>
                {done ? 'Finished' : 'Email ' + Math.min(r.phase_step + 1, total) + ' of ' + total}
              </span>

              <span style={{ ...muted, flexShrink: 0, minWidth: 92, textAlign: 'right' }}>
                {done ? '—' : fmtDate(r.next_due_on)}
              </span>

              {canManage ? (
                <select value={r.phase} onChange={e => changePhase(r, e.target.value)}
                        disabled={busy === r.contact_id}
                        title="Which phase this contact sits in"
                        style={{ ...selectStyle, flexShrink: 0,
                                 color: PHASES.find(p => p.key === r.phase)?.color || '#111' }}>
                  {PHASES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              ) : (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 6,
                               flexShrink: 0,
                               background: (PHASES.find(p => p.key === r.phase)?.color || '#111') + '18',
                               color: PHASES.find(p => p.key === r.phase)?.color || '#111' }}>
                  {PHASES.find(p => p.key === r.phase)?.label || r.phase}
                </span>
              )}

              {canManage && (
                <button onClick={() => removeContact(r)} disabled={busy === r.contact_id}
                        title="Remove from this event"
                        style={{ border: 'none', background: 'transparent', color: '#b0b0b0',
                                 fontSize: 16, lineHeight: 1, cursor: 'pointer', padding: '2px 4px',
                                 flexShrink: 0 }}>
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ ...muted, marginTop: 10 }}>
        Removing only takes someone off this event — the contact and their history stay as they are.
      </div>
    </div>
  );
}
