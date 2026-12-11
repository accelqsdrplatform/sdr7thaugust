import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';

// The event side of the follow-up queue: everything due today across all of
// this person's events, split into the three phases they run in. Only teams
// with the events capability switched on see it; for everyone else the
// component renders nothing, so the standard queue is untouched.
//
// Marking an email sent is a manual log — the SDR sends it from their own mail
// client and records it here. The phase handover happens in the database, so
// a contact can move from one section to the next as soon as it is logged.

const PHASES = [
  { key: 'pre', label: 'Pre-event', color: '#2563eb', blurb: 'Before the event opens.' },
  { key: 'during', label: 'At the event', color: '#d97706', blurb: 'While the event is running.' },
  { key: 'post', label: 'Post-event', color: '#059669', blurb: 'After the event has finished.' },
];

const todayStr = () => new Date().toISOString().slice(0, 10);

// Rows are drawn the same way as the standard follow-up queue — same avatar
// palette, same initials, same name-over-title layout — so the event sections
// read as part of that page rather than a second style bolted on.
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

export default function EventPhaseQueue() {
  const { profile } = useAuth();
  const enabled = profile?.teamConfig?.features?.events === true;

  const [rows, setRows] = useState([]);
  const [settings, setSettings] = useState({}); // event_id -> resolved phase settings
  const [events, setEvents] = useState([]);     // every event this person can see
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  // The events team has no P1/P2 tiers — the event itself is how they slice
  // their work, so this is the filter that sits in place of the tier control.
  const [eventFilter, setEventFilter] = useState(() => {
    try { return localStorage.getItem('event_queue_filter') || ''; } catch { return ''; }
  });
  // Each phase is a drop-down. Open by default, and whichever the SDR leaves
  // closed stays closed next time they come back to the queue.
  const [open, setOpen] = useState(() => {
    try { return JSON.parse(localStorage.getItem('event_queue_open') || '{}'); }
    catch { return {}; }
  });

  function togglePhase(key) {
    setOpen(prev => {
      const next = { ...prev, [key]: prev[key] === false };
      try { localStorage.setItem('event_queue_open', JSON.stringify(next)); } catch {}
      return next;
    });
  }

  const load = useCallback(async () => {
    setLoading(true);
    const t = todayStr();

    // Row-level security already limits this to events this person owns, or
    // the whole team for an admin, so no owner filter is needed here.
    const { data, error } = await supabase
      .from('event_contacts')
      .select('event_id, contact_id, phase, phase_step, next_due_on, events(id, name, starts_on, ends_on), contacts(id, first_name, last_name, email, title, company, linkedin_url, bounced)')
      .eq('status', 'active')
      .or('next_due_on.is.null,next_due_on.lte.' + t);

    if (error) { setLoading(false); return; }

    const live = (data || []).filter(r => r.contacts && !r.contacts.bounced);
    setRows(live);

    // Row-level security limits this to the caller's own events, or the whole
    // team for an admin — the same scope as the queue itself.
    const { data: evs } = await supabase.from('events')
      .select('id, name')
      .order('starts_on', { ascending: true, nullsFirst: false });
    setEvents(evs || []);

    const ids = [...new Set(live.map(r => r.event_id))];
    const resolved = {};
    await Promise.all(ids.map(async (eid) => {
      const { data: s } = await supabase.rpc('event_phase_settings', { p_event_id: eid });
      if (s) resolved[eid] = s;
    }));
    setSettings(resolved);

    setLoading(false);
  }, []);

  useEffect(() => { if (enabled) load(); }, [enabled, load]);

  if (!enabled) return null;

  async function markSent(row) {
    setBusy(row.contact_id);
    const { data, error } = await supabase.rpc('advance_event_contact', {
      p_event_id: row.event_id, p_contact_id: row.contact_id,
    });
    setBusy(null);

    if (error) { toast.error(error.message); return; }
    const updated = Array.isArray(data) ? data[0] : data;

    // Anything no longer due today drops out of the queue; a contact that moved
    // phase but is due again today simply re-sorts into the next section.
    const stillDue = updated && updated.status === 'active'
      && (!updated.next_due_on || updated.next_due_on <= todayStr());

    setRows(prev => stillDue
      ? prev.map(r => r.contact_id === row.contact_id
          ? { ...r, phase: updated.phase, phase_step: updated.phase_step, next_due_on: updated.next_due_on }
          : r)
      : prev.filter(r => r.contact_id !== row.contact_id));

    toast.success(
      !updated ? 'Logged'
      : updated.status === 'done' ? 'Sequence finished for this contact'
      : 'Logged — ' + fullName(row.contacts) + ' is now in ' +
        (PHASES.find(p => p.key === updated.phase)?.label || updated.phase).toLowerCase()
    );
  }

  function chooseEvent(id) {
    setEventFilter(id);
    try { id ? localStorage.setItem('event_queue_filter', id) : localStorage.removeItem('event_queue_filter'); } catch {}
  }

  const eventOptions = events.map(e => ({ id: e.id, name: e.name || 'Event' }));

  // Picking an event that has nothing due today is a legitimate choice — the
  // phases then show their own empty states rather than the screen going blank.
  const activeFilter = eventOptions.some(e => e.id === eventFilter) ? eventFilter : '';
  const shown = activeFilter ? rows.filter(r => r.event_id === activeFilter) : rows;
  const total = shown.length;

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, color: '#111', margin: 0 }}>Event follow-ups</h2>
        <span style={{ fontSize: 12.5, color: '#999' }}>
          {loading ? 'loading…' : total === 0 ? 'nothing due today' : total + ' due today'}
        </span>
        {eventOptions.length > 0 && (
          <select value={activeFilter} onChange={e => chooseEvent(e.target.value)} title="Event"
                  style={{ marginLeft: 'auto', padding: '3px 10px', borderRadius: 20,
                           border: '1.5px solid #e0e0e0', fontSize: 11, fontWeight: 600,
                           cursor: 'pointer', background: activeFilter ? '#111' : '#fff',
                           color: activeFilter ? '#fff' : '#555' }}>
            <option value="">All events</option>
            {eventOptions.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        )}
      </div>

      {PHASES.map(p => {
        const items = shown.filter(r => r.phase === p.key);
        const isOpen = open[p.key] !== false;
        return (
          <div key={p.key} style={{ background: '#fff', border: '0.5px solid #e8e8e4',
                                    borderRadius: 10, marginBottom: 12 }}>
            <button type="button" onClick={() => togglePhase(p.key)}
                    aria-expanded={isOpen}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                             padding: '11px 14px', border: 'none', background: 'transparent',
                             textAlign: 'left', cursor: 'pointer',
                             borderBottom: isOpen ? '0.5px solid #f0f0ee' : 'none' }}>
              <span style={{ fontSize: 10, color: '#aaa', width: 10, flexShrink: 0,
                             display: 'inline-block',
                             transform: isOpen ? 'rotate(90deg)' : 'none',
                             transition: 'transform 0.12s' }}>▶</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: p.color }}>{p.label}</span>
                <span style={{ fontSize: 12.5, color: '#aaa', marginLeft: 8 }}>{items.length}</span>
                <span style={{ display: 'block', fontSize: 12, color: '#999', marginTop: 2 }}>{p.blurb}</span>
              </span>
            </button>

            {isOpen && items.length === 0 && (
              <div style={{ padding: '12px 14px', fontSize: 12.5, color: '#aaa' }}>
                {loading ? 'Loading…' : 'Nothing due in this phase today.'}
              </div>
            )}

            {isOpen && items.map(r => {
              const c = r.contacts || {};
              const count = settings[r.event_id]?.[p.key]?.count;
              const step = Number.isFinite(count) ? Math.min(r.phase_step + 1, count) + ' of ' + count : null;
              const name = fullName(c);
              return (
                <div key={r.event_id + ':' + r.contact_id}
                     style={{ display: 'flex', alignItems: 'center', gap: 10,
                              padding: '11px 14px', borderTop: '0.5px solid #f6f6f4' }}>
                  {c.linkedin_url && (
                    <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer"
                       title="Open LinkedIn profile"
                       style={{ flexShrink: 0, textDecoration: 'none', display: 'flex',
                                alignItems: 'center', justifyContent: 'center', width: 18, height: 18,
                                borderRadius: 4, background: '#0a66c2', color: '#fff',
                                fontSize: 9, fontWeight: 700 }}>in</a>
                  )}
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: avatarColor(name),
                                color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 12, fontWeight: 700, flexShrink: 0, userSelect: 'none' }}>
                    {getInitials(name)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#111',
                                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {name}
                    </div>
                    <div style={{ fontSize: 11, color: '#6b7280', marginTop: 1,
                                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.title ? c.title + ' · ' : ''}{c.company || '—'}
                    </div>
                  </div>
                  {step && (
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 6,
                                   background: p.color + '18', color: p.color, flexShrink: 0,
                                   whiteSpace: 'nowrap' }}>
                      Email {step}
                    </span>
                  )}
                  <Link to={'/events/' + r.event_id}
                        style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: '#f1f5f9',
                                 color: '#475569', fontWeight: 500, flexShrink: 0, textDecoration: 'none',
                                 maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis',
                                 whiteSpace: 'nowrap' }}>
                    {r.events?.name || 'Event'}
                  </Link>
                  <button onClick={() => markSent(r)} disabled={busy === r.contact_id}
                          style={{ padding: '6px 13px', borderRadius: 7, border: 'none', background: '#111',
                                   color: '#fff', fontSize: 12.5, flexShrink: 0,
                                   cursor: busy === r.contact_id ? 'default' : 'pointer',
                                   opacity: busy === r.contact_id ? 0.6 : 1 }}>
                    {busy === r.contact_id ? 'Saving…' : 'Mark sent'}
                  </button>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
