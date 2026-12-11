import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';

// Events are the top of the EVENTS team's model: Event -> Accounts -> Contacts.
// Row-level security decides what is listed here — an SDR sees the events
// assigned to them, a team admin sees every event in their team — so this page
// deliberately does not filter by owner itself.

const STATUS_LABELS = {
  planned: 'Planned',
  active: 'Running',
  done: 'Finished',
};

function fmtRange(startsOn, endsOn) {
  if (!startsOn && !endsOn) return 'Dates to be set';
  const opts = { day: 'numeric', month: 'short', year: 'numeric' };
  const s = startsOn ? new Date(startsOn + 'T00:00:00').toLocaleDateString(undefined, opts) : null;
  const e = endsOn ? new Date(endsOn + 'T00:00:00').toLocaleDateString(undefined, opts) : null;
  if (s && e && s !== e) return s + ' – ' + e;
  return s || e;
}

const card = {
  background: '#fff',
  border: '0.5px solid #e8e8e4',
  borderRadius: 10,
  padding: 16,
};

const label = { fontSize: 11, color: '#999', marginBottom: 4, display: 'block' };

const input = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid #e0e0e0',
  fontSize: 13,
  boxSizing: 'border-box',
};

export default function Events() {
  const { profile, user } = useAuth();
  const canManage = profile?.role === 'admin' || profile?.role === 'sub-admin';

  const [events, setEvents] = useState([]);
  const [counts, setCounts] = useState({});
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '', starts_on: '', ends_on: '', location: '', owner_id: '',
  });

  const load = useCallback(async () => {
    setLoading(true);

    const { data: evs, error } = await supabase
      .from('events')
      .select('id, name, starts_on, ends_on, location, owner_id, status, previous_event_id')
      .order('starts_on', { ascending: true, nullsFirst: false });

    if (error) {
      toast.error('Could not load events');
      setLoading(false);
      return;
    }

    const list = evs || [];
    setEvents(list);

    if (list.length) {
      const ids = list.map(e => e.id);
      const [{ data: accRows }, { data: conRows }] = await Promise.all([
        supabase.from('event_accounts').select('event_id').in('event_id', ids),
        supabase.from('event_contacts').select('event_id').in('event_id', ids),
      ]);
      const tally = {};
      for (const id of ids) tally[id] = { accounts: 0, contacts: 0 };
      for (const r of accRows || []) tally[r.event_id].accounts += 1;
      for (const r of conRows || []) tally[r.event_id].contacts += 1;
      setCounts(tally);
    } else {
      setCounts({});
    }

    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  // People this event can be assigned to. Row-level security limits this to
  // the team members the signed-in person is allowed to see.
  useEffect(() => {
    if (!canManage) return;
    (async () => {
      const { data } = await supabase
        .from('org_hierarchy')
        .select('user_id, full_name, role')
        .order('full_name');
      setPeople(data || []);
    })();
  }, [canManage]);

  async function createEvent(e) {
    e.preventDefault();
    if (!form.name.trim()) { toast.error('Give the event a name'); return; }
    if (form.starts_on && form.ends_on && form.ends_on < form.starts_on) {
      toast.error('The end date is before the start date');
      return;
    }

    setSaving(true);
    const { error } = await supabase.from('events').insert({
      team_id: profile?.team_id,
      name: form.name.trim(),
      starts_on: form.starts_on || null,
      ends_on: form.ends_on || null,
      location: form.location.trim() || null,
      owner_id: form.owner_id || null,
      created_by: user?.id || null,
    });
    setSaving(false);

    if (error) { toast.error(error.message); return; }

    toast.success('Event created');
    setForm({ name: '', starts_on: '', ends_on: '', location: '', owner_id: '' });
    setShowForm(false);
    load();
  }

  const nameFor = (id) => {
    if (!id) return 'Unassigned';
    if (id === user?.id) return 'You';
    return people.find(p => p.user_id === id)?.full_name || 'A team member';
  };

  return (
    <div style={{ padding: 24, maxWidth: 1000 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: '#111', margin: 0 }}>Events</h1>
          <p style={{ fontSize: 13, color: '#777', margin: '4px 0 0' }}>
            {canManage
              ? 'Every event your team is running, and who owns each one.'
              : 'The events assigned to you.'}
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setShowForm(v => !v)}
            style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #e0e0e0',
                     background: showForm ? '#fff' : '#111', color: showForm ? '#555' : '#fff',
                     fontSize: 13, cursor: 'pointer' }}
          >
            {showForm ? 'Cancel' : 'New event'}
          </button>
        )}
      </div>

      {showForm && canManage && (
        <form onSubmit={createEvent} style={{ ...card, marginBottom: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div>
              <span style={label}>Event name</span>
              <input style={input} value={form.name} placeholder="e.g. Test Expo 2027"
                     onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <span style={label}>Starts</span>
              <input style={input} type="date" value={form.starts_on}
                     onChange={e => setForm({ ...form, starts_on: e.target.value })} />
            </div>
            <div>
              <span style={label}>Ends</span>
              <input style={input} type="date" value={form.ends_on}
                     onChange={e => setForm({ ...form, ends_on: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div>
              <span style={label}>Location</span>
              <input style={input} value={form.location} placeholder="e.g. London"
                     onChange={e => setForm({ ...form, location: e.target.value })} />
            </div>
            <div>
              <span style={label}>Assign to</span>
              <select style={input} value={form.owner_id}
                      onChange={e => setForm({ ...form, owner_id: e.target.value })}>
                <option value="">Unassigned for now</option>
                {people.map(p => (
                  <option key={p.user_id} value={p.user_id}>{p.full_name || 'Team member'}</option>
                ))}
              </select>
            </div>
          </div>
          <button type="submit" disabled={saving}
                  style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#111',
                           color: '#fff', fontSize: 13, cursor: saving ? 'default' : 'pointer',
                           opacity: saving ? 0.6 : 1 }}>
            {saving ? 'Creating…' : 'Create event'}
          </button>
        </form>
      )}

      {loading ? (
        <div style={{ color: '#aaa', fontSize: 14, padding: '40px 0', textAlign: 'center' }}>Loading…</div>
      ) : events.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', padding: 40, color: '#777', fontSize: 14 }}>
          {canManage
            ? 'No events yet. Create one and assign it to someone on your team.'
            : 'No events are assigned to you yet.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {events.map(ev => {
            const c = counts[ev.id] || { accounts: 0, contacts: 0 };
            return (
              <Link key={ev.id} to={'/events/' + ev.id} style={{ ...card, display: 'block', textDecoration: 'none', color: 'inherit' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: '#111' }}>
                      {ev.name}
                      {ev.previous_event_id && (
                        <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 500, color: '#777',
                                       background: '#f0f0ee', borderRadius: 20, padding: '2px 8px' }}>
                          continues last year
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#777', marginTop: 4 }}>
                      {fmtRange(ev.starts_on, ev.ends_on)}
                      {ev.location ? ' · ' + ev.location : ''}
                      {' · '}{nameFor(ev.owner_id)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 11, color: '#999' }}>
                      {STATUS_LABELS[ev.status] || ev.status}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#555', marginTop: 4 }}>
                      {c.accounts} {c.accounts === 1 ? 'account' : 'accounts'} · {c.contacts} {c.contacts === 1 ? 'contact' : 'contacts'}
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
