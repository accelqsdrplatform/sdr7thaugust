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

// SDR dashboard: same layout as the owner (Org overview) dashboard -- one
// Email activity panel with the My view / Team view toggle, then the KPI
// page. Owner leaderboard now lives on its own page in the menu.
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

  const total = contacts.length;
  const bounced = contacts.filter(c => c.bounced).length;
  const contacted = contacts.filter(c => c.last_contacted).length;
  const untouched = total - contacted;
  const responded = contacts.filter(c => c.response_type && !c.bounced).length;
  const pct = (n, d) => (d ? `${(n / d * 100).toFixed(0)}%` : '—');

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>
          Good day, {profile?.full_name?.split(' ')[0] || 'there'} 👋
        </h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>Your outreach summary</p>
        <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} title="Account tier" style={{ padding: '3px 10px', borderRadius: 20, border: '1.5px solid #e0e0e0', fontSize: 11, fontWeight: 600, cursor: 'pointer', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff', marginTop: 8 }}><option value="P1">P1</option><option value="P2">P2</option><option value="ALL">P1+P2</option></select>
      </div>

      {/* Headline cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 20 }}>
        <MetricCard label="Total contacts" value={total}
          sub={`${bounced} bounced`} subColor="#dc2626" />
        <MetricCard label="Contacted" value={contacted}
          sub={`${pct(contacted, total)} of total`} subColor="#2563eb" accent="#2563eb" />
        <MetricCard label="Untouched" value={untouched}
          sub="Never emailed" subColor="#888" />
        <MetricCard label="Total responded" value={responded}
          sub={`${pct(responded, contacted)} of contacted`} subColor="#059669" />
      </div>

      {/* Order: Email activity stats -> KPI -> Pipeline by stage -> Responses
          by type -> Emails sent by day. My view / Team view toggle is kept. */}
      <EmailMetricsPanel ownIds={[user.id]} showToggle defaultView="my" teamMembers={[]}
        between={<div style={{ marginTop: 16 }}><KPI /></div>} />
    </div>
  );
}
