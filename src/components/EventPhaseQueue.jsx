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
  { key: 'during', label: 'During the event', color: '#d97706', blurb: 'While the event is running.' },
  { key: 'post', label: 'Post-event', color: '#059669', blurb: 'After the event has finished.' },
];

const todayStr = () => new Date().toISOString().slice(0, 10);

function fullName(c) {
  const n = [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim();
  return n || c?.email || 'Unnamed contact';
}

export default function EventPhaseQueue() {
  const { profile } = useAuth();
  const enabled = profile?.teamConfig?.features?.events === true;

  const [rows, setRows] = useState([]);
  const [settings, setSettings] = useState({}); // event_id -> resolved phase settings
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const t = todayStr();

    // Row-level security already limits this to events this person owns, or
    // the whole team for an admin, so no owner filter is needed here.
    const { data, error } = await supabase
      .from('event_contacts')
      .select('event_id, contact_id, phase, phase_step, next_due_on, events(id, name, starts_on, ends_on), contacts(id, first_name, last_name, email, title, company, bounced)')
      .eq('status', 'active')
      .or('next_due_on.is.null,next_due_on.lte.' + t);

    if (error) { setLoading(false); return; }

    const live = (data || []).filter(r => r.contacts && !r.contacts.bounced);
    setRows(live);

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

  const total = rows.length;

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, color: '#111', margin: 0 }}>Event follow-ups</h2>
        <span style={{ fontSize: 12.5, color: '#999' }}>
          {loading ? 'loading…' : total === 0 ? 'nothing due today' : total + ' due today'}
        </span>
      </div>

      {!loading && total === 0 && (
        <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10,
                      padding: 16, fontSize: 13, color: '#777' }}>
          Nothing due on your events today.
        </div>
      )}

      {PHASES.map(p => {
        const items = rows.filter(r => r.phase === p.key);
        if (loading || items.length === 0) return null;
        return (
          <div key={p.key} style={{ background: '#fff', border: '0.5px solid #e8e8e4',
                                    borderRadius: 10, marginBottom: 12 }}>
            <div style={{ padding: '11px 14px', borderBottom: '0.5px solid #f0f0ee' }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: p.color }}>{p.label}</span>
              <span style={{ fontSize: 12.5, color: '#aaa', marginLeft: 8 }}>{items.length}</span>
              <div style={{ fontSize: 12, color: '#999', marginTop: 2 }}>{p.blurb}</div>
            </div>

            {items.map(r => {
              const c = r.contacts || {};
              const count = settings[r.event_id]?.[p.key]?.count;
              const step = Number.isFinite(count) ? Math.min(r.phase_step + 1, count) + ' of ' + count : null;
              return (
                <div key={r.event_id + ':' + r.contact_id}
                     style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                              gap: 16, padding: '10px 14px', borderTop: '0.5px solid #f6f6f4' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, color: '#111', fontWeight: 500 }}>{fullName(c)}</div>
                    <div style={{ fontSize: 12.5, color: '#777', marginTop: 2 }}>
                      {[c.title, c.company, c.email].filter(Boolean).join(' · ') || 'No details on file'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
                    {step && <span style={{ fontSize: 11.5, color: '#888' }}>Email {step}</span>}
                    <Link to={'/events/' + r.event_id}
                          style={{ fontSize: 12, color: '#777', textDecoration: 'none', maxWidth: 160,
                                   overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.events?.name || 'Event'}
                    </Link>
                    <button onClick={() => markSent(r)} disabled={busy === r.contact_id}
                            style={{ padding: '6px 13px', borderRadius: 7, border: 'none', background: '#111',
                                     color: '#fff', fontSize: 12.5,
                                     cursor: busy === r.contact_id ? 'default' : 'pointer',
                                     opacity: busy === r.contact_id ? 0.6 : 1 }}>
                      {busy === r.contact_id ? 'Saving…' : 'Mark sent'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
