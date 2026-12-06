import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

// KPI page. Counts come from the kpi_summary() database function, which
// applies the date range and the owner scope (admin: all SDRs or one SDR;
// everyone else: their own numbers only).

const PERIODS = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'quarter', label: 'Quarter' },
  { key: 'custom', label: 'Custom range' },
];

const GROUPS = ['P1', 'P2', 'P1+P2'];

const METRICS = [
  { key: 'initial_sent', label: 'Initial emails sent (fresh)' },
  { key: 'followup_sent', label: 'Follow-up emails sent' },
  { key: 'contacts_added', label: 'Contacts added' },
  { key: 'accounts_added', label: 'Accounts added' },
  { key: 'resp_cold', label: 'Responses: Cold' },
  { key: 'resp_negative', label: 'Responses: Negative' },
  { key: 'resp_warm', label: 'Responses: Warm' },
  { key: 'resp_prospect', label: 'Responses: Prospect' },
];

const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Returns [start, end) as local-midnight Date objects for a preset.
function rangeFor(period, customFrom, customTo) {
  const now = new Date();
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  if (period === 'day') {
    const s = startOfDay(now);
    return [s, addDays(s, 1)];
  }
  if (period === 'week') {
    const s = startOfDay(now);
    const offset = (s.getDay() + 6) % 7; // Monday = start of week
    const start = addDays(s, -offset);
    return [start, addDays(start, 7)];
  }
  if (period === 'month') {
    return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1)];
  }
  if (period === 'quarter') {
    const q = Math.floor(now.getMonth() / 3) * 3;
    return [new Date(now.getFullYear(), q, 1), new Date(now.getFullYear(), q + 3, 1)];
  }
  // custom: both dates inclusive
  const from = customFrom ? new Date(customFrom + 'T00:00:00') : startOfDay(now);
  const to = customTo ? addDays(new Date(customTo + 'T00:00:00'), 1) : addDays(startOfDay(now), 1);
  return [from, to];
}

export default function KPI() {
  const { user, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [period, setPeriod] = useState('week');
  const [customFrom, setCustomFrom] = useState(isoDate(new Date()));
  const [customTo, setCustomTo] = useState(isoDate(new Date()));
  const [owners, setOwners] = useState([]);
  const [ownerId, setOwnerId] = useState(''); // '' = all SDRs (admin only)
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  const [start, end] = useMemo(() => rangeFor(period, customFrom, customTo), [period, customFrom, customTo]);

  useEffect(() => {
    if (!isAdmin) return;
    supabase.rpc('portfolio_lead_summary').then(({ data }) => {
      setOwners((data || []).map(r => ({ id: r.owner_id, name: r.full_name || 'SDR' })));
    });
  }, [isAdmin]);

  useEffect(() => {
    if (!user?.id) return;
    setError('');
    supabase.rpc('kpi_summary', {
      p_start: start.toISOString(),
      p_end: end.toISOString(),
      p_owner: isAdmin && ownerId ? ownerId : null,
    }).then(({ data, error: err }) => {
      if (err) { setError(err.message); setRows([]); return; }
      setRows(data || []);
    });
  }, [user?.id, isAdmin, ownerId, start, end]);

  const byGroup = name => (rows || []).find(r => r.group_name === name) || {};
  const fmtRange = `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} – ${new Date(end.getTime() - 1).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  const inputStyle = { padding: '6px 10px', borderRadius: 8, border: '0.5px solid #e0e0dd', fontSize: 12, background: '#fff' };
  const segBtn = active => ({
    padding: '6px 12px', borderRadius: 8, fontSize: 12, cursor: 'pointer',
    border: '0.5px solid ' + (active ? '#111' : '#e0e0dd'),
    background: active ? '#111' : '#fff', color: active ? '#fff' : '#333',
  });

  return (
    <div style={{ padding: '24px 28px', maxWidth: 1100 }}>
      <div style={{ fontSize: 22, fontWeight: 700, color: '#111' }}>KPI</div>
      <div style={{ fontSize: 13, color: '#888', marginBottom: 18 }}>
        {isAdmin && !ownerId ? 'All SDRs' : isAdmin ? (owners.find(o => o.id === ownerId)?.name || 'SDR') : 'Your numbers'} · {fmtRange}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        {PERIODS.map(p => (
          <button key={p.key} onClick={() => setPeriod(p.key)} style={segBtn(period === p.key)}>{p.label}</button>
        ))}
        {period === 'custom' && (
          <>
            <input type="date" value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} style={inputStyle} />
            <span style={{ fontSize: 12, color: '#888' }}>to</span>
            <input type="date" value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} style={inputStyle} />
          </>
        )}
        {isAdmin && (
          <select value={ownerId} onChange={e => setOwnerId(e.target.value)} style={{ ...inputStyle, marginLeft: 'auto' }}>
            <option value="">All SDRs</option>
            {owners.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
      </div>

      {error && <div style={{ fontSize: 12, color: '#b91c1c', marginBottom: 12 }}>{error}</div>}
      {rows === null && <div style={{ fontSize: 12, color: '#bbb' }}>Loading…</div>}

      {rows !== null && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          {GROUPS.map(g => {
            const r = byGroup(g);
            return (
              <div key={g} style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#111', marginBottom: 10 }}>{g}</div>
                {METRICS.map((m, i) => (
                  <div key={m.key} style={{
                    display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#555',
                    padding: '7px 0', borderTop: i === 0 ? 'none' : '0.5px solid #f0f0ee',
                  }}>
                    <span>{m.label}</span>
                    <strong style={{ color: '#111' }}>{Number(r[m.key] || 0).toLocaleString('en-US')}</strong>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: 11, color: '#aaa', marginTop: 14 }}>
        Initial = first-touch emails (stage Fresh or Templated step 1). Follow-up = all later outbound emails. Responses are counted by response date; Cold/Negative/Warm/Prospect come from the response log. Tier comes from the contact's account.
      </div>
    </div>
  );
}
