import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useSearchParams } from 'react-router-dom';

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
  { key: 'sdr', label: 'By owner' },
  { key: 'persona', label: 'By persona' },
  { key: 'pitch_type', label: 'By pitch type' },
  { key: 'campaign', label: 'By campaign' },
  { key: 'region', label: 'By region' },
  { key: 'tier', label: 'By tier' },
];

// Contact tab: status snapshot by these dimensions (industry added here)
const CONTACT_DIMS = [
  { key: 'industry', label: 'By industry' },
  ...DIMS,
];

// Account tab: account-level status by these dimensions
const ACCOUNT_DIMS = [
  { key: 'industry', label: 'By industry' },
  { key: 'region', label: 'By region' },
  { key: 'tier', label: 'By tier' },
  { key: 'sdr', label: 'By owner' },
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

const TIPS = {"Contacts": "Number of contacts in the selected scope (your own contacts, or the chosen SDR for admins), after the tier and region filters.", "Yet to contact": "Contacts still at Fresh or Yet to contact status that have not bounced. They have not received a first email.", "Emails sent": "Outbound emails with a send time inside the selected period, across all sequence steps.", "Contacts emailed": "Distinct contacts that received at least one outbound email inside the selected period.", "Responses": "Contacts whose reply was logged inside the selected period (email_responses, by response date).", "Prospect": "Responses in the period classed as Prospect (a qualified interest).", "Warm": "Responses in the period classed as Warm (interested, not yet qualified).", "Overdue": "Contacts whose next follow-up date has passed, excluding won, lost and bounced. Shows the current position, not the period.", "Reply rate": "Responses ÷ contacts emailed in the period. Arrow shows the change against the previous period of the same length.", "Positive rate": "(Prospect + Warm) ÷ responses in the period. Arrow shows the change against the previous period.", "Account": "Account name from the accounts table for each contact. Contacts with no account show as (no account).", "Tier": "Account tier (P1 or P2) from the accounts table.", "Region": "Account state (or country when no state is set) from the accounts table.", "Company": "Company name on the contact record.", "Persona": "Persona tag on the contact record.", "Pitch type": "Primary pitch type on the contact record. Contacts with several pitch types are counted under their primary one.", "Campaign": "Campaign tag on the contact record.", "Stage": "Current status of the contact (for example Fresh, F1, F2, won, lost, bounced).", "Step": "Sequence step the contact has reached (sequence_step on the contact record).", "Last contacted": "Date of the most recent outreach to the contact (last_contacted).", "Next follow-up": "Date the next follow-up is due (next_followup on the contact record).", "Response": "Latest response type logged for the contact (Prospect, Warm, Cold or Negative).", "Flags": "Overdue is shown when the next follow-up date has passed and the contact is not won, lost or bounced.", "Responded": "Contacts in this account with a response logged, at any date.", "Personas": "Distinct personas across the contacts in this account.", "Pitch types": "Distinct primary pitch types across the contacts in this account."};

function Info({ text }) {
  return (
    <span title={text} style={{ display: 'inline-block', marginLeft: 5, width: 13, height: 13, lineHeight: '13px', textAlign: 'center', borderRadius: '50%', border: '1px solid #9ca3af', color: '#6b7280', fontSize: 9, fontWeight: 700, cursor: 'help', verticalAlign: 'middle', fontStyle: 'normal' }}>i</span>
  );
}

function Th({ label }) {
  return <th style={th}>{label}{TIPS[label] && <Info text={TIPS[label]} />}</th>;
}

const pct = v => (v === null || v === undefined ? '—' : `${(Number(v) * 100).toFixed(1)}%`);
const num = v => Number(v || 0).toLocaleString('en-US');
const regionOf = c => c.accounts?.hq_state || c.accounts?.country || '(none)';
const isOverdue = c => c.next_followup && new Date(c.next_followup) < new Date() && c.status !== 'won' && c.status !== 'lost' && !c.bounced;

const th = { textAlign: 'left', fontSize: 11, color: '#888', fontWeight: 600, padding: '8px 10px', borderBottom: '0.5px solid #e8e8e4', whiteSpace: 'nowrap' };
const td = { fontSize: 12, color: '#333', padding: '7px 10px', borderBottom: '0.5px solid #f2f2f0', whiteSpace: 'nowrap' };
const thNum = { ...th, textAlign: 'right' };
const tdNum = { ...td, textAlign: 'right', verticalAlign: 'top' };
const DIM_TITLE = { industry: 'Industry', region: 'Region', tier: 'Tier', sdr: 'Owner', persona: 'Persona', pitch_type: 'Pitch type', campaign: 'Campaign' };
const dimTitle = key => DIM_TITLE[key] || key;

// Total with a P1 / P2 split underneath as small chips; zero values are muted
function SplitCell({ total, p1, p2, alert }) {
  const chip = (label, v, bg, fg) => (
    <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 10, marginRight: 4, background: Number(v) ? bg : '#f5f5f3', color: Number(v) ? fg : '#bbb' }}>
      {label} {num(v)}
    </span>
  );
  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 600, color: alert && Number(total) > 0 ? '#dc2626' : '#111' }}>{num(total)}</div>
      <div style={{ marginTop: 3 }}>
        {chip('P1', p1, '#e8f0fe', '#1d4ed8')}
        {chip('P2', p2, '#fef3c7', '#b45309')}
      </div>
    </div>
  );
}
const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16, marginBottom: 16, overflowX: 'auto' };

export default function DashboardAnalytics() {
  const { user, profile, viewingAs } = useAuth();
  // "Viewing as" (admin impersonation): the database scopes data to this user instead of the admin
  const viewAs = viewingAs?.id || null;
  const viewerId = viewAs || user?.id;
  const isAdmin = profile?.role === 'admin';
  const isSubAdmin = profile?.role === 'sub-admin';
  const [tab, setTab] = useState('reach');
  const [period, setPeriod] = useState('week');
  const [customFrom, setCustomFrom] = useState(isoDate(new Date()));
  const [customTo, setCustomTo] = useState(isoDate(new Date()));
  const [ownerId, setOwnerId] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [view, setView] = useState('team');   // sub-admins: 'my' or 'team'
  const [memberId, setMemberId] = useState(''); // sub-admins: one reporter in Team view
  // Arriving from a dashboard owner name: ?owner=<id> opens straight into that
  // person's numbers instead of making the sub-admin set the filter by hand.
  const [searchParams, setSearchParams] = useSearchParams();
  const ownerFromUrl = searchParams.get('owner') || '';
  // Whose data the page shows: admin = all / chosen owner; sub-admin = my contacts or reporters; owner = mine
  // Admin: My view = own contacts; Team view = all SDRs, or the one picked in the SDR dropdown.
  const effOwner = isAdmin ? (view === 'my' ? viewerId : (ownerId || null)) : (isSubAdmin ? (view === 'my' ? viewerId : (memberId || null)) : viewerId);
  const [search, setSearch] = useState('');
  const [owners, setOwners] = useState([]);
  const [profileNames, setProfileNames] = useState({});
  const [contacts, setContacts] = useState(null);
  const [statusRows, setStatusRows] = useState(null);
  const [accountStatusRows, setAccountStatusRows] = useState(null);
  const [cur, setCur] = useState(null);
  const [prev, setPrev] = useState([]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ownerFromUrl) return;
    setView('team');
    if (isAdmin) setOwnerId(ownerFromUrl); else setMemberId(ownerFromUrl);
  }, [ownerFromUrl, isAdmin]);

  const [start, end] = useMemo(() => rangeFor(period, customFrom, customTo), [period, customFrom, customTo]);
  const [prevStart, prevEnd] = useMemo(() => prevRangeFor(period, start, end), [period, start, end]);

  useEffect(() => {
    if (!isAdmin) return;
    supabase.rpc('portfolio_lead_summary', { p_view_as: viewAs }).then(({ data }) => {
      setOwners((data || []).map(r => ({ id: r.owner_id, name: r.full_name || 'SDR' })));
    });
  }, [isAdmin, viewAs]);

  // Owner names for the "By owner" table (name on file, else from login email)
  useEffect(() => {
    if (!user?.id) return;
    supabase.rpc('dash_owner_names', { p_view_as: viewAs }).then(({ data }) => {
      const map = {};
      (data || []).forEach(p => { if (p.display_name) map[p.owner_id] = p.display_name; });
      setProfileNames(map);
    });
  }, [user?.id, viewAs]);

  // Reach: database aggregation for the current and previous windows
  useEffect(() => {
    if (!user?.id) return;
    setError('');
    const params = { p_owner: effOwner, p_region: regionFilter || null, p_tier: tierFilter === 'ALL' ? null : tierFilter, p_view_as: viewAs };
    Promise.all([
      supabase.rpc('dash_breakdown', { ...params, p_start: start.toISOString(), p_end: end.toISOString() }),
      supabase.rpc('dash_breakdown', { ...params, p_start: prevStart.toISOString(), p_end: prevEnd.toISOString() }),
    ]).then(([c, p]) => {
      const err = c.error || p.error;
      if (err) { setError(err.message); setCur([]); setPrev([]); return; }
      setCur(c.data || []);
      setPrev(p.data || []);
    });
  }, [user?.id, isAdmin, effOwner, regionFilter, tierFilter, start, end, prevStart, prevEnd, viewAs]);

  // Pipeline by stage (snapshot, not period-filtered) and responses by type (period-filtered)
  useEffect(() => {
    if (!user?.id) return;
    supabase.rpc('dash_pipeline_summary', {
      p_owner: effOwner,
      p_region: regionFilter || null,
      p_tier: tierFilter === 'ALL' ? null : tierFilter,
      p_start: start.toISOString(),
      p_end: end.toISOString(),
      p_view_as: viewAs,
    }).then(({ data, error: e }) => {
      if (e) { setError(e.message); return; }
      setSummary(data ?? { stages: {}, responses: {} });
    });
  }, [user?.id, isAdmin, effOwner, regionFilter, tierFilter, start, end, viewAs]);

  // Contact tab: contact status counts by dimension (database aggregation, scoped like Reach)
  useEffect(() => {
    if (!user?.id) return;
    supabase.rpc('dash_contact_status', {
      p_owner: effOwner,
      p_region: regionFilter || null,
      p_tier: tierFilter === 'ALL' ? null : tierFilter,
      p_view_as: viewAs,
    }).then(({ data, error: e }) => {
      if (e) { setError(e.message); setStatusRows([]); return; }
      setStatusRows(data || []);
    });
  }, [user?.id, effOwner, regionFilter, tierFilter, viewAs]);

  // Account tab: account status counts by dimension (database aggregation, scoped like Reach)
  useEffect(() => {
    if (!user?.id) return;
    supabase.rpc('dash_account_status', {
      p_owner: effOwner,
      p_region: regionFilter || null,
      p_tier: tierFilter === 'ALL' ? null : tierFilter,
      p_view_as: viewAs,
    }).then(({ data, error: e }) => {
      if (e) { setError(e.message); setAccountStatusRows([]); return; }
      setAccountStatusRows(data || []);
    });
  }, [user?.id, effOwner, regionFilter, tierFilter, viewAs]);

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
    (isAdmin
      ? (view === 'my' ? c.owner_id === user?.id : (!ownerId || c.owner_id === ownerId))
      : (isSubAdmin && view === 'team'
          ? (memberId ? c.owner_id === memberId : c.owner_id !== user?.id)
          : c.owner_id === user?.id)) &&
    (!regionFilter || regionOf(c) === regionFilter) &&
    (tierFilter === 'ALL' || c.accounts?.tier === tierFilter)
  ), [contacts, isAdmin, isSubAdmin, view, memberId, user?.id, ownerId, regionFilter, tierFilter]);


  const regionOptions = useMemo(() => [...new Set((contacts || []).map(regionOf))].sort(), [contacts]);
  const ownerName = id => profileNames[id] || owners.find(o => o.id === id)?.name || (id === user?.id ? (profile?.full_name || 'Me') : 'Owner');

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
            <th style={th}>{dim.key === 'sdr' ? 'Owner' : dim.label.replace('By ', '')}</th>
            <Th label="Contacts" />
            <Th label="Yet to contact" />
            <Th label="Emails sent" />
            <Th label="Contacts emailed" />
            <Th label="Responses" />
            <Th label="Prospect" />
            <Th label="Warm" />
            <Th label="Overdue" />
            <Th label="Reply rate" />
            <Th label="Positive rate" />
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

  const statusTable = (dim) => {
    const rows = (statusRows || []).filter(r => r.dim === dim.key).sort((a, b) => Number(b.contacts) - Number(a.contacts));
    if (!rows.length) return <div style={{ fontSize: 12, color: '#aaa' }}>No contacts in scope.</div>;
    return (
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}>{dim.key === 'sdr' ? 'Owner' : dim.label.replace('By ', '')}</th>
            <Th label="Contacts" />
            <Th label="Yet to contact" />
            <Th label="Fresh" />
            <Th label="F1" />
            <Th label="F2" />
            <Th label="F3" />
            <Th label="F4" />
            <Th label="F5" />
            <Th label="Bounced" />
            <Th label="Overdue" />
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const label = dim.key === 'sdr' ? ownerName(r.key) : r.key;
            return (
              <tr key={`${dim.key}-${r.key}`}>
                <td style={{ ...td, fontWeight: 600 }}>{label}</td>
                <td style={td}>{num(r.contacts)}</td>
                <td style={td}>{num(r.yet_to_contact)}</td>
                <td style={td}>{num(r.fresh)}</td>
                <td style={td}>{num(r.f1)}</td>
                <td style={td}>{num(r.f2)}</td>
                <td style={td}>{num(r.f3)}</td>
                <td style={td}>{num(r.f4)}</td>
                <td style={td}>{num(r.f5)}</td>
                <td style={td}>{num(r.bounced)}</td>
                <td style={{ ...td, color: Number(r.overdue) > 0 ? '#dc2626' : '#333' }}>{num(r.overdue)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  const accountStatusTable = (dim) => {
    const rows = (accountStatusRows || [])
      .filter(r => r.dim === dim.key)
      .sort((a, b) => (a.key === '(none)') - (b.key === '(none)') || Number(b.accounts) - Number(a.accounts));
    if (!rows.length) return <div style={{ fontSize: 12, color: '#aaa' }}>No accounts in scope.</div>;

    const sum = k => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
    const totals = {
      accounts: sum('accounts'), accounts_p1: sum('accounts_p1'), accounts_p2: sum('accounts_p2'),
      not_started: sum('not_started'), not_started_p1: sum('not_started_p1'), not_started_p2: sum('not_started_p2'),
      in_progress: sum('in_progress'), in_progress_p1: sum('in_progress_p1'), in_progress_p2: sum('in_progress_p2'),
      responded: sum('responded'), responded_p1: sum('responded_p1'), responded_p2: sum('responded_p2'),
      overdue: sum('overdue'), overdue_p1: sum('overdue_p1'), overdue_p2: sum('overdue_p2'),
    };
    const metrics = [
      ['accounts', 'Accounts', false],
      ['not_started', 'Not started', false],
      ['in_progress', 'In progress', false],
      ['responded', 'With responses', false],
      ['overdue', 'Overdue', true],
    ];
    const labelOf = r => (dim.key === 'sdr' ? ownerName(r.key) : (r.key === '(none)' ? 'Not set' : r.key));

    return (
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}>{dimTitle(dim.key)}</th>
            {metrics.map(([k, label]) => <th key={k} style={thNum}>{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={`${dim.key}-${r.key}`} style={{ background: r.key === '(none)' ? '#fafaf8' : 'transparent' }}>
              <td style={{ ...td, fontWeight: 600, color: r.key === '(none)' ? '#888' : '#111' }}>{labelOf(r)}</td>
              {metrics.map(([k, , alert]) => (
                <td key={k} style={tdNum}>
                  <SplitCell total={r[k]} p1={r[`${k}_p1`]} p2={r[`${k}_p2`]} alert={alert} />
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <td style={{ ...td, fontWeight: 700, borderTop: '1px solid #e8e8e4', borderBottom: 'none' }}>Total</td>
            {metrics.map(([k, , alert]) => (
              <td key={k} style={{ ...tdNum, borderTop: '1px solid #e8e8e4', borderBottom: 'none' }}>
                <SplitCell total={totals[k]} p1={totals[`${k}_p1`]} p2={totals[`${k}_p2`]} alert={alert} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    );
  };

  const contactTable = () => (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}>Contact</th><Th label="Company" /><Th label="Account" /><Th label="Tier" />
          <Th label="Region" /><Th label="Persona" /><Th label="Pitch type" /><Th label="Campaign" />
          <Th label="Stage" /><Th label="Step" /><Th label="Last contacted" /><Th label="Next follow-up" />
          <Th label="Response" /><Th label="Flags" />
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
          <Th label="Account" /><Th label="Tier" /><Th label="Region" /><Th label="Contacts" />
          <Th label="Yet to contact" /><Th label="Responded" /><Th label="Overdue" />
          <Th label="Personas" /><Th label="Pitch types" />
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
        {isAdmin && view === 'team'
          ? `${!ownerId ? 'All SDRs' : ownerName(ownerId)} · All regions`
          : isAdmin ? `${profile?.full_name || 'Your'} · Your contacts`
          : `${profile?.full_name || 'Your'} · Your contacts`} · {fmtRange}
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
        {(isAdmin || isSubAdmin) && (
          <div style={{ display: 'flex', gap: 4, background: '#f5f5f3', borderRadius: 8, padding: 3, marginLeft: 'auto' }}>
            {[['my', 'My view'], ['team', 'Team view']].map(([k, l]) => (
              <button key={k} onClick={() => { setView(k); if (k === 'my') { setMemberId(''); setOwnerId(''); setSearchParams({}, { replace: true }); } }}
                style={{ padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500, cursor: 'pointer',
                  background: view === k ? '#fff' : 'transparent', color: view === k ? '#111' : '#888',
                  boxShadow: view === k ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>{l}</button>
            ))}
          </div>
        )}
        {isSubAdmin && view === 'team' && (
          <select value={memberId} onChange={e => { setMemberId(e.target.value); setSearchParams({}, { replace: true }); }} style={inputStyle}>
            <option value="">All my reporters</option>
            {Object.entries(profileNames).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        )}
        <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} style={inputStyle}>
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
        statusRows === null ? <div style={{ fontSize: 12, color: '#bbb' }}>Loading…</div> : CONTACT_DIMS.map(d => (
          <div key={d.key} style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#111', marginBottom: 10 }}>{d.label}</div>
            {statusTable(d)}
          </div>
        ))
      )}

      {tab === 'account' && (
        accountStatusRows === null ? <div style={{ fontSize: 12, color: '#bbb' }}>Loading…</div> : ACCOUNT_DIMS.map(d => (
          <div key={d.key} style={card}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#111', marginBottom: 10 }}>{d.label}</div>
            {accountStatusTable(d)}
          </div>
        ))
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 16, marginBottom: 16 }}>
        <div style={{ ...card, marginBottom: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#111', marginBottom: 4 }}>Pipeline by stage<Info text="Current snapshot of contact status for the selected scope. It does not change with the date range." /></div>
          <div style={{ fontSize: 11, color: '#888', marginBottom: 10 }}>Snapshot, all dates</div>
          {summary === null ? <div style={{ fontSize: 12, color: '#bbb' }}>Loading…</div> : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {[['Yet to Contact', 'yet_to_contact'], ['Fresh', 'Fresh'], ['F1', 'F1'], ['F2', 'F2'], ['F3', 'F3'], ['F4', 'F4'], ['F5', 'F5'], ['Bounced', 'bounced']].map(([label, k]) => (
                  <tr key={k}>
                    <td style={td}>{label}</td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{num(summary.stages?.[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div style={{ ...card, marginBottom: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#111', marginBottom: 4 }}>Responses by type<Info text="Replies logged inside the selected period, grouped by response type." /></div>
          <div style={{ fontSize: 11, color: '#888', marginBottom: 10 }}>{fmtRange}</div>
          {summary === null ? <div style={{ fontSize: 12, color: '#bbb' }}>Loading…</div> : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {[['Prospect', 'prospect'], ['Warm', 'warm'], ['Not Interested', 'not_interested'], ['Negative', 'negative']].map(([label, k]) => (
                  <tr key={k}>
                    <td style={td}>{label}</td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{num(summary.responses?.[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div style={{ fontSize: 11, color: '#aaa', marginTop: 8 }}>
        Reply rate = contacts who responded ÷ contacts emailed in the period. Positive rate = Prospect + Warm ÷ responses. Arrows compare with the previous period of the same length. Persona, pitch type and campaign come from each contact; a contact with several pitch types is counted under its primary pitch.
      </div>
    </div>
  );
}
