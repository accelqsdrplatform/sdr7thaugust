import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { ALL_US_STATES, ALL_COUNTRIES, REGIONS_BY_COUNTRY } from '../constants/territoryGeo';

const ROLE_COLORS = { admin:'#7c3aed', 'sub-admin':'#2563eb', owner:'#059669' };

function formatRole(role) {
  if (role === 'admin') return 'Admin';
  if (role === 'sub-admin') return 'Sub-Admin';
  if (role === 'owner') return 'Owner';
  return role || '—';
}

export default function Teams() {
  const { user, profile, viewAsUser, viewingAs } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isSubAdmin = profile?.role === 'sub-admin';
  const [switching, setSwitching] = useState(null);

  // Admins can look through anyone's eyes; a sub-admin can look through the
  // eyes of someone who reports to them, and only ever as a spectator.
  function canViewAs(person) {
    if (viewingAs || person.user_id === user.id) return false;
    if (isAdmin) return true;
    return isSubAdmin && person.reports_to === user.id;
  }

  async function startViewAs(person) {
    setSwitching(person.user_id);
    const res = await viewAsUser(person.user_id, person.email || '');
    setSwitching(null);
    if (res?.error) toast.error(res.error);
    else window.location.assign('/');
  }

  function ViewAsButton({ person, small }) {
    if (!canViewAs(person)) return null;
    const busy = switching === person.user_id;
    return (
      <button onClick={() => startViewAs(person)} disabled={busy}
              title={`Browse the platform as ${person.full_name || 'this person'}`}
              style={{ padding: small ? '3px 9px' : '5px 11px', borderRadius: 7,
                       border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8',
                       fontSize: small ? 10.5 : 11.5, fontWeight: 600, whiteSpace: 'nowrap',
                       cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
        {busy ? 'Switching…' : '👁 View as'}
      </button>
    );
  }
  const [tab, setTab] = useState('team');
  const [hierarchy, setHierarchy] = useState([]);
  const [statsByOwner, setStatsByOwner] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const { data: subs } = await supabase.rpc('get_subordinate_ids', { manager_user_id: user.id });
      const subIds = (subs || []).map(s => s.user_id);
      const lookupIds = [user.id, ...subIds];

      const [{ data: hier }, { data: statsRows }] = await Promise.all([
        supabase.from('org_hierarchy').select('*').in('user_id', lookupIds),
        supabase.rpc('team_stats_by_owner', { ids: lookupIds }),
      ]);
      setHierarchy(hier || []);
      setStatsByOwner(Object.fromEntries((statsRows || []).map(r => [r.owner_id, r])));
      setLoading(false);
    }
    load();
  }, [user.id]);

  function getStats(userId) {
    return statsByOwner[userId] || { active: 0, replies: 0, won: 0, bounced: 0 };
  }

  const me = hierarchy.find(h => h.user_id === user.id) || { full_name: profile?.full_name, role: profile?.role };
  const pocs = hierarchy.filter(h => h.reports_to === user.id);

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>
            {tab === 'team' ? 'Team structure' : 'Territories'}
          </h1>
          <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>
            {tab === 'team' ? 'Your reporting chain and team members' : 'States and countries owned by each SDR'}
          </p>
        </div>
        {isAdmin && (
          <div style={{ display: 'flex', background: '#f0f0ee', borderRadius: 10, padding: 3 }}>
            <button onClick={() => setTab('team')} style={{
              padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none',
              background: tab === 'team' ? '#fff' : 'transparent', color: tab === 'team' ? '#111' : '#777',
              boxShadow: tab === 'team' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none', transition: 'all 0.15s',
            }}>Team</button>
            <button onClick={() => setTab('territories')} style={{
              padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none',
              background: tab === 'territories' ? '#fff' : 'transparent', color: tab === 'territories' ? '#111' : '#777',
              boxShadow: tab === 'territories' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none', transition: 'all 0.15s',
            }}>Territories</button>
          </div>
        )}
      </div>

      {tab === 'territories' && isAdmin ? (
        <TerritoriesAdmin hierarchy={hierarchy} />
      ) : loading ? (
        <div style={{ textAlign: 'center', padding: 48, color: '#aaa' }}>Loading…</div>
      ) : (
        <div>
          {pocs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 48, color: '#aaa' }}>
              No team members found. Add users with <code>reports_to</code> set to your user ID in org_hierarchy.
            </div>
          ) : pocs.map(poc => {
            const pocStats = getStats(poc.user_id);
            const sdrs = hierarchy.filter(h => h.reports_to === poc.user_id);
            return (
              <div key={poc.id} style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, marginBottom: 16, overflow: 'hidden' }}>
                <div style={{ padding: '14px 18px', background: '#f8f9fa', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '0.5px solid #e8e8e4' }}>
                  <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#e8f0fe', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 600, color: '#2563eb' }}>
                    {(poc.full_name || '?')[0].toUpperCase()}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#111' }}>{poc.full_name}</div>
                    <div style={{ fontSize: 12, color: '#888' }}>{poc.region || 'No region'}</div>
                  </div>
                  <span style={{ padding: '3px 10px', borderRadius: 10, fontSize: 11, fontWeight: 600, background: '#e0edff', color: '#2563eb' }}>{formatRole(poc.role)}</span>
                  <ViewAsButton person={poc} />
                  <div style={{ display: 'flex', gap: 16, fontSize: 12, color: '#555' }}>
                    <span><strong style={{ color: '#111' }}>{pocStats.active}</strong> contacts</span>
                    <span><strong style={{ color: '#059669' }}>{pocStats.replies}</strong> replies</span>
                    <span><strong style={{ color: '#dc2626' }}>{pocStats.bounced}</strong> bounced</span>
                  </div>
                </div>
                {sdrs.map(sdr => {
                  const ss = getStats(sdr.user_id);
                  return (
                    <div key={sdr.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 18px 11px 40px', borderBottom: '0.5px solid #f5f5f3' }}>
                      <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#059669', flexShrink: 0 }} />
                      <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, color: '#059669' }}>
                        {(sdr.full_name || '?')[0].toUpperCase()}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 500, color: '#111' }}>{sdr.full_name}</div>
                        <div style={{ fontSize: 11, color: '#aaa' }}>{sdr.region || 'No region'}</div>
                      </div>
                      <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 600, background: '#f0fdf4', color: '#059669' }}>{formatRole(sdr.role)}</span>
                      <ViewAsButton person={sdr} small />
                      <div style={{ display: 'flex', gap: 14, fontSize: 12, color: '#666' }}>
                        <span><strong style={{ color: '#111' }}>{ss.active}</strong> contacts</span>
                        <span><strong style={{ color: '#059669' }}>{ss.replies}</strong> replies</span>
                        <span><strong style={{ color: '#16a34a' }}>{ss.won}</strong> won</span>
                        <span><strong style={{ color: '#dc2626' }}>{ss.bounced}</strong> bounced</span>
                      </div>
                    </div>
                  );
                })}
                {sdrs.length === 0 && (
                  <div style={{ padding: '12px 40px', color: '#ccc', fontSize: 13 }}>No team members under this {formatRole(poc.role)}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── TERRITORY MANAGEMENT (admin only) ─────────────────────────
const P1_SOFT_CAP_STATE = 200;
const P1_SOFT_CAP_TOTAL = 400;

export function TerritoriesAdmin({ hierarchy }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // ── Assign-a-territory form: territory is the dropdown (every US state +
  // every country, regardless of whether any account exists there yet),
  // owner is a separate dropdown. This replaces the old per-row "pick a user
  // from a dropdown next to each territory" pattern.
  // Country first, then an optional region inside it. Countries we don't slice
  // by region have the region dropdown disabled entirely.
  const [assignCountry, setAssignCountry] = useState('');
  const [assignRegion, setAssignRegion] = useState('');   // '' means the whole country
  const [assignOwnerId, setAssignOwnerId] = useState('');
  const [assigning, setAssigning] = useState(false);

  const owners = hierarchy.filter(h => h.role === 'owner');

  async function load() {
    setLoading(true);
    setError('');
    const { data, error: err } = await supabase.rpc('territory_summary');
    if (err) setError(err.message);
    setRows(data || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function rowKey(r) {
    return `${r.unit_type}:${r.country || ''}:${r.unit_value}:${r.name_from || ''}-${r.name_to || ''}:${r.industry || ''}`;
  }

  // How a country is carved up, in words: a letter range, an industry, or
  // neither. '~' is the internal marker for digits and symbols.
  function scopeLabel(r) {
    const bits = [];
    if (r.name_from) {
      const to = r.name_to === '~' ? 'Z + numbers' : (r.name_to || 'Z');
      bits.push(`${r.name_from}–${to}`);
    }
    if (r.industry) bits.push(r.industry);
    return bits.join(' · ');
  }

  function ownerName(id) {
    if (!id) return null;
    const h = hierarchy.find(h => h.user_id === id);
    return h ? h.full_name : id;
  }

  const regionsFor = (c) => REGIONS_BY_COUNTRY[c] || null;

  async function submitAssign() {
    if (!assignCountry || !assignOwnerId) return;
    const unit_type = assignRegion ? 'state' : 'country';
    const unit_value = assignRegion || assignCountry;
    setAssigning(true);
    const { data, error: err } = await supabase.rpc('reassign_territory', {
      moves: [{ unit_type, unit_value, country: assignCountry, new_owner_id: assignOwnerId }],
    });
    if (err) {
      setError(err.message);
      toast.error(`Couldn't assign ${unit_value}: ${err.message}`);
    } else {
      const r = data?.results?.[0];
      const merged = r?.merged || 0;
      toast.success(
        `${unit_value} assigned to ${ownerName(assignOwnerId) || 'owner'}` +
        (r ? ` — ${r.moved} account${r.moved === 1 ? '' : 's'} moved` : '') +
        (merged ? `, ${merged} merged into records they already had` : '')
      );
      if (merged && r?.merged_names?.length) {
        toast.message('Merged duplicates', { description: r.merged_names.join(', ') });
      }
      setAssignCountry(''); setAssignRegion(''); setAssignOwnerId('');
      await load();
    }
    setAssigning(false);
  }

  const filteredRows = rows.filter(r => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return r.unit_value.toLowerCase().includes(q) || (r.country || '').toLowerCase().includes(q)
      || (r.industry || '').toLowerCase().includes(q);
  });

  const totalsByOwner = {};
  rows.forEach(r => {
    if (!r.owner_id) return;
    totalsByOwner[r.owner_id] = (totalsByOwner[r.owner_id] || 0) + Number(r.account_count);
  });

  return (
    <div>
      {error && (
        <div style={{ padding: '10px 14px', background: '#fee2e2', color: '#991b1b', borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
          {error}
        </div>
      )}

      {/* ── Assign a territory ── */}
      <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16, marginBottom: 20 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#111', marginBottom: 10 }}>Assign a territory</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <select
            value={assignCountry}
            onChange={e => { setAssignCountry(e.target.value); setAssignRegion(''); }}
            style={{ flex: '1 1 200px', minWidth: 180, padding: '9px 10px', borderRadius: 8, border: '0.5px solid #e0e0dd', fontSize: 13, color: assignCountry ? '#111' : '#999' }}
          >
            <option value="">Select a country…</option>
            {ALL_COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>

          <select
            value={assignRegion}
            onChange={e => setAssignRegion(e.target.value)}
            disabled={!regionsFor(assignCountry)}
            title={assignCountry && !regionsFor(assignCountry) ? `${assignCountry} is assigned as a whole country` : undefined}
            style={{ flex: '1 1 200px', minWidth: 180, padding: '9px 10px', borderRadius: 8, border: '0.5px solid #e0e0dd', fontSize: 13,
                     background: regionsFor(assignCountry) ? '#fff' : '#f5f5f4',
                     cursor: regionsFor(assignCountry) ? 'pointer' : 'not-allowed',
                     color: assignRegion ? '#111' : '#999' }}
          >
            <option value="">
              {regionsFor(assignCountry) ? 'Entire country' : 'Whole country only'}
            </option>
            {(regionsFor(assignCountry) || []).map(r => <option key={r} value={r}>{r}</option>)}
          </select>

          <select
            value={assignOwnerId}
            onChange={e => setAssignOwnerId(e.target.value)}
            style={{ flex: '1 1 200px', minWidth: 180, padding: '9px 10px', borderRadius: 8, border: '0.5px solid #e0e0dd', fontSize: 13, color: assignOwnerId ? '#111' : '#999' }}
          >
            <option value="">Assign to…</option>
            {owners.map(o => <option key={o.user_id} value={o.user_id}>{o.full_name}</option>)}
          </select>

          <button
            onClick={submitAssign}
            disabled={assigning || !assignCountry || !assignOwnerId}
            style={{
              padding: '9px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600,
              cursor: (assigning || !assignCountry || !assignOwnerId) ? 'not-allowed' : 'pointer',
              border: 'none',
              background: (assigning || !assignCountry || !assignOwnerId) ? '#e5e5e5' : '#111',
              color: (assigning || !assignCountry || !assignOwnerId) ? '#999' : '#fff',
            }}
          >
            {assigning ? 'Assigning…' : 'Assign'}
          </button>
        </div>
        {owners.length === 0 && (
          <p style={{ fontSize: 12, color: '#d97706', margin: '8px 0 0' }}>
            No owners found in your org hierarchy yet — add SDRs under you before assigning territories.
          </p>
        )}
      </div>

      {/* ── Current assignments (read-only reference) ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search current assignments…"
          style={{ flex: 1, maxWidth: 280, padding: '8px 12px', borderRadius: 8, border: '0.5px solid #e0e0dd', fontSize: 13 }}
        />
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 48, color: '#aaa' }}>Loading…</div>
      ) : (
        <div style={{ background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px 150px 90px 100px 1fr', gap: 12, padding: '10px 16px', background: '#f8f9fa', fontSize: 11, fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: 0.3 }}>
            <span>Territory</span><span>Country</span><span>Scope</span><span>Type</span><span>Accounts</span><span>Current owner</span>
          </div>
          {filteredRows.map(r => {
            const key = rowKey(r);
            const ownerTotal = r.owner_id ? totalsByOwner[r.owner_id] : 0;
            const overState = r.unit_type === 'state' && Number(r.account_count) > P1_SOFT_CAP_STATE;
            return (
              <div key={key} style={{ display: 'grid', gridTemplateColumns: '1fr 140px 150px 90px 100px 1fr', gap: 12, alignItems: 'center', padding: '10px 16px', borderTop: '0.5px solid #f0f0ee' }}>
                <span style={{ fontSize: 13, color: '#111', fontWeight: 500 }}>{r.unit_value}</span>
                <span style={{ fontSize: 12, color: '#777' }}>{r.unit_type === 'state' ? (r.country || '—') : '—'}</span>
                <span style={{ fontSize: 12, color: scopeLabel(r) ? '#7c3aed' : '#ccc' }}>{scopeLabel(r) || 'Whole country'}</span>
                <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, width: 'fit-content', background: r.unit_type === 'state' ? '#e0edff' : '#ede9fe', color: r.unit_type === 'state' ? '#2563eb' : '#7c3aed' }}>
                  {r.unit_type === 'state' ? 'Region' : 'Country'}
                </span>
                <span style={{ fontSize: 13, color: overState ? '#d97706' : '#555' }}>
                  {r.account_count}{overState ? ' ⚠️' : ''}
                </span>
                <span style={{ fontSize: 13, color: r.owner_id ? '#111' : '#bbb' }}>
                  {r.owner_id ? `${ownerName(r.owner_id)}${ownerTotal > P1_SOFT_CAP_TOTAL ? ' ⚠️' : ''}` : 'Unassigned'}
                </span>
              </div>
            );
          })}
          {filteredRows.length === 0 && (
            <div style={{ padding: '24px 16px', textAlign: 'center', color: '#aaa', fontSize: 13 }}>No territories match.</div>
          )}
        </div>
      )}

      <p style={{ fontSize: 11, color: '#bbb', marginTop: 12 }}>
        A country row counts only the accounts no region assignment has already claimed — assign a region to someone
        and it comes out of that country's total, because the more specific assignment always wins. Regions are
        available for the United States, Canada, Australia and India; every other country is assigned whole. ⚠️ flags a state over the ~200-account guideline, or an owner over the
        ~400-account guideline across their whole portfolio — these are soft signals only, nothing is blocked.
      </p>
    </div>
  );
}
