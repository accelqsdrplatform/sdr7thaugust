https://cdn.jsdelivr.net/gh/accelqsdrplatform/sdr7thaugust@main/src/pages/Accounts.jsx
→ https://cdn.jsdelivr.net/gh/accelqsdrplatform/sdr7thaugust@main/src/pages/Accounts.jsx
Content-Type: text/jsx; charset=utf-8

import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { GICS_SECTORS } from '../constants/industries';
import { toast } from 'sonner';
import BulkSelectPopover from '../components/BulkSelectPopover';

const LEGACY_TOOLS = ['selenium','uft','tosca','soapui','qtp','silktest','winrunner','loadrunner','jmeter','rational'];
const MODERN_TOOLS = ['cypress','playwright','webdriverio','testcafe','k6','appium','detox','jest','pytest','robot framework'];
const TOOL_STATUS_OPTIONS = ['Legacy','Modern','Evaluating','Pain Point','Active'];
const TOOL_STATUS_COLORS = {
  Legacy:       { bg: '#fee2e2', color: '#dc2626' },
  Modern:       { bg: '#e0f2fe', color: '#0369a1' },
  Evaluating:   { bg: '#fef3c7', color: '#d97706' },
  'Pain Point': { bg: '#fce7f3', color: '#9d174d' },
  Active:       { bg: '#dcfce7', color: '#16a34a' },
};
const SIGNAL_DEFS = [
  { key: 'funding',          icon: '💰', label: 'Recent Funding / IPO',      color: '#059669', bg: '#d1fae5' },
  { key: 'hiringQA',         icon: '👥', label: 'Hiring QA / SDET',          color: '#7c3aed', bg: '#ede9fe' },
  { key: 'recentLaunch',     icon: '🚀', label: 'Recent Product Launch',     color: '#0891b2', bg: '#e0f2fe' },
  { key: 'leadershipChange', icon: '👤', label: 'Leadership Change',         color: '#d97706', bg: '#fef3c7' },
  { key: 'outage',           icon: '⚠️',  label: 'Outage / Quality Incident', color: '#dc2626', bg: '#fee2e2' },
  { key: 'cicd',             icon: '⚙️',  label: 'Active CI/CD Pipeline',    color: '#475569', bg: '#f1f5f9' },
];
const RESEARCH_DEFAULTS = [
  { key: 'whyTarget',  label: 'Why Target',        icon: '🎯', hint: 'why this company is a good fit for ACCELQ test automation' },
  { key: 'techStack',  label: 'Tech Stack',        icon: '🔧', hint: 'known languages, frameworks, CI/CD, cloud, testing tools' },
  { key: 'qaHiring',   label: 'QA Hiring Signals', icon: '👥', hint: 'likelihood of hiring QA/automation engineers: Low/Med/High with reason' },
  { key: 'recentNews', label: 'Recent News',       icon: '📰', hint: 'one relevant news item, funding, or digital transformation initiative' },
  { key: 'painPoints', label: 'Pain Points',       icon: '🔥', hint: 'top 2 QA/testing pain points ACCELQ solves for this company' },
];

const RESEARCH_LOCK_DAYS = 90;

// Employee-headcount bands for the "Accounts by size" rollup. Uses
// employee_count_numeric (a parsed integer column) rather than the free-text
// employee_count column, for the same reason the headcount filter does.
const SIZE_BANDS = [
  { key: '1-50', label: '1–50', min: 1, max: 50 },
  { key: '51-200', label: '51–200', min: 51, max: 200 },
  { key: '201-1000', label: '201–1,000', min: 201, max: 1000 },
  { key: '1001-5000', label: '1,001–5,000', min: 1001, max: 5000 },
  { key: '5001-20000', label: '5,001–20,000', min: 5001, max: 20000 },
  { key: '20000+', label: '20,000+', min: 20001, max: null },
];

function normalizeDomain(website) {
  if (!website) return '';
  return website.trim().toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('?')[0];
}

const ACCT_LEGAL_SUFFIX_RE = /\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|group|plc|gmbh|pty|holdings|international|intl)\b\.?/g;
function normalizeCompanyName(name) {
  if (!name) return '';
  return String(name)
    .toLowerCase()
    .replace(/[.,&]/g, ' ')
    .replace(ACCT_LEGAL_SUFFIX_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function msUntilUnlock(ts) {
  if (!ts) return 0;
  const unlockAt = new Date(ts).getTime() + RESEARCH_LOCK_DAYS * 24 * 60 * 60 * 1000;
  return Math.max(0, unlockAt - Date.now());
}

function formatUnlockDate(ts) {
  const unlockAt = new Date(new Date(ts).getTime() + RESEARCH_LOCK_DAYS * 24 * 60 * 60 * 1000);
  return unlockAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
const COMMON_ENTERPRISE_APPS = ['SAP','Oracle','Workday','ServiceNow','Salesforce','Microsoft Dynamics','SAP S/4HANA','Oracle EBS','PeopleSoft','Guidewire','Siebel','Veeva'];
const PITCH_TYPES = ['Salesforce','ServiceNow','SAP','Workday','Oracle','MS Dynamics','Pega','nCino','Coupa','Web','Mobile','API'];
const CAMPAIGNS = ['Generic','Selenium','Playwright','Cypress','Testing of AI/Agents','Unified','Manual'];
const PERSONA_LIST = ['Executive / Economic Buyer','QA / Quality Leader','Engineering Leader','Automation / Technical Expert','DevOps / Transformation / Architecture','Practitioner / End User'];
const STAGE_COLORS = {
  Fresh: { bg: '#dbeafe', color: '#1d4ed8' },
  F1:    { bg: '#d1fae5', color: '#065f46' },
  F2:    { bg: '#a7f3d0', color: '#064e3b' },
  F3:    { bg: '#fef3c7', color: '#92400e' },
  F4:    { bg: '#fed7aa', color: '#92400e' },
  F5:    { bg: '#fee2e2', color: '#991b1b' },
  won:   { bg: '#dcfce7', color: '#15803d' },
  lost:  { bg: '#f1f5f9', color: '#475569' },
  bounced:      { bg: '#fce7f3', color: '#9d174d' },
  unsubscribed: { bg: '#f3f4f6', color: '#6b7280' }, cooling_off: { bg: '#f1f5f9', color: '#64748b' },
};
const STAGE_LABELS = { unsubscribed: 'Negative' };
const AVATAR_PALETTE = ['#2563eb','#7c3aed','#059669','#d97706','#dc2626','#0891b2','#9333ea','#16a34a','#c2410c','#0f766e'];
const SIGNAL_TYPE_COLORS = {
  'Layoffs':           { bg: '#fee2e2', color: '#dc2626' },
  'C-suite Addition':  { bg: '#d1fae5', color: '#059669' },
  'C-suite Departure': { bg: '#fef3c7', color: '#d97706' },
  'Product Launch':    { bg: '#dbeafe', color: '#1d4ed8' },
  'Funding':           { bg: '#d1fae5', color: '#059669' },
  'Acquisition':       { bg: '#ede9fe', color: '#7c3aed' },
  'Digital Transformation': { bg: '#e0f2fe', color: '#0891b2' },
  'Hiring Surge':      { bg: '#ede9fe', color: '#7c3aed' },
};

// ─── FUZZY ACCOUNT MATCH ────────────────────────────────────
function normalizeName(n) {
  return (n||'').toLowerCase()
    .replace(/\b(pvt|ltd|inc|corp|llc|limited|private|public|co|company|group|holdings|international|global)\b\.?/g,'')
    .replace(/[^a-z0-9]/g,' ').replace(/\s+/g,' ').trim();
}
function fuzzyAccountMatch(a,b) {
  const na=normalizeName(a), nb=normalizeName(b);
  if(!na||!nb) return false;
  if(na===nb) return true;
  if(na.includes(nb)||nb.includes(na)) return true;
  const lo=na.length>nb.length?na:nb, sh=na.length>nb.length?nb:na;
  if(sh.length<3) return false;
  let m=0; for(let i=0;i<sh.length-1;i++) if(lo.includes(sh.substring(i,i+2))) m++;
  return m/(sh.length-1)>0.7;
}
// ─── CSV PARSER ─────────────────────────────────────────────
function parseCSVLine(line) {
  const r=[]; let cur=''; let inQ=false;
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(ch==='"'){inQ=!inQ;}
    else if(ch===','&&!inQ){r.push(cur.trim());cur='';}
    else{cur+=ch;}
  }
  r.push(cur.trim()); return r;
}
function parseCSV(text) {
  const lines=text.trim().split('\n').filter(l=>l.trim());
  if(!lines.length) return {headers:[],rows:[]};
  return {headers:parseCSVLine(lines[0]), rows:lines.slice(1).map(l=>parseCSVLine(l))};
}

function avatarColor(name) {
  let h = 0;
  for (let i = 0; i < (name||'').length; i++) h = (name.charCodeAt(i) + ((h << 5) - h)) | 0;
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}
function scoreColor(s) {
  if (s >= 80) return { bg: '#dcfce7', color: '#15803d', bar: '#16a34a' };
  if (s >= 60) return { bg: '#d1fae5', color: '#065f46', bar: '#059669' };
  if (s >= 40) return { bg: '#fef3c7', color: '#92400e', bar: '#d97706' };
  return { bg: '#fee2e2', color: '#991b1b', bar: '#dc2626' };
}
function calcScore(account, contacts) {
  let score = 0;
  const sig = account.signals || {};
  const tools = account.testing_tools || [];
  if (tools.some(t => t.status === 'Legacy')) score += 30;
  else if (tools.some(t => t.status === 'Evaluating')) score += 20;
  else if (tools.length > 0) score += 15;
  if (sig.hiringQA) score += 10;
  if (sig.funding) score += 10;
  if (sig.outage) score += 8;
  if (sig.recentLaunch) score += 6;
  if (sig.leadershipChange) score += 6;
  if (sig.cicd) score += 5;
  const replied = (contacts || []).filter(c => c.response_type === 'warm' || c.response_type === 'prospect').length;
  score += Math.min(replied * 5, 15);
  const r = account.research || {};
  score += Math.min(Object.values(r).filter(v => v && typeof v === 'string' && v.length > 10).length * 2, 10);
  return Math.min(score, 100);
}
function getInitials(name) {
  return (name || '').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
}
function getSignalBadges(account) {
  const sig = account.signals || {};
  const tools = account.testing_tools || [];
  const badges = [];
  if (tools.some(t => t.status === 'Legacy')) badges.push({ label: '⚠️ Legacy Tool', color: '#dc2626', bg: '#fee2e2' });
  if (sig.hiringQA) badges.push({ label: '👥 Hiring QA', color: '#7c3aed', bg: '#ede9fe' });
  if (sig.funding) badges.push({ label: '💰 Funded', color: '#059669', bg: '#d1fae5' });
  if (sig.outage) badges.push({ label: '⚠️ Outage', color: '#dc2626', bg: '#fee2e2' });
  if (sig.leadershipChange) badges.push({ label: '👤 New Leader', color: '#d97706', bg: '#fef3c7' });
  return badges;
}

function FilterPill({ label, active, onClick }) {
  return (
    <button onClick={onClick} style={{
      padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer', border: 'none',
      background: active ? '#2563eb' : '#f0f0ee', color: active ? '#fff' : '#666', transition: 'background 0.15s, color 0.15s',
      whiteSpace: 'nowrap',
    }}>{label}</button>
  );
}

// State is the part a rep actually works from -- it decides whose territory
// an account sits in -- so show it wherever a location is shown, not just the
// country. One formatter, used by both the header line and the details panel.
function formatLocation(a) {
  if (!a) return '';
  const parts = [a.hq_city, a.hq_state, a.country].filter(v => v && String(v).trim());
  if (parts.length) return parts.join(', ');
  return (a.headquarters || '').trim();
}

export default function Accounts() {
  const { user, profile } = useAuth();
  const canViewAll = profile?.role === 'admin';
  const [viewAll, setViewAll] = useState(false); const [tierFilter, setTierFilter] = useState('P1');
  const navigate = useNavigate();
  const location = useLocation();
  const [accounts, setAccounts] = useState([]);
  const [contactsByAccount, setContactsByAccount] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('score');
  const [filterBy, setFilterBy] = useState('all');
  const [showAcctFilters, setShowAcctFilters] = useState(false);
  const [acctFilterSearch, setAcctFilterSearch] = useState('');
  function matchesAcctFilterSearch(label) {
    return !acctFilterSearch.trim() || label.toLowerCase().includes(acctFilterSearch.trim().toLowerCase());
  }
  const [acctIndustryFilter, setAcctIndustryFilter] = useState('');
  const [acctHeadcountFilter, setAcctHeadcountFilter] = useState('');
  const [acctLastTouchedFrom, setAcctLastTouchedFrom] = useState('');
  const [acctLastTouchedTo, setAcctLastTouchedTo] = useState('');
  const [acctNeverTouched, setAcctNeverTouched] = useState(false);
  const [acctFreshCountFilter, setAcctFreshCountFilter] = useState('');
  const [acctFreshPctFilter, setAcctFreshPctFilter] = useState('');
  const [acctNoStartDate, setAcctNoStartDate] = useState('');
  const [acctIndustryOptions, setAcctIndustryOptions] = useState([]);
  const [acctHqFilter, setAcctHqFilter] = useState('');
  const [acctStateFilter, setAcctStateFilter] = useState('');
  const [acctHqOptions, setAcctHqOptions] = useState([]);
  const [acctStateOptions, setAcctStateOptions] = useState([]);
  const [acctListFilter, setAcctListFilter] = useState('');
  const [acctListOptions, setAcctListOptions] = useState([]);
  const activeAcctFilterCount = (filterBy !== 'all' ? 1 : 0) + (acctIndustryFilter ? 1 : 0) + (acctHeadcountFilter ? 1 : 0)
    + (acctNeverTouched || acctLastTouchedFrom || acctLastTouchedTo ? 1 : 0) + (acctFreshCountFilter ? 1 : 0) + (acctFreshPctFilter ? 1 : 0)
    + (acctHqFilter ? 1 : 0) + (acctStateFilter ? 1 : 0) + (acctListFilter ? 1 : 0) + (acctNoStartDate ? 1 : 0);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;
  const [totalCount, setTotalCount] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [compactList, setCompactList] = useState(() => localStorage.getItem('accounts_compact') === 'true');
  function toggleCompactList() {
    setCompactList(prev => {
      const next = !prev;
      localStorage.setItem('accounts_compact', String(next));
      return next;
    });
  }
  const [showAddAccount, setShowAddAccount] = useState(false);
  // Bulk account upload: parse the file here, let the database do the matching,
  // the territory routing and the writing.
  // Bulk selection on the account list.
  const [picked, setPicked] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState('');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(null); // { accounts, contacts }
  const [showUpload, setShowUpload] = useState(false);
  const [uploadRows, setUploadRows] = useState([]);
  const [uploadName, setUploadName] = useState('');
  const [uploadMode, setUploadMode] = useState('update');
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploadRejects, setUploadRejects] = useState([]);
  const [uploadError, setUploadError] = useState('');
  const [newAcct, setNewAcct] = useState({ name: '', website: '', industry: '', country: '', linkedin_url: '', revenue_millions: '' });
  const [adding, setAdding] = useState(false);
  const [acctDupCandidates, setAcctDupCandidates] = useState([]);
  const [hygieneOpen, setHygieneOpen] = useState(false);
  const [hygieneLoading, setHygieneLoading] = useState(false);
  const [hygieneGroups, setHygieneGroups] = useState([]);
  const [hygieneKeep, setHygieneKeep] = useState({});
  const [hygieneSelected, setHygieneSelected] = useState({});
  const [hygieneMerging, setHygieneMerging] = useState(null);

  const [sizeBandCounts, setSizeBandCounts] = useState(null);
  const [sizeBandLoading, setSizeBandLoading] = useState(false);

  // One place that decides what "my accounts" means, used by the list and by
  // the size rollup so they can never drift apart.
  const scopeToMyBook = useCallback((q, foreignIds) => {
    if (viewAll && canViewAll) return q;
    if (foreignIds && foreignIds.length) {
      return q.or('owner_id.eq.' + user.id + ',id.in.(' + foreignIds.join(',') + ')');
    }
    return q.eq('owner_id', user.id);
  }, [viewAll, canViewAll, user.id]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    // Scope to this rep's own book by owner, not by a list of ids. Sending
    // hundreds of account ids in one request makes a URL long enough for the
    // server to reject, which is why reps with big books saw a stale or empty
    // list after adding an account. The rare account holding their contacts
    // that somebody else owns is OR'd in separately.
    let foreignAccountIds = [];
    if (!viewAll || !canViewAll) {
      const { data: myContacts } = await supabase.from('contacts')
        .select('account_id, accounts!inner(id, owner_id)')
        .eq('owner_id', user.id).not('account_id', 'is', null)
        .neq('accounts.owner_id', user.id).limit(200);
      foreignAccountIds = [...new Set((myContacts || []).map(c => c.account_id))];
    }

    // "No Follow-up Added" filter: resolve which accounts already had a
    // contact started/queued (activity_log 'outreach_started') on the chosen
    // day, so we can exclude them below. Scoped to this rep's own starts
    // unless viewing the whole team.
    let startedAccountIds = null;
    if (acctNoStartDate) {
      const dayStart = new Date(acctNoStartDate + 'T00:00:00').toISOString();
      const dayEnd = new Date(acctNoStartDate + 'T23:59:59.999').toISOString();
      let actQuery = supabase.from('activity_log').select('contact_id, contacts(account_id)')
        .eq('activity_type', 'outreach_started').gte('created_at', dayStart).lte('created_at', dayEnd);
      if (!viewAll || !canViewAll) actQuery = actQuery.eq('actor_id', user.id);
      const { data: startedRows } = await actQuery;
      startedAccountIds = [...new Set((startedRows || []).map(r => r.contacts && r.contacts.account_id).filter(Boolean))];
    }

    // Filtering, search, sorting, and paging all happen server-side against the
    // accounts_with_stats view, which precomputes score/contact_count/signal flags
    // so we never pull the whole accounts or contacts table into the browser.
    let q = supabase.from('accounts_with_stats').select('*', { count: 'exact' });
    q = scopeToMyBook(q, foreignAccountIds); if (tierFilter && tierFilter !== 'ALL') q = q.eq('tier', tierFilter);
    if (startedAccountIds && startedAccountIds.length > 0) q = q.not('id', 'in', '(' + startedAccountIds.join(',') + ')');

    // List filter: narrow to accounts that have at least one contact in the
    // selected list (lists are contact-level, so this derives the account set
    // from contact_lists -> contacts.account_id rather than filtering accounts directly).
    if (acctListFilter) {
      const { data: listRows } = await supabase.from('contact_lists').select('contacts(account_id)').eq('list_id', acctListFilter);
      const listAccountIds = [...new Set((listRows || []).map(r => r.contacts && r.contacts.account_id).filter(Boolean))];
      q = q.in('id', listAccountIds.length ? listAccountIds : ['00000000-0000-0000-0000-000000000000']);
    }

    if (filterBy === 'legacy') q = q.eq('has_legacy_tool', true);
    if (filterBy === 'hiring') q = q.eq('is_hiring_qa', true);
    if (filterBy === 'funded') q = q.eq('is_funded', true);
    if (filterBy === 'signals') q = q.or('has_legacy_tool.eq.true,is_hiring_qa.eq.true,is_funded.eq.true,has_outage.eq.true,has_leadership_change.eq.true');
    if (filterBy === 'notes') q = q.eq('has_notes', true);

    if (acctIndustryFilter) q = q.eq('industry', acctIndustryFilter);
    if (acctHqFilter) q = q.eq('hq_city', acctHqFilter);
    if (acctStateFilter) q = q.eq('hq_state', acctStateFilter);
    // employee_count is free-text ("10,000-50,000", "50-200 (estimated)", ...),
    // so range comparisons against it are string comparisons, not numeric ones
    // (e.g. "10,000-50,000" sorts between "1" and "50" alphabetically). Filter
    // against employee_count_numeric, a parsed integer column kept in sync by
    // a DB trigger, instead.
    if (acctHeadcountFilter === '1-50') q = q.gte('employee_count_numeric', 1).lte('employee_count_numeric', 50);
    else if (acctHeadcountFilter === '51-200') q = q.gte('employee_count_numeric', 51).lte('employee_count_numeric', 200);
    else if (acctHeadcountFilter === '201-1000') q = q.gte('employee_count_numeric', 201).lte('employee_count_numeric', 1000);
    else if (acctHeadcountFilter === '1000+') q = q.gte('employee_count_numeric', 1001);
    if (acctNeverTouched) q = q.is('last_touch_date', null);
    else {
      if (acctLastTouchedFrom) q = q.gte('last_touch_date', acctLastTouchedFrom);
      if (acctLastTouchedTo) q = q.lte('last_touch_date', acctLastTouchedTo);
    }
    if (acctFreshCountFilter === '0') q = q.eq('fresh_contact_count', 0);
    else if (acctFreshCountFilter === '1-5') q = q.gte('fresh_contact_count', 1).lte('fresh_contact_count', 5);
    else if (acctFreshCountFilter === '6-15') q = q.gte('fresh_contact_count', 6).lte('fresh_contact_count', 15);
    else if (acctFreshCountFilter === '16+') q = q.gte('fresh_contact_count', 16);
      
    if (search) {
      const s = `%${search}%`;
      q = q.or(`name.ilike.${s},industry.ilike.${s},country.ilike.${s}`);
    }

    if (sortBy === 'score') q = q.order('score', { ascending: false });
    else if (sortBy === 'contacts') q = q.order('contact_count', { ascending: false });
    else if (sortBy === 'headcount') q = q.order('employee_count_numeric', { ascending: false, nullsFirst: false });
    else if (sortBy === 'stale') q = q.order('last_touch_date', { ascending: true, nullsFirst: true });
    else if (sortBy === 'fresh') q = q.order('fresh_contact_count', { ascending: false });
    else if (sortBy === 'freshpct') q = q.order('fresh_contact_pct', { ascending: false });
    else q = q.order('name', { ascending: true });

    let accs, count;
    if (acctFreshPctFilter) {
      // accounts_with_stats.fresh_contact_pct counts any status='Fresh' contact
      // as "not started", including ones already sent to the follow-up queue
      // (next_followup set) -- the same stale definition fixed elsewhere on the
      // dashboard and account cards. Rather than filter on that column, pull a
      // capped candidate set (already filtered/sorted by everything else above)
      // and compute the real not-yet-sent % per account from next_followup,
      // then filter and paginate client-side.
      const FRESH_PCT_CANDIDATE_CAP = 3000;
      const { data: candidates } = await q.limit(FRESH_PCT_CANDIDATE_CAP);
      const candAccs = candidates || [];
      const candIds = candAccs.map(a => a.id);
      const candContactsByAcct = {};
      if (candIds.length > 0) {
        let cQuery = supabase.from('contacts').select('id, status, next_followup, account_id').in('account_id', candIds);
        if (!viewAll || !canViewAll) cQuery = cQuery.eq('owner_id', user.id);
        const { data: candContacts } = await cQuery;
        (candContacts || []).forEach(c => {
          if (c.account_id) { if (!candContactsByAcct[c.account_id]) candContactsByAcct[c.account_id] = []; candContactsByAcct[c.account_id].push(c); }
        });
      }
      const bucketMatches = pct => {
        if (acctFreshPctFilter === '0') return pct === 0;
        if (acctFreshPctFilter === '1-25') return pct >= 1 && pct <= 25;
        if (acctFreshPctFilter === '26-50') return pct >= 26 && pct <= 50;
        if (acctFreshPctFilter === '51-75') return pct >= 51 && pct <= 75;
        if (acctFreshPctFilter === '76-100') return pct >= 76;
        return true;
      };
      const filteredAccs = candAccs.filter(a => {
        const ctcs = candContactsByAcct[a.id] || [];
        if (ctcs.length === 0) return false;
        const notYetSent = ctcs.filter(c => c.status === 'Fresh' && !c.next_followup).length;
        const pct = Math.round((notYetSent / ctcs.length) * 100);
        return bucketMatches(pct);
      });
      count = filteredAccs.length;
      accs = filteredAccs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    } else {
      q = q.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      const { data, count: c } = await q;
      accs = data || [];
      count = c || 0;
    }
    setAccounts(accs);
    setTotalCount(count || 0);

    // Only fetch contacts for the accounts actually shown on this page
    // (used for badges, reply counts, and the detail panel).
    const pageIds = accs.map(a => a.id);
    if (pageIds.length > 0) {
      let contactQuery = supabase.from('contacts').select('*').in('account_id', pageIds);
      if (!viewAll || !canViewAll) contactQuery = contactQuery.eq('owner_id', user.id);
      const { data: pageContacts } = await contactQuery;
      const byAcct = {};
      (pageContacts || []).forEach(c => {
        if (c.account_id) { if (!byAcct[c.account_id]) byAcct[c.account_id] = []; byAcct[c.account_id].push(c); }
      });
      setContactsByAccount(byAcct);
    } else {
      setContactsByAccount({});
    }
    setLoading(false);
  }, [user.id, canViewAll, viewAll, tierFilter, filterBy, search, sortBy, page, acctIndustryFilter, acctHeadcountFilter, acctLastTouchedFrom, acctLastTouchedTo, acctNeverTouched, acctFreshCountFilter, acctFreshPctFilter, acctHqFilter, acctStateFilter, acctListFilter, acctNoStartDate]);

    // Lightweight refresh used by the account detail panel: re-fetches contact
  // rows for the accounts already on screen (updates counts/badges/score), but
  // deliberately does NOT re-run the sorted/paginated accounts query. A full
  // fetchAll() after every in-panel edit (e.g. adding a contact) would reshuffle
  // or re-page the left-hand account list under the rep's feet, forcing them to
  // re-find the account they were just working on.
  const refreshPageContacts = useCallback(async () => {
    const pageIds = accounts.map(a => a.id);
    if (pageIds.length === 0) return;
    let contactQuery = supabase.from('contacts').select('*').in('account_id', pageIds);
    if (!viewAll || !canViewAll) contactQuery = contactQuery.eq('owner_id', user.id);
    const { data: pageContacts } = await contactQuery;
    const byAcct = {};
    (pageContacts || []).forEach(c => {
      if (c.account_id) { if (!byAcct[c.account_id]) byAcct[c.account_id] = []; byAcct[c.account_id].push(c); }
    });
    setContactsByAccount(byAcct);
  }, [accounts, viewAll, canViewAll, user.id]);

  // When a contact is started (first-time outreach) on an account that's
  // currently shown under the "No Follow-up Added On" filter for *today*,
  // drop it from the visible list immediately rather than waiting for the
  // rep to re-find it after a refetch -- the whole point of the filter is
  // to stop working the same account twice.
  const handleContactStarted = useCallback((accountId) => {
    if (acctNoStartDate) {
      const todayStr = new Date().toISOString().slice(0, 10);
      if (acctNoStartDate === todayStr) {
        setAccounts(prev => prev.filter(a => a.id !== accountId));
        setTotalCount(prev => Math.max(0, (prev || 0) - 1));
      }
    }
  }, [acctNoStartDate]);

  const handleAccountDeleted = useCallback((accountId) => {
    setAccounts(prev => prev.filter(a => a.id !== accountId));
    setTotalCount(prev => Math.max(0, (prev || 0) - 1));
    setSelectedId(null);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useEffect(() => { setPage(1); }, [filterBy, tierFilter, search, sortBy, acctIndustryFilter, acctHeadcountFilter, acctLastTouchedFrom, acctLastTouchedTo, acctNeverTouched, acctFreshCountFilter, acctFreshPctFilter, acctHqFilter, acctStateFilter, acctListFilter, acctNoStartDate]);

  // Accounts-by-size rollup for the right-panel summary. Mirrors fetchAll's
  // scoping/filters so it reflects the same book, but deliberately omits the
  // headcount filter itself -- this is meant to show the full size
  // distribution so it can inform which headcount bucket to pick, not just
  // echo back whichever bucket is already selected.
  const fetchSizeBands = useCallback(async () => {
    setSizeBandLoading(true);
    // Scope to this rep's own book by owner, not by a list of ids. Sending
    // hundreds of account ids in one request makes a URL long enough for the
    // server to reject, which is why reps with big books saw a stale or empty
    // list after adding an account. The rare account holding their contacts
    // that somebody else owns is OR'd in separately.
    let foreignAccountIds = [];
    if (!viewAll || !canViewAll) {
      const { data: myContacts } = await supabase.from('contacts')
        .select('account_id, accounts!inner(id, owner_id)')
        .eq('owner_id', user.id).not('account_id', 'is', null)
        .neq('accounts.owner_id', user.id).limit(200);
      foreignAccountIds = [...new Set((myContacts || []).map(c => c.account_id))];
    }

    let sizeBandListAccountIds = [];
    if (acctListFilter) {
      const { data: listRows } = await supabase.from('contact_lists').select('contacts(account_id)').eq('list_id', acctListFilter);
      sizeBandListAccountIds = [...new Set((listRows || []).map(r => r.contacts && r.contacts.account_id).filter(Boolean))];
    }

    function baseQuery() {
      let q = supabase.from('accounts_with_stats').select('*', { count: 'exact', head: true });
      q = scopeToMyBook(q, foreignAccountIds); if (tierFilter && tierFilter !== 'ALL') q = q.eq('tier', tierFilter);
      if (acctListFilter) q = q.in('id', sizeBandListAccountIds.length ? sizeBandListAccountIds : ['00000000-0000-0000-0000-000000000000']);
      if (filterBy === 'legacy') q = q.eq('has_legacy_tool', true);
      if (filterBy === 'hiring') q = q.eq('is_hiring_qa', true);
      if (filterBy === 'funded') q = q.eq('is_funded', true);
      if (filterBy === 'signals') q = q.or('has_legacy_tool.eq.true,is_hiring_qa.eq.true,is_funded.eq.true,has_outage.eq.true,has_leadership_change.eq.true');
      if (filterBy === 'notes') q = q.eq('has_notes', true);
      if (acctIndustryFilter) q = q.eq('industry', acctIndustryFilter);
      if (acctHqFilter) q = q.eq('hq_city', acctHqFilter);
      if (acctStateFilter) q = q.eq('hq_state', acctStateFilter);
      if (acctNeverTouched) q = q.is('last_touch_date', null);
      else {
        if (acctLastTouchedFrom) q = q.gte('last_touch_date', acctLastTouchedFrom);
        if (acctLastTouchedTo) q = q.lte('last_touch_date', acctLastTouchedTo);
      }
      if (acctFreshCountFilter === '0') q = q.eq('fresh_contact_count', 0);
      else if (acctFreshCountFilter === '1-5') q = q.gte('fresh_contact_count', 1).lte('fresh_contact_count', 5);
      else if (acctFreshCountFilter === '6-15') q = q.gte('fresh_contact_count', 6).lte('fresh_contact_count', 15);
      else if (acctFreshCountFilter === '16+') q = q.gte('fresh_contact_count', 16);
            if (search) {
        const s = '%' + search + '%';
        q = q.or('name.ilike.' + s + ',industry.ilike.' + s + ',country.ilike.' + s);
      }
      return q;
    }

    const bandResults = await Promise.all(SIZE_BANDS.map(b => {
      let q = baseQuery().gte('employee_count_numeric', b.min);
      if (b.max !== null) q = q.lte('employee_count_numeric', b.max);
      return q;
    }));
    const unparsedResult = await baseQuery().is('employee_count_numeric', null);

    setSizeBandCounts(
      SIZE_BANDS.map((b, i) => ({ ...b, count: bandResults[i].count || 0 }))
        .concat([{ key: 'unparsed', label: 'Unparsed / unknown', count: unparsedResult.count || 0 }])
    );
    setSizeBandLoading(false);
  }, [user.id, canViewAll, viewAll, tierFilter, filterBy, acctIndustryFilter, acctNeverTouched, acctLastTouchedFrom, acctLastTouchedTo, acctFreshCountFilter, search, acctHqFilter, acctStateFilter, acctListFilter]);

  useEffect(() => { fetchSizeBands(); }, [fetchSizeBands]);

  // The numbers on this page come from accounts_with_stats, which is always
  // current server-side. But this component only fetches on mount and when a
  // filter changes, so a rep who imports contacts elsewhere -- the Contacts
  // page, the Apollo import, another tab -- comes back to a list still showing
  // the pre-import counts, usually 0 contacts, and reasonably concludes the
  // import failed. Refetch whenever the tab becomes visible or the window
  // regains focus, so what is on screen is never older than the last time they
  // looked at it. fetchAll and fetchSizeBands are both useCallback-stable, so
  // this re-subscribes only when their filter inputs actually change.
  useEffect(() => {
    let lastRefresh = 0;
    const refresh = () => {
      // One tab switch commonly fires focus and visibilitychange together;
      // without this guard that is two full refetches every time.
      const now = Date.now();
      if (now - lastRefresh < 1500) return;
      lastRefresh = now;
      fetchAll();
      fetchSizeBands();
    };
    const onVisibility = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', refresh);
    };
  }, [fetchAll, fetchSizeBands]);

  useEffect(() => {
    supabase.from('accounts').select('industry').not('industry', 'is', null).neq('industry', '')
      .then(({ data }) => {
        const uniq = [...new Set((data || []).map(r => r.industry).filter(Boolean))].sort();
        setAcctIndustryOptions(uniq);
      });
  }, []);

  useEffect(() => {
    supabase.from('accounts').select('hq_city').not('hq_city', 'is', null).neq('hq_city', '')
      .then(({ data }) => {
        const uniq = [...new Set((data || []).map(r => r.hq_city).filter(Boolean))].sort();
        setAcctHqOptions(uniq);
      });
    supabase.from('accounts').select('hq_state').not('hq_state', 'is', null).neq('hq_state', '')
      .then(({ data }) => {
        const uniq = [...new Set((data || []).map(r => r.hq_state).filter(Boolean))].sort();
        setAcctStateOptions(uniq);
      });
  }, []);

  useEffect(() => {
    let q = supabase.from('lists').select('id, name').order('name');
    if (!viewAll || !canViewAll) q = q.eq('owner_id', user.id);
    q.then(({ data }) => setAcctListOptions(data || []));
  }, [viewAll, canViewAll, user.id]);


  // ── Upload accounts from a CSV ──────────────────────────────
  const UPLOAD_ALIASES = {
    name: ['name','name*','company','company*','company name','account','account name','organization','organisation'],
    website: ['website','website*','domain','domain*','url','web','company website','website url'],
    industry: ['industry','sector','vertical'],
    country: ['country','country*','hq country','headquarters','headquarters country','hq'],
    hq_state: ['state','hq state','region','province','county'],
    hq_city: ['city','hq city','town'],
    employee_count: ['employees','employee count','headcount','size','company size'],
    annual_revenue: ['revenue','annual revenue','turnover'],
    linkedin_url: ['linkedin','linkedin url','company linkedin'],
    description: ['description','about','summary','notes'],
    tier: ['tier','priority','p1/p2'],
  };

  function handleUploadFile(file) {
    setUploadError(''); setUploadResult(null); setUploadName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const { headers, rows } = parseCSV(e.target.result);
      if (!headers.length) { setUploadError('That file has no header row.'); return; }
      // Map each column to a field by its header, so the uploader doesn't have
      // to match columns by hand.
      const colToField = {};
      headers.forEach((h, i) => {
        const n = (h || '').toLowerCase().trim().replace(/^"|"$/g, '');
        for (const [field, aliases] of Object.entries(UPLOAD_ALIASES)) {
          if (aliases.includes(n)) { colToField[i] = field; break; }
        }
      });
      const mapped = Object.values(colToField);
      // Say which column is missing AND what to call it, so the file can be
      // fixed without guessing.
      const missingCols = [];
      if (!mapped.includes('name'))    missingCols.push('Company \u2014 name the column "Company" or "Name"');
      if (!mapped.includes('website')) missingCols.push('Website \u2014 name the column "Website" or "Domain". This is what duplicates are matched on');
      if (!mapped.includes('country')) missingCols.push('Country \u2014 name the column "Country", "HQ Country" or "Headquarters". This is what decides whose territory the account goes to');
      if (missingCols.length) {
        setUploadError(
          'This file is missing ' + (missingCols.length === 1 ? 'a required column' : missingCols.length + ' required columns') + ':\n\n'
          + missingCols.map(m => '\u2022 ' + m).join('\n')
          + '\n\nThe column headings we found were: ' + headers.filter(Boolean).join(', ')
          + '.\n\nAdd the missing column(s) and upload again, or download the sample CSV to copy the exact headings.'
        );
        setUploadRows([]); setUploadRejects([]); return;
      }

      // Row 1 is the header, so the first data row is row 2 in the file - the
      // same number the rep sees in Excel.
      const parsed = rows.map((r, i) => {
        const o = { _row: i + 2 };
        Object.entries(colToField).forEach(([ci, f]) => {
          const v = (r[parseInt(ci)] || '').trim().replace(/^"|"$/g, '');
          if (v) o[f] = v;
        });
        return o;
      }).filter(o => Object.keys(o).length > 1);

      // Each rejected row carries the reason and the fix, in the rep's words.
      const rejects = [];
      const good = [];
      parsed.forEach(o => {
        if (!o.name) {
          rejects.push({ row: o._row, name: '(blank)', why: 'No company name',
            fix: 'Type the company name in the Company column, or delete this row if it is empty.' });
        } else if (!o.website) {
          rejects.push({ row: o._row, name: o.name, why: 'No website',
            fix: 'Add the company\u2019s domain in the Website column, for example ' + String(o.name).toLowerCase().replace(/[^a-z0-9]/g, '') + '.com' });
        } else if (!o.country) {
          rejects.push({ row: o._row, name: o.name, why: 'No headquarters country',
            fix: 'Add the country of the company\u2019s head office in the Country column, for example United States.' });
        } else {
          good.push(o);
        }
      });

      setUploadRows(good);
      setUploadRejects(rejects);
      if (!good.length) {
        setUploadError(parsed.length
          ? 'None of the ' + parsed.length + ' rows in this file can be imported yet \u2014 see the list below for what each one needs.'
          : 'That file has a header row but no data rows under it.');
      }
    };
    reader.readAsText(file);
  }

  // The rejected rows, with the reason and the fix, so the rep can repair the
  // file without reading an error message back into it by hand.
  function downloadRejects() {
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = ['Row in your file,Company,Why it was not imported,What to change']
      .concat(uploadRejects.map(r => [r.row, esc(r.name), esc(r.why), esc(r.fix)].join(',')))
      .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'rows-to-fix.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  function downloadSampleCsv() {
    // Company, Website and Country are required - the domain is how duplicates
    // are caught, and the headquarters country is what decides whose territory
    // an account lands in. Rows chosen to show the awkward cases: a blank
    // state, a quoted revenue containing a comma, a row carrying only the
    // three required columns, and both tiers.
    const sample = [
      'Company*,Website*,Country*,Industry,State,City,Employees,Revenue,LinkedIn,Tier,Description',
      'Infosys,infosys.com,India,IT Services,Karnataka,Bengaluru,300000,"$18,562M",https://linkedin.com/company/infosys,P1,Global IT services and consulting',
      'Volvo Cars,volvocars.com,Sweden,Automobiles,,Gothenburg,43000,"$42,000M",https://linkedin.com/company/volvo-cars,P2,Premium car maker; large in-house software org',
      'Telstra,telstra.com.au,Australia,Diversified Telecommunication Services,Victoria,Melbourne,31000,"$16,000M",https://linkedin.com/company/telstra,P1,Largest Australian telco',
      'Fidelity International,fidelityinternational.com,United Kingdom,Capital Markets,,London,9000,,,P1,Asset manager running a large legacy test estate',
      'Shopify,shopify.com,Canada,Software,Ontario,Ottawa,8300,"$7,060M",https://linkedin.com/company/shopify,P2,',
      'Acme Robotics,acmerobotics.com,United States,,Texas,,,,,,',
    ].join('\n');
    const url = URL.createObjectURL(new Blob([sample], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'accelq-accounts-sample.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  // The importer's own reason codes, turned into something a rep can act on.
  const SERVER_REASONS = {
    'no company name': { why: 'No company name',
      fix: 'Type the company name in the Company column.' },
    'no website': { why: 'No website',
      fix: 'Add the company\u2019s domain in the Website column, for example acme.com' },
    'no headquarters country': { why: 'No headquarters country',
      fix: 'Add the country of the company\u2019s head office in the Country column, for example United States.' },
  };

  async function runUpload() {
    if (!uploadRows.length) return;
    setUploading(true); setUploadError('');
    const totals = { created: 0, updated: 0, skipped: 0, invalid: 0, held_elsewhere: 0 };
    // Rows the importer itself turns away are added to the same list the
    // file check produced, so the rep sees one place to look.
    const serverRejects = [];
    try {
      for (let i = 0; i < uploadRows.length; i += 200) {
        const chunk = uploadRows.slice(i, i + 200);
        const { data, error } = await supabase.rpc('import_accounts', {
          rows: chunk, p_mode: uploadMode,
        });
        if (error) throw error;
        Object.keys(totals).forEach(k => { totals[k] += data?.[k] || 0; });
        (data?.errors || []).forEach(e => {
          // The importer counts rows within its own chunk; translate that back
          // to the line number in the rep's file.
          const src = chunk[(e.row || 1) - 1] || {};
          const known = SERVER_REASONS[e.reason] || { why: e.reason || 'Rejected', fix: 'Check this row against the sample CSV.' };
          serverRejects.push({ row: src._row || '?', name: e.name || src.name || '(blank)', why: known.why, fix: known.fix });
        });
      }
      setUploadResult(totals);
      if (serverRejects.length) setUploadRejects(prev => [...prev, ...serverRejects].sort((a, b) => a.row - b.row));
      toast.success(totals.created + ' added, ' + totals.updated + ' updated'
        + (serverRejects.length ? ' \u2014 ' + serverRejects.length + ' need fixing' : ''));
      await fetchAll();
    } catch (err) {
      const msg = err.message || String(err);
      setUploadError(
        'The upload stopped and nothing further was imported.\n\nWhat the database said: ' + msg
        + '\n\nIf this mentions a duplicate name, the same company appears twice in your file \u2014 keep one row and upload again. '
        + 'Otherwise send this message on and it can be looked at.'
      );
      toast.error('Upload failed');
    }
    setUploading(false);
  }


  // ── Bulk actions on the selected accounts ───────────────────
  const pickedAccounts = () => accounts.filter(a => picked.has(a.id));

  function togglePicked(id) {
    setPicked(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function bulkSetTier(tier) {
    const ids = [...picked];
    if (!ids.length) return;
    setBulkBusy('tier');
    const { error } = await supabase.from('accounts').update({ tier }).in('id', ids);
    setBulkBusy('');
    if (error) { toast.error(error.message); return; }
    toast.success(ids.length + ' moved to ' + tier);
    setPicked(new Set());
    fetchAll();
  }

  function bulkExport() {
    const rows = pickedAccounts();
    if (!rows.length) return;
    const cols = ['name','website','industry','country','hq_state','employee_count','annual_revenue','linkedin_url','tier','contact_count'];
    const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = [cols.join(',')].concat(rows.map(r => cols.map(c => esc(r[c])).join(','))).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'accounts-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(rows.length + ' exported');
  }

  // Deleting takes the contacts with it, so count them first and say so out
  // loud before anything is removed.
  async function askBulkDelete() {
    const ids = [...picked];
    if (!ids.length) return;
    setBulkBusy('counting');
    const { count } = await supabase.from('contacts')
      .select('id', { count: 'exact', head: true }).in('account_id', ids);
    setBulkBusy('');
    setConfirmBulkDelete({ accounts: ids.length, contacts: count || 0 });
  }

  async function runBulkDelete() {
    const ids = [...picked];
    setBulkBusy('delete');
    for (let i = 0; i < ids.length; i += 100) {
      const { error: cErr } = await supabase.from('contacts').delete().in('account_id', ids.slice(i, i + 100));
      if (cErr) { setBulkBusy(''); toast.error(cErr.message); return; }
    }
    const { error } = await supabase.from('accounts').delete().in('id', ids);
    setBulkBusy('');
    setConfirmBulkDelete(null);
    if (error) { toast.error(error.message); return; }
    toast.success(ids.length + ' account' + (ids.length === 1 ? '' : 's') + ' deleted');
    if (picked.has(selectedId)) setSelectedId(null);
    setPicked(new Set());
    fetchAll();
  }

  async function runAccountHygiene() {
    setHygieneOpen(true);
    setHygieneLoading(true);
    setHygieneGroups([]);
    setHygieneKeep({});
    setHygieneSelected({});

    let q = supabase.from('accounts').select('id,name,website,owner_id,created_at');
    if (!viewAll || !canViewAll) {
      const { data: myContacts } = await supabase.from('contacts').select('account_id').eq('owner_id', user.id).not('account_id', 'is', null);
      const ids = [...new Set((myContacts || []).map(c => c.account_id))];
      if (ids.length === 0) { setHygieneLoading(false); return; }
      q = q.in('id', ids);
    }
    const { data } = await q;
    const all = data || [];

    const byDomain = {};
    const byName = {};
    all.forEach(a => {
      const d = normalizeDomain(a.website);
      const n = normalizeCompanyName(a.name);
      if (d) (byDomain[d] = byDomain[d] || []).push(a);
      if (n) (byName[n] = byName[n] || []).push(a);
    });

    const byCreated = (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0);
    const groups = [];
    const inDomainGroup = new Set();

    Object.entries(byDomain).forEach(([d, accs]) => {
      if (accs.length > 1) {
        accs.forEach(a => inDomainGroup.add(a.id));
        groups.push({ key: 'domain:' + d, type: 'domain', matchKey: d, accounts: [...accs].sort(byCreated) });
      }
    });
    Object.entries(byName).forEach(([n, accs]) => {
      if (accs.length > 1 && !accs.every(a => inDomainGroup.has(a.id))) {
        groups.push({ key: 'name:' + n, type: 'name', matchKey: n, accounts: [...accs].sort(byCreated) });
      }
    });
    groups.sort((a, b) => a.accounts.length - b.accounts.length);

    const keep = {};
    const selected = {};
    groups.forEach(g => {
      const keepId = g.accounts[0].id;
      keep[g.key] = keepId;
      selected[g.key] = g.accounts.length === 2
        ? new Set(g.accounts.filter(a => a.id !== keepId).map(a => a.id))
        : new Set();
    });

    setHygieneGroups(groups);
    setHygieneKeep(keep);
    setHygieneSelected(selected);
    setHygieneLoading(false);
  }

  function toggleHygieneSelected(groupKey, id) {
    setHygieneSelected(prev => {
      const next = new Set(prev[groupKey] || []);
      if (next.has(id)) next.delete(id); else next.add(id);
      return { ...prev, [groupKey]: next };
    });
  }

  function setGroupKeep(groupKey, newKeepId) {
    setHygieneKeep(prev => ({ ...prev, [groupKey]: newKeepId }));
    setHygieneSelected(prev => {
      const next = new Set(prev[groupKey] || []);
      next.delete(newKeepId);
      return { ...prev, [groupKey]: next };
    });
  }

  async function mergeHygieneGroup(group) {
    const keepId = hygieneKeep[group.key];
    const dropIds = Array.from(hygieneSelected[group.key] || []).filter(id => id !== keepId);
    if (dropIds.length === 0) return;
    setHygieneMerging(group.key);
    await supabase.from('contacts').update({ account_id: keepId }).in('account_id', dropIds);
    await supabase.from('accounts').delete().in('id', dropIds);
    setHygieneGroups(gs => gs.filter(g => g.key !== group.key));
    setHygieneMerging(null);
    fetchAll();
  }

  useEffect(() => {
    if (location.state?.selectId) { setSelectedId(location.state.selectId); window.history.replaceState({}, ''); }
  }, [location.state]);
  // If a selected account isn't on the current page (e.g. deep-linked or
  // selected before a filter/search change moved it off-page), fetch it
  // individually so the detail panel still opens.
  useEffect(() => {
    if (!selectedId) return;
    if (accounts.some(a => a.id === selectedId)) return;
    (async () => {
      const { data: acc } = await supabase.from('accounts_with_stats').select('*').eq('id', selectedId).maybeSingle();
      if (acc) {
        setAccounts(prev => prev.some(a => a.id === acc.id) ? prev : [acc, ...prev]);
        const { data: cts } = await supabase.from('contacts').select('*').eq('account_id', selectedId);
        setContactsByAccount(prev => ({ ...prev, [selectedId]: cts || [] }));
      }
    })();
  }, [selectedId, accounts]);

  async function addAccount(force=false) {
    if (!newAcct.name.trim()) return;
    // The domain is how duplicates are spotted across the org, so a company
    // without one is worse than no company at all.
    if (!newAcct.website.trim()) { toast.error('Add the website or domain — it’s what we match duplicates on.'); return; }
    if (!force) {
      const sim=accounts.filter(a=>fuzzyAccountMatch(a.name,newAcct.name.trim()));
      if(sim.length>0){setAcctDupCandidates(sim);return;}
    }
    setAdding(true);
    // Upsert on (owner_id, name) so this can't create a duplicate if the
    // fuzzy check above was bypassed with force=true on an exact-name match.
    const { data } = await supabase.from('accounts').upsert({
      name: newAcct.name.trim(), website: newAcct.website.trim() || null,
      industry: newAcct.industry || null, country: newAcct.country || null,
      linkedin_url: newAcct.linkedin_url || null,
      revenue_millions: newAcct.revenue_millions ? parseFloat(newAcct.revenue_millions) : null,
      owner_id: user.id,
    }, { onConflict: 'owner_id,name' }).select().single();
    setAdding(false); setShowAddAccount(false);
    setNewAcct({ name: '', website: '', industry: '', country: '', linkedin_url: '', revenue_millions: '' });
    await fetchAll();
    if (data) setSelectedId(data.id);
  }

  const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'legacy', label: '⚠️ Legacy' },
    { key: 'hiring', label: '👥 Hiring QA' },
    { key: 'funded', label: '💰 Funded' },
    { key: 'signals', label: '📡 Signals' },
    { key: 'notes', label: '📝 Notes' },
  ];

  const ACCT_SORT_OPTIONS = [
    ['score', '↕ Score'], ['contacts', '↕ Contacts'], ['headcount', '↕ Headcount'],
    ['stale', '↕ Most Stale'], ['fresh', '↕ Most Unstarted Contacts'], ['freshpct', '↕ Highest % Uncontacted'], ['name', '↕ A–Z'],
  ];

  // Filtering, search, and sorting now happen server-side in fetchAll (see above)
  // against accounts_with_stats, so 'accounts' is already the correct page of results.
  const filtered = accounts;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const selected = accounts.find(a => a.id === selectedId) || null;

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 56px)', overflow: 'hidden', background: '#f8f9fb' }}>

      {/* LEFT PANEL */}
      <div style={{ width: 300, minWidth: 260, borderRight: '1px solid #e5e7eb', display: 'flex', flexDirection: 'column', background: '#fff' }}>
        <div style={{ padding: '16px 14px 12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#111', letterSpacing: '-0.2px' }}>
                  {viewAll && canViewAll ? 'All Accounts' : 'Accounts'}
                </div>
                {canViewAll && (
                  <button onClick={() => setViewAll(v => !v)}
                    style={{ padding: '2px 8px', borderRadius: 20, border: '1px solid #e0e0e0',
                      fontSize: 10, fontWeight: 600, cursor: 'pointer',
                      background: viewAll ? '#111' : '#fff', color: viewAll ? '#fff' : '#555' }}>
                    {viewAll ? 'Team' : 'All'}
                  </button>
                )}
                <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} title="Account tier" style={{ padding: '2px 8px', borderRadius: 20, border: '1px solid #e0e0e0', marginLeft: 6, fontSize: 10, fontWeight: 600, cursor: 'pointer', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff' }}><option value="P1">P1</option><option value="P2">P2</option><option value="ALL">P1+P2</option></select>
              </div>
              <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 1 }}>{filtered.length} of {accounts.length} companies</div>
            </div>
            
          </div>

          {/* The panel is only 300px wide, so the actions get their own row and
              wrap rather than running off the edge. */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            <button onClick={runAccountHygiene} title="Find and merge likely duplicate accounts" style={{
              padding: '6px 11px', background: '#fff', color: '#7c3aed', borderRadius: 8,
              fontSize: 11.5, fontWeight: 600, cursor: 'pointer', border: '1px solid #ddd6fe', whiteSpace: 'nowrap',
            }}>🧹 Hygiene</button>
            <button onClick={() => { setShowUpload(true); setUploadRows([]); setUploadResult(null); setUploadError(''); setUploadName(''); setUploadNoDomain([]); }}
                    title="Upload a CSV of companies" style={{
              padding: '6px 11px', background: '#fff', color: '#2563eb', borderRadius: 8,
              fontSize: 11.5, fontWeight: 600, cursor: 'pointer', border: '1px solid #dbeafe', whiteSpace: 'nowrap',
            }}>⬆ Upload</button>
            <button onClick={() => setShowAddAccount(true)} style={{
              padding: '6px 13px', background: '#2563eb', color: '#fff', borderRadius: 8,
              fontSize: 11.5, fontWeight: 600, cursor: 'pointer', border: 'none', whiteSpace: 'nowrap',
            }}>+ Add</button>
          </div>
          {picked.size > 0 && (
            <div style={{ border: '1px solid #cbd5e1', background: '#f8fafc', borderRadius: 10,
                          padding: '10px 11px', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a' }}>{picked.size} selected</span>
                <button onClick={() => setPicked(new Set())}
                        style={{ fontSize: 11.5, color: '#6b7280', background: 'none', border: 'none', cursor: 'pointer' }}>
                  Clear
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button onClick={() => bulkSetTier('P1')} disabled={!!bulkBusy}
                        style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid #e5e7eb', background: '#fff',
                                 fontSize: 11.5, fontWeight: 600, color: '#111', cursor: 'pointer' }}>→ P1</button>
                <button onClick={() => bulkSetTier('P2')} disabled={!!bulkBusy}
                        style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid #e5e7eb', background: '#fff',
                                 fontSize: 11.5, fontWeight: 600, color: '#d97706', cursor: 'pointer' }}>→ P2</button>
                <button onClick={bulkExport} disabled={!!bulkBusy}
                        style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid #e5e7eb', background: '#fff',
                                 fontSize: 11.5, fontWeight: 600, color: '#111', cursor: 'pointer' }}>⬇ Export</button>
                <button onClick={askBulkDelete} disabled={!!bulkBusy}
                        style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid #fecaca', background: '#fff',
                                 fontSize: 11.5, fontWeight: 600, color: '#dc2626', cursor: 'pointer' }}>
                  {bulkBusy === 'counting' ? 'Checking…' : '🗑 Delete'}
                </button>
              </div>
            </div>
          )}

          <div style={{ position: 'relative', marginBottom: 10 }}>
            <span style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', fontSize: 13, color: '#9ca3af', pointerEvents: 'none' }}>🔍</span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search accounts…"
              style={{ width: '100%', padding: '7px 10px 7px 28px', borderRadius: 8, border: '1px solid #e5e7eb', fontSize: 12, outline: 'none', boxSizing: 'border-box', background: '#f9fafb', color: '#111' }} />
          </div>
          <button onClick={() => setShowAcctFilters(true)} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', padding: '7px 10px', borderRadius: 8,
            border: '1px solid ' + (activeAcctFilterCount > 0 ? '#2563eb' : '#e0e0e0'), background: activeAcctFilterCount > 0 ? '#eff6ff' : '#fff',
            color: activeAcctFilterCount > 0 ? '#1d4ed8' : '#555', fontSize: 12, fontWeight: 600, cursor: 'pointer', marginBottom: 10,
          }}>
            <span>⚙ Filters</span>
            {activeAcctFilterCount > 0 && (
              <span style={{ background: '#2563eb', color: '#fff', borderRadius: 20, fontSize: 10, fontWeight: 700, padding: '1px 7px' }}>{activeAcctFilterCount}</span>
            )}
          </button>
          {filtered.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#6b7280',
                            cursor: 'pointer', marginTop: 4 }}>
              <input type="checkbox"
                     checked={filtered.length > 0 && filtered.every(a => picked.has(a.id))}
                     onChange={() => setPicked(prev => {
                       const next = new Set(prev);
                       const allOn = filtered.every(a => next.has(a.id));
                       filtered.forEach(a => allOn ? next.delete(a.id) : next.add(a.id));
                       return next;
                     })}
                     style={{ width: 14, height: 14, cursor: 'pointer' }} />
              Select all on this page
            </label>
          )}
          <button onClick={toggleCompactList} style={{ marginTop: 8, fontSize: 11, padding: '5px 10px', borderRadius: 7, border: '1px solid #e5e7eb', background: compactList ? '#eff6ff' : '#fff', color: compactList ? '#1d4ed8' : '#6b7280', cursor: 'pointer', fontWeight: 500 }}>
            {compactList ? '▾ Compact view' : '▸ Compact view'}
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', borderTop: '1px solid #f3f4f6' }}>
          {loading ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>Loading…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>No accounts found</div>
          ) : filtered.map(a => {
            const ctcs = contactsByAccount[a.id] || [];
            const score = calcScore(a, ctcs);
            const sc = scoreColor(score);
            const isSelected = a.id === selectedId;
            const ac = avatarColor(a.name);
            const signals = a.signals || {};
            const activeSignalCount = SIGNAL_DEFS.filter(s => signals[s.key]).length;
            return (
              <div key={a.id} onClick={() => setSelectedId(a.id)} style={{
                padding: '11px 14px', cursor: 'pointer',
                borderBottom: '1px solid #f3f4f6',
                background: isSelected ? '#eff6ff' : 'white',
                borderLeft: `3px solid ${isSelected ? '#2563eb' : 'transparent'}`,
                transition: 'background 0.1s',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input type="checkbox" checked={picked.has(a.id)}
                         onClick={e => e.stopPropagation()}
                         onChange={() => togglePicked(a.id)}
                         title="Select for a bulk action"
                         style={{ width: 15, height: 15, cursor: 'pointer', flexShrink: 0 }} />
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: ac, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0, letterSpacing: '0.5px' }}>
                    {getInitials(a.name)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#111', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</div>
                    <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 1 }}>
                      {(() => {
                        const notYetSentCt = ctcs.filter(c => c.status === 'Fresh' && !c.next_followup).length;
                        const queuedCt = ctcs.filter(c => c.status === 'Fresh' && c.next_followup).length;
                        const contactedCt = ctcs.length - notYetSentCt - queuedCt;
                        const notYetSentPct = ctcs.length ? Math.round((notYetSentCt / ctcs.length) * 100) : 0;
                        return `${ctcs.length} contact${ctcs.length !== 1 ? 's' : ''} · ${contactedCt} contacted · ${queuedCt} queued · ${notYetSentCt} not yet sent (${notYetSentPct}%)`;
                      })()}
                    </div>
                  </div>
                  <div style={{ textAlign: 'center', flexShrink: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: sc.color }}>{score}</div>
                    <div style={{ width: 28, height: 3, borderRadius: 2, background: '#f0f0f0', marginTop: 2 }}>
                      <div style={{ width: `${score}%`, height: '100%', borderRadius: 2, background: sc.bar }} />
                    </div>
                  </div>
                </div>
                {!compactList && (activeSignalCount > 0 || a.revenue_millions) && (
                  <div style={{ display: 'flex', gap: 4, marginTop: 7, marginLeft: 46, flexWrap: 'wrap' }}>
                    {SIGNAL_DEFS.filter(s => signals[s.key]).slice(0, 3).map(s => (
                      <span key={s.key} style={{ fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 8, background: s.bg, color: s.color }}>{s.icon} {s.label.split('/')[0].trim()}</span>
                    ))}
                    {a.revenue_millions && (
                      <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 8, background: '#f0f9ff', color: '#0369a1' }}>
                        ${Number(a.revenue_millions).toLocaleString()}M
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {totalPages > 1 && (
          <div style={{ padding: '10px 14px', borderTop: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
              style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #e0e0e0', background: '#fff', fontSize: 11, cursor: page === 1 ? 'not-allowed' : 'pointer', color: page === 1 ? '#ccc' : '#555' }}>‹ Prev</button>
            <span style={{ fontSize: 11, color: '#9ca3af' }}>Page {page} of {totalPages} · {totalCount} accounts</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
              style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #e0e0e0', background: '#fff', fontSize: 11, cursor: page === totalPages ? 'not-allowed' : 'pointer', color: page === totalPages ? '#ccc' : '#555' }}>Next ›</button>
          </div>
        )}
      </div>

      {/* RIGHT PANEL */}
      <div style={{ flex: 1, overflowY: 'auto', background: '#f8f9fb' }}>
        {!selected ? (
          <div style={{ padding: '32px 28px', maxWidth: 560, margin: '0 auto' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: '#9ca3af', marginBottom: 28 }}>
              <div style={{ fontSize: 40, marginBottom: 10 }}>🏢</div>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#6b7280' }}>Select an account</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>or click + Add to create one</div>
            </div>
            <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>Accounts by size</div>
              <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 14 }}>By employee headcount, matching your current filters (except headcount itself)</div>
              {sizeBandLoading && !sizeBandCounts ? (
                <div style={{ fontSize: 12, color: '#9ca3af', padding: '8px 0' }}>Loading…</div>
              ) : sizeBandCounts ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(() => {
                    const max = Math.max(1, ...sizeBandCounts.map(b => b.count));
                    return sizeBandCounts.map(b => (
                      <div key={b.key}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                          <span style={{ color: '#555' }}>{b.label}</span>
                          <span style={{ fontWeight: 600, color: b.key === 'unparsed' ? '#b45309' : '#111' }}>{b.count}</span>
                        </div>
                        <div style={{ height: 6, background: '#f0f0ed', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ width: (Math.round((b.count / max) * 100)) + '%', height: '100%', background: b.key === 'unparsed' ? '#f59e0b' : '#2563eb', borderRadius: 3 }} />
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              ) : null}
              {sizeBandCounts && sizeBandCounts.find(b => b.key === 'unparsed') && sizeBandCounts.find(b => b.key === 'unparsed').count > 0 && (
                <div style={{ marginTop: 12, fontSize: 11, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '6px 8px' }}>
                  ⚠ {sizeBandCounts.find(b => b.key === 'unparsed').count} account(s) have no parseable headcount — their employee_count text didn't match a number, so they're excluded from every band above.
                </div>
              )}
            </div>
          </div>
        ) : (
          <AccountDetail key={selected.id} account={selected} contacts={contactsByAccount[selected.id] || []} onUpdate={refreshPageContacts} onContactStarted={handleContactStarted} navigate={navigate} onDeleted={handleAccountDeleted} />
        )}
      </div>

      {/* ACCOUNT HYGIENE MODAL */}
      {hygieneOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={e => e.target === e.currentTarget && setHygieneOpen(false)}>
          <div style={{ background: '#fff', borderRadius: 14, padding: 24, width: 640, maxWidth: '95vw', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#111' }}>🧹 Account Hygiene</div>
              <button onClick={() => setHygieneOpen(false)} style={{ background: 'none', border: 'none', fontSize: 18, color: '#999', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 16 }}>
              Finds accounts that are likely the same company — same website domain, or the same name once suffixes like Inc/Corp/Group are stripped. Pairs are pre-checked to merge; groups of 3+ are usually a shared or incorrect website in the source data rather than real duplicates, so review each name before merging those.
            </div>
            {hygieneLoading && <div style={{ fontSize: 13, color: '#6b7280', padding: '20px 0', textAlign: 'center' }}>Scanning accounts…</div>}
            {!hygieneLoading && hygieneGroups.length === 0 && (
              <div style={{ fontSize: 13, color: '#059669', padding: '20px 0', textAlign: 'center' }}>✓ No likely duplicates found.</div>
            )}

            {!hygieneLoading && hygieneGroups.map(group => {
              const keepId = hygieneKeep[group.key];
              const selected = hygieneSelected[group.key] || new Set();
              const merging = hygieneMerging === group.key;
              return (
                <div key={group.key} style={{ border: '1px solid #eee', borderRadius: 10, padding: 14, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>
                      {group.type === 'domain' ? `Same website: ${group.matchKey}` : `Same name: "${group.matchKey}"`}
                    </div>
                    <span style={{ fontSize: 11, color: '#9ca3af' }}>{group.accounts.length} accounts</span>
                  </div>
                  {group.accounts.length > 2 && (
                    <div style={{ fontSize: 11, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '6px 8px', marginBottom: 8 }}>
                      ⚠ Shared by {group.accounts.length} accounts — double-check these are really the same company before merging.
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                    {group.accounts.map(a => (
                      <label key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#374151', padding: '4px 0' }}>
                        <input type="radio" name={'keep-' + group.key} checked={keepId === a.id}
                          onChange={() => setGroupKeep(group.key, a.id)} />
                        {keepId !== a.id && (
                          <input type="checkbox" checked={selected.has(a.id)}
                            onChange={() => toggleHygieneSelected(group.key, a.id)} style={{ marginLeft: 2 }} />
                        )}
                        <span style={{ fontWeight: keepId === a.id ? 600 : 400 }}>{a.name}</span>
                        {keepId === a.id && <span style={{ fontSize: 10, color: '#059669', fontWeight: 600 }}>KEEP</span>}
                        <span style={{ fontSize: 10, color: '#9ca3af' }}>{a.website || 'no website'}</span>
                      </label>
                    ))}
                  </div>
                  <button onClick={() => mergeHygieneGroup(group)} disabled={merging || selected.size === 0}
                    style={{ padding: '6px 14px', background: selected.size === 0 ? '#e5e7eb' : '#dc2626', color: selected.size === 0 ? '#9ca3af' : '#fff',
                      borderRadius: 7, fontSize: 12, fontWeight: 600, border: 'none', cursor: selected.size === 0 ? 'not-allowed' : 'pointer' }}>
                    {merging ? 'Merging…' : `Merge ${selected.size} into kept account`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ACCOUNT FILTERS MODAL */}
      {showAcctFilters && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(17,17,17,0.75)', zIndex: 1100, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 20px', overflowY: 'auto' }}
          onClick={e => e.target === e.currentTarget && setShowAcctFilters(false)}>
          <div style={{ background: '#fff', borderRadius: 14, width: '100%', maxWidth: 640, boxShadow: '0 24px 70px rgba(0,0,0,0.35)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '18px 22px', borderBottom: '1px solid #eee' }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#111' }}>Filters</div>
              <div style={{ position: 'relative', flex: 1, maxWidth: 260 }}>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: '#9ca3af' }}>🔍</span>
                <input value={acctFilterSearch} onChange={e => setAcctFilterSearch(e.target.value)} placeholder="Search filters…"
                  style={{ width: '100%', padding: '7px 10px 7px 28px', borderRadius: 8, border: '1px solid #e5e7eb', fontSize: 12, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' }} />
              </div>
              <div style={{ marginLeft: 'auto', fontSize: 12, color: '#9ca3af', whiteSpace: 'nowrap' }}>{totalCount} companies found</div>
              <button onClick={() => setShowAcctFilters(false)} style={{ background: 'none', border: 'none', fontSize: 18, color: '#999', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 24 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: 10 }}>Sort</div>
                {ACCT_SORT_OPTIONS.filter(([,label]) => matchesAcctFilterSearch(label.replace(/[^\w\s]/g, '').trim())).map(([k, label]) => (
                  <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', padding: '6px 0', cursor: 'pointer' }}>
                    <input type="radio" name="acct-sort" checked={sortBy === k} onChange={() => setSortBy(k)} />
                    {label}
                  </label>
                ))}
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: 10 }}>Signals</div>
                {FILTERS.filter(f => matchesAcctFilterSearch(f.label.replace(/[^\w\s]/g, '').trim())).map(f => (
                  <label key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', padding: '6px 0', cursor: 'pointer' }}>
                    <input type="radio" name="acct-signal" checked={filterBy === f.key} onChange={() => setFilterBy(f.key)} />
                    {f.label}
                  </label>
                ))}
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: 10 }}>Company Profile</div>
                {matchesAcctFilterSearch('Industry') && acctIndustryOptions.length > 0 && (
                  <select value={acctIndustryFilter} onChange={e => setAcctIndustryFilter(e.target.value)}
                    style={{ width: '100%', marginBottom: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (acctIndustryFilter ? '#2563eb' : '#e0e0e0'), fontSize: 12, cursor: 'pointer', background: acctIndustryFilter ? '#eff6ff' : '#fff', color: acctIndustryFilter ? '#1d4ed8' : '#555' }}>
                    <option value="">Industry: All</option>
                    {acctIndustryOptions.map(ind => <option key={ind} value={ind}>{ind}</option>)}
                  </select>
                )}
                {matchesAcctFilterSearch('HQ') && acctHqOptions.length > 0 && (
                  <select value={acctHqFilter} onChange={e => setAcctHqFilter(e.target.value)}
                    style={{ width: '100%', marginBottom: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (acctHqFilter ? '#2563eb' : '#e0e0e0'), fontSize: 12, cursor: 'pointer', background: acctHqFilter ? '#eff6ff' : '#fff', color: acctHqFilter ? '#1d4ed8' : '#555' }}>
                    <option value="">HQ City: All</option>
                    {acctHqOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
                {matchesAcctFilterSearch('State') && acctStateOptions.length > 0 && (
                  <select value={acctStateFilter} onChange={e => setAcctStateFilter(e.target.value)}
                    style={{ width: '100%', marginBottom: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (acctStateFilter ? '#2563eb' : '#e0e0e0'), fontSize: 12, cursor: 'pointer', background: acctStateFilter ? '#eff6ff' : '#fff', color: acctStateFilter ? '#1d4ed8' : '#555' }}>
                    <option value="">State/Region: All</option>
                    {acctStateOptions.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                )}
                {matchesAcctFilterSearch('List') && acctListOptions.length > 0 && (
                  <select value={acctListFilter} onChange={e => setAcctListFilter(e.target.value)}
                    style={{ width: '100%', marginBottom: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (acctListFilter ? '#2563eb' : '#e0e0e0'), fontSize: 12, cursor: 'pointer', background: acctListFilter ? '#eff6ff' : '#fff', color: acctListFilter ? '#1d4ed8' : '#555' }}>
                    <option value="">List: All</option>
                    {acctListOptions.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                )}
                {matchesAcctFilterSearch('Headcount') && (
                  <select value={acctHeadcountFilter} onChange={e => setAcctHeadcountFilter(e.target.value)}
                    style={{ width: '100%', marginBottom: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (acctHeadcountFilter ? '#2563eb' : '#e0e0e0'), fontSize: 12, cursor: 'pointer', background: acctHeadcountFilter ? '#eff6ff' : '#fff', color: acctHeadcountFilter ? '#1d4ed8' : '#555' }}>
                    <option value="">Headcount: All</option>
                    <option value="1-50">1 – 50</option>
                    <option value="51-200">51 – 200</option>
                    <option value="201-1000">201 – 1,000</option>
                    <option value="1000+">1,000+</option>
                  </select>
                )}
                {matchesAcctFilterSearch('Contacts Yet To Start') && (
                  <select value={acctFreshCountFilter} onChange={e => setAcctFreshCountFilter(e.target.value)}
                    style={{ width: '100%', marginBottom: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (acctFreshCountFilter ? '#2563eb' : '#e0e0e0'), fontSize: 12, cursor: 'pointer', background: acctFreshCountFilter ? '#eff6ff' : '#fff', color: acctFreshCountFilter ? '#1d4ed8' : '#555' }}>
                    <option value="">Contacts Yet To Start: All</option>
                    <option value="0">0 (fully worked)</option>
                    <option value="1-5">1 – 5</option>
                    <option value="6-15">6 – 15</option>
                    <option value="16+">16+</option>
                  </select>
                )}
                {matchesAcctFilterSearch('% Yet To Start') && (
                  <select value={acctFreshPctFilter} onChange={e => setAcctFreshPctFilter(e.target.value)}
                    style={{ width: '100%', marginBottom: 10, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (acctFreshPctFilter ? '#2563eb' : '#e0e0e0'), fontSize: 12, cursor: 'pointer', background: acctFreshPctFilter ? '#eff6ff' : '#fff', color: acctFreshPctFilter ? '#1d4ed8' : '#555' }}>
                    <option value="">% Yet To Start: All</option>
                    <option value="0">0% (fully worked)</option>
                    <option value="1-25">1 – 25%</option>
                    <option value="26-50">26 – 50%</option>
                    <option value="51-75">51 – 75%</option>
                    <option value="76-100">76 – 100%</option>
                  </select>
                )}
                {matchesAcctFilterSearch('No Follow-up Added') && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, color: acctNoStartDate ? '#1d4ed8' : '#555', marginBottom: 6 }}>No Follow-up Added On</div>
                    <input type="date" value={acctNoStartDate} onChange={e => setAcctNoStartDate(e.target.value)}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: 8, border: '1px solid ' + (acctNoStartDate ? '#2563eb' : '#e0e0e0'), fontSize: 12, boxSizing: 'border-box' }} />
                    <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>Accounts where no contact was started/queued for follow-up on this date.</div>
                  </div>
                )}
                {matchesAcctFilterSearch('Last Touched') && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 12, color: acctNeverTouched || acctLastTouchedFrom || acctLastTouchedTo ? '#1d4ed8' : '#555', marginBottom: 6 }}>Last Touched</div>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                      <input type="date" value={acctLastTouchedFrom} disabled={acctNeverTouched} onChange={e => setAcctLastTouchedFrom(e.target.value)}
                        style={{ width: '50%', padding: '6px 8px', borderRadius: 8, border: '1px solid #e0e0e0', fontSize: 12 }} />
                      <input type="date" value={acctLastTouchedTo} disabled={acctNeverTouched} onChange={e => setAcctLastTouchedTo(e.target.value)}
                        style={{ width: '50%', padding: '6px 8px', borderRadius: 8, border: '1px solid #e0e0e0', fontSize: 12 }} />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#374151', cursor: 'pointer' }}>
                      <input type="checkbox" checked={acctNeverTouched} onChange={e => { setAcctNeverTouched(e.target.checked); if (e.target.checked) { setAcctLastTouchedFrom(''); setAcctLastTouchedTo(''); } }} />
                      Never touched
                    </label>
                  </div>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, padding: '14px 22px', borderTop: '1px solid #eee' }}>
              {activeAcctFilterCount > 0 && (
                <button onClick={() => {
                  setFilterBy('all'); setSortBy('score');
                  setAcctIndustryFilter(''); setAcctHeadcountFilter('');
                  setAcctLastTouchedFrom(''); setAcctLastTouchedTo(''); setAcctNeverTouched(false);
                  setAcctFreshCountFilter(''); setAcctHqFilter(''); setAcctStateFilter(''); setAcctListFilter(''); setAcctNoStartDate('');
                }}
                  style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #fecaca', background: '#fff', color: '#dc2626', fontSize: 13, cursor: 'pointer', fontWeight: 500 }}>
                  Clear filters ({activeAcctFilterCount})
                </button>
              )}
              <button onClick={() => setShowAcctFilters(false)} style={{ padding: '9px 22px', background: '#2563eb', color: '#fff', borderRadius: 9, fontSize: 13, fontWeight: 600, border: 'none', cursor: 'pointer' }}>Apply Filters</button>
            </div>
          </div>
        </div>
      )}

      {/* ADD ACCOUNT MODAL */}
      {confirmBulkDelete && (
        <div onClick={() => bulkBusy !== 'delete' && setConfirmBulkDelete(null)}
             style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex',
                      alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
          <div onClick={e => e.stopPropagation()}
               style={{ background: '#fff', borderRadius: 14, padding: 22, width: 440, maxWidth: '100%' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#111', marginBottom: 8 }}>
              Delete {confirmBulkDelete.accounts} account{confirmBulkDelete.accounts === 1 ? '' : 's'}?
            </div>
            <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.55, marginBottom: 6 }}>
              {confirmBulkDelete.contacts > 0
                ? <>This also deletes <b>{confirmBulkDelete.contacts} contact{confirmBulkDelete.contacts === 1 ? '' : 's'}</b> under
                    them, along with their email history and notes.</>
                : <>These accounts have no contacts on them.</>}
            </div>
            <div style={{ fontSize: 12.5, color: '#991b1b', marginBottom: 18 }}>This can’t be undone.</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button onClick={() => setConfirmBulkDelete(null)} disabled={bulkBusy === 'delete'}
                      style={{ padding: '9px 16px', borderRadius: 9, border: '1px solid #e0e0e0',
                               background: '#fff', color: '#555', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
              <button onClick={runBulkDelete} disabled={bulkBusy === 'delete'}
                      style={{ padding: '9px 18px', borderRadius: 9, border: 'none', fontSize: 13, fontWeight: 600,
                               background: bulkBusy === 'delete' ? '#fca5a5' : '#dc2626', color: '#fff',
                               cursor: bulkBusy === 'delete' ? 'default' : 'pointer' }}>
                {bulkBusy === 'delete' ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showUpload && (
        <div onClick={() => !uploading && setShowUpload(false)}
             style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex',
                      alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()}
               style={{ background: '#fff', borderRadius: 14, padding: 22, width: 560, maxWidth: '100%',
                        maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#111', marginBottom: 4 }}>Upload accounts</div>
            <div style={{ fontSize: 12.5, color: '#6b7280', marginBottom: 10, lineHeight: 1.6 }}>
              One company per row. Columns are matched by their headings, in any order —
              extra columns are ignored, so an export from somewhere else usually works as-is.
              <div style={{ marginTop: 8, color: '#111' }}><b>Required:</b> Company, Website</div>
              <div style={{ marginTop: 2 }}>
                <b style={{ color: '#111' }}>Optional:</b> Industry, Country, State, City,
                Employees, Revenue, LinkedIn, Tier, Description
              </div>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                <li>The website is how duplicates are spotted — rows without one are left out.</li>
                <li>Country and State decide the owner: a Texas row goes to whoever holds Texas.</li>
                <li>Tier takes P1 or P2; anything else becomes P1.</li>
                <li>Country spellings are tidied on the way in (USA, UK, UAE and so on).</li>
              </ul>
            </div>
            <button onClick={downloadSampleCsv}
                    style={{ padding: '6px 11px', borderRadius: 8, border: '1px solid #dbeafe', background: '#eff6ff',
                             color: '#1d4ed8', fontSize: 12, fontWeight: 600, cursor: 'pointer', marginBottom: 16 }}>
              ⬇ Download a sample CSV
            </button>

            {!uploadResult && (
              <>
                <input type="file" accept=".csv,text/csv"
                       onChange={e => e.target.files?.[0] && handleUploadFile(e.target.files[0])}
                       style={{ fontSize: 13, marginBottom: 14 }} />

                {uploadRows.length > 0 && (
                  <div style={{ background: '#f8fafc', border: '1px solid #e8e8e4', borderRadius: 10,
                                padding: 12, marginBottom: 14 }}>
                    <div style={{ fontSize: 13, color: '#111', fontWeight: 600, marginBottom: 8 }}>
                      {uploadRows.length} compan{uploadRows.length === 1 ? 'y' : 'ies'} ready{uploadName ? ' from ' + uploadName : ''}
                    </div>
                    <div style={{ fontSize: 12, color: '#6b7280' }}>
                      First few: {uploadRows.slice(0, 3).map(r => r.name).join(', ')}{uploadRows.length > 3 ? '…' : ''}
                    </div>
                  </div>
                )}

                {uploadRejects.length > 0 && (
                  <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10,
                                padding: 12, marginBottom: 14, fontSize: 12.5, color: '#92400e' }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                      {uploadRejects.length} row{uploadRejects.length === 1 ? '' : 's'} can\u2019t be imported yet
                    </div>
                    <div style={{ maxHeight: 190, overflowY: 'auto', marginBottom: 8 }}>
                      {uploadRejects.slice(0, 50).map((r, i) => (
                        <div key={i} style={{ padding: '6px 0', borderTop: i ? '0.5px solid #fde68a' : 'none' }}>
                          <div><b>Row {r.row}</b>{r.name !== '(blank)' ? ' \u2014 ' + r.name : ''}: {r.why}</div>
                          <div style={{ color: '#a16207', marginTop: 2 }}>{r.fix}</div>
                        </div>
                      ))}
                      {uploadRejects.length > 50 && (
                        <div style={{ paddingTop: 6 }}>\u2026 and {uploadRejects.length - 50} more. Download the list below to see them all.</div>
                      )}
                    </div>
                    <button onClick={downloadRejects}
                      style={{ padding: '6px 12px', background: '#fff', border: '1px solid #fcd34d', borderRadius: 8,
                               fontSize: 12, fontWeight: 600, color: '#92400e', cursor: 'pointer' }}>
                      \u2b07 Download these rows with the reason
                    </button>
                    <div style={{ marginTop: 6 }}>
                      Fix them in your file and upload it again \u2014 the rows that are fine will still import now.
                    </div>
                  </div>
                )}

                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#111', marginBottom: 6 }}>
                  If a company is already in the book
                </div>
                {[
                  { key: 'update', label: 'Update it', hint: 'Fill in anything blank and refresh what the file carries. Nothing already recorded gets wiped.' },
                  { key: 'skip', label: 'Leave it alone', hint: 'Keep the existing record exactly as it is and count it as skipped.' },
                ].map(opt => (
                  <label key={opt.key}
                         style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 11px',
                                  borderRadius: 9, cursor: 'pointer', marginBottom: 7,
                                  border: '1px solid ' + (uploadMode === opt.key ? '#2563eb' : '#e8e8e4'),
                                  background: uploadMode === opt.key ? '#eff6ff' : '#fff' }}>
                    <input type="radio" name="uploadMode" checked={uploadMode === opt.key}
                           onChange={() => setUploadMode(opt.key)} style={{ marginTop: 2 }} />
                    <span>
                      <span style={{ fontSize: 13, color: '#111', fontWeight: 600 }}>{opt.label}</span>
                      <span style={{ display: 'block', fontSize: 11.5, color: '#6b7280', marginTop: 2 }}>{opt.hint}</span>
                    </span>
                  </label>
                ))}

                <div style={{ fontSize: 11.5, color: '#6b7280', margin: '10px 0 16px' }}>
                  Companies land with whoever owns that territory — a Texas row goes to the rep holding
                  Texas, and anything with no territory match stays with you.
                </div>
              </>
            )}

            {uploadResult && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10,
                            padding: 14, marginBottom: 14, fontSize: 13, color: '#166534' }}>
                <div style={{ fontWeight: 700, marginBotto