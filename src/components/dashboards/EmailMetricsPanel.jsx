import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';

const STAGE_ORDER = ['freshYetToContact', 'Fresh', 'F1', 'F2', 'F3', 'F4', 'F5', 'bounced'];
const STAGE_COLORS = { freshYetToContact: '#94a3b8', Fresh: '#3b82f6', F1: '#10b981', F2: '#059669', F3: '#f59e0b', F4: '#ef4444', F5: '#dc2626', bounced: '#991b1b', unsubscribed: '#92400e' };
const RESPONSE_ORDER = ['prospect', 'warm', 'not_interested', 'negative'];
const RESPONSE_LABELS = { prospect: 'Prospect', warm: 'Warm', not_interested: 'Not Interested', negative: 'Negative' };
const RESPONSE_COLORS = { prospect: '#059669', warm: '#d97706', not_interested: '#6b7280', negative: '#dc2626' };
const STAGE_LABELS = { unsubscribed: 'Negative', freshYetToContact: 'Yet to Contact' };

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 7, label: '7d' },
  { key: 14, label: '14d' },
  { key: 30, label: '30d' },
  { key: 90, label: '90d' },
];

// Pipeline/response/accounts counts come from the email_metrics_breakdown
// Postgres function (counts computed in the DB, nothing shipped row-by-row)
// so this stays fast no matter how large the contacts table gets -- see
// add_email_metrics_breakdown_rpc.sql.
//
// The drill-down list still needs actual rows, but only for the one bucket
// the person clicked (not the whole book), and capped so a bucket with
// lakhs of contacts doesn't try to load them all into a dialog.
const DRILLDOWN_CAP = 500;
async function fetchDrillDownRows(ids, field, value, applyExtra) {
  const rows = [];
  let from = 0;
  for (;;) {
    let q = supabase.from('contacts').select('id, first_name, last_name, company, title, owner_id').in('owner_id', ids).eq(field, value);
    if (applyExtra) q = applyExtra(q);
    const { data } = await q.range(from, from + 999);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (rows.length >= DRILLDOWN_CAP || data.length < 1000) break;
    from += 1000;
  }
  return rows.slice(0, DRILLDOWN_CAP);
}

// Response-type drill-down: sources from email_responses (the same table the
// top-line "Responses received" stat and the per-type counts come from) and
// is scoped to the panel's current date range, so the drill-down list always
// matches the number shown on the card -- unlike a plain contacts.response_type
// lookup, which only reflects a contact's *current* classification and ignores
// the date range entirely.
async function fetchResponseDrillDownRows(ids, responseType, startIso, endIso) {
  const responses = [];
  let from = 0;
  for (;;) {
    const { data } = await supabase
      .from('email_responses')
      .select('id, contact_id, owner_id, responded_at')
      .in('owner_id', ids)
      .eq('response_type', responseType)
      .gte('responded_at', startIso)
      .lte('responded_at', endIso)
      .range(from, from + 999);
    if (!data || data.length === 0) break;
    responses.push(...data);
    if (responses.length >= DRILLDOWN_CAP || data.length < 1000) break;
    from += 1000;
  }
  const capped = responses.slice(0, DRILLDOWN_CAP);
  const contactIds = [...new Set(capped.map(r => r.contact_id).filter(Boolean))];
  const contactById = {};
  for (let i = 0; i < contactIds.length; i += 500) {
    const chunk = contactIds.slice(i, i + 500);
    const { data } = await supabase.from('contacts').select('id, first_name, last_name, company, title').in('id', chunk);
    (data || []).forEach(c => { contactById[c.id] = c; });
  }
  return capped.map(r => ({
    id: r.id,
    contact_id: r.contact_id,
    owner_id: r.owner_id,
    responded_at: r.responded_at,
    ...(contactById[r.contact_id] || {}),
  }));
}

// Templated-send drill-down: for one "Templated step N" stage on one day,
// returns which template was sent and how many times each rep sent it.
// Sources from emails (source_type='template', source_id = templates.id).
async function fetchTemplateSendRows(ids, stage, startIso, endIso) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data } = await supabase
      .from('emails')
      .select('id, source_id, owner_id')
      .in('owner_id', ids)
      .eq('source_type', 'template')
      .eq('stage', stage)
      .gte('sent_at', startIso)
      .lte('sent_at', endIso)
      .order('id')
      .range(from, from + 999);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    from += 1000;
  }
  const templateIds = [...new Set(rows.map(r => r.source_id).filter(Boolean))];
  const nameById = {};
  if (templateIds.length) {
    const { data } = await supabase.from('templates').select('id, name').in('id', templateIds);
    (data || []).forEach(t => { nameById[t.id] = t.name; });
  }
  const byTemplate = new Map();
  for (const r of rows) {
    const tid = r.source_id || 'unknown';
    if (!byTemplate.has(tid)) byTemplate.set(tid, { templateId: tid, name: nameById[tid] || 'Unknown template', total: 0, owners: new Map() });
    const t = byTemplate.get(tid);
    t.total += 1;
    t.owners.set(r.owner_id, (t.owners.get(r.owner_id) || 0) + 1);
  }
  return Array.from(byTemplate.values())
    .map(t => ({
      templateId: t.templateId,
      name: t.name,
      total: t.total,
      owners: Array.from(t.owners.entries()).map(([ownerId, count]) => ({ ownerId, count })).sort((a, b) => b.count - a.count),
    }))
    .sort((a, b) => b.total - a.total);
}

// Shared fetch cache: all sections of one page that ask for the same scope and
// date range reuse one request (instead of each section querying again), and
// repeat requests within a short window reuse the last result.
const SHARED_TTL_MS = 20000;
const sharedCache = new Map();
function sharedFetch(key, fn) {
  const hit = sharedCache.get(key);
  if (hit && Date.now() - hit.t < SHARED_TTL_MS) return hit.p;
  const p = fn().catch(err => { sharedCache.delete(key); throw err; });
  sharedCache.set(key, { t: Date.now(), p });
  return p;
}

// Pulls every row for a query, one page at a time (PostgREST caps each call).
async function fetchAllRows(build) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data } = await build().range(from, from + 999);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    from += 1000;
  }
  return rows;
}

// Everything the panel shows for one scope + range, fetched once.
async function fetchPanelData(ids, startIso, endIso) {
  const [emailsSentRes, responsesRes, touchedRes, breakdownRes, freshRes, dailyRows, accountsAddedRes] = await Promise.all([
    supabase.from('emails').select('id', { count: 'exact', head: true }).in('owner_id', ids).gte('sent_at', startIso).lte('sent_at', endIso),
    supabase.from('email_responses').select('id', { count: 'exact', head: true }).in('owner_id', ids).in('response_type', RESPONSE_ORDER).gte('responded_at', startIso).lte('responded_at', endIso),
    // Distinct contacts and accounts touched, counted inside Postgres.
    supabase.rpc('email_touched_counts', { p_ids: ids, p_start: startIso, p_end: endIso }).single(),
    // Pipeline/response counts computed inside Postgres via email_metrics_breakdown().
    supabase.rpc('email_metrics_breakdown', { ids, start_ts: startIso, end_ts: endIso }).single(),
    // Fresh splits into "Yet to Contact" (never enrolled) vs "Fresh" (in the queue).
    supabase.from('contacts').select('id', { count: 'exact', head: true }).in('owner_id', ids).eq('status', 'Fresh').is('next_followup', null),
    fetchAllRows(() => supabase.from('emails').select('sent_at, stage').in('owner_id', ids).gte('sent_at', startIso).lte('sent_at', endIso).order('id')),
    // Accounts created in this range by this scope. Counted on created_at, so
    // it answers "how many did we add", which is a different question from
    // "accounts touched" (accounts we emailed) sitting next to it.
    supabase.from('accounts').select('id', { count: 'exact', head: true }).in('owner_id', ids).gte('created_at', startIso).lte('created_at', endIso),
  ]);
  return {
    emailsSent: emailsSentRes.count || 0,
    responses: responsesRes.count || 0,
    touched: { contacts: touchedRes.data?.contacts || 0, accounts: touchedRes.data?.accounts || 0 },
    breakdown: breakdownRes.data,
    freshYetToContact: freshRes.count || 0,
    accountsAdded: accountsAddedRes.count || 0,
    dailyRows,
  };
}

function groupDrillDownRowsByOwner(rows, ownerNameById) {
  const map = new Map();
  for (const r of rows) {
    const key = r.owner_id || 'unknown';
    if (!map.has(key)) map.set(key, { ownerId: key, ownerName: ownerNameById[key] || 'Unassigned', contacts: [] });
    map.get(key).contacts.push(r);
  }
  return Array.from(map.values()).sort((a, b) => b.contacts.length - a.contacts.length);
}

// Exported so a page (e.g. SDR dashboard) can turn the shared filter into a
// date range for other sections such as the KPI block.
export function computeRange(range, customFrom, customTo) {
  const now = new Date();
  if (range === 'custom' && customFrom && customTo) {
    return { start: new Date(customFrom + 'T00:00:00.000Z'), end: new Date(customTo + 'T23:59:59.999Z') };
  }
  if (range === 'today') {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(); end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  if (range === 'yesterday') {
    const start = new Date(); start.setDate(start.getDate() - 1); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  const days = Number(range) || 7;
  const start = new Date(now.getTime() - days * 86400000);
  return { start, end: now };
}

function StatCard({ label, value, sub, color }) {
  return (
    <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: '14px 16px' }}>
      <div style={{ fontSize: 11, color: '#999', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: color || '#111' }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: '#888', marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

const CARD = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16, marginBottom: 16 };
const SECTION_LABEL = { fontSize: 11, fontWeight: 600, color: '#888', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' };

// Reusable Dashboard panel: emails sent vs. responses received, contacts
// added, accounts added -- for a chosen date range (Today/Yesterday/7-90d/
// custom), scoped to either the viewer's own book or their whole team.
// Shared across SDR/POC/Manager/Director dashboards so the range picker and
// metric definitions stay identical everywhere they appear.
//
// section: 'all' (default, one card as before), or one of 'filter', 'stats',
// 'pipeline', 'responses', 'daily' to render that piece as its own card.
// controlled: { range, setRange, customFrom, setCustomFrom, customTo,
// setCustomTo, showCustom, setShowCustom } so several sections can share one
// filter placed elsewhere on the page.
export default function EmailMetricsPanel({ ownIds, teamMembers, showToggle, defaultView, onRangeChange, showActivity = true, showSummary = true, showDaily = showActivity, section = 'all', controlled = null, leadingControls = null }) {
  const teamIds = (teamMembers || []).map(m => m.id);
  const ownerNameById = Object.fromEntries((teamMembers || []).map(m => [m.id, m.name]));
  const [rangeLocal, setRangeLocal] = useState(7);
  const [customFromLocal, setCustomFromLocal] = useState('');
  const [customToLocal, setCustomToLocal] = useState('');
  const [showCustomLocal, setShowCustomLocal] = useState(false);
  const range = controlled ? controlled.range : rangeLocal;
  const setRange = controlled ? controlled.setRange : setRangeLocal;
  const customFrom = controlled ? controlled.customFrom : customFromLocal;
  const setCustomFrom = controlled ? controlled.setCustomFrom : setCustomFromLocal;
  const customTo = controlled ? controlled.customTo : customToLocal;
  const setCustomTo = controlled ? controlled.setCustomTo : setCustomToLocal;
  const showCustom = controlled ? controlled.showCustom : showCustomLocal;
  const setShowCustom = controlled ? controlled.setShowCustom : setShowCustomLocal;
  // My view / Team view and member picker can be shared across sections too.
  const [viewModeLocal, setViewModeLocal] = useState(defaultView || 'my');
  const [selectedMemberIdLocal, setSelectedMemberIdLocal] = useState('');
  const viewMode = controlled && controlled.viewMode !== undefined ? controlled.viewMode : viewModeLocal;
  const setViewMode = controlled && controlled.setViewMode ? controlled.setViewMode : setViewModeLocal;
  const selectedMemberId = controlled && controlled.selectedMemberId !== undefined ? controlled.selectedMemberId : selectedMemberIdLocal;
  const setSelectedMemberId = controlled && controlled.setSelectedMemberId ? controlled.setSelectedMemberId : setSelectedMemberIdLocal;
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pipelineCounts, setPipelineCounts] = useState({});
  const [responseCounts, setResponseCounts] = useState({});
  const [dailyEmails, setDailyEmails] = useState([]);
  const [dailyStageCols, setDailyStageCols] = useState([]);
  const navigate = useNavigate();
  const [drillDown, setDrillDown] = useState(null);
  // Account coverage funnel. Current state of the book, not range-filtered.
  const [coverage, setCoverage] = useState(null); // { title, contacts, total, loading }

  const scopeIds = (showToggle && viewMode === 'team')
    ? (selectedMemberId ? [selectedMemberId] : (teamIds && teamIds.length ? teamIds : ownIds))
    : ownIds;

  // The filter-only section doesn't show data, so it doesn't load anything.
  useEffect(() => { if (section !== 'filter') load(); }, [range, customFrom, customTo, viewMode, selectedMemberId, JSON.stringify(ownIds), JSON.stringify(teamIds)]);

  async function openTemplateDrillDown(stage, dateKey) {
    const ids = scopeIds && scopeIds.length ? scopeIds : ['00000000-0000-0000-0000-000000000000'];
    const dayLabel = new Date(dateKey + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const title = stage + ' -- ' + dayLabel;
    setDrillDown({ mode: 'template', title, groups: [], expandedOwnerId: null, loading: true });
    const start = new Date(dateKey + 'T00:00:00');
    const end = new Date(dateKey + 'T23:59:59.999');
    const groups = await fetchTemplateSendRows(ids, stage, start.toISOString(), end.toISOString());
    setDrillDown({ mode: 'template', title, groups, expandedOwnerId: null, loading: false });
  }

  async function openDrillDown(field, value, title) {
    const ids = scopeIds && scopeIds.length ? scopeIds : ['00000000-0000-0000-0000-000000000000'];
    if (field === 'response_type') {
      setDrillDown({ mode: 'response', title, groups: [], expandedOwnerId: null, loading: true });
      const { start, end } = computeRange(range, customFrom, customTo);
      const rows = await fetchResponseDrillDownRows(ids, value, start.toISOString(), end.toISOString());
      const groups = groupDrillDownRowsByOwner(rows, ownerNameById);
      setDrillDown({ mode: 'response', title, groups, expandedOwnerId: null, loading: false });
      return;
    }
    if (field === 'status' && (value === 'Fresh' || value === 'freshYetToContact')) {
      const queued = value === 'Fresh';
      const applyExtra = q => (queued ? q.not('next_followup', 'is', null) : q.is('next_followup', null));
      setDrillDown({ mode: 'status', title, contacts: [], total: null, loading: true });
      const [{ count: total }, rows] = await Promise.all([
        applyExtra(supabase.from('contacts').select('id', { count: 'exact', head: true }).in('owner_id', ids).eq('status', 'Fresh')),
        fetchDrillDownRows(ids, 'status', 'Fresh', applyExtra),
      ]);
      setDrillDown({ mode: 'status', title, contacts: rows, total: total || 0, loading: false });
      return;
    }
    setDrillDown({ mode: 'status', title, contacts: [], total: null, loading: true });
    const [{ count: total }, rows] = await Promise.all([
      supabase.from('contacts').select('id', { count: 'exact', head: true }).in('owner_id', ids).eq(field, value),
      fetchDrillDownRows(ids, field, value),
    ]);
    setDrillDown({ mode: 'status', title, contacts: rows, total: total || 0, loading: false });
  }

  async function load() {
    setLoading(true);
    const { start, end } = computeRange(range, customFrom, customTo);
    const startIso = start.toISOString(), endIso = end.toISOString();
    if (onRangeChange) onRangeChange({ start, end });
    const ids = scopeIds && scopeIds.length ? scopeIds : ['00000000-0000-0000-0000-000000000000'];

    // Shared by every section on the page: one fetch per scope + range.
    const data = await sharedFetch(JSON.stringify([ids, startIso, endIso]), () => fetchPanelData(ids, startIso, endIso));
    const { breakdown, dailyRows, touched, emailsSent, responses, freshYetToContact, accountsAdded } = data;

    setStats({ emailsSent, responses, contactsTouched: touched.contacts, accountsTouched: touched.accounts, accountsAdded });

    // How much of the book has anyone in it, has been written to, has replied.
    // Counted in Postgres, and deliberately not filtered by the date range:
    // it answers "where does the book stand", not "what happened this week".
    supabase.rpc('account_coverage_counts', { p_ids: ids }).single()
      .then(({ data }) => setCoverage(data || null));

    const pc = {};
    STAGE_ORDER.forEach(s => { pc[s] = (breakdown?.stage_counts || {})[s] || 0; });
    pc.freshYetToContact = freshYetToContact;
    pc.Fresh = Math.max(0, (pc.Fresh || 0) - pc.freshYetToContact);
    setPipelineCounts(pc);
    const rc = {};
    RESPONSE_ORDER.forEach(r => { rc[r] = (breakdown?.response_counts || {})[r] || 0; });
    setResponseCounts(rc);

    // Day-by-day breakdown of emails sent within the selected range, split
    // by the stage the contact was in when each email went out -- new stage
    // columns appear automatically as they show up in the data.
    const dayStageMap = {};
    const stagesSeen = new Set();
    (dailyRows || []).forEach(r => {
      const d = new Date(r.sent_at);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const stg = r.stage || 'Unknown';
      stagesSeen.add(stg);
      if (!dayStageMap[key]) dayStageMap[key] = {};
      dayStageMap[key][stg] = (dayStageMap[key][stg] || 0) + 1;
    });
    // Pipeline stages first (in funnel order), then "Templated step N" columns
    // in numeric order (1, 2, 3...), then anything else alphabetically.
    const stepNum = s => { const m = /^Templated step (\d+)$/.exec(s); return m ? parseInt(m[1], 10) : null; };
    const stageCols = [...stagesSeen].sort((a, b) => {
      const ai = STAGE_ORDER.indexOf(a), bi = STAGE_ORDER.indexOf(b);
      if (ai !== -1 || bi !== -1) return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
      const an = stepNum(a), bn = stepNum(b);
      if (an !== null && bn !== null) return an - bn;
      if (an !== null) return -1;
      if (bn !== null) return 1;
      return a.localeCompare(b);
    });
    setDailyStageCols(stageCols);
    setDailyEmails(Object.keys(dayStageMap).sort().map(k => {
      const counts = dayStageMap[k];
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      return { date: k, counts, total };
    }));

    setLoading(false);
  }

  // ---- Pieces -------------------------------------------------------------

  const toggleJSX = showToggle && teamIds && teamIds.length > 0 && (
    <div style={{ display: 'flex', gap: 4, background: '#f5f5f3', borderRadius: 8, padding: 3 }}>
      {['my', 'team'].map(m => (
        <button key={m} onClick={() => { setViewMode(m); if (m === 'my') setSelectedMemberId(''); }}
          style={{ padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500, cursor: 'pointer',
            background: viewMode === m ? '#fff' : 'transparent', color: viewMode === m ? '#111' : '#888',
            boxShadow: viewMode === m ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
          {m === 'my' ? 'My view' : 'Team view'}
        </button>
      ))}
    </div>
  );

  const memberJSX = showToggle && viewMode === 'team' && teamMembers && teamMembers.length > 0 && (
    <select value={selectedMemberId} onChange={e => setSelectedMemberId(e.target.value)}
      style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6, border: '0.5px solid #e8e8e4', color: '#333', background: '#fff' }}>
      <option value="">All team members</option>
      {teamMembers.map(m => (
        <option key={m.id} value={m.id}>{m.name || 'Unnamed'}</option>
      ))}
    </select>
  );

  const pillsJSX = (
    <div style={{ display: 'flex', gap: 4, background: '#f5f5f3', borderRadius: 8, padding: 3 }}>
      {RANGE_OPTIONS.map(o => (
        <button key={o.key} onClick={() => { setRange(o.key); setShowCustom(false); }}
          style={{ padding: '5px 10px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500, cursor: 'pointer',
            background: range === o.key ? '#fff' : 'transparent', color: range === o.key ? '#111' : '#888',
            boxShadow: range === o.key ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
          {o.label}
        </button>
      ))}
      <button onClick={() => setShowCustom(s => !s)}
        style={{ padding: '5px 10px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500, cursor: 'pointer',
          background: range === 'custom' ? '#fff' : 'transparent', color: range === 'custom' ? '#111' : '#888',
          boxShadow: range === 'custom' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
        Custom
      </button>
    </div>
  );

  const controlsJSX = (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      {toggleJSX}
      {memberJSX}
      {pillsJSX}
    </div>
  );

  const customRowJSX = showCustom && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
      <input type="date" value={customFrom} max={customTo || undefined} onChange={e => setCustomFrom(e.target.value)}
        style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6, border: '0.5px solid #e8e8e4' }} />
      <span style={{ fontSize: 12, color: '#888' }}>to</span>
      <input type="date" value={customTo} min={customFrom || undefined} onChange={e => setCustomTo(e.target.value)}
        style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6, border: '0.5px solid #e8e8e4' }} />
      <button onClick={() => { if (customFrom && customTo) setRange('custom'); }}
        style={{ padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 600, cursor: 'pointer', background: '#2563eb', color: '#fff' }}>
        Apply
      </button>
    </div>
  );

  const statsJSX = loading || !stats ? (
    <div style={{ color: '#aaa', fontSize: 13, padding: '10px 0' }}>Loading…</div>
  ) : (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 12 }}>
      <StatCard label="Emails sent" value={stats.emailsSent} color="#2563eb" />
      <StatCard label="Responses received" value={stats.responses}
        sub={stats.emailsSent ? `${Math.round((stats.responses / stats.emailsSent) * 1000) / 10}% reply rate` : null} color="#059669" />
      <StatCard label="Contacts touched" value={stats.contactsTouched} color="#7c3aed" />
      <StatCard label="Accounts touched" value={stats.accountsTouched} color="#d97706" />
      <StatCard label="Accounts added" value={stats.accountsAdded} color="#0891b2" />
    </div>
  );

  const coverageJSX = !coverage ? (
    <div style={{ color: '#aaa', fontSize: 13, padding: '10px 0' }}>Loading…</div>
  ) : (() => {
    const inBook = coverage.in_book || 0;
    const pct = n => inBook ? Math.round((n / inBook) * 100) : 0;
    const steps = [
      { label: 'Accounts in book', value: inBook,                    color: '#2563eb', sub: null },
      { label: 'With contacts',    value: coverage.with_contacts||0, color: '#7c3aed', sub: pct(coverage.with_contacts||0) + '% of book' },
      { label: 'Ever emailed',     value: coverage.ever_emailed||0,  color: '#d97706', sub: pct(coverage.ever_emailed||0) + '% of book' },
      { label: 'Replied',          value: coverage.replied||0,       color: '#059669', sub: pct(coverage.replied||0) + '% of book' },
    ];
    const empty = inBook - (coverage.with_contacts || 0);
    const silent = (coverage.with_contacts || 0) - (coverage.ever_emailed || 0);
    return (
      <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12 }}>
          {steps.map(st => <StatCard key={st.label} label={st.label} value={st.value} sub={st.sub} color={st.color} />)}
        </div>
        {inBook > 0 && (
          <div style={{ display: 'flex', height: 6, borderRadius: 4, overflow: 'hidden', marginTop: 12, background: '#f1f5f9' }}>
            <div style={{ width: pct(coverage.ever_emailed||0) + '%', background: '#d97706' }} />
            <div style={{ width: pct(silent) + '%', background: '#c4b5fd' }} />
            <div style={{ width: pct(empty) + '%', background: '#e5e7eb' }} />
          </div>
        )}
        <div style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 8, lineHeight: 1.55 }}>
          {empty > 0 && <><strong style={{ color: '#6b7280' }}>{empty}</strong> {empty === 1 ? 'account has' : 'accounts have'} no contacts yet. </>}
          {silent > 0 && <><strong style={{ color: '#6b7280' }}>{silent}</strong> {silent === 1 ? 'has' : 'have'} contacts but {silent === 1 ? 'has' : 'have'} never been emailed. </>}
          Current state of the book &mdash; the date range above does not change these.
        </div>
      </>
    );
  })();

  const pipelineJSX = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {STAGE_ORDER.map(s => (
        <div key={s} onClick={() => (pipelineCounts[s] || 0) > 0 && openDrillDown('status', s, (STAGE_LABELS[s] || s) + ' -- Pipeline by stage')} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, cursor: (pipelineCounts[s] || 0) > 0 ? 'pointer' : 'default' }}>
          <span style={{ color: '#555' }}>{STAGE_LABELS[s] || s}</span>
          <span style={{ fontWeight: 700, color: STAGE_COLORS[s] }}>{pipelineCounts[s] || 0}</span>
        </div>
      ))}
    </div>
  );

  const responsesJSX = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {RESPONSE_ORDER.map(r => (
        <div key={r} onClick={() => (responseCounts[r] || 0) > 0 && openDrillDown('response_type', r, RESPONSE_LABELS[r] + ' -- Responses by type')} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, cursor: (responseCounts[r] || 0) > 0 ? 'pointer' : 'default' }}>
          <span style={{ color: '#555' }}>{RESPONSE_LABELS[r]}</span>
          <span style={{ fontWeight: 700, color: RESPONSE_COLORS[r] }}>{responseCounts[r] || 0}</span>
        </div>
      ))}
    </div>
  );

  const dailyJSX = (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead>
          <tr style={{ borderBottom: '0.5px solid #f0f0ee' }}>
            <th style={{ padding: '6px 10px', textAlign: 'left', fontSize: 11, color: '#999', fontWeight: 500 }}>Date</th>
            {dailyStageCols.map(s => (
              <th key={s} style={{ padding: '6px 10px', textAlign: 'right', fontSize: 11, color: '#999', fontWeight: 500 }}>{s}</th>
            ))}
            <th style={{ padding: '6px 10px', textAlign: 'right', fontSize: 11, color: '#999', fontWeight: 600 }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {!loading && dailyEmails.length === 0 && (
            <tr><td colSpan={dailyStageCols.length + 2} style={{ padding: '10px', color: '#aaa', fontSize: 12 }}>No emails sent in this period.</td></tr>
          )}
          {dailyEmails.map(d => (
            <tr key={d.date} style={{ borderBottom: '0.5px solid #f5f5f3' }}>
              <td style={{ padding: '6px 10px', color: '#555', whiteSpace: 'nowrap' }}>{new Date(d.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td>
              {dailyStageCols.map(s => {
                const n = d.counts[s] || 0;
                const clickable = n > 0 && s.startsWith('Templated step');
                return (
                  <td key={s} onClick={() => clickable && openTemplateDrillDown(s, d.date)}
                    style={{ padding: '6px 10px', textAlign: 'right', color: STAGE_COLORS[s] || '#555', cursor: clickable ? 'pointer' : 'default', textDecoration: clickable ? 'underline' : 'none', textDecorationColor: '#d1d5db' }}>{n}</td>
                );
              })}
              <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700, color: '#2563eb' }}>{d.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  // ---- Drill-down modal (shared by every section) -------------------------

  const drillModal = drillDown && (
    <div onClick={() => setDrillDown(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 10, padding: 20, width: 420, maxHeight: '70vh', overflowY: 'auto', boxShadow: '0 10px 40px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            {drillDown.mode === 'response' && drillDown.expandedOwnerId
              ? (drillDown.groups.find(g => g.ownerId === drillDown.expandedOwnerId)?.ownerName || 'Unassigned')
              : drillDown.title}
          </div>
          <span onClick={() => setDrillDown(null)} style={{ cursor: 'pointer', color: '#888', fontSize: 18, lineHeight: 1 }}>&times;</span>
        </div>
        {drillDown.mode === 'response' && drillDown.expandedOwnerId && (
          <div onClick={() => setDrillDown({ ...drillDown, expandedOwnerId: null })} style={{ cursor: 'pointer', color: '#2563eb', fontSize: 12, fontWeight: 600, marginBottom: 10 }}>&larr; Back to all reps</div>
        )}
        {drillDown.loading ? (
          <div style={{ color: '#888', fontSize: 13 }}>Loading...</div>
        ) : drillDown.mode === 'template' ? (
          drillDown.groups.length === 0 ? (
            <div style={{ color: '#888', fontSize: 13 }}>No templated emails found.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {drillDown.groups.map(t => (
                <div key={t.templateId} style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid #f0f0ee' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, fontWeight: 600, color: '#222' }}>
                    <span>{t.name}</span>
                    <span style={{ color: '#2563eb' }}>{t.total}</span>
                  </div>
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {t.owners.map(o => (
                      <div key={o.ownerId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#555' }}>
                        <span>{ownerNameById[o.ownerId] || (ownIds.length === 1 && o.ownerId === ownIds[0] ? 'You' : 'Unassigned')}</span>
                        <span style={{ fontWeight: 700 }}>{o.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : drillDown.mode === 'response' ? (
          drillDown.groups.length === 0 ? (
            <div style={{ color: '#888', fontSize: 13 }}>No responses found.</div>
          ) : drillDown.expandedOwnerId ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(drillDown.groups.find(g => g.ownerId === drillDown.expandedOwnerId)?.contacts || []).map(c => (
                <div key={c.id} onClick={() => { setDrillDown(null); navigate('/contacts/' + c.contact_id); }} style={{ display: 'block', padding: '8px 10px', borderRadius: 7, border: '1px solid #f0f0ee', cursor: 'pointer' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#222' }}>{[c.first_name, c.last_name].filter(Boolean).join(' ') || '(no name)'}</div>
                  <div style={{ fontSize: 12, color: '#888' }}>{[c.title, c.company].filter(Boolean).join(' at ')}</div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {drillDown.groups.map(g => (
                <div key={g.ownerId} onClick={() => setDrillDown({ ...drillDown, expandedOwnerId: g.ownerId })} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 7, border: '1px solid #f0f0ee', cursor: 'pointer' }}>
                  <span style={{ fontSize: 13, color: '#222' }}>{g.ownerName}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#2563eb' }}>{g.contacts.length}</span>
                </div>
              ))}
            </div>
          )
        ) : drillDown.contacts.length === 0 ? (
          <div style={{ color: '#888', fontSize: 13 }}>No contacts found.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {drillDown.total != null && drillDown.total > drillDown.contacts.length && (
              <div style={{ color: '#888', fontSize: 11.5 }}>Showing first {drillDown.contacts.length} of {drillDown.total}</div>
            )}
            {drillDown.contacts.map(c => (
              <div key={c.id} onClick={() => { setDrillDown(null); navigate('/contacts/' + c.id); }} style={{ display: 'block', padding: '8px 10px', borderRadius: 7, border: '1px solid #f0f0ee', cursor: 'pointer' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#222' }}>{[c.first_name, c.last_name].filter(Boolean).join(' ') || '(no name)'}</div>
                <div style={{ fontSize: 12, color: '#888' }}>{[c.title, c.company].filter(Boolean).join(' at ')}</div>
                {ownerNameById[c.owner_id] && (
                  <div style={{ fontSize: 11, color: '#2563eb', fontWeight: 600, marginTop: 2 }}>Owner: {ownerNameById[c.owner_id]}</div>
                )}
              </div>
            ))}
          </div>
        )}
        {drillDown.mode !== 'template' && <div style={{ marginTop: 12, fontSize: 11, color: '#aaa' }}>This shows who is currently classified this way -- the platform doesn't store the actual reply text, only the classification a rep assigns.</div>}
      </div>
    </div>
  );

  // ---- Layout -------------------------------------------------------------

  let body;
  if (section === 'filter') {
    body = (
      <div style={CARD}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#111' }}>Date range</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {toggleJSX}
            {memberJSX}
            {leadingControls}
            {pillsJSX}
          </div>
        </div>
        {customRowJSX}
      </div>
    );
  } else if (section === 'stats') {
    body = (
      <div style={CARD}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111', marginBottom: 14 }}>Email activity</div>
        {statsJSX}
      </div>
    );
  } else if (section === 'accounts') {
    body = (
      <div style={CARD}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111', marginBottom: 14 }}>Account coverage</div>
        {coverageJSX}
      </div>
    );
  } else if (section === 'pipeline') {
    body = (
      <div style={CARD}>
        <div style={SECTION_LABEL}>Pipeline by stage</div>
        {pipelineJSX}
      </div>
    );
  } else if (section === 'responses') {
    body = (
      <div style={CARD}>
        <div style={SECTION_LABEL}>Responses by type</div>
        {responsesJSX}
      </div>
    );
  } else if (section === 'daily') {
    body = (
      <div style={CARD}>
        <div style={SECTION_LABEL}>Emails sent by day</div>
        {dailyJSX}
      </div>
    );
  } else {
    // 'all': the original single-card layout, used by the other dashboards.
    const splitLayout = showActivity && showSummary;
    body = (
      <div style={CARD}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#111' }}>{showActivity ? 'Email activity' : 'Pipeline & responses'}</div>
          {controlsJSX}
        </div>
        {customRowJSX && <div style={{ marginBottom: 14 }}>{customRowJSX}</div>}
        {showActivity && statsJSX}
        {showSummary && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginTop: splitLayout ? 16 : 0, paddingTop: splitLayout ? 16 : 0, borderTop: splitLayout ? '0.5px solid #f0f0ee' : 'none' }}>
            <div>
              <div style={SECTION_LABEL}>Pipeline by stage</div>
              {pipelineJSX}
            </div>
            <div>
              <div style={SECTION_LABEL}>Responses by type</div>
              {responsesJSX}
            </div>
          </div>
        )}
        {showDaily && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '0.5px solid #f0f0ee' }}>
            <div style={SECTION_LABEL}>Emails sent by day</div>
            {dailyJSX}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {body}
      {drillModal}
    </>
  );
}
