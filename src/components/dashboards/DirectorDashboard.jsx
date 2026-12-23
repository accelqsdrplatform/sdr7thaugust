import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import EmailMetricsPanel, { computeRange } from './EmailMetricsPanel';
import KPI from '../../pages/KPI';
import AccountsByOwner from './AccountsByOwner';

// Org overview (admin). Same section order as the SDR dashboard:
//   1. Header
//   2. One filter bar: account tier + date range + My view / Team view
//   3. Headline counts and org-wide reply rate
//   4. Email activity stats
//   5. Pipeline by stage
//   6. Responses by type
//   7. Emails sent by day
//   8. Live org activity
// The owner leaderboard lives on its own page in the menu.
export default function DirectorDashboard() {
  const { user, profile } = useAuth();
  const [stats, setStats] = useState({ accounts: 0, total: 0, allContacts: 0, contacted: 0, replies: 0, prospects: 0 });
  const [activity, setActivity] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [tierFilter, setTierFilter] = useState('P1');

  // One shared filter for every email-activity section on this page.
  const [range, setRange] = useState(7);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [viewMode, setViewMode] = useState('team');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const filter = useMemo(() => ({ range, setRange, customFrom, setCustomFrom, customTo, setCustomTo, showCustom, setShowCustom, viewMode, setViewMode, selectedMemberId, setSelectedMemberId }),
    [range, customFrom, customTo, showCustom, viewMode, selectedMemberId]);

  useEffect(() => {
    async function load() {
      // Filter by tier through the account relationship, never by listing
      // account ids. There are ~1,800 P1 accounts: putting them all in an
      // .in() built a query string tens of kilobytes long, the request failed,
      // and because the error was swallowed every card on this row read 0.
      const tierOn = (tierFilter && tierFilter !== 'ALL') ? tierFilter : null;
      // Who the row is about. 'my' = the admin's own book; 'team' with a person
      // picked = that person; 'team' with nobody picked = the whole org, which
      // is the admin default. The date range deliberately does NOT apply here:
      // every figure on this row is a current-state count ("where does the book
      // stand"), not an event count, so a 7-day window would be meaningless.
      const ownerOn = viewMode === 'my' ? user.id : (selectedMemberId || null);
      const scoped = q => (ownerOn ? q.eq('owner_id', ownerOn) : q);
      // Org-wide counts use Postgres head-counts instead of pulling every
      // contact row into the browser -- at 10 lakh+ contacts, downloading
      // and filtering the whole table client-side would be slow and
      // memory-heavy on every dashboard load.
      async function countContacts(build) {
        let base = tierOn
          ? supabase.from('contacts').select('*, accounts!inner(tier)', { count: 'exact', head: true }).eq('accounts.tier', tierOn)
          : supabase.from('contacts').select('*', { count: 'exact', head: true });
        const { count, error } = await build(scoped(base));
        // null, not 0: a failed count must read as "unknown" on screen rather
        // than quietly looking like a real zero.
        if (error) { console.error('Dashboard contact count failed', error); return null; }
        return count || 0;
      }

      // Accounts in the book, counted in Postgres like every other figure on
      // this row. Honours the same tier filter so the row stays internally
      // consistent when P1/P2 is switched.
      const accountsQuery = (() => {
        let q = supabase.from('accounts').select('*', { count: 'exact', head: true });
        if (tierOn) q = q.eq('tier', tierOn);
        return scoped(q);
      })();

      const [accountsRes, total, allContacts, contacted, replies, prospects, yetToContact, { data: allHierarchy }, { data: acts }] = await Promise.all([
        accountsQuery,
        countContacts(q => q.eq('bounced', false)),
        // Total contacts: every contact sitting on an account in scope. Goes
        // through the same tier join as the rest of the row, so a contact with
        // no account_id is not counted here either -- the row stays internally
        // consistent, and un-accounted contacts stay a data problem to fix at
        // the source rather than something this card papers over.
        countContacts(q => q),
        countContacts(q => q.eq('bounced', false).neq('status', 'Fresh')),
        // Replies come from response_type, not status. The old version counted
        // status in ('replied','meeting','won') -- none of which the status
        // check constraint even allows except 'won', and nothing ever sets it,
        // so both cards were hard-wired to 0 and the reply rate with them.
        countContacts(q => q.not('response_type', 'is', null)),
        // There is no meeting anywhere in the data model. 'prospect' is the
        // real qualified-outcome signal reps record, so the card reports that.
        countContacts(q => q.eq('response_type', 'prospect')),
        // Yet to Contact == Fresh with no follow-up ever scheduled (never
        // enrolled) -- same definition EmailMetricsPanel uses for its
        // pipeline-by-stage card.
        countContacts(q => q.eq('bounced', false).eq('status', 'Fresh').is('next_followup', null)),
        supabase.from('org_hierarchy').select('*'),
        supabase.from('activity_log')
          .select('*, contacts(full_name,company), org_hierarchy!actor_id(full_name,role)')
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      if (accountsRes.error) console.error('Dashboard account count failed', accountsRes.error);
      setStats({
        accounts: accountsRes.error ? null : (accountsRes.count || 0),
        total: (total == null || yetToContact == null) ? null : total - yetToContact,
        allContacts, contacted, replies, prospects,
      });
      setActivity(acts || []);

      // Team view picker (Email activity panel): everyone, not just owners --
      // sub-admins also own and work contacts.
      const everyone = allHierarchy || [];
      setTeamMembers(everyone.map(s => ({ id: s.user_id, name: s.full_name })));
    }
    load();
  }, [tierFilter, viewMode, selectedMemberId]);

  const replyRate = stats.total ? Math.round((stats.replies / stats.total) * 100) : 0;
  const kpiRange = useMemo(() => computeRange(range, customFrom, customTo), [range, customFrom, customTo]);
  const panelProps = { ownIds: [user.id], teamMembers, defaultView: 'team', showToggle: true, controlled: filter };

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>Org overview</h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>{profile?.full_name} · Admin · All teams</p>
      </div>

      {/* One filter bar for the whole page: account tier + date range + My/Team view */}
      <EmailMetricsPanel {...panelProps} section="filter"
        leadingControls={
          <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} title="Account tier" style={{ padding: '6px 14px', borderRadius: 20, border: '1.5px solid #e8e8e4', fontSize: 12, fontWeight: 600, cursor: 'pointer', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff' }}><option value="P1">P1</option><option value="P2">P2</option><option value="ALL">P1+P2</option></select>
        } />

      {/* Headline counts */}
      <div style={{ fontSize: 11, color: '#9ca3af', margin: '0 0 7px' }}>
        Current state of the book &mdash; follows the tier and person filters, not the date range.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 10, marginBottom: 20 }}>
        {[
          { label: 'Accounts', value: stats.accounts, color: '#0891b2' },
          { label: 'In sequence', value: stats.total },
          { label: 'Total contacts', value: stats.allContacts, color: '#334155' },
          { label: 'Contacted', value: stats.contacted },
          { label: 'Replies', value: stats.replies, color: '#059669' },
          { label: 'Prospects', value: stats.prospects, color: '#7c3aed' },
        ].map(m => (
          <div key={m.label} style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontSize: 10, color: '#999', marginBottom: 3 }}>{m.label}</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: m.value == null ? '#ccc' : (m.color || '#111') }}>{m.value == null ? '\u2014' : m.value}</div>
          </div>
        ))}
      </div>

      {/* Org rate */}
      <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 10, padding: '10px 16px', marginBottom: 20, fontSize: 13, color: '#0369a1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Org-wide reply rate</span>
        <strong style={{ fontSize: 18 }}>{replyRate}%</strong>
      </div>

      <EmailMetricsPanel {...panelProps} section="stats" />

      {/* Whose book is it. Sits between the headline counts and KPI: the row
          above says how big the book is, this says who holds it and whether
          anyone is working it. Same tier and person filters, same current-state
          basis -- the date range does not apply to it either. */}
      <AccountsByOwner
        tier={tierFilter}
        ownerId={filter.viewMode === 'my' ? user.id : (filter.selectedMemberId || null)}
        teamMembers={teamMembers} />

      {/* KPI, driven by the same filter bar (My view / Team view + admin SDR picker) */}
      <div style={{ marginBottom: 16 }}>
        <KPI externalRange={kpiRange} externalView={filter.viewMode} onViewChange={filter.setViewMode} externalOwnerId={filter.viewMode === 'my' ? '' : filter.selectedMemberId} />
      </div>

      <EmailMetricsPanel {...panelProps} section="pipeline" />
      <EmailMetricsPanel {...panelProps} section="responses" />
      <EmailMetricsPanel {...panelProps} section="daily" />

      {/* Activity */}
      <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111', marginBottom: 12 }}>Live org activity</div>
        {activity.map(a => (
          <div key={a.id} style={{ display: 'flex', gap: 10, padding: '7px 0', borderBottom: '0.5px solid #f5f5f3' }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#2563eb', marginTop: 5, flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 12, color: '#555' }}>
                <strong>{a.org_hierarchy?.full_name}</strong>
                {a.org_hierarchy?.role ? <span style={{ fontSize: 10, color: '#999', marginLeft: 5 }}>({a.org_hierarchy.role})</span> : ''}
                {' '}— {a.activity_type.replace(/_/g, ' ')}
                {a.contacts?.full_name ? ` · ${a.contacts.full_name}` : ''}
              </div>
              <div style={{ fontSize: 11, color: '#bbb', marginTop: 2 }}>{new Date(a.created_at).toLocaleString()}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
