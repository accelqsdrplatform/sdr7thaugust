import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import EmailMetricsPanel, { computeRange } from './EmailMetricsPanel';
import KPI from '../../pages/KPI';
import BookSummary from './BookSummary';

// SDR dashboard. Order, top to bottom, each in its own section:
//   1. Headline cards (shared BookSummary)
//   2. Date filter (one filter drives every section below)
//   3. Email activity stats
//   4. KPI
//   5. Pipeline by stage
//   6. Responses by type
//   7. Emails sent by day
// My view / Team view toggle is kept in the filter section.
export default function SDRDashboard() {
  const { user, profile } = useAuth();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true); const [tierFilter, setTierFilter] = useState('P1');

  // One shared date filter for every section on this page.
  const [range, setRange] = useState(7);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const filter = useMemo(() => ({ range, setRange, customFrom, setCustomFrom, customTo, setCustomTo, showCustom, setShowCustom }),
    [range, customFrom, customTo, showCustom]);
  const kpiRange = useMemo(() => computeRange(range, customFrom, customTo), [range, customFrom, customTo]);

  useEffect(() => {
    async function load() {
      // Tier is filtered through the account relationship, never by listing
      // account ids in the URL. Listing them built a query string that grew
      // with the book, and when it got too long the request failed silently,
      // leaving the cards reading zero as if there were no activity.
      const tierOn = (tierFilter && tierFilter !== 'ALL') ? tierFilter : null;
      const { data: c } = await (async()=>{const a=[];let o=0;for(;;){let q=tierOn?supabase.from('contacts').select('*, accounts!inner(tier)').eq('accounts.tier',tierOn).eq('owner_id',user.id):supabase.from('contacts').select('*').eq('owner_id',user.id);const{data:d,error}=await q.range(o,o+999);if(error){console.error('SDR dashboard contact fetch failed',error);break;}if(!d?.length)break;a.push(...d);if(d.length<1000)break;o+=1000;}return{data:a};})();
      setContacts(c || []);
      setLoading(false);
    }
    load();
  }, [user.id, tierFilter]);

  const panelProps = { ownIds: [user.id], teamMembers: [], defaultView: 'my', controlled: filter };

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>
          Good day, {profile?.full_name?.split(' ')[0] || 'there'} 👋
        </h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>Your outreach summary</p>
      </div>

      {/* One filter bar for the whole page: account tier + date range (My view / Team view toggle lives here too) */}
      <EmailMetricsPanel {...panelProps} section="filter" showToggle
        leadingControls={
          <select value={tierFilter} onChange={e => setTierFilter(e.target.value)} title="Account tier" style={{ padding: '6px 14px', borderRadius: 20, border: '1.5px solid #e0e0e0', fontSize: 12, fontWeight: 600, cursor: 'pointer', background: tierFilter === 'P1' ? '#111' : tierFilter === 'P2' ? '#d97706' : '#2563eb', color: '#fff' }}><option value="P1">P1</option><option value="P2">P2</option><option value="ALL">P1+P2</option></select>
        } />

      {/* Headline cards. Same six figures, same definitions, same component as
          every other dashboard -- see BookSummary. */}
      <BookSummary ownerIds={[user.id]} tier={tierFilter} showReplyRate
        caption="Current state of your book &mdash; follows the tier filter, not the date range." />

      {/* Email activity stats */}
      <EmailMetricsPanel {...panelProps} section="stats" />

      {/* KPI, driven by the same date filter */}
      <div style={{ marginBottom: 16 }}>
        <KPI externalRange={kpiRange} externalView="my" externalOwnerId="" />
      </div>

      <EmailMetricsPanel {...panelProps} section="pipeline" />
      <EmailMetricsPanel {...panelProps} section="responses" />
      <EmailMetricsPanel {...panelProps} section="daily" />
    </div>
  );
}
