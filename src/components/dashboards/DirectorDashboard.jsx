import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import EmailMetricsPanel, { computeRange } from './EmailMetricsPanel';
import KPI from '../../pages/KPI';
import AccountsByOwner from './AccountsByOwner';
import BookSummary from './BookSummary';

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
// The owner table's Touched / Untouched follow this page's date range, so the
// panel can no longer be read as "the last 7 days" while showing all time.
function rangeLabelFor(range, customFrom, customTo) {
  if (range === 'custom' && customFrom && customTo) return customFrom + ' to ' + customTo;
  if (range === 'today') return 'today';
  if (range === 'yesterday') return 'yesterday';
  return 'last ' + (Number(range) || 7) + ' days';
}

export default function DirectorDashboard() {
  const { user, profile } = useAuth();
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
      // The headline figures now come from BookSummary, which every dashboard
      // shares. This effect only loads what is unique to this page: the roster
      // behind the Team view picker, and the live activity feed.
      const [{ data: allHierarchy }, { data: acts }] = await Promise.all([
        supabase.from('org_hierarchy').select('*'),
        supabase.from('activity_log')
          .select('*, contacts(full_name,company), org_hierarchy!actor_id(full_name,role)')
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      setActivity(acts || []);
      // Everyone, not just owners -- sub-admins also own and work contacts.
      setTeamMembers((allHierarchy || []).map(h => ({ id: h.user_id, name: h.full_name })));
    }
    load();
  }, []);

  const kpiRange = useMemo(() => computeRange(range, customFrom, customTo), [range, customFrom, customTo]);
  const ownerRange = useMemo(() => computeRange(filter.range, filter.customFrom, filter.customTo),
    [filter.range, filter.customFrom, filter.customTo]);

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

      {/* Headline counts, shared with every other dashboard so the six
          definitions can never drift apart again. */}
      <BookSummary
        ownerIds={filter.viewMode === 'my' ? [user.id] : (filter.selectedMemberId ? [filter.selectedMemberId] : null)}
        tier={tierFilter} showReplyRate />

      <EmailMetricsPanel {...panelProps} section="stats" />

      {/* Whose book is it. Sits between the headline counts and KPI: the row
          above says how big the book is, this says who holds it and whether
          anyone is working it. Follows the tier, person AND date filters:
          "touched" means worked inside the selected period. */}
      <AccountsByOwner
        tier={tierFilter}
        ownerId={filter.viewMode === 'my' ? user.id : (filter.selectedMemberId || null)}
        teamMembers={teamMembers}
        start={ownerRange.start.toISOString()}
        end={ownerRange.end.toISOString()}
        rangeLabel={rangeLabelFor(filter.range, filter.customFrom, filter.customTo)} />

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
