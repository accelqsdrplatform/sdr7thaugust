import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import EmailMetricsPanel, { computeRange } from './EmailMetricsPanel';
import AccountsByOwner from './AccountsByOwner';
import BookSummary from './BookSummary';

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

export default function POCDashboard() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [team, setTeam] = useState([]);
  const [teamStats, setTeamStats] = useState({ contacts: 0, emails: 0, replies: 0, prospects: 0, bounced: 0 });
  const [activity, setActivity] = useState([]);
  const [teamIds, setTeamIds] = useState([]); const [tierFilter, setTierFilter] = useState('P1');

  // One shared filter for the whole page. The My view / Team view toggle used
  // to live inside the email panel only, so flipping it left the headline row
  // and the owner table showing the whole team regardless.
  const [range, setRange] = useState(7);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [viewMode, setViewMode] = useState('team');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const filter = useMemo(() => ({ range, setRange, customFrom, setCustomFrom, customTo, setCustomTo, showCustom, setShowCustom, viewMode, setViewMode, selectedMemberId, setSelectedMemberId }),
    [range, customFrom, customTo, showCustom, viewMode, selectedMemberId]);

  // Who the page is about right now: just me, one picked person, or the team.
  const scopeIds = viewMode === 'my'
    ? [user.id]
    : (selectedMemberId ? [selectedMemberId] : teamIds);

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

      const { data: hierarchy } = await supabase.from('org_hierarchy').select('*').in('user_id', subIds);
      const allContacts=[]; {let _o=0; for(;;){let cq=tierOn?supabase.from('contacts').select('*, accounts!inner(tier)').eq('accounts.tier',tierOn).in('owner_id',subIds):supabase.from('contacts').select('*').in('owner_id',subIds);const{data:_d,error}=await cq.range(_o,_o+999); if(error){console.error('POC dashboard contact fetch failed',error);break;} if(!_d?.length)break; allContacts.push(..._d); if(_d.length<1000)break; _o+=1000;}}
      const { data: acts } = await supabase.from('activity_log').select('*, contacts(full_name,company), org_hierarchy!actor_id(full_name)').in('actor_id', subIds).order('created_at', { ascending: false }).limit(10);

      const c = allContacts;
      setTeamStats({
        contacts: c.filter(x => !x.bounced).length,
        emails: c.filter(x => x.status !== 'Fresh').length,
        replies: c.filter(hasReply).length,
        prospects: c.filter(isProspect).length,
        bounced: c.filter(x => x.bounced).length,
      });

      const members = (hierarchy || []).map(h => {
        const mc = c.filter(x => x.owner_id === h.user_id);
        return {
          ...h,
          contacts: mc.filter(x => !x.bounced).length,
          replies: mc.filter(hasReply).length,
          bounced: mc.filter(x => x.bounced).length,
          rate: mc.length ? Math.round((mc.filter(hasReply).length / Math.max(mc.filter(x => !x.bounced).length, 1)) * 100) : 0,
        };
      });
      setTeam(members);
      setActivity(acts || []);
    }
    load();
  }, [user.id, tierFilter]);

  const ownerRange = useMemo(() => computeRange(range, customFrom, customTo), [range, customFrom, customTo]);

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>Team dashboard</h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>{profile?.full_name} · {profile?.region}</p>
        <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} title="Account tier" style={{ padding: '3px 10px', borderRadius: 20, border: '1.5px solid #e0e0e0', fontSize: 11, fontWeight: 600, cursor: 'pointer', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff', marginTop: 8 }}><option value="P1">P1</option><option value="P2">P2</option><option value="ALL">P1+P2</option></select>
      </div>

      {/* State of the team's book, same six figures as every other dashboard. */}
      <BookSummary ownerIds={scopeIds} tier={tierFilter} showReplyRate />

      <EmailMetricsPanel ownIds={[user.id]} teamMembers={team.map(m => ({ id: m.user_id, name: m.full_name }))} showToggle defaultView="team" controlled={filter} />

      {/* Whose book is it, scoped to this sub-admin's own direct reports.
          teamIds already carries that list, self included. */}
      <AccountsByOwner tier={tierFilter} ownerId={null} teamMembers={scopeIds.map(id => ({ id }))}
        start={ownerRange.start.toISOString()} end={ownerRange.end.toISOString()}
        rangeLabel={rangeLabelFor(range, customFrom, customTo)} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 20 }}>
        {[
          { label: 'In sequence', value: teamStats.contacts },
          { label: 'Replies', value: teamStats.replies, color: '#059669' },
          { label: 'Prospects', value: teamStats.prospects, color: '#7c3aed' },
          { label: 'Bounced (excluded)', value: teamStats.bounced, color: '#dc2626' },
        ].map(m => (
          <div key={m.label} style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: '14px 16px' }}>
            <div style={{ fontSize: 11, color: '#999', marginBottom: 4 }}>{m.label}</div>
            <div style={{ fontSize: 22, fontWeight: 600, color: m.color || '#111' }}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* Owner table */}
      <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e8e8e4', fontSize: 13, fontWeight: 600, color: '#111' }}>My team</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '0.5px solid #f0f0ee' }}>
              {['Owner', 'Region', 'In sequence', 'Replies', 'Reply rate', 'Bounced', 'Status'].map(h => (
                <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: '#999', fontWeight: 500 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {team.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: '#aaa' }}>No team members found. Add owners to org_hierarchy.</td></tr>
            ) : team.map(m => (
              <tr key={m.id} style={{ borderBottom: '0.5px solid #f5f5f3' }}>
                <td style={{ padding: '10px 14px', fontWeight: 500 }}>
                  {/* Straight through to this owner's campaign numbers, already filtered. */}
                  <button onClick={() => navigate(`/dashboard-analytics?owner=${m.user_id}`)}
                          title={`See ${m.full_name || 'this owner'}'s campaigns`}
                          style={{ background: 'none', border: 'none', padding: 0, font: 'inherit',
                                   color: '#1d4ed8', cursor: 'pointer', textAlign: 'left' }}>
                    {m.full_name}
                  </button>
                </td>
                <td style={{ padding: '10px 14px', color: '#888' }}>{m.region || '—'}</td>
                <td style={{ padding: '10px 14px' }}>{m.contacts}</td>
                <td style={{ padding: '10px 14px' }}>{m.replies}</td>
                <td style={{ padding: '10px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 60, height: 5, background: '#f0f0ee', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${m.rate}%`, background: m.rate >= 15 ? '#10b981' : m.rate >= 8 ? '#f59e0b' : '#ef4444', borderRadius: 3 }} />
                    </div>
                    <span style={{ fontSize: 12, color: '#555' }}>{m.rate}%</span>
                  </div>
                </td>
                <td style={{ padding: '10px 14px', color: '#dc2626', fontSize: 12 }}>{m.bounced}</td>
                <td style={{ padding: '10px 14px' }}>
                  <span style={{ padding: '3px 9px', borderRadius: 10, fontSize: 11, background: m.rate >= 15 ? '#dcfce7' : m.rate >= 8 ? '#fef9c3' : '#fee2e2', color: m.rate >= 15 ? '#15803d' : m.rate >= 8 ? '#854d0e' : '#991b1b' }}>
                    {m.rate >= 15 ? 'On track' : m.rate >= 8 ? 'Average' : 'Needs focus'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Activity */}
      <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111', marginBottom: 12 }}>Team activity</div>
        {activity.map(a => (
          <div key={a.id} style={{ display: 'flex', gap: 10, padding: '7px 0', borderBottom: '0.5px solid #f5f5f3' }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#2563eb', marginTop: 5, flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 12, color: '#555' }}>
                <strong>{a.org_hierarchy?.full_name || 'Team member'}</strong> — {a.activity_type.replace(/_/g, ' ')}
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