import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';

// The working screen for one event: who is due an email today, where each
// contact sits in the pre / during / post sequence, and the button that
// records a send. The phase handover itself happens in the database
// (advance_event_contact), so the page never has to work out what comes next —
// it just shows whatever the function hands back.

const PHASES = [
  { key: 'pre', label: 'Pre-event', color: '#2563eb' },
  { key: 'during', label: 'During event', color: '#d97706' },
  { key: 'post', label: 'Post-event', color: '#059669' },
];

const phaseMeta = (k) => PHASES.find(p => p.key === k) || PHASES[0];

const today = () => new Date().toISOString().slice(0, 10);

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function fullName(c) {
  const n = [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim();
  return n || c?.email || 'Unnamed contact';
}

const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10 };
const muted = { fontSize: 12.5, color: '#777' };

function PhaseBadge({ phase, step, total }) {
  const m = phaseMeta(phase);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600,
                   padding: '3px 9px', borderRadius: 20, background: m.color + '18', color: m.color }}>
      {m.label}
      <span style={{ fontWeight: 500, opacity: 0.8 }}>{Math.min(step + 1, total)} of {total}</span>
    </span>
  );
}

export default function EventDetail() {
  const { id } = useParams();
  const { profile, user } = useAuth();

  const [event, setEvent] = useState(null);
  const [settings, setSettings] = useState(null);
  const [rows, setRows] = useState([]);       // event_contacts joined to contacts
  const [accounts, setAccounts] = useState([]); // accounts already on the event
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);     // contact_id currently being saved
  const [picker, setPicker] = useState(false);
  const [pickable, setPickable] = useState([]);
  const [pickQuery, setPickQuery] = useState('');

  const canManage = profile?.role === 'admin' || profile?.role === 'sub-admin'
    || (!!event?.owner_id && event.owner_id === user?.id);

  const load = useCallback(async () => {
    setLoading(true);

    const [{ data: ev, error: evErr }, { data: set }] = await Promise.all([
      supabase.from('events')
        .select('id, name, starts_on, ends_on, location, owner_id, status, description')
        .eq('id', id).maybeSingle(),
      supabase.rpc('event_phase_settings', { p_event_id: id }),
    ]);

    if (evErr || !ev) {
      setEvent(null);
      setLoading(false);
      return;
    }
    setEvent(ev);
    setSettings(set || null);

    const [{ data: ec }, { data: ea }] = await Promise.all([
      supabase.from('event_contacts')
        .select('contact_id, phase, phase_step, status, next_due_on, last_sent_on, contacts(id, first_name, last_name, email, title, company, bounced, account_id)')
        .eq('event_id', id),
      supabase.from('event_accounts')
        .select('account_id, accounts(id, name, website)')
        .eq('event_id', id),
    ]);

    setRows((ec || []).map(r => ({ ...r, contact: r.contacts })));
    setAccounts((ea || []).map(r => ({ ...r.accounts })).filter(Boolean));
    setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const countFor = useCallback((phase) => {
    const n = settings?.[phase]?.count;
    return Number.isFinite(n) ? n : 3;
  }, [settings]);

  const buckets = useMemo(() => {
    const t = today();
    const due = [], scheduled = [], finished = [], suppressed = [];
    for (const r of rows) {
      if (r.contact?.bounced) { suppressed.push(r); continue; }
      if (r.status !== 'active') { finished.push(r); continue; }
      if (!r.next_due_on || r.next_due_on <= t) due.push(r);
      else scheduled.push(r);
    }
    const byDate = (a, b) => (a.next_due_on || '').localeCompare(b.next_due_on || '');
    return { due: due.sort(byDate), scheduled: scheduled.sort(byDate), finished, suppressed };
  }, [rows]);

  async function markSent(contactId) {
    setBusy(contactId);
    const { data, error } = await supabase.rpc('advance_event_contact', {
      p_event_id: id, p_contact_id: contactId,
    });
    setBusy(null);

    if (error) { toast.error(error.message); return; }

    const updated = Array.isArray(data) ? data[0] : data;
    if (!updated) { load(); return; }

    setRows(prev => prev.map(r => r.contact_id === contactId
      ? { ...r, phase: updated.phase, phase_step: updated.phase_step, status: updated.status,
          next_due_on: updated.next_due_on, last_sent_on: updated.last_sent_on }
      : r));

    toast.success(updated.status === 'done'
      ? 'Sequence finished for this contact'
      : 'Logged — next one due ' + fmtDate(updated.next_due_on));
  }

  async function openPicker() {
    setPicker(true);
    const { data } = await supabase.from('accounts')
      .select('id, name, website')
      .order('name')
      .limit(300);
    const already = new Set(accounts.map(a => a.id));
    setPickable((data || []).filter(a => !already.has(a.id)));
  }

  // Linking the account is all the page has to do: the database pulls that
  // account's contacts onto the event, and keeps doing it for contacts added
  // later by any route — CSV import, Apollo, a list, or by hand.
  async function addAccount(account) {
    const { error } = await supabase.from('event_accounts')
      .insert({ event_id: id, account_id: account.id });
    if (error && !String(error.message).includes('duplicate')) { toast.error(error.message); return; }

    toast.success(account.name + ' added — its contacts are on the event');
    setPickable(prev => prev.filter(a => a.id !== account.id));
    load();
  }

  // Taking an account off the event takes its contacts with it, so the queue
  // stops showing people from a company that is no longer in scope. The
  // records themselves are untouched — this only unlinks them from the event.
  async function removeAccount(account) {
    if (!window.confirm('Remove ' + account.name + ' from this event? Its contacts come off the event too. Nothing is deleted.')) return;
    const { data, error } = await supabase.rpc('remove_event_account', {
      p_event_id: id, p_account_id: account.id,
    });
    if (error) { toast.error(error.message); return; }
    toast.success(account.name + ' removed' + (data ? ' with ' + data + ' contact' + (data === 1 ? '' : 's') : ''));
    load();
  }

  // One person off the event, leaving the rest of their account in place.
  async function removeContact(row) {
    const { error } = await supabase.from('event_contacts')
      .delete().eq('event_id', id).eq('contact_id', row.contact_id);
    if (error) { toast.error(error.message); return; }
    setRows(prev => prev.filter(r => r.contact_id !== row.contact_id));
    toast.success(fullName(row.contact) + ' removed from this event');
  }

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

  const Row = ({ r, action }) => {
    const c = r.contact || {};
    const total = countFor(r.phase);
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
                    padding: '11px 14px', borderTop: '0.5px solid #f0f0ee' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13.5, color: '#111', fontWeight: 500 }}>{fullName(c)}</div>
          <div style={{ ...muted, marginTop: 2 }}>
            {[c.title, c.company, c.email].filter(Boolean).join(' · ') || 'No details on file'}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
          <PhaseBadge phase={r.phase} step={r.phase_step} total={total} />
          {action}
          {canManage && (
            <button onClick={() => removeContact(r)} title="Remove from this event"
                    style={{ border: 'none', background: 'transparent', color: '#b0b0b0',
                             fontSize: 15, lineHeight: 1, cursor: 'pointer', padding: '2px 4px' }}>
              ×
            </button>
          )}
        </div>
      </div>
    );
  };

  const Section = ({ title, hint, items, children }) => (
    <div style={{ ...card, marginBottom: 16 }}>
      <div style={{ padding: '12px 14px' }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#111' }}>
          {title} <span style={{ color: '#aaa', fontWeight: 500 }}>{items.length}</span>
        </div>
        {hint && <div style={{ ...muted, marginTop: 2 }}>{hint}</div>}
      </div>
      {items.length === 0
        ? <div style={{ padding: '0 14px 14px', ...muted }}>Nothing here.</div>
        : children}
    </div>
  );

  return (
    <div style={{ padding: 24, maxWidth: 1000 }}>
      <Link to="/events" style={{ fontSize: 12.5, color: '#777', textDecoration: 'none' }}>← Events</Link>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, margin: '8px 0 20px' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: '#111', margin: 0 }}>{event.name}</h1>
          <div style={{ ...muted, marginTop: 4 }}>
            {fmtDate(event.starts_on)}{event.ends_on && event.ends_on !== event.starts_on ? ' – ' + fmtDate(event.ends_on) : ''}
            {event.location ? ' · ' + event.location : ''}
            {' · '}{accounts.length} account{accounts.length === 1 ? '' : 's'}
          </div>
        </div>
        {canManage && (
          <button onClick={picker ? () => setPicker(false) : openPicker}
                  style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #e0e0e0',
                           background: picker ? '#fff' : '#111', color: picker ? '#555' : '#fff',
                           fontSize: 13, cursor: 'pointer' }}>
            {picker ? 'Close' : 'Add accounts'}
          </button>
        )}
      </div>

      {settings && (
        <div style={{ ...card, padding: '10px 14px', marginBottom: 16, display: 'flex', gap: 18, flexWrap: 'wrap' }}>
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

      {picker && canManage && (
        <div style={{ ...card, padding: 14, marginBottom: 16 }}>
          <input
            value={pickQuery}
            onChange={e => setPickQuery(e.target.value)}
            placeholder="Search accounts…"
            style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0e0e0',
                     fontSize: 13, boxSizing: 'border-box', marginBottom: 6 }}
          />
          <div style={{ ...muted, marginBottom: 10 }}>
            Contacts follow their account automatically — anyone added to one of these
            accounts later, however you add them, joins this event too.
          </div>
          <div style={{ maxHeight: 260, overflowY: 'auto' }}>
            {pickable
              .filter(a => !pickQuery || (a.name || '').toLowerCase().includes(pickQuery.toLowerCase()))
              .slice(0, 50)
              .map(a => (
                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                         padding: '8px 0', borderTop: '0.5px solid #f0f0ee' }}>
                  <div>
                    <div style={{ fontSize: 13, color: '#111' }}>{a.name}</div>
                    {a.website && <div style={{ fontSize: 11.5, color: '#999' }}>{a.website}</div>}
                  </div>
                  <button onClick={() => addAccount(a)}
                          style={{ padding: '5px 12px', borderRadius: 7, border: '1px solid #e0e0e0',
                                   background: '#fff', fontSize: 12.5, cursor: 'pointer' }}>Add</button>
                </div>
              ))}
            {pickable.length === 0 && <div style={muted}>Every account you can see is already on this event.</div>}
          </div>
        </div>
      )}

      {accounts.length > 0 && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ padding: '12px 14px' }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: '#111' }}>
              Accounts on this event <span style={{ color: '#aaa', fontWeight: 500 }}>{accounts.length}</span>
            </div>
            <div style={{ ...muted, marginTop: 2 }}>
              Their contacts are worked in the phases below.
            </div>
          </div>
          {accounts.map(a => (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                     gap: 16, padding: '9px 14px', borderTop: '0.5px solid #f0f0ee' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, color: '#111' }}>{a.name}</div>
                {a.website && <div style={{ fontSize: 11.5, color: '#999' }}>{a.website}</div>}
              </div>
              {canManage && (
                <button onClick={() => removeAccount(a)}
                        style={{ padding: '4px 10px', borderRadius: 7, border: '1px solid #e8e8e4',
                                 background: '#fff', color: '#b45309', fontSize: 12, cursor: 'pointer',
                                 flexShrink: 0 }}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <Section
        title="Due now"
        hint="Send the next email, then log it here — the phase moves on by itself."
        items={buckets.due}>
        {buckets.due.map(r => (
          <Row key={r.contact_id} r={r} action={
            <button onClick={() => markSent(r.contact_id)} disabled={busy === r.contact_id}
                    style={{ padding: '6px 13px', borderRadius: 7, border: 'none', background: '#111',
                             color: '#fff', fontSize: 12.5, cursor: busy === r.contact_id ? 'default' : 'pointer',
                             opacity: busy === r.contact_id ? 0.6 : 1 }}>
              {busy === r.contact_id ? 'Saving…' : 'Mark sent'}
            </button>
          } />
        ))}
      </Section>

      <Section title="Scheduled" hint="Waiting for their next date." items={buckets.scheduled}>
        {buckets.scheduled.map(r => (
          <Row key={r.contact_id} r={r} action={
            <span style={{ ...muted, minWidth: 110, textAlign: 'right' }}>{fmtDate(r.next_due_on)}</span>
          } />
        ))}
      </Section>

      {buckets.suppressed.length > 0 && (
        <Section title="Suppressed" hint="These addresses have bounced, so nothing will be sent to them." items={buckets.suppressed}>
          {buckets.suppressed.map(r => (
            <Row key={r.contact_id} r={r} action={<span style={{ ...muted, color: '#b45309' }}>Bounced</span>} />
          ))}
        </Section>
      )}

      <Section title="Finished" hint="All three phases complete." items={buckets.finished}>
        {buckets.finished.map(r => (
          <Row key={r.contact_id} r={r} action={<span style={muted}>Done</span>} />
        ))}
      </Section>
    </div>
  );
}
