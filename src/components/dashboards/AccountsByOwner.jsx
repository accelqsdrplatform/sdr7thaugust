import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

// Accounts by owner, sitting between the headline row and the KPI block on the
// admin dashboard. The headline row answers "how big is the book"; this answers
// "whose book is it, and is anyone working it".
//
// Counted in Postgres by the accounts_by_owner function rather than pulling the
// accounts table into the browser. Honours the same tier and person filters as
// the row above it, and like that row it is a current-state view -- the date
// range does not apply.

const CARD = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16, marginBottom: 20 };

export default function AccountsByOwner({ tier, ownerId, teamMembers, start = null, end = null, rangeLabel = '' }) {
  const [rows, setRows] = useState(null);
  const [showAll, setShowAll] = useState(false);

  // Key on the contents, not the array identity: callers build this list
  // inline, so a fresh array arrives on every render and depending on it
  // directly would refetch forever.
  const rosterKey = JSON.stringify((teamMembers || []).map(m => m.id));
  // An empty roster means "not loaded yet", not "the whole org" -- counting
  // org-wide in that moment shows a sub-admin everyone else's book.
  const pending = !ownerId && Array.isArray(teamMembers) && teamMembers.length === 0;

  const load = useCallback(async () => {
    setRows(null);
    // ownerId set = one person; otherwise every owner the dashboard knows about,
    // or null for the whole org when no roster was passed.
    const ids = ownerId
      ? [ownerId]
      : (teamMembers && teamMembers.length ? teamMembers.map(m => m.id) : null);
    const { data, error } = await supabase.rpc('accounts_by_owner', {
      p_ids: ids,
      p_tier: tier && tier !== 'ALL' ? tier : null,
      // Touched / Untouched follow the page's date range; accounts and
      // contacts stay book size, since an account does not exist "in the
      // last 7 days" and they are the denominator that makes the split read.
      p_start: start || null,
      p_end: end || null,
    });
    if (error) { console.error('accounts_by_owner failed', error); setRows([]); return; }
    setRows(data || []);
  }, [tier, ownerId, rosterKey, start, end]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!pending) load(); }, [load, pending]);

  if (rows !== null && rows.length === 0) return null;

  const visible = showAll || !rows ? rows : rows.slice(0, 8);
  const total = (rows || []).reduce((n, r) => n + Number(r.accounts || 0), 0);
  const totalUntouched = (rows || []).reduce((n, r) => n + Number(r.untouched || 0), 0);

  const th = { padding: '7px 10px', textAlign: 'left', fontSize: 11, color: '#999', fontWeight: 500 };
  const thNum = { ...th, textAlign: 'right' };
  const td = { padding: '8px 10px', fontSize: 12.5, color: '#333' };
  const tdNum = { ...td, textAlign: 'right' };

  return (
    <div style={CARD}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111' }}>Accounts by owner</div>
        <div style={{ fontSize: 11, color: '#9ca3af' }}>
          {rangeLabel ? 'Touched means an email went out to someone at the account in the selected period (' + rangeLabel + '). Accounts and Contacts are book size.' : 'Touched means an email went out to someone at the account. Accounts and Contacts are book size.'}
        </div>
      </div>

      {rows === null ? (
        <div style={{ fontSize: 12, color: '#bbb', padding: '8px 0' }}>Loading...</div>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', whiteSpace: 'nowrap' }}>
              <thead>
                <tr style={{ borderBottom: '0.5px solid #f0f0ee' }}>
                  <th style={th}>Owner</th>
                  <th style={thNum}>Accounts</th>
                  <th style={thNum}>Contacts</th>
                  <th style={thNum}>Touched accounts</th>
                  <th style={thNum}>Untouched accounts</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(r => {
                  // A book where nothing has been worked is the thing worth
                  // seeing at a glance, so it is called out rather than left
                  // for the reader to compute from two columns.
                  const none = Number(r.worked || 0) === 0 && Number(r.accounts || 0) > 0;
                  return (
                    <tr key={r.owner_id || r.full_name} style={{ borderBottom: '0.5px solid #f5f5f3' }}>
                      <td style={{ ...td, fontWeight: 500, color: '#111' }}>{r.full_name}</td>
                      <td style={tdNum}>{r.accounts}</td>
                      <td style={{ ...tdNum, color: '#888' }}>{r.contacts}</td>
                      <td style={{ ...tdNum, color: Number(r.worked) > 0 ? '#15803d' : '#9ca3af' }}>{r.worked}</td>
                      <td style={{ ...tdNum, color: none ? '#b91c1c' : '#d97706', fontWeight: none ? 600 : 400 }}>
                        {r.untouched}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
            {rows.length > 8 && (
              <button onClick={() => setShowAll(v => !v)}
                style={{ padding: '5px 10px', borderRadius: 7, border: '0.5px solid #e0e0dd',
                         background: '#fff', color: '#444', fontSize: 11.5, cursor: 'pointer' }}>
                {showAll ? 'Show top 8' : 'Show all ' + rows.length + ' owners'}
              </button>
            )}
            <span style={{ fontSize: 11.5, color: '#9ca3af' }}>
              {total} accounts across {rows.length} {rows.length === 1 ? 'owner' : 'owners'}
              {totalUntouched > 0 ? ' \u00b7 ' + totalUntouched + ' never touched' : ''}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
