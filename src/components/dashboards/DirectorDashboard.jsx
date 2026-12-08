import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import EmailMetricsPanel from './EmailMetricsPanel';

export default function DirectorDashboard() {
  const { user, profile } = useAuth();
  const [stats, setStats] = useState({ total: 0, contacted: 0, replies: 0, meetings: 0, won: 0, bounced: 0 });
  const [activity, setActivity] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [tierFilter, setTierFilter] = useState('P1');

  useEffect(() => {
    async function load() {
      let tierAccountIds = null; if (tierFilter && tierFilter !== 'ALL') { const { data: tierAccRows } = await supabase.from('accounts').select('id').eq('tier', tierFilter); tierAccountIds = (tierAccRows||[]).map(a=>a.id); }
      // Org-wide counts use Postgres head-counts instead of pulling every
      // contact row into the browser -- at 10 lakh+ contacts, downloading
      // and filtering the whole table client-side would be slow and
      // memory-heavy on every dashboard load.
      async function countContacts(build) {
        let bq = build(supabase.from('contacts').select('*', { count: 'exact', head: true })); if (tierAccountIds) bq = bq.in('account_id', tierAccountIds.length ? tierAccountIds : ['00000000-0000-0000-0000-000000000000']); const { count } = await bq;
        return count || 0;
      }

      const [total, contacted, replies, meetings, won, bounced, yetToContact, { data: allHierarchy }, { data: acts }] = await Promise.all([
        countContacts(q => q.eq('bounced', false)),
        countContacts(q => q.eq('bounced', false).neq('status', 'Fresh')),
        countContacts(q => q.in('status', ['replied', 'meeting', 'won'])),
        countContacts(q => q.eq('status', 'meeting')),
        countContacts(q => q.eq('status', 'won')),
        countContacts(q => q.eq('bounced', true)),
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

      setStats({ total: total - yetToContact, contacted, replies, meetings, won, bounced });
      setActivity(acts || []);

      // Team view picker (Email activity panel): everyone, not just owners --
      // sub-admins also own and work contacts.
      const everyone = allHierarchy || [];
      setTeamMembers(everyone.map(s => ({ id: s.user_id, name: s.full_name })));
    }
    load();
  }, [tierFilter]);

  const replyRate = stats.total ? Math.round((stats.replies / stats.total) * 100) : 0;

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>Org overview</h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>{profile?.full_name} · Admin · All teams</p>
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: '#666' }}>Showing accounts:</span>
          <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} title="Account tier" style={{ padding: '6px 14px', borderRadius: 8, border: '0.5px solid #e8e8e4', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}><option value="P1">P1</option><option value="P2">P2</option><option value="ALL">P1+P2</option></select>
        </div>
      </div>

      {/* Stats grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 10, marginBottom: 20 }}>
        {[
          { label: 'Active contacts', value: stats.total },
          { label: 'Contacted', value: stats.contacted },
          { label: 'Replies', value: stats.replies, color: '#059669' },
          { label: 'Meetings', value: stats.meetings, color: '#7c3aed' },
          { label: 'Won', value: stats.won, color: '#16a34a' },
          { label: 'Bounced', value: stats.bounced, color: '#dc2626' },
        ].map(m => (
          <div key={m.label} style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontSize: 10, color: '#999', marginBottom: 3 }}>{m.label}</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: m.color || '#111' }}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* Org rate */}
      <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 10, padding: '10px 16px', marginBottom: 20, fontSize: 13, color: '#0369a1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Org-wide reply rate</span>
        <strong style={{ fontSize: 18 }}>{replyRate}%</strong>
      </div>

      <EmailMetricsPanel ownIds={[user.id]} teamMembers={teamMembers} showToggle defaultView="team" />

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
