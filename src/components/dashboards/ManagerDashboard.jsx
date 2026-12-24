import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import EmailMetricsPanel, { computeRange } from './EmailMetricsPanel';
import AccountsByOwner from './AccountsByOwner';
import BookSummary from './BookSummary';

// Sub-admin dashboard. Same section order as the SDR and admin dashboards:
//   1. Header
//   2. One filter bar: account tier + date range + My view / Team view
//   3. Headline counts and top performer
//   4. Email activity stats, pipeline by stage, responses by type, emails by day
//   5. Teams under me
//   6. All team activity
// Replies and prospects come from response_type. They used to be read off
// status in ('replied','meeting','won') -- statuses the contacts check
// constraint does not even permit except 'won', which nothing ever sets, so
// every reply figure on this page was hard-wired to 0. There is no meeting
// anywhere in the data model either; 'prospect' is the real qualified signal.
const hasReply   = x => !!x.response_type;
const isProspect = x => x.response_type === 'prospect';

// The owner table's Touched / Untouched follow this page's date range, so the
// panel can no longer be read as "the last 7 days" while showing all time.
function rangeLabelFor(range, customFrom, customTo) {
  if (range === 'custom' && customFrom && customTo) return customFrom + ' to ' + customTo;
  if (range === 'today') return 'today';
  if (range === 'yesterday') return 'yesterday';
  return 'last ' + (Number(range) || 7) + ' days';
}

export default function ManagerDashboard() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [stats, setStats] = useState({ contacts: 0, replies: 0, prospects: 0, bounced: 0 });
  const [teams, setTeams] = useState([]);
  const [activity, setActivity] = useState([]);
  const [topPerformer, setTopPerformer] = useState(null);
  const [teamIds, setTeamIds] = useState([]);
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
      const { data: subs } = await supabase.rpc('get_subordinate_ids', { manager_user_id: user.id });
      const subIds = [user.id, ...(subs || []).map(s => s.user_id)];
      setTeamIds(subIds);
      // Tier is filtered through the account relationship, never by listing
      // account ids in the URL. Listing them built a query string that grew
      // with the book, and when it got too long the request failed silently,
      // leaving the cards reading zero as if there were no activity.
      const tierOn = (tierFilter && tierFilter !== 'ALL') ? tierFilter : null;

      const [{ data: hierarchy }, { data: allContacts }, { data: acts }] = await Promise.all([
        supabase.from('org_hierarchy').select('*').in('user_id', subIds),
        (async()=>{const a=[];let o=0;for(;;){let cq=tierOn?supabase.from('contacts').select('*, accounts!inner(tier)').eq('accounts.tier',tierOn).in('owner_id',subIds):supabase.from('contacts').select('*').in('owner_id',subIds);const{data:d,error}=await cq.range(o,o+999);if(error){console.error('Manager dashboard contact fetch failed',error);break;}if(!d?.length)break;a.push(...d);if(d.length<1000)break;o+=1000;}return{data:a};})(),
        supabase.from('activity_log')
          .select('*, contacts(full_name,company), org_hierarchy!actor_id(full_name,role)')
          .in('actor_id', subIds)
          .order('created_at', { ascending: false })
          .limit(15),
      ]);

      const c = allContacts || [];
      setTeamMembers((hierarchy || []).map(h => ({ id: h.user_id, name: h.full_name })));
      setStats({
        contacts: c.filter(x => !x.bounced).length,
        replies: c.filter(hasReply).length,
        prospects: c.filter(isProspect).length,
        bounced: c.filter(x => x.bounced).length,
      });
      setActivity(acts || []);

      // Group by sub-admin level (reports_to this manager)
      const pocs = (hierarchy || []).filter(h => h.role === 'sub-admin');
      const sdrs = (hierarchy || []).filter(h => h.role === 'owner');

      const teamMap = pocs.map(poc => {
        const pocSdrs = sdrs.filter(s => s.reports_to === poc.user_id);
        const allIds = [poc.user_id, ...pocSdrs.map(s => s.user_id)];
        const tc = c.filter(x => allIds.includes(x.owner_id));
        const replyCount = tc.filter(hasReply).length;
        const activeCount = tc.filter(x => !x.bounced).length;
        return {
          ...poc,
          sdrs: pocSdrs.length,
          contacts: activeCount,
          replies: replyCount,
          prospects: tc.filter(isProspect).length,
          bounced: tc.filter(x => x.bounced).length,
          rate: activeCount ? Math.round((replyCount / activeCount) * 100) : 0,
        };
      });
      setTeams(teamMap);

      // Best performer among SDRs
      const sdrStats = sdrs.map(s => {
        const sc = c.filter(x => x.owner_id === s.user_id);
        return { name: s.full_name, replies: sc.filter(hasReply).length };
      }).sort((a, b) => b.replies - a.replies);
      setTopPerformer(sdrStats[0] || null);
    }
    load();
  }, [user.id, tierFilter]);

  const ownerRange = useMemo(() => computeRange(filter.range, filter.customFrom, filter.customTo),
    [filter.range, filter.customFrom, filter.customTo]);

  const panelProps = { ownIds: [user.id], teamMembers, defaultView: 'team', showToggle: true, controlled: filter };

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>Sub-Admin dashboard</h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>{profile?.full_name} · {profile?.region}</p>
      </div>

      {/* One filter bar for the whole page: account tier + date range + My/Team view */}
      <EmailMetricsPanel {...panelProps} section="filter"
        leadingControls={
          <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} title="Account tier" style={{ padding: '6px 14px', borderRadius: 20, border: '1.5px solid #e8e8e4', fontSize: 12, fontWeight: 600, cursor: 'pointer', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff' }}><option value="P1">P1</option><option value="P2">P2</option><option value="ALL">P1+P2</option></select>
        } />

      {/* Headline counts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 20 }}>
        {[
          { label: 'In sequence', value: stats.contacts },
          { label: 'Total replies', value: stats.replies, color: '#059669' },
          { label: 'Prospects', value: stats.prospects, color: '#7c3aed' },
          { label: 'Bounced (excluded)', value: stats.bounced, color: '#dc2626' },
        ].map(m => (
          <div key={m.label} style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: '14px 16px' }}>
            <div style={{ fontSize: 11, color: '#999', marginBottom: 4 }}>{m.label}</div>
            <div style={{ fontSize: 22, fontWeight: 600, color: m.color || '#111' }}>{m.value}</div>
          </div>
        ))}
      </div>

      {topPerformer && (
        <div style={{ background: '#fffbeb', border: '1px solid #fef08a', borderRadius: 10, padding: '10px 16px', marginBottom: 16, fontSize: 13, color: '#713f12' }}>
          🏆 Top performer this period: <strong>{topPerformer.name}</strong> — {topPerformer.replies} replies
        </div>
      )}

      {/* State of the team's book, same six figures as every other dashboard. */}
      <BookSummary
        ownerIds={filter.viewMode === 'my' ? [user.id] : (filter.selectedMemberId ? [filter.selectedMemberId] : teamIds)}
        tier={tierFilter} showReplyRate />

      <EmailMetricsPanel {...panelProps} section="stats" />

      {/* Whose book is it, for this manager's own team only. Same tier and
          person filters as the row above, and the date range too: "touched"
          means worked inside the selected period. */}
      <AccountsByOwner
        tier={tierFilter}
        ownerId={filter.viewMode === 'my' ? user.id : (filter.selectedMemberId || null)}
        teamMembers={teamMembers}
        start={ownerRange.start.toISOString()}
        end={ownerRange.end.toISOString()}
        rangeLabel={rangeLabelFor(filter.range, filter.customFrom, filter.customTo)} />
      <EmailMetricsPanel {...panelProps} section="pipeline" />
      <EmailMetricsPanel {...panelProps} section="responses" />
      <EmailMetricsPanel {...panelProps} section="daily" />

      {/* Teams table */}
      <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e8e8e4', fontSize: 13, fontWeight: 600, color: '#111' }}>Teams under me</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '0.5px solid #f0f0ee' }}>
              {['Sub-Admin', 'Owners', 'In sequence', 'Replies', 'Prospects', 'Bounced', 'Reply rate'].map(h => (
                <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: '#999', fontWeight: 500 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: '#aaa' }}>No teams found.</td></tr>
            ) : teams.map(t => (
              <tr key={t.id} style={{ borderBottom: '0.5px solid #f5f5f3' }}>
                <td style={{ padding: '10px 14px', fontWeight: 500 }}>
                  <button onClick={() => navigate(`/dashboard-analytics?owner=${t.user_id}`)}
                          title={`See ${t.full_name || 'this person'}'s campaigns`}
                          style={{ background: 'none', border: 'none', padding: 0, font: 'inherit',
                                   color: '#1d4ed8', cursor: 'pointer', textAlign: 'left' }}>
                    {t.full_name}
                  </button>
                </td>
                <td style={{ padding: '10px 14px', color: '#888' }}>{t.sdrs}</td>
                <td style={{ padding: '10px 14px' }}>{t.contacts}</td>
                <td style={{ padding: '10px 14px', color: '#059669', fontWeight: 500 }}>{t.replies}</td>
                <td style={{ padding: '10px 14px', color: '#7c3aed' }}>{t.prospects}</td>
                <td style={{ padding: '10px 14px', color: '#dc2626' }}>{t.bounced}</td>
                <td style={{ padding: '10px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 60, height: 5, background: '#f0f0ee', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${t.rate}%`, background: t.rate >= 15 ? '#10b981' : t.rate >= 8 ? '#f59e0b' : '#ef4444', borderRadius: 3 }} />
                    </div>
                    <span style={{ fontSize: 12 }}>{t.rate}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Activity feed */}
      <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111', marginBottom: 12 }}>All team activity</div>
        {activity.map(a => (
          <div key={a.id} style={{ display: 'flex', gap: 10, padding: '7px 0', borderBottom: '0.5px solid #f5f5f3' }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#7c3aed', marginTop: 5, flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 12, color: '#555' }}>
                <strong>{a.org_hierarchy?.full_name}</strong> ({a.org_hierarchy?.role}) — {a.activity_type.replace(/_/g, ' ')}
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
