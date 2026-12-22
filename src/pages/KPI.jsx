import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

// KPI page. Counts come from the kpi_summary database functions, which apply
// the date range and the owner scope.
//   My view:   the user's own numbers.
//   Team view: the user's whole team (sub-admin: self + reports; admin: all SDRs,
//              or one SDR when picked in the dropdown).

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

// The comparison window: the same-length period just before the current one
// (day → yesterday, week → last week, month → last month, quarter → last
// quarter; custom → the same number of days immediately before).
function prevRangeFor(period, start, end) {
  const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
  if (period === 'day') return [new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1), start];
  if (period === 'week') return [new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7), start];
  if (period === 'month') return [addMonths(start, -1), start];
  if (period === 'quarter') return [addMonths(start, -3), start];
  const len = end.getTime() - start.getTime();
  return [new Date(start.getTime() - len), start];
}

// Percentage change vs. the previous window. Returns null when there is no baseline.
function trendOf(cur, prev) {
  const c = Number(cur || 0);
  const p = Number(prev || 0);
  if (p === 0 && c === 0) return { dir: 'flat', pct: 0 };
  if (p === 0) return { dir: 'up', pct: null }; // new activity, no baseline
  const pct = Math.round(((c - p) / p) * 100);
  if (pct === 0) return { dir: 'flat', pct: 0 };
  return { dir: pct > 0 ? 'up' : 'down', pct: Math.abs(pct) };
}

function TrendBadge({ cur, prev }) {
  const t = trendOf(cur, prev);
  const color = t.dir === 'up' ? '#16a34a' : t.dir === 'down' ? '#dc2626' : '#888';
  const arrow = t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '–';
  const label = t.dir === 'up' && t.pct === null ? 'new' : `${t.pct ?? 0}%`;
  return (
    <span style={{ color, fontSize: 11, fontWeight: 600, marginLeft: 8 }} title="vs previous period">
      {arrow} {label}
    </span>
  );
}

// externalRange: when a page supplies one shared date range (e.g. the SDR
// dashboard's top filter), KPI uses it and hides its own period buttons.
// externalView / onViewChange: when a dashboard's shared filter bar owns My view / Team view,
// KPI follows it and hides its own toggle.
// externalOwnerId: when a dashboard's shared filter bar owns the person picker,
// KPI follows it and hides its own. '' means "everyone", which is why the test
// is against undefined rather than falsiness -- a dashboard showing all SDRs
// must still suppress the local dropdown. Embedded in a dashboard, KPI owns no
// filters of its own: there is one filter bar per page and this is not it.
export default function KPI({ externalRange = null, externalView, onViewChange, externalOwnerId } = {}) {
  const { user, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [period, setPeriod] = useState('week');
  const [customFrom, setCustomFrom] = useState(isoDate(new Date()));
  const [customTo, setCustomTo] = useState(isoDate(new Date()));
  const [owners, setOwners] = useState([]);
  const [localOwnerId, setLocalOwnerId] = useState(''); // '' = all SDRs (admin only, Team view)
  const ownerId = externalOwnerId !== undefined ? externalOwnerId : localOwnerId;
  const [localView, setLocalView] = useState(isAdmin ? 'team' : 'my'); // 'my' | 'team'
  const view = externalView ?? localView;
  const setView = v => { setLocalView(v); if (onViewChange) onViewChange(v); };
  const [rows, setRows] = useState(null);
  const [prevRows, setPrevRows] = useState([]);
  const [error, setError] = useState('');

  const [start, end] = useMemo(() => externalRange ? [externalRange.start, externalRange.end] : rangeFor(period, customFrom, customTo), [externalRange, period, customFrom, customTo]);
  const [prevStart, prevEnd] = useMemo(() => prevRangeFor(externalRange ? 'custom' : period, start, end), [externalRange, period, start, end]);

  useEffect(() => {
    if (!isAdmin) return;
    supabase.rpc('portfolio_lead_summary').then(({ data }) => {
      setOwners((data || []).map(r => ({ id: r.owner_id, name: r.full_name || 'SDR' })));
    });
  }, [isAdmin]);

  useEffect(() => {
    if (!user?.id) return;
    setError('');
    // Team view for everyone except an admin who picked one SDR; My view is the user's own numbers.
    const teamAll = view === 'team' && !(isAdmin && ownerId);
    const call = (s, e) => teamAll
      ? supabase.rpc('kpi_summary_team', { p_start: s.toISOString(), p_end: e.toISOString() })
      : supabase.rpc('kpi_summary', {
          p_start: s.toISOString(),
          p_end: e.toISOString(),
          p_owner: view === 'my' ? user.id : ownerId,
        });
    Promise.all([call(start, end), call(prevStart, prevEnd)]).then(([cur, prev]) => {
      const err = cur.error || prev.error;
      if (err) { setError(err.message); setRows([]); setPrevRows([]); return; }
      setRows(cur.data || []);
      setPrevRows(prev.data || []);
    });
  }, [user?.id, isAdmin, view, ownerId, start, end, prevStart, prevEnd]);

  const byGroup = name => (rows || []).find(r => r.group_name === name) || {};
  const prevByGroup = name => (prevRows || []).find(r => r.group_name === name) || {};
  const fmtRange = `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} – ${new Date(end.getTime() - 1).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  // Does KPI still own at least one control of its own?
  const ownsAnyFilter = externalView === undefined || !externalRange
    || (isAdmin && view === 'team' && externalOwnerId === undefined);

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
        {/* Embedded in a dashboard, the page header above already names the
            person, and KPI's own owner list is built from a different query, so
            repeating the name here risks showing a different (or missing) one. */}
        {externalOwnerId !== undefined ? fmtRange : <>{view === 'my'
          ? 'Your numbers'
          : isAdmin && ownerId
            ? (owners.find(o => o.id === ownerId)?.name || 'SDR')
            : isAdmin ? 'All SDRs' : 'Your team'} · {fmtRange}</>}
      </div>

      {/* Filters. Each control disappears when the page supplies that value, and
          the whole row disappears when the page supplies all of them -- otherwise
          an embedded KPI leaves an empty strip where its filter bar used to be. */}
      {ownsAnyFilter && (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        {externalView === undefined && <>
          <button onClick={() => setView('my')} style={segBtn(view === 'my')}>My view</button>
          <button onClick={() => setView('team')} style={segBtn(view === 'team')}>Team view</button>
        </>}
        {!externalRange && <span style={{ width: 8 }} />}
        {!externalRange && PERIODS.map(p => (
          <button key={p.key} onClick={() => setPeriod(p.key)} style={segBtn(period === p.key)}>{p.label}</button>
        ))}
        {!externalRange && period === 'custom' && (
          <>
            <input type="date" value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} style={inputStyle} />
            <span style={{ fontSize: 12, color: '#888' }}>to</span>
            <input type="date" value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} style={inputStyle} />
          </>
        )}
        {isAdmin && view === 'team' && externalOwnerId === undefined && (
          <select value={localOwnerId} onChange={e => setLocalOwnerId(e.target.value)} style={{ ...inputStyle, marginLeft: 'auto' }}>
            <option value="">All SDRs</option>
            {owners.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
      </div>
      )}

      {error &&<div style={{ fontSize: 12, color: '#b91c1c', marginBottom: 12 }}>{error}</div>}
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
                    <span>
                      <strong style={{ color: '#111' }}>{Number(r[m.key] || 0).toLocaleString('en-US')}</strong>
                      {m.key === 'contacts_added' && (
                        <TrendBadge cur={r[m.key]} prev={prevByGroup(g)[m.key]} />
                      )}
                    </span>
                  </div>
                ))}

                {/* Account coverage: how many accounts in this group have been touched */}
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '0.5px solid #e8e8e4' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#555', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 4 }}>Account coverage</div>
                  {[
                    { label: 'Accounts touched (in period)', value: r.accounts_touched, total: r.accounts_total },
                    { label: 'Accounts not touched (in period)', value: r.accounts_not_touched, total: r.accounts_total },
                    { label: 'Accounts never touched', value: r.accounts_never_touched, total: r.accounts_total, noTotal: true },
                  ].map((c, i) => (
                    <div key={c.label} style={{
                      display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#555',
                      padding: '7px 0', borderTop: i === 0 ? 'none' : '0.5px solid #f0f0ee',
                    }}>
                      <span>{c.label}</span>
                      <strong style={{ color: '#111' }}>
                        {Number(c.value || 0).toLocaleString('en-US')}
                        {!c.noTotal && <span style={{ color: '#888', fontWeight: 400 }}> / {Number(c.total || 0).toLocaleString('en-US')}</span>}
                      </strong>
                    </div>
                  ))}
                </div>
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
