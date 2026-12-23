import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

// The headline "state of the book" row, shared by every dashboard: admin,
// manager, POC and SDR. One implementation on purpose - the same six figures
// were previously computed separately per dashboard, which is how definitions
// drift apart and how five files ended up counting replies off statuses that
// do not exist.
//
// Everything here is a CURRENT-STATE count: how the book stands right now, not
// what happened in a date range. The date filter deliberately does not apply.
//
// Counted in Postgres with head-counts rather than pulling contacts into the
// browser - at scale, downloading the book to count it is both slow and wrong
// (PostgREST silently caps an unranged select at 1000 rows).

export default function BookSummary({ ownerIds = null, tier = null, showReplyRate = false, caption }) {
  const [stats, setStats] = useState(null);

  const key = JSON.stringify(ownerIds);

  // null means "every owner" (the admin's org-wide view). An EMPTY ARRAY is a
  // different thing: a roster the page has not finished loading. Counting
  // org-wide in that moment showed a sub-admin the whole company's book for a
  // beat, and because the org-wide query is the slowest it could land after
  // the scoped one and leave the wrong number on screen for good.
  const pending = Array.isArray(ownerIds) && ownerIds.length === 0;

  const load = useCallback(async (isCurrent) => {
    const tierOn = (tier && tier !== 'ALL') ? tier : null;
    const ids = ownerIds && ownerIds.length ? ownerIds : null;

    // Tier is filtered through the account relationship, never by listing
    // account ids in the URL: that built a query string that grew with the
    // book, and once it got too long the request failed and every card read
    // zero as though there were no activity.
    const scoped = q => (ids ? q.in('owner_id', ids) : q);
    async function countContacts(build) {
      const base = tierOn
        ? supabase.from('contacts').select('*, accounts!inner(tier)', { count: 'exact', head: true }).eq('accounts.tier', tierOn)
        : supabase.from('contacts').select('*', { count: 'exact', head: true });
      const { count, error } = await build(scoped(base));
      // null, not 0: a failed count must read as "unknown" on screen rather
      // than quietly looking like a real zero.
      if (error) { console.error('BookSummary contact count failed', error); return null; }
      return count || 0;
    }

    const accountsQuery = (() => {
      let q = supabase.from('accounts').select('*', { count: 'exact', head: true });
      if (tierOn) q = q.eq('tier', tierOn);
      return scoped(q);
    })();

    const [accountsRes, nonBounced, allContacts, contacted, replies, prospects, yetToContact] = await Promise.all([
      accountsQuery,
      countContacts(q => q.eq('bounced', false)),
      // Total contacts goes through the same tier join as the rest of the row,
      // so the figures stay internally consistent when P1/P2 is switched.
      countContacts(q => q),
      countContacts(q => q.eq('bounced', false).neq('status', 'Fresh')),
      // Replies come from response_type. Status values like 'replied' and
      // 'meeting' are not permitted by the contacts check constraint, so
      // counting them returned zero forever.
      countContacts(q => q.not('response_type', 'is', null)),
      countContacts(q => q.eq('response_type', 'prospect')),
      // Yet to contact == Fresh with no follow-up ever scheduled, i.e. never
      // enrolled. In sequence is everything else that is still live.
      countContacts(q => q.eq('bounced', false).eq('status', 'Fresh').is('next_followup', null)),
    ]);

    // A scope change since this request went out wins: drop the stale answer.
    if (!isCurrent()) return;
    if (accountsRes.error) console.error('BookSummary account count failed', accountsRes.error);
    setStats({
      accounts: accountsRes.error ? null : (accountsRes.count || 0),
      inSequence: (nonBounced == null || yetToContact == null) ? null : nonBounced - yetToContact,
      allContacts, contacted, replies, prospects,
    });
  }, [key, tier]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (pending) { setStats(null); return; }
    let live = true;
    load(() => live);
    return () => { live = false; };
  }, [load, pending]);

  const s = stats || {};
  const cards = [
    { label: 'Accounts', value: s.accounts, color: '#0891b2' },
    { label: 'In sequence', value: s.inSequence },
    { label: 'Total contacts', value: s.allContacts, color: '#334155' },
    { label: 'Contacted', value: s.contacted },
    { label: 'Replies', value: s.replies, color: '#059669' },
    { label: 'Prospects', value: s.prospects, color: '#7c3aed' },
  ];

  const replyRate = s.inSequence ? Math.round((s.replies / s.inSequence) * 100) : 0;

  return (
    <>
      <div style={{ fontSize: 11, color: '#9ca3af', margin: '0 0 7px' }}>
        {caption || 'Current state of the book \u2014 follows the tier and person filters, not the date range.'}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 10, marginBottom: showReplyRate ? 20 : 20 }}>
        {cards.map(m => (
          <div key={m.label} style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontSize: 10, color: '#999', marginBottom: 3 }}>{m.label}</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: m.value == null ? '#ccc' : (m.color || '#111') }}>
              {stats === null ? '\u00b7\u00b7\u00b7' : m.value == null ? '\u2014' : m.value}
            </div>
          </div>
        ))}
      </div>

      {showReplyRate && (
        <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 10, padding: '10px 16px',
                      marginBottom: 20, fontSize: 13, color: '#0369a1', display: 'flex',
                      justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Reply rate</span>
          <strong style={{ fontSize: 18 }}>{replyRate}%</strong>
        </div>
      )}
    </>
  );
}
