import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { toast } from 'sonner';

// Account Development works existing customers: a company is live in one
// division and open in the others, and the job is reaching the people in the
// parts that aren't. This page holds only what no other page does - the
// divisions, the seats, the renewal - and links out to Accounts and Contacts
// for everything they already do.
//
// Reps create accounts and contacts on the existing pages, exactly as on every
// other team. Nothing here creates either.

const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: 16 };
const label = { fontSize: 11, color: '#999', marginBottom: 4, display: 'block' };
const input = {
  width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0e0e0',
  fontSize: 13, color: '#111', background: '#fff', outline: 'none', boxSizing: 'border-box',
};
const btnPrimary = {
  padding: '7px 14px', background: '#2563eb', color: '#fff', border: 'none',
  borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
};
const btnQuiet = {
  padding: '7px 14px', background: '#fff', color: '#374151', border: '1px solid #e0e0e0',
  borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
};

const STATUS = {
  live:        { label: 'Live',        bg: '#ecfdf5', fg: '#059669' },
  in_progress: { label: 'In progress', bg: '#eff6ff', fg: '#2563eb' },
  open:        { label: 'Open',        bg: '#f1f5f9', fg: '#6b7280' },
};

const PLATFORMS = ['Salesforce','ServiceNow','SAP','Workday','Oracle','MS Dynamics','Pega','nCino','Coupa','Web','Mobile','API'];

function Chip({ text, bg, fg }) {
  return (
    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
                   background: bg, color: fg, whiteSpace: 'nowrap' }}>{text}</span>
  );
}

export default function AccountDevelopment() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [coverage, setCoverage] = useState('ALL');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase.rpc('account_expansion_summary');
    if (err) { setError(err.message); toast.error('Could not load accounts'); } else setError('');
    setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(r => {
      if (q && !(r.name || '').toLowerCase().includes(q)) return false;
      if (coverage === 'OPEN' && !(r.divisions_open > 0)) return false;
      if (coverage === 'UNMAPPED' && r.divisions_total > 0) return false;
      return true;
    });
  }, [rows, search, coverage]);

  const totals = useMemo(() => ({
    accounts: rows.length,
    mapped: rows.filter(r => r.divisions_total > 0).length,
    licenses: rows.reduce((n, r) => n + (r.licenses_total || 0), 0),
    open: rows.reduce((n, r) => n + (r.divisions_open || 0), 0),
  }), [rows]);

  return (
    <div style={{ padding: '22px 26px', maxWidth: 1180 }}>
      <div style={{ marginBottom: 4, fontSize: 20, fontWeight: 600, color: '#111' }}>Account Development</div>
      <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 18 }}>
        Where each customer is already live, and which parts of them are still open.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
        {[['Accounts', totals.accounts], ['Mapped into divisions', totals.mapped],
          ['Licenses live', totals.licenses], ['Divisions still open', totals.open]].map(([t, v]) => (
          <div key={t} style={card}>
            <div style={{ fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.3, fontWeight: 600 }}>{t}</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: '#111', marginTop: 6 }}>{v}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search accounts..."
               style={{ ...input, width: 240 }} />
        <div style={{ display: 'flex', gap: 4, background: '#f5f5f3', borderRadius: 8, padding: 3 }}>
          {[['ALL','All'], ['OPEN','Has open divisions'], ['UNMAPPED','Not mapped yet']].map(([k, l]) => (
            <button key={k} onClick={() => setCoverage(k)}
              style={{ padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500, cursor: 'pointer',
                       background: coverage === k ? '#fff' : 'transparent', color: coverage === k ? '#111' : '#888',
                       boxShadow: coverage === k ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>{l}</button>
          ))}
        </div>
        <Link to="/accounts" style={{ ...btnQuiet, marginLeft: 'auto', textDecoration: 'none' }}>
          Add or edit accounts
        </Link>
      </div>

      {error && (
        <div style={{ background: '#fee2e2', color: '#991b1b', borderRadius: 9, padding: '9px 11px', fontSize: 12.5, marginBottom: 14 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: '24px 4px', color: '#aaa', fontSize: 13 }}>Loading...</div>
      ) : filtered.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '28px 16px' }}>
          {rows.length === 0
            ? <>No accounts yet. Add them on the <Link to="/accounts" style={{ color: '#2563eb' }}>Accounts</Link> page and they appear here.</>
            : 'No accounts match that filter.'}
        </div>
      ) : (
        <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px 110px 110px 120px', gap: 12,
                        padding: '10px 16px', background: '#f8f9fa', fontSize: 11, fontWeight: 600,
                        color: '#888', textTransform: 'uppercase', letterSpacing: 0.3 }}>
            <span>Account</span><span>Platforms live</span><span>Licenses</span><span>Open</span><span>Contacts</span>
          </div>
          {filtered.map(r => (
            <AccountRow key={r.id} row={r} expanded={openId === r.id}
                        onToggle={() => setOpenId(openId === r.id ? null : r.id)} onChanged={load} />
          ))}
        </div>
      )}

      <p style={{ fontSize: 11, color: '#bbb', marginTop: 12 }}>
        A division is a business unit or geography inside a customer - the thing you expand into. Mark one live once
        it is using ACCELQ and its licenses roll up to the account. Accounts and contacts are added on their own pages.
      </p>
    </div>
  );
}

function AccountRow({ row, expanded, onToggle, onChanged }) {
  return (
    <div style={{ borderTop: '0.5px solid #f0f0ee' }}>
      <div onClick={onToggle}
           style={{ display: 'grid', gridTemplateColumns: '1fr 150px 110px 110px 120px', gap: 12,
                    alignItems: 'center', padding: '11px 16px', cursor: 'pointer' }}>
        <div>
          <div style={{ fontSize: 13, color: '#111', fontWeight: 500 }}>{row.name}</div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
            {[row.country, row.industry].filter(Boolean).join(' / ') || '-'}
            {row.customer_since ? ' / customer since ' + row.customer_since : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {(row.platforms || []).length === 0
            ? <span style={{ fontSize: 12, color: '#ccc' }}>-</span>
            : row.platforms.slice(0, 2).map(p => <Chip key={p} text={p} bg="#ede9fe" fg="#7c3aed" />)}
          {(row.platforms || []).length > 2 && (
            <span style={{ fontSize: 11, color: '#9ca3af' }}>+{row.platforms.length - 2}</span>
          )}
        </div>
        <span style={{ fontSize: 13, color: row.licenses_total ? '#111' : '#ccc' }}>{row.licenses_total || '-'}</span>
        <span style={{ fontSize: 13, color: row.divisions_open ? '#b45309' : '#ccc' }}>
          {row.divisions_total ? row.divisions_open + ' of ' + row.divisions_total : '-'}
        </span>
        <span style={{ fontSize: 13, color: '#555' }}>
          {row.contacts_total}{row.contacts_active ? ' / ' + row.contacts_active + ' live' : ''}
        </span>
      </div>
      {expanded && <Divisions accountId={row.id} accountName={row.name} onChanged={onChanged} />}
    </div>
  );
}

function Divisions({ accountId, accountName, onChanged }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', country: '', platform: '', licenses: '', status: 'open' });

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('account_divisions')
      .select('*').eq('account_id', accountId).order('name');
    if (error) toast.error(error.message);
    setList(data || []);
    setLoading(false);
  }, [accountId]);

  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!draft.name.trim()) return;
    setAdding(true);
    const { error } = await supabase.from('account_divisions').insert({
      account_id: accountId,
      name: draft.name.trim(),
      country: draft.country.trim() || null,
      platform: draft.platform || null,
      licenses: draft.licenses === '' ? null : Number(draft.licenses),
      status: draft.status,
    });
    setAdding(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Division added to ' + accountName);
    setDraft({ name: '', country: '', platform: '', licenses: '', status: 'open' });
    await load(); onChanged();
  }

  async function setStatus(d, status) {
    const { error } = await supabase.from('account_divisions')
      .update({ status, updated_at: new Date().toISOString() }).eq('id', d.id);
    if (error) { toast.error(error.message); return; }
    await load(); onChanged();
  }

  async function remove(d) {
    const { error } = await supabase.from('account_divisions').delete().eq('id', d.id);
    if (error) { toast.error(error.message); return; }
    toast.success(d.name + ' removed');
    await load(); onChanged();
  }

  return (
    <div style={{ background: '#fcfcfb', borderTop: '0.5px solid #f0f0ee', padding: '14px 16px' }}>
      <CustomerFacts accountId={accountId} onChanged={onChanged} />

      <div style={{ fontSize: 11, fontWeight: 600, color: '#888', textTransform: 'uppercase',
                    letterSpacing: 0.3, marginBottom: 8 }}>Divisions</div>

      {loading ? (
        <div style={{ fontSize: 12.5, color: '#aaa' }}>Loading...</div>
      ) : list.length === 0 ? (
        <div style={{ fontSize: 12.5, color: '#9ca3af', marginBottom: 10 }}>
          Nothing mapped yet. Add the business unit or country already using ACCELQ, then the ones that are not.
        </div>
      ) : (
        <div style={{ marginBottom: 10 }}>
          {list.map(d => {
            const s = STATUS[d.status] || STATUS.open;
            return (
              <div key={d.id} style={{ display: 'grid', gridTemplateColumns: '1fr 120px 90px 110px 170px',
                                       gap: 10, alignItems: 'center', padding: '7px 0',
                                       borderTop: '0.5px solid #f0f0ee', fontSize: 12.5 }}>
                <div>
                  <span style={{ color: '#111' }}>{d.name}</span>
                  {d.country && <span style={{ color: '#9ca3af' }}> / {d.country}</span>}
                </div>
                <span style={{ color: d.platform ? '#7c3aed' : '#ccc' }}>{d.platform || '-'}</span>
                <span style={{ color: d.licenses ? '#374151' : '#ccc' }}>{d.licenses == null ? '-' : d.licenses}</span>
                <Chip text={s.label} bg={s.bg} fg={s.fg} />
                <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                  <select value={d.status} onChange={e => setStatus(d, e.target.value)}
                          style={{ ...input, width: 108, padding: '4px 6px', fontSize: 11.5 }}>
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="live">Live</option>
                  </select>
                  <button onClick={() => remove(d)}
                          style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: 11.5,
                                   fontWeight: 600, cursor: 'pointer' }}>Remove</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 90px 110px auto', gap: 8, alignItems: 'end' }}>
        <div>
          <label style={label}>Division *</label>
          <input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}
                 placeholder="e.g. Finance" style={input} />
        </div>
        <div>
          <label style={label}>Country</label>
          <input value={draft.country} onChange={e => setDraft({ ...draft, country: e.target.value })}
                 placeholder="e.g. Germany" style={input} />
        </div>
        <div>
          <label style={label}>Platform</label>
          <select value={draft.platform} onChange={e => setDraft({ ...draft, platform: e.target.value })} style={input}>
            <option value="">-</option>
            {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label style={label}>Licenses</label>
          <input value={draft.licenses}
                 onChange={e => setDraft({ ...draft, licenses: e.target.value.replace(/[^0-9]/g, '') })}
                 placeholder="0" style={input} />
        </div>
        <div>
          <label style={label}>Status</label>
          <select value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })} style={input}>
            <option value="open">Open</option>
            <option value="in_progress">In progress</option>
            <option value="live">Live</option>
          </select>
        </div>
        <button onClick={save} disabled={adding || !draft.name.trim()}
                style={{ ...btnPrimary, opacity: (adding || !draft.name.trim()) ? 0.5 : 1,
                         cursor: (adding || !draft.name.trim()) ? 'not-allowed' : 'pointer' }}>
          {adding ? 'Adding...' : 'Add'}
        </button>
      </div>

      <div style={{ marginTop: 10, display: 'flex', gap: 14 }}>
        <Link to={'/accounts?account=' + accountId} style={{ fontSize: 12, color: '#2563eb', textDecoration: 'none' }}>
          Open in Accounts
        </Link>
        <Link to={'/contacts?account=' + accountId} style={{ fontSize: 12, color: '#2563eb', textDecoration: 'none' }}>
          Contacts at this account
        </Link>
      </div>
    </div>
  );
}

// The three facts that make an expansion email warm rather than cold. Kept on
// accounts.custom so nothing is added to the shared schema for one team.
function CustomerFacts({ accountId, onChanged }) {
  const [draft, setDraft] = useState({ customer_since: '', renewal_date: '', relationship_owner: '' });
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.from('accounts').select('custom').eq('id', accountId).single()
      .then(({ data }) => {
        if (cancelled) return;
        const c = data?.custom || {};
        setDraft({
          customer_since: c.customer_since || '',
          renewal_date: c.renewal_date || '',
          relationship_owner: c.relationship_owner || '',
        });
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [accountId]);

  async function save() {
    setSaving(true);
    // Merge rather than replace: other teams may keep their own keys here.
    const { data } = await supabase.from('accounts').select('custom').eq('id', accountId).single();
    const merged = { ...(data?.custom || {}), ...draft };
    Object.keys(merged).forEach(k => { if (merged[k] === '') delete merged[k]; });
    const { error } = await supabase.from('accounts')
      .update({ custom: merged, updated_at: new Date().toISOString() }).eq('id', accountId);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Customer details saved');
    setDirty(false);
    onChanged();
  }

  function set(k, v) { setDraft(d => ({ ...d, [k]: v })); setDirty(true); }

  if (!loaded) return null;

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#888', textTransform: 'uppercase',
                    letterSpacing: 0.3, marginBottom: 8 }}>Customer details</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr auto', gap: 8, alignItems: 'end' }}>
        <div>
          <label style={label}>Customer since</label>
          <input value={draft.customer_since} onChange={e => set('customer_since', e.target.value)}
                 placeholder="e.g. 2024" style={input} />
        </div>
        <div>
          <label style={label}>Renewal date</label>
          <input value={draft.renewal_date} onChange={e => set('renewal_date', e.target.value)}
                 placeholder="e.g. 2027-03-31" style={input} />
        </div>
        <div>
          <label style={label}>Who owns the relationship</label>
          <input value={draft.relationship_owner} onChange={e => set('relationship_owner', e.target.value)}
                 placeholder="e.g. Priya, CSM" style={input} />
        </div>
        <button onClick={save} disabled={!dirty || saving}
                style={{ ...btnPrimary, opacity: (!dirty || saving) ? 0.5 : 1,
                         cursor: (!dirty || saving) ? 'not-allowed' : 'pointer' }}>
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
      <div style={{ fontSize: 11, color: '#bbb', marginTop: 6 }}>
        These go into the email as facts about this company, so only record what you can stand behind.
      </div>
    </div>
  );
}
