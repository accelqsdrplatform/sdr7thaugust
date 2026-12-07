import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import EmailMetricsPanel from './EmailMetricsPanel';
import KPI from '../../pages/KPI';

function MetricCard({ label, value, sub, subColor, accent }) {
  return (
    <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: '14px 16px' }}>
      <div style={{ fontSize: 11, color: '#999', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: accent || '#111' }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: subColor || '#888', marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

export default function SDRDashboard() {
  const { user, profile } = useAuth();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true); const [tierFilter, setTierFilter] = useState('P1');

  useEffect(() => {
    async function load() { let tierAccountIds = null; if (tierFilter && tierFilter !== 'ALL') { const { data: tAcc } = await supabase.from('accounts').select('id').eq('tier', tierFilter).eq('owner_id', user.id); tierAccountIds = (tAcc||[]).map(a=>a.id); }
      const { data: c } = await (async()=>{const a=[];let o=0;for(;;){let q=supabase.from('contacts').select('*').eq('owner_id',user.id);if(tierAccountIds)q=q.in('account_id',tierAccountIds.length?tierAccountIds:['00000000-0000-0000-0000-000000000000']);const{data:d}=await q.range(o,o+999);if(!d?.length)break;a.push(...d);if(d.length<1000)break;o+=1000;}return{data:a};})();
      setContacts(c || []);
      setLoading(false);
    }
    load();
  }, [user.id, tierFilter]);

  const active = contacts.filter(c => !c.bounced && c.status !== 'bounced' && c.status !== 'unsubscribed');
  const responded = active.filter(c => c.response_type).length;
  const bounced = contacts.filter(c => c.bounced).length;
  const overdue = active.filter(c => c.next_followup && new Date(c.next_followup) < new Date() && c.status !== 'won' && c.status !== 'lost');
  const fresh = active.filter(c => c.status === 'Fresh' || c.status === 'fresh').length;

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>
          Good day, {profile?.full_name?.split(' ')[0] || 'there'} 👋
        </h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>Your outreach summary</p>
        <button onClick={() => setTierFilter(t => t === 'P1' ? 'P2' : t === 'P2' ? 'ALL' : 'P1')} title="Cycle: P1 → P2 → P1+P2" style={{ padding: '3px 10px', borderRadius: 20, border: '1.5px solid #e0e0e0', fontSize: 11, fontWeight: 600, cursor: 'pointer', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff', marginTop: 8 }}>{tierFilter === 'ALL' ? 'P1+P2' : tierFilter}</button>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 20 }}>
        <MetricCard label="Active contacts" value={active.length}
          sub={`${bounced} bounced (excluded)`} subColor="#dc2626" />
        <MetricCard label="Contacts yet to contact" value={fresh}
          sub="Ready to email" accent="#2563eb" />
        <MetricCard label="Responded" value={responded}
          sub={active.length ? `${(responded/active.length*100).toFixed(0)}% response rate` : '—'} subColor="#059669" />
        <MetricCard label="Overdue follow-ups" value={overdue.length}
          sub={overdue.length > 0 ? 'Need attention now' : 'All caught up!'} subColor={overdue.length > 0 ? '#dc2626' : '#059669'} />
      </div>

      {/* Email activity */}
      <EmailMetricsPanel ownIds={[user.id]} showSummary={false} />

      {/* KPI page embedded in the dashboard */}
      <KPI />

      {/* Pipeline by stage and responses by type */}
      <EmailMetricsPanel ownIds={[user.id]} showActivity={false} />
    </div>
  );
}
