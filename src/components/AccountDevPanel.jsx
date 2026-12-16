import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { toast } from 'sonner';

// The Account Development view of one account: the shape of the group, where
// ACCELQ already sits inside it, and who we know there.
//
// Everything here is entered or confirmed by a rep. Nothing is inferred and
// nothing is filled from a third party, so a number on this panel is a number
// somebody put there on purpose.

const KINDS = [
  { key: 'division',    title: 'DIVISIONS',    accent: '#2563eb', noun: 'division' },
  { key: 'subsidiary',  title: 'SUBSIDIARIES', accent: '#059669', noun: 'subsidiary' },
  { key: 'acquisition', title: 'ACQUISITIONS', accent: '#d97706', noun: 'acquisition' },
];

// The four states a rep reads off the map at a glance. Order matters: the
// first match wins, so a live entity reads as a customer even if it is also
// flagged as a target.
const LEGEND = [
  { key: 'customer',  label: 'Existing customer',  color: '#d97706' },
  { key: 'target',    label: 'Target opportunity', color: '#059669' },
  { key: 'confirmed', label: 'Confirmed app',      color: '#2563eb' },
  { key: 'unknown',   label: 'Not yet assessed',   color: '#9ca3af' },
];
function stateOf(d) {
  if (d.status === 'live') return LEGEND[0];
  if (d.is_target) return LEGEND[1];
  if (d.platform) return LEGEND[2];
  return LEGEND[3];
}

const PLATFORMS = ['Salesforce','ServiceNow','SAP','Workday','Oracle','MS Dynamics','Pega','nCino','Coupa','Web','Mobile','API'];

// Seniority buckets for the contacts rollup. Checked in order, so "VP of
// Engineering" lands in VPs rather than Others, and a C-level title never
// falls through to Directors.
const SENIORITY = [
  // 'owner' is deliberately absent: Product Owner is a common delivery title
  // and reading it as an executive put hundreds of people in the wrong bucket.
  { key: 'C-Level',   color: '#b91c1c', re: /\b(c[east]o|cto|cio|ciso|cfo|coo|cmo|chief|president|founder|partner)\b/i },
  { key: 'VPs',       color: '#2563eb', re: /\b(vp|svp|evp|avp)\b/i },
  { key: 'Directors', color: '#d97706', re: /\b(director|head\s+of|dir\.?)\b/i },
  { key: 'Managers',  color: '#059669', re: /\b(manager|mgr\.?|lead|supervisor)\b/i },
];
function seniorityOf(title) {
  // Collapse "Vice President" to "VP" before anything else. C-Level is tested
  // first, and 'president' matches inside 'Vice President', so without this
  // every VP is read as an executive.
  const t = (title || '').trim().replace(/vice[\s.-]*president/gi, 'VP');
  if (!t) return 'Others';
  for (const s of SENIORITY) if (s.re.test(t)) return s.key;
  return 'Others';
}

function Chip({ text, bg, fg }) {
  return (
    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
                   background: bg, color: fg, whiteSpace: 'nowrap' }}>{text}</span>
  );
}

const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: 16 };
const label = { fontSize: 11, color: '#999', marginBottom: 4, display: 'block' };
const input = {
  width: '100%', padding: '7px 9px', borderRadius: 8, border: '1px solid #e0e0e0',
  fontSize: 12.5, color: '#111', background: '#fff', outline: 'none', boxSizing: 'border-box',
};
const btnQuiet = {
  padding: '5px 10px', background: '#fff', color: '#374151', border: '1px solid #e0e0e0',
  borderRadius: 7, fontSize: 11.5, fontWeight: 600, cursor: 'pointer',
};
const btnPrimary = {
  padding: '6px 12px', background: '#2563eb', color: '#fff', border: 'none',
  borderRadius: 7, fontSize: 11.5, fontWeight: 600, cursor: 'pointer',
};

export default function AccountDevPanel({ accountId, accountName, account, contacts = [], onAccountChanged }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [addingTo, setAddingTo] = useState(null);
  const [draft, setDraft] = useState({ name: '', country: '', platform: '', licenses: '', status: 'open', parent_id: '' });
  const [editLicenses, setEditLicenses] = useState(false);
  // The Accounts page feeds this panel from the accounts_with_stats view,
  // which does not carry the custom column, so the customer facts are read
  // straight from accounts here rather than trusted from the prop.
  const [custom, setCustom] = useState(account?.custom || {});
  const [manualDraft, setManualDraft] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data, error }, { data: acc }] = await Promise.all([
      supabase.from('account_divisions')
        .select('*, linked:linked_account_id(id, name)')
        .eq('account_id', accountId).order('name'),
      supabase.from('accounts').select('custom').eq('id', accountId).maybeSingle(),
    ]);
    if (error) toast.error(error.message);
    setList(data || []);
    setCustom(acc?.custom || {});
    setLoading(false);
  }, [accountId]);

  useEffect(() => { load(); }, [load]);

  const parents = useMemo(() => list.filter(d => d.kind !== 'division'), [list]);
  const nameById = useMemo(() => Object.fromEntries(list.map(d => [d.id, d.name])), [list]);

  const calcLicenses = useMemo(
    () => list.reduce((n, d) => n + (d.status === 'live' ? (d.licenses || 0) : 0), 0),
    [list]
  );
  const manualLicenses = custom.licenses_manual == null || custom.licenses_manual === ''
    ? null : Number(custom.licenses_manual);
  const platformsLive = useMemo(
    () => [...new Set(list.filter(d => d.platform).map(d => d.platform))].sort(),
    [list]
  );

  // Which platforms are already live here, and which entity proves it. An
  // open entity running the same platform is the strongest opening a rep has,
  // because the reference sits inside the same company.
  const liveByPlatform = useMemo(() => {
    const m = {};
    for (const d of list) {
      if (d.status === 'live' && d.platform) (m[d.platform] = m[d.platform] || []).push(d.name);
    }
    return m;
  }, [list]);

  // The entities not yet live, ranked by what we actually know about them.
  // Nothing here is inferred or fetched -- every point comes from a field a
  // rep filled in, and every entity carries the reasons it was ranked.
  const ranked = useMemo(() => {
    const open = list.filter(d => d.status !== 'live');
    const scored = open.map(d => {
      const reasons = [];
      let score = 0;
      if (d.is_target) { score += 100; reasons.push('Flagged as a target.'); }
      if (d.platform && liveByPlatform[d.platform]) {
        score += 50;
        reasons.push('Runs ' + d.platform + ', already live at ' + liveByPlatform[d.platform].join(' and ') + '.');
      } else if (d.platform) {
        score += 10;
        reasons.push('Runs ' + d.platform + ', which is not live anywhere in the group yet.');
      } else {
        reasons.push('No platform recorded yet. Worth confirming what they run.');
      }
      if (d.status === 'in_progress') { score += 20; reasons.push('Already in progress.'); }
      if (d.licenses) { score += 5; reasons.push(d.licenses + ' seats recorded.'); }
      if (d.parent_id && nameById[d.parent_id]) reasons.push('Sits under ' + nameById[d.parent_id] + '.');
      return { d, score, reasons };
    });
    scored.sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name));
    return scored;
  }, [list, liveByPlatform, nameById]);

  const liveCount = useMemo(() => list.filter(d => d.status === 'live').length, [list]);

  // Contacts already recorded here, newest-looking first, with whether they
  // have been emailed. Used only to say who exists -- it proposes no one.
  const reachable = useMemo(() => {
    const rows = (contacts || []).map(c => ({
      id: c.id,
      name: [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Unnamed contact',
      title: c.title || null,
      contacted: !!c.last_contacted,
    }));
    rows.sort((a, b) => Number(a.contacted) - Number(b.contacted) || a.name.localeCompare(b.name));
    return rows;
  }, [contacts]);

  const seniority = useMemo(() => {
    const buckets = { 'C-Level': 0, 'VPs': 0, 'Directors': 0, 'Managers': 0, 'Others': 0 };
    for (const c of contacts) buckets[seniorityOf(c.title)] += 1;
    return buckets;
  }, [contacts]);

  async function addEntity(kind) {
    if (!draft.name.trim()) return;
    const { error } = await supabase.from('account_divisions').insert({
      account_id: accountId,
      kind,
      name: draft.name.trim(),
      country: draft.country.trim() || null,
      platform: draft.platform || null,
      licenses: draft.licenses === '' ? null : Number(draft.licenses),
      status: draft.status,
      parent_id: kind === 'division' && draft.parent_id ? draft.parent_id : null,
    });
    if (error) { toast.error(error.message); return; }
    toast.success(draft.name.trim() + ' added');
    setDraft({ name: '', country: '', platform: '', licenses: '', status: 'open', parent_id: '' });
    setAddingTo(null);
    await load(); onAccountChanged?.();
  }

  async function patch(d, fields) {
    const { error } = await supabase.from('account_divisions')
      .update({ ...fields, updated_at: new Date().toISOString() }).eq('id', d.id);
    if (error) { toast.error(error.message); return; }
    await load(); onAccountChanged?.();
  }

  async function remove(d) {
    const kids = list.filter(x => x.parent_id === d.id).length;
    if (kids > 0 && !window.confirm(
      d.name + ' has ' + kids + ' division' + (kids === 1 ? '' : 's') + ' under it. Removing it keeps them, ' +
      'moved up to sit directly under ' + accountName + '. Continue?')) return;
    const { error } = await supabase.from('account_divisions').delete().eq('id', d.id);
    if (error) { toast.error(error.message); return; }
    toast.success(d.name + ' removed');
    setOpenId(null);
    await load(); onAccountChanged?.();
  }

  async function saveManualLicenses() {
    const v = manualDraft.trim();
    const next = { ...custom };
    if (v === '') delete next.licenses_manual; else next.licenses_manual = Number(v);
    const { error } = await supabase.from('accounts').update({ custom: next }).eq('id', accountId);
    if (error) { toast.error(error.message); return; }
    setCustom(next);
    setEditLicenses(false);
    toast.success('Licences updated');
    onAccountChanged?.();
  }

  if (loading) return <div style={{ fontSize: 13, color: '#aaa', padding: 12 }}>Loading...</div>;

  return (
    <div>
      {/* ---------- Contacts rollup ---------- */}
      <div style={{ ...card, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#374151' }}>Contacts at this group</span>
            <span style={{ fontSize: 11, color: '#9ca3af', background: '#f5f5f3', borderRadius: 9, padding: '1px 7px' }}>
              {contacts.length}
            </span>
          </div>
          <Link to={'/contacts?account=' + accountId} style={{ fontSize: 12, color: '#2563eb', textDecoration: 'none' }}>
            View all contacts &rarr;
          </Link>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
          {['C-Level','VPs','Directors','Managers','Others'].map(k => {
            const meta = SENIORITY.find(s => s.key === k);
            const color = meta ? meta.color : '#6b7280';
            return (
              <div key={k} style={{ border: '0.5px solid #e8e8e4', borderRadius: 9, padding: '10px 12px', textAlign: 'center' }}>
                <div style={{ fontSize: 11.5, color: '#6b7280', marginBottom: 4 }}>{k}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color }}>{seniority[k]}</div>
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 8 }}>
          Grouped from each contact's recorded title. A contact with no title counts under Others.
        </div>
      </div>

      {/* ---------- Corporate structure ---------- */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: 0.3 }}>
          Corporate structure
        </div>
        <div style={{ fontSize: 12, color: '#aaa' }}>click a name for details &middot; star flags a target</div>
      </div>

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 6 }}>
        {LEGEND.map(l => (
          <span key={l.key} style={{ fontSize: 11.5, color: '#6b7280', display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: l.color, display: 'inline-block' }} />
            {l.label}
          </span>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 18 }}>
        {KINDS.map(k => {
          const rows = list.filter(d => d.kind === k.key);
          return (
            <div key={k.key} style={{ ...card, padding: 0, overflow: 'hidden' }}>
              <div style={{ height: 3, background: k.accent }} />
              <div style={{ padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 4, background: k.accent }} />
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: '#374151', letterSpacing: 0.3 }}>{k.title}</span>
                    <span style={{ fontSize: 11, color: '#9ca3af', background: '#f5f5f3', borderRadius: 9, padding: '1px 7px' }}>
                      {rows.length}
                    </span>
                  </div>
                  <button onClick={() => { setAddingTo(addingTo === k.key ? null : k.key); setOpenId(null); }}
                          style={btnQuiet}>{addingTo === k.key ? 'Cancel' : '+ Add'}</button>
                </div>

                {rows.length === 0 && addingTo !== k.key && (
                  <div style={{ fontSize: 12, color: '#bbb' }}>None mapped yet.</div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {rows.map(d => {
                    const st = stateOf(d);
                    const isOpen = openId === d.id;
                    return (
                      <button key={d.id} onClick={() => setOpenId(isOpen ? null : d.id)}
                        title={st.label}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer',
                                 padding: '4px 9px', borderRadius: 14, fontSize: 12,
                                 border: '1px solid ' + (isOpen ? st.color : '#e8e8e4'),
                                 background: isOpen ? st.color + '14' : '#fff', color: '#111' }}>
                        <span style={{ color: st.color }}>{d.is_target ? '★' : '☆'}</span>
                        <span>{d.name}</span>
                        {d.parent_id && nameById[d.parent_id] && (
                          <span style={{ color: '#9ca3af', fontSize: 11 }}>/ {nameById[d.parent_id]}</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {addingTo === k.key && (
                  <div style={{ marginTop: 12, borderTop: '0.5px solid #f0f0ee', paddingTop: 10 }}>
                    <label style={label}>Name *</label>
                    <input autoFocus value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}
                           placeholder={'New ' + k.noun} style={{ ...input, marginBottom: 8 }} />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                      <div>
                        <label style={label}>Country</label>
                        <input value={draft.country} onChange={e => setDraft({ ...draft, country: e.target.value })} style={input} />
                      </div>
                      <div>
                        <label style={label}>Platform</label>
                        <select value={draft.platform} onChange={e => setDraft({ ...draft, platform: e.target.value })} style={input}>
                          <option value="">-</option>
                          {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </div>
                    </div>
                    {k.key === 'division' && parents.length > 0 && (
                      <div style={{ marginBottom: 8 }}>
                        <label style={label}>Sits under</label>
                        <select value={draft.parent_id} onChange={e => setDraft({ ...draft, parent_id: e.target.value })} style={input}>
                          <option value="">{accountName} directly</option>
                          {parents.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                      <div>
                        <label style={label}>Licences</label>
                        <input value={draft.licenses}
                               onChange={e => setDraft({ ...draft, licenses: e.target.value.replace(/[^0-9]/g, '') })}
                               style={input} />
                      </div>
                      <div>
                        <label style={label}>Status</label>
                        <select value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })} style={input}>
                          <option value="open">Open</option>
                          <option value="in_progress">In progress</option>
                          <option value="live">Live</option>
                        </select>
                      </div>
                    </div>
                    <button onClick={() => addEntity(k.key)} disabled={!draft.name.trim()}
                            style={{ ...btnPrimary, opacity: draft.name.trim() ? 1 : 0.5, width: '100%' }}>
                      Add {k.noun}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ---------- Detail for the clicked entity ---------- */}
      {openId && (() => {
        const d = list.find(x => x.id === openId);
        if (!d) return null;
        const st = stateOf(d);
        return (
          <div style={{ ...card, borderLeft: '3px solid ' + st.color, marginBottom: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#111' }}>{d.name}</span>
                <span style={{ fontSize: 11, color: st.color, background: st.color + '14',
                               borderRadius: 10, padding: '2px 8px', fontWeight: 600 }}>{st.label}</span>
                <span style={{ fontSize: 11.5, color: '#9ca3af' }}>{d.kind}</span>
              </div>
              <button onClick={() => setOpenId(null)}
                      style={{ background: 'none', border: 'none', color: '#aaa', fontSize: 16, cursor: 'pointer' }}>&times;</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 12 }}>
              <div><label style={label}>Country</label><div style={{ fontSize: 13 }}>{d.country || '-'}</div></div>
              <div><label style={label}>Platform</label><div style={{ fontSize: 13, color: d.platform ? '#7c3aed' : '#ccc' }}>{d.platform || '-'}</div></div>
              <div><label style={label}>Licences</label><div style={{ fontSize: 13 }}>{d.licenses == null ? '-' : d.licenses}</div></div>
              <div><label style={label}>Sits under</label><div style={{ fontSize: 13 }}>{d.parent_id ? (nameById[d.parent_id] || '-') : accountName}</div></div>
            </div>

            {(d.website || d.linked || d.notes) && (
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 12, fontSize: 12.5 }}>
                {d.website && <span style={{ color: '#6b7280' }}>{d.website}</span>}
                {d.linked && (
                  <Link to={'/contacts?account=' + d.linked.id} style={{ color: '#2563eb', textDecoration: 'none' }}>
                    Also in the book as {d.linked.name} &rarr;
                  </Link>
                )}
                {d.notes && <span style={{ color: '#6b7280' }}>{d.notes}</span>}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select value={d.status} onChange={e => patch(d, { status: e.target.value })}
                      style={{ ...input, width: 130 }}>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="live">Live</option>
              </select>
              <select value={d.platform || ''} onChange={e => patch(d, { platform: e.target.value || null })}
                      style={{ ...input, width: 150 }}>
                <option value="">No platform recorded</option>
                {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <button onClick={() => patch(d, { is_target: !d.is_target })} style={btnQuiet}>
                {d.is_target ? '★ Remove target flag' : '☆ Flag as target'}
              </button>
              <button onClick={() => remove(d)}
                      style={{ ...btnQuiet, color: '#dc2626', borderColor: '#fecaca', marginLeft: 'auto' }}>Remove</button>
            </div>
          </div>
        );
      })()}

      {/* ---------- ACCELQ presence ---------- */}
      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#2563eb' }}>ACCELQ presence</span>
          <span style={{ fontSize: 11, color: '#9ca3af', background: '#f5f5f3', borderRadius: 9, padding: '1px 7px' }}>
            {list.filter(d => d.status === 'live').length} live
          </span>
          <span style={{ fontSize: 12.5, color: '#6b7280' }}>
            Relationship owner: <strong style={{ color: '#111' }}>{custom.relationship_owner || 'not recorded'}</strong>
          </span>
          <span style={{ fontSize: 12.5, color: '#6b7280' }}>
            Customer since: <strong style={{ color: '#111' }}>{custom.customer_since || 'not recorded'}</strong>
          </span>
          <span style={{ fontSize: 12.5, color: '#6b7280', display: 'flex', alignItems: 'center', gap: 6 }}>
            Licences:
            {editLicenses ? (
              <>
                <input value={manualDraft} autoFocus
                       onChange={e => setManualDraft(e.target.value.replace(/[^0-9]/g, ''))}
                       placeholder={String(calcLicenses)} style={{ ...input, width: 80 }} />
                <button onClick={saveManualLicenses} style={btnPrimary}>Save</button>
                <button onClick={() => setEditLicenses(false)} style={btnQuiet}>Cancel</button>
              </>
            ) : (
              <>
                <strong style={{ color: '#111' }}>
                  {manualLicenses == null ? calcLicenses : manualLicenses}
                </strong>
                <span style={{ color: '#9ca3af', fontSize: 11.5 }}>
                  {manualLicenses == null ? 'from the entities below' : 'entered manually · ' + calcLicenses + ' from entities'}
                </span>
                <button onClick={() => { setManualDraft(manualLicenses == null ? '' : String(manualLicenses)); setEditLicenses(true); }}
                        style={btnQuiet}>Edit</button>
              </>
            )}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {platformsLive.length === 0
            ? <span style={{ fontSize: 12.5, color: '#bbb' }}>No platform recorded on any entity yet.</span>
            : platformsLive.map(p => (
                <span key={p} style={{ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 12,
                                       background: '#faf5ff', color: '#7c3aed' }}>{p}</span>
              ))}
        </div>
      </div>


      {/* ---------- Expand business opportunity ---------- */}
      <div style={{ ...card, marginTop: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#059669', marginBottom: 6 }}>
          Expand business opportunity
        </div>
        {list.length === 0 ? (
          <div style={{ fontSize: 12.5, color: '#9ca3af' }}>
            Map the group above and the openings will be ranked here.
          </div>
        ) : ranked.length === 0 ? (
          <div style={{ fontSize: 12.5, color: '#6b7280' }}>
            Every entity mapped here is already live. Nothing left open in this group.
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12.5, color: '#6b7280', marginBottom: 12, lineHeight: 1.55 }}>
              ACCELQ is live in {liveCount} of {list.length} mapped {list.length === 1 ? 'entity' : 'entities'}
              {platformsLive.length > 0 && <> ({platformsLive.join(', ')})</>}.
              The other {ranked.length} {ranked.length === 1 ? 'is' : 'are'} not live yet, ranked by the target
              flag, whether they run a platform already live inside this group, and what has been recorded
              about them. Nothing here is guessed.
            </div>
            {ranked.map(({ d, reasons }) => {
              const sub = d.kind !== 'division';
              return (
                <div key={d.id} style={{ borderTop: '0.5px solid #f0f0ee', padding: '10px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 5 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#111' }}>{d.name}</span>
                    <span style={{ fontSize: 10.5, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.3 }}>
                      {d.kind}
                    </span>
                    {d.is_target && <Chip text="Target" bg="#ecfdf5" fg="#059669" />}
                    {d.platform && <Chip text={d.platform} bg="#faf5ff" fg="#7c3aed" />}
                    {d.country && <span style={{ fontSize: 11.5, color: '#9ca3af' }}>{d.country}</span>}
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {reasons.map((r, i) => (
                      <li key={i} style={{ fontSize: 12.5, color: '#4b5563', lineHeight: 1.6 }}>{r}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* ---------- Recommended campaign ---------- */}
      <div style={{ ...card, marginTop: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#2563eb', marginBottom: 10 }}>
          Recommended campaign
        </div>
        {ranked.length === 0 ? (
          <div style={{ fontSize: 12.5, color: '#9ca3af' }}>
            Nothing to recommend until there is an entity here that is not already live.
          </div>
        ) : (() => {
          const top = ranked[0].d;
          const overlapAt = top.platform ? liveByPlatform[top.platform] : null;
          const row = (k, v) => (
            <div style={{ display: 'flex', gap: 14, padding: '7px 0', borderTop: '0.5px solid #f0f0ee' }}>
              <div style={{ width: 120, flexShrink: 0, fontSize: 11.5, color: '#9ca3af' }}>{k}</div>
              <div style={{ fontSize: 12.5, color: '#374151', lineHeight: 1.6 }}>{v}</div>
            </div>
          );
          return (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: '#111', marginBottom: 4 }}>
                Open {top.name}
                {top.parent_id && nameById[top.parent_id] ? ' (' + nameById[top.parent_id] + ')' : ''}
              </div>
              <div style={{ fontSize: 12.5, color: '#6b7280', marginBottom: 10, lineHeight: 1.6 }}>
                {top.is_target
                  ? 'Flagged as a target and '
                  : 'Ranked first and '}
                {overlapAt
                  ? 'running ' + top.platform + ', which is already live at ' + overlapAt.join(' and ') + '.'
                  : 'not live yet.'}
              </div>
              {row('The opening', overlapAt
                ? 'The ' + top.platform + ' work already running at ' + overlapAt.join(' and ') +
                  '. Same company, same platform, a colleague they can ask about it.'
                : (custom.customer_since
                    ? 'The existing relationship: a customer since ' + custom.customer_since + '.'
                    : 'The existing relationship inside the group.'))}
              {row('Why them', ranked[0].reasons.join(' '))}
              {row('The ask', 'A short conversation about how quality works in ' + top.name +
                '. Not a demo of something the company already owns.')}
              {custom.relationship_owner &&
                row('Speak to first', custom.relationship_owner + ' owns the relationship here.')}
              {row('People on file', reachable.length === 0
                ? 'No contacts recorded at this account yet.'
                : reachable.slice(0, 4).map(r =>
                    r.name + (r.title ? ' (' + r.title + ')' : '') + (r.contacted ? ' - already emailed' : '')
                  ).join('; ') + (reachable.length > 4 ? ' and ' + (reachable.length - 4) + ' more' : ''))}
              <div style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 10, lineHeight: 1.5 }}>
                Built from the entities and contacts recorded on this account. It proposes no one and claims
                no result that is not on this page.
              </div>
            </>
          );
        })()}
      </div>
    </div>
  );
}
