import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

// Dashboard Analytics: Reach / Contact / Account views for the signed-in user's
// scope (admin: all SDRs or one SDR; everyone else: own contacts only).
// Reach numbers come from dash_breakdown() (aggregated in the database).
// Contact and Account lists are built from the contacts table under RLS.

const PERIODS = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'quarter', label: 'Quarter' },
  { key: 'custom', label: 'Custom range' },
];

const TABS = [
  { key: 'reach', label: 'Reach' },
  { key: 'contact', label: 'Contact' },
  { key: 'account', label: 'Account' },
];

const DIMS = [
  { key: 'persona', label: 'By persona' },
  { key: 'pitch_type', label: 'By pitch type' },
  { key: 'campaign', label: 'By campaign' },
  { key: 'region', label: 'By region' },
  { key: 'tier', label: 'By tier' },
  { key: 'sdr', label: 'By SDR' },
];

const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function rangeFor(period, customFrom, customTo) {
  const now = new Date();
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  if (period === 'day') { const s = startOfDay(now); return [s, addDays(s, 1)]; }
  if (period === 'week') {
    const s = startOfDay(now);
    const offset = (s.getDay() + 6) % 7;
    const start = addDays(s, -offset);
    return [start, addDays(start, 7)];
  }
  if (period === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1)];
  if (period === 'quarter') {
    const q = Math.floor(now.getMonth() / 3) * 3;
    return [new Date(now.getFullYear(), q, 1), new Date(now.getFullYear(), q + 3, 1)];
  }
  const from = customFrom ? new Date(customFrom + 'T00:00:00') : startOfDay(now);
  const to = customTo ? addDays(new Date(customTo + 'T00:00:00'), 1) : addDays(startOfDay(now), 1);
  return [from, to];
}

function prevRangeFor(period, start, end) {
  const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
  if (period === 'day') return [new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1), start];
  if (period === 'week') return [new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7), start];
  if (period === 'month') return [addMonths(start, -1), start];
  if (period === 'quarter') return [addMonths(start, -3), start];
  const len = end.getTime() - start.getTime();
  return [new Date(start.getTime() - len), start];
}

function trendOf(cur, prev) {
  const c = Number(cur || 0);
  const p = Number(prev || 0);
  if (p === 0 && c === 0) return { dir: 'flat', pct: 0 };
  if (p === 0) return { dir: 'up', pct: null };
  const pct = Math.round(((c - p) / p) * 100);
  if (pct === 0) return { dir: 'flat', pct: 0 };
  return { dir: pct > 0 ? 'up' : 'down', pct: Math.abs(pct) };
}

function TrendBadge({ cur, prev }) {
  const t = trendOf(cur, prev);
  const color = t.dir === 'up' ? '#16a34a' : t.dir === 'down' ? '#dc2626' : '#888';
  const arrow = t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '–';
  const label = t.dir === 'up' && t.pct === null ? 'new' : `${t.pct ?? 0}%`;
  return <span style={{ color, fontSize: 11, fontWeight: 600, marginLeft: 6 }} title="vs previous period">{arrow} {label}</span>;
}

const pct = v => (v === null || v === undefined ? '—' : `${(Number(v) * 100).toFixed(1)}%`);
const num = v => Number(v || 0).toLocaleString('en-US');
const regionOf = c => c.accounts?.hq_state || c.accounts?.country || '(none)';
const isOverdue = c => c.next_followup && new Date(c.next_followup) < new Date() && c.status !== 'won' && c.status !== 'lost' && !c.bounced;

const th = { textAlign: 'left', fontSize: 11, color: '#888', fontWeight: 600, padding: '8px 10px', borderBottom: '0.5px solid #e8e8e4', whiteSpace: 'nowrap' };
const td = { fontSize: 12, color: '#333', padding: '7px 10px', borderBottom: '0.5px solid #f2f2f0', whiteSpace: 'nowrap' };
const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16, marginBottom: 16, overflowX: 'auto' };

export default function DashboardAnalytics() {
  const { user, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [tab, setTab] = useState('reach');
  const [period, setPeriod] = useState('week');
  const [customFrom, setCustomFrom] = useState(isoDate(new Date()));
  const [customTo, setCustomTo] = useState(isoDate(new Date()));
  const [ownerId, setOwnerId] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [owners, setOwners] = useState([]);
  const [myRegions, setMyRegions] = useState(null);
  const [contacts, setContacts] = useState(null);
  const [cur, setCur] = useState(null);
  const [prev, setPrev] = useState([]);
  const [error, setError] = useState('');

  const [start, end] = useMemo(() => rangeFor(period, customFrom, customTo), [period, customFrom, customTo]);
  const [prevStart, prevEnd] = useMemo(() => prevRangeFor(period, start, end), [period, start, end]);

  useEffect(() => {
    if (!isAdmin) return;
    supabase.rpc('portfolio_lead_summary').then(({ data }) => {
      setOwners((data || []).map(r => ({ id: r.owner_id, name: r.full_name || 'SDR' })));
    });
  }, [isAdmin]);

  // SDRs see only their assigned territories (admins see all regions)
  useEffect(() => {
    if (!user?.id || isAdmin) return;
    supabase.from('territories').select('unit_value').eq('owner_id', user.id).then(({ data }) => {
      setMyRegions((data || []).map(t => t.unit_value));
    });
  }, [user?.id, isAdmin]);

  // Reach: database aggregation for the current and previous windows
  useEffect(() => {
    if (!user?.id) return;
    setError('');
    const params = { p_owner: isAdmin && ownerId ? ownerId : null, p_region: regionFilter || null, p_tier: tierFilter === 'ALL' ? null : tierFilter };
    Promise.all([
      supabase.rpc('dash_breakdown', { ...params, p_start: start.toISOString(), p_end: end.toISOString() }),
      supabase.rpc('dash_breakdown', { ...params, p_start: prevStart.toISOString(), p_end: prevEnd.toISOString() }),
    ]).then(([c, p]) => {
      const err = c.error || p.error;
      if (err) { setError(err.message); setCur([]); setPrev([]); return; }
      setCur(c.data || []);
      setPrev(p.data || []);
    });
  }, [user?.id, isAdmin, ownerId, regionFilter, tierFilter, start, end, prevStart, prevEnd]);

  // Contact and Account lists: contacts in scope (RLS limits SDRs to their own)
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      const rows = [];
      for (let o = 0; ; o += 1000) {
        const { data, error: e } = await supabase
          .from('contacts')
          .select('id,first_name,last_name,company,title,persona,pitch_type,campaign,status,sequence_step,last_contacted,next_followup,response_type,bounced,owner_id,account_id,accounts(name,tier,hq_state,country)')
          .range(o, o + 999);
        if (e) { if (!cancelled) setError(e.message); break; }
        if (!data?.length) break;
        rows.push(...data);
        if (data.length < 1000) break;
      }
      if (!cancelled) setContacts(rows);
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  const inScope = useMemo(() => (contacts || []).filter(c =>
    (isAdmin || (myRegions || []).includes(regionOf(c))) &&
    (!isAdmin || !ownerId || c.owner_id === ownerId) &&
    (!regionFilter || regionOf(c) === regionFilter) &&
    (tierFilter === 'ALL' || c.accounts?.tier === tierFilter)
  ), [contacts, isAdmin, ownerId, regionFilter, tierFilter, myRegions]);

  const regionOptions = useMemo(() => isAdmin
    ? [...new Set((contacts || []).map(regionOf))].sort()
    : [...(myRegions || [])].sort(), [contacts, isAdmin, myRegions]);
  const ownerName = id => owners.find(o => o.id === id)?.name || (id === user?.id ? (profile?.full_name || 'Me') : id);

  const searchLower = search.trim().toLowerCase();
  const visibleContacts = useMemo(() => inScope.filter(c => !searchLower ||
    `${c.first_name || ''} ${c.last_name || ''} ${c.company || ''} ${c.accounts?.name || ''}`.toLowerCase().includes(searchLower)
  ), [inScope, searchLower]);

  const accountRows = useMemo(() => {
    const map = new Map();
    inScope.forEach(c => {
      const id = c.account_id || '(no account)';
      if (!map.has(id)) map.set(id, { id, name: c.accounts?.name || c.company || '(no account)', tier: c.accounts?.tier || '—', region: regionOf(c), contacts: 0, yet: 0, responded: 0, overdue: 0, personas: new Set(), pitches: new Set() });
      const a = map.get(id);
      a.contacts += 1;
      if (['yet_to_contact', 'Fresh'].includes(c.status) && !c.bounced) a.yet += 1;
      if (c.response_type) a.responded += 1;
      if (isOverdue(c)) a.overdue += 1;
      if (c.persona) a.personas.add(c.persona);
      if (c.pitch_type) a.pitches.add(c.pitch_type);
    });
    return [...map.values()].filter(a => !searchLower || a.name.toLowerCase().includes(searchLower)).sort((a, b) => b.contacts - a.contacts);
  }, [inScope, searchLower]);

  const prevIndex = useMemo(() => {
    const m = new Map();
    (prev || []).forEach(r => m.set(`${r.dim}|${r.key}`, r));
    return m;
  }, [prev]);

  const fmtRange = `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} – ${new Date(end.getTime() - 1).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  const inputStyle = { padding: '6px 10px', borderRadius: 8, border: '0.5px solid #e0e0dd', fontSize: 12, background: '#fff' };
  const segBtn = active => ({
    padding: '6px 12px', borderRadius: 8, fontSize: 12, cursor: 'pointer',
    border: '0.5px solid ' + (active ? '#111' : '#e0e0dd'), background: active ? '#111' : '#fff', color: active ? '#fff' : '#333',
  });

  const reachTable = (dim) => {
    const rows = (cur || []).filter(r => r.dim === dim.key).sort((a, b) => Number(b.contacts) - Number(a.contacts));
    if (!rows.length) return <div style={{ fontSize: 12, color: '#aaa' }}>No data in this period.</div>;
    return (
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}>{dim.label.replace('By ', '')}</th>
            <th style={th}>Contacts</th>
            <th style={th}>Yet to contact</th>
            <th style={th}>Emails sent</th>
            <th style={th}>Contacts emailed</th>
            <th style={th}>Responses</th>
            <th style={th}>Prospect</th>
            <th style={th}>Warm</th>
            <th style={th}>Overdue</th>
            <th style={th}>Reply rate</th>
            <th style={th}>Positive rate</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const p = prevIndex.get(`${dim.key}|${r.key}`);
            const label = dim.key === 'sdr' ? ownerName(r.key) : r.key;
            return (
              <tr key={`${dim.key}-${r.key}`}>
                <td style={{ ...td, fontWeight: 600 }}>{label}</td>
                <td style={td}>{num(r.contacts)}</td>
                <td style={td}>{num(r.yet_to_contact)}</td>
                <td style={td}>{num(r.emails_sent)}<TrendBadge cur={r.emails_sent} prev={p?.emails_sent} /></td>
                <td style={td}>{num(r.contacts_emailed)}</td>
                <td style={td}>{num(r.responses)}</td>
                <td style={td}>{num(r.prospect)}</td>
                <td style={td}>{num(r.warm)}</td>
                <td style={{ ...td, color: Number(r.overdue) > 0 ? '#dc2626' : '#333' }}>{num(r.overdue)}</td>
                <td style={td}>{pct(r.reply_rate)}<TrendBadge cur={r.reply_rate} prev={p?.reply_rate} /></td>
                <td style={td}>{pct(r.positive_rate)}<TrendBadge cur={r.positive_rate} prev={p?.positive_rate} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  const contactTable = () => (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}>Contact</th><th style={th}>Company</th><th style={th}>Account</th><th style={th}>Tier</th>
          <th style={th}>Region</th><th style={th}>Persona</th><th style={th}>Pitch type</th><th style={th}>Campaign</th>
          <th style={th}>Stage</th><th style={th}>Step</th><th style={th}>Last contacted</th><th style={th}>Next follow-up</th>
          <th style={th}>Response</th><th style={th}>Flags</th>
        </tr>
      </thead>
      <tbody>
        {visibleContacts.slice(0, 500).map(c => (
          <tr key={c.id}>
            <td style={{ ...td, fontWeight: 600 }}>{`${c.first_name || ''} ${c.last_name || ''}`.trim() || '—'}</td>
            <td style={td}>{c.company || '—'}</td>
            <td style={td}>{c.accounts?.name || '—'}</td>
            <td style={td}>{c.accounts?.tier || '—'}</td>
            <td style={td}>{regionOf(c)}</td>
            <td style={td}>{c.persona || '—'}</td>
            <td style={td}>{c.pitch_type || '—'}</td>
            <td style={td}>{c.campaign || '—'}</td>
            <td style={td}>{c.bounced ? 'bounced' : c.status}</td>
            <td style={td}>{c.sequence_step ?? 0}</td>
            <td style={td}>{c.last_contacted ? new Date(c.last_contacted).toLocaleDateString() : '—'}</td>
            <td style={td}>{c.next_followup ? new Date(c.next_followup).toLocaleDateString() : '—'}</td>
            <td style={td}>{c.response_type || '—'}</td>
            <td style={{ ...td, color: isOverdue(c) ? '#dc2626' : '#888' }}>{isOverdue(c) ? '⚠ Overdue' : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const accountTable = () => (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}>Account</th><th style={th}>Tier</th><th style={th}>Region</th><th style={th}>Contacts</th>
          <th style={th}>Yet to contact</th><th style={th}>Responded</th><th style={th}>Overdue</th>
          <th style={th}>Personas</th><th style={th}>Pitch types</th>
        </tr>
      </thead>
      <tbody>
        {accountRows.slice(0, 500).map(a => (
          <tr key={a.id}>
            <td style={{ ...td, fontWeight: 600 }}>{a.name}</td>
            <td style={td}>{a.tier}</td>
            <td style={td}>{a.region}</td>
            <td style={td}>{num(a.contacts)}</td>
            <td style={td}>{num(a.yet)}</td>
            <td style={td}>{num(a.responded)}</td>
            <td style={{ ...td, color: a.overdue > 0 ? '#dc2626' : '#333' }}>{num(a.overdue)}</td>
            <td style={td}>{[...a.personas].join(', ') || '—'}</td>
            <td style={td}>{[...a.pitches].join(', ') || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div style={{ padding: '24px 28px', maxWidth: 1400 }}>
      <div style={{ fontSize: 22, fontWeight: 700, color: '#111' }}>Dashboard</div>
      <div style={{ fontSize: 13, color: '#888', marginBottom: 18 }}>
        {isAdmin
          ? `${!ownerId ? 'All SDRs' : ownerName(ownerId)} · All regions`
          : `${profile?.full_name || 'Your'} · Territories: ${(myRegions || []).join(', ') || 'none assigned'}`} · {fmtRange}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        {PERIODS.map(p => <button key={p.key} onClick={() => setPeriod(p.key)} style={segBtn(period === p.key)}>{p.label}</button>)}
        {period === 'custom' && (
          <>
            <input type="date" value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} style={inputStyle} />
            <span style={{ fontSize: 12, color: '#888' }}>to</span>
            <input type="date" value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} style={inputStyle} />
          </>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        {TABS.map(t => <button key={t.key} onClick={() => setTab(t.key)} style={segBtn(tab === t.key)}>{t.label}</button>)}
        <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} style={{ ...inputStyle, marginLeft: 'auto' }}>
          <option value="ALL">All tiers</option>
          <option value="P1">P1</option>
          <option value="P2">P2</option>
        </select>
        <select value={regionFilter} onChange={e => setRegionFilter(e.target.value)} style={inputStyle}>
          <option value="">All regions</option>
          {regionOptions.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
        {isAdmin && (
          <select value={ownerId} onChange={e => setOwnerId(e.target.value)} style={inputStyle}>
            <option value="">All SDRs</option>
            {owners.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        {tab !== 'reach' && (
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, company or account" style={{ ...inputStyle, minWidth: 240 }} />
        )}
      </div>

      {error && <div style={{ fontSize: 12, color: '#b91c1c', marginBottom: 12 }}>{error}</div>}

      {tab === 'reach' && (
        cur === null ? <div style={{ fontSize: 12, color: '#bbb' }}>Loading…</div> : DIMS.map(d => (
          <div key={d.key} style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#111', marginBottom: 10 }}>{d.label}</div>
            {reachTable(d)}
          </div>
        ))
      )}

      {tab === 'contact' && (
        <div style={card}>
          <div style={{ fontSize: 13, color: '#666', marginBottom: 10 }}>
            {contacts === null ? 'Loading contacts…' : `Showing ${Math.min(visibleContacts.length, 500)} of ${visibleContacts.length} contacts`}
          </div>
          {contacts !== null && contactTable()}
        </div>
      )}

      {tab === 'account' && (
        <div style={card}>
          <div style={{ fontSize: 13, color: '#666', marginBottom: 10 }}>
            {contacts === null ? 'Loading accounts…' : `Showing ${Math.min(accountRows.length, 500)} of ${accountRows.length} accounts`}
          </div>
          {contacts !== null && accountTable()}
        </div>
      )}

      <div style={{ fontSize: 11, color: '#aaa', marginTop: 8 }}>
        Reply rate = contacts who responded ÷ contacts emailed in the period. Positive rate = Prospect + Warm ÷ responses. Arrows compare with the previous period of the same length. Persona, pitch type and campaign come from each contact; a contact with several pitch types is counted under its primary pitch.
      </div>
    </div>
  );
}
