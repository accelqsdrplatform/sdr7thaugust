import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { US_STATES, COUNTRIES, WEATHER_CODES, canonicalTerritoryName } from '../constants/territoryGeo';
import WorthReading from '../components/WorthReading';

// Region news is proxied through the region-news edge function on the staging
// Supabase project, because Google News RSS has no CORS headers for browsers.
const REGION_NEWS_URL = 'https://mvqtfkckffnvazzicrqx.supabase.co/functions/v1/region-news';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12cXRma2NrZmZudmF6emljcnF4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0OTQ4NjIsImV4cCI6MjExMDA3MDg2Mn0.O9oLhHll6nYIH4j91BNCOABCGfqc2lBpMvlaYO3GFsU';

function NewsPanel({ territoryName }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`${REGION_NEWS_URL}?region=${encodeURIComponent(territoryName)}`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    })
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d.error) { setErr(d.error); setItems([]); return; }
        setItems(d.items || []);
      })
      .catch(() => { if (!cancelled) { setErr('News unavailable'); setItems([]); } });
    return () => { cancelled = true; };
  }, [territoryName]);

  return (
    <div style={{ borderTop: '0.5px solid #f0f0ee', paddingTop: 10, marginTop: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#555', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.3 }}>
        Testing & enterprise news
      </div>
      {items === null ? (
        <div style={{ fontSize: 11, color: '#bbb' }}>Loading news…</div>
      ) : items.length === 0 ? (
        <div style={{ fontSize: 11, color: '#bbb' }}>{err ? err : 'No recent news for this region'}</div>
      ) : items.slice(0, 3).map((it, i) => (
        <div key={i} style={{ fontSize: 12, marginBottom: 5 }}>
          <a href={it.link} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'none' }}>{it.title}</a>
          {it.source && <span style={{ color: '#aaa' }}> · {it.source}</span>}
        </div>
      ))}
    </div>
  );
}

// Standalone testing & enterprise news, separate from the territory cards.
// Pick a territory from the dropdown to see its news.
function NewsSection({ territories }) {
  const [selected, setSelected] = useState('');
  const current = territories.find(t => t.name === selected) || territories[0];

  useEffect(() => {
    if (!selected && territories.length) setSelected(territories[0].name);
  }, [territories, selected]);

  return (
    <div style={{ marginTop: 28, background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>Testing & enterprise news</div>
        {territories.length > 0 && (
          <select value={current?.name || ''} onChange={e => setSelected(e.target.value)}
            style={{ padding: '5px 8px', borderRadius: 6, border: '0.5px solid #e0e0dd', fontSize: 12 }}>
            {territories.map(t => <option key={(t.isState ? 'state:' : 'country:') + t.name} value={t.name}>{t.name}</option>)}
          </select>
        )}
      </div>
      {current ? <NewsList key={current.name} territoryName={current.name} /> : (
        <div style={{ fontSize: 12, color: '#bbb' }}>No territories yet</div>
      )}
    </div>
  );
}

function NewsList({ territoryName }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`${REGION_NEWS_URL}?region=${encodeURIComponent(territoryName)}`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    })
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d.error) { setErr(d.error); setItems([]); return; }
        setItems(d.items || []);
      })
      .catch(() => { if (!cancelled) { setErr('News unavailable'); setItems([]); } });
    return () => { cancelled = true; };
  }, [territoryName]);

  if (items === null) return <div style={{ fontSize: 12, color: '#bbb' }}>Loading news…</div>;
  if (items.length === 0) return <div style={{ fontSize: 12, color: '#bbb' }}>{err || 'No recent news for this region'}</div>;
  return items.slice(0, 6).map((it, i) => (
    <div key={i} style={{ fontSize: 12, padding: '6px 0', borderTop: '0.5px solid #f0f0ee' }}>
      <a href={it.link} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'none' }}>{it.title}</a>
      {it.source && <span style={{ color: '#aaa' }}> · {it.source}</span>}
    </div>
  ));
}

// "Lead overview". Rows are created automatically (by a database trigger)
// whenever a contact is marked Prospect. The SDR adds the Salesforce link and,
// per lead, the opportunities raised, whether it was won, and the revenue.
// Each SDR sees their own count vs. target; admins see every SDR and set targets.
const OPP_STAGES = ['First call done', 'POC', 'Trial', 'Negotiation', 'On hold'];

function LeadsPanel() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const isAdmin = profile?.role === 'admin';
  const [leads, setLeads] = useState(null);
  const [summary, setSummary] = useState(null); // [{owner_id, full_name, leads_count, target, total_opps, total_won, total_revenue}]
  const [targetDrafts, setTargetDrafts] = useState({});
  const [editingTargets, setEditingTargets] = useState({}); // owner_id -> true while admin edits its targets
  const [linkDrafts, setLinkDrafts] = useState({}); // id -> link text being typed
  const [editingLink, setEditingLink] = useState({}); // id -> true when changing an existing link
  const [savingId, setSavingId] = useState(null);
  const [msg, setMsg] = useState('');

  function loadSummary() {
    supabase.rpc('portfolio_lead_summary').then(({ data, error }) => {
      if (!error) setSummary(data || []);
    });
  }

  useEffect(() => {
    if (!user?.id) return;
    supabase.from('portfolio_leads').select('*')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => setLeads(data || []));
    loadSummary();
  }, [user?.id]);

  // targetDrafts[owner_id] = { leads, opps, won, revenue } as typed by the admin.
  function setDraft(ownerId, field, value) {
    setTargetDrafts(d => ({ ...d, [ownerId]: { ...(d[ownerId] || {}), [field]: value } }));
  }

  async function saveTargets(row) {
    const d = targetDrafts[row.owner_id] || {};
    const val = (field, current) => (d[field] === undefined || d[field] === '' ? (current ?? 0) : Number(d[field]));
    const vals = {
      leads: parseInt(val('leads', row.target), 10),
      opps: parseInt(val('opps', row.opps_target), 10),
      won: parseInt(val('won', row.won_target), 10),
      revenue: Number(val('revenue', row.revenue_target)),
    };
    if (Object.values(vals).some(v => Number.isNaN(v) || v < 0)) { setMsg('Enter valid targets (0 or more)'); return; }
    const { error } = await supabase.rpc('set_portfolio_target', {
      p_owner: row.owner_id, p_leads: vals.leads, p_opps: vals.opps, p_won: vals.won, p_revenue: vals.revenue,
    });
    if (error) { setMsg(error.message); return; }
    setMsg(`Targets saved for ${row.full_name || 'SDR'}`);
    setTargetDrafts(x => { const n = { ...x }; delete n[row.owner_id]; return n; });
    setEditingTargets(e => ({ ...e, [row.owner_id]: false }));
    loadSummary();
  }

  const mine = summary?.find(r => r.owner_id === user?.id);
  const myCount = mine?.leads_count ?? (leads ? leads.length : 0);
  const ratio = (actual, target) => (target ? Math.min(100, Math.round((Number(actual || 0) / Number(target)) * 100)) : 0);
  const metricRows = mine ? [
    { label: 'Leads generated', actual: mine.leads_count, target: mine.target, fmt: v => v },
    { label: 'Opportunities', actual: mine.total_opps, target: mine.opps_target, fmt: v => v },
    { label: 'Won', actual: mine.total_won, target: mine.won_target, fmt: v => v },
    { label: 'Won revenue', actual: mine.total_revenue, target: mine.revenue_target, fmt: v => `$${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}` },
  ] : [];

  async function saveLink(lead) {
    const link = (linkDrafts[lead.id] ?? '').trim();
    if (!link || link === lead.salesforce_link) { setEditingLink(e => ({ ...e, [lead.id]: false })); return; }
    setSavingId(lead.id);
    const { data, error } = await supabase.from('portfolio_leads')
      .update({ salesforce_link: link }).eq('id', lead.id).select().single();
    if (!error && data) {
      setLeads(ls => ls.map(l => (l.id === lead.id ? data : l)));
      setLinkDrafts(d => { const n = { ...d }; delete n[lead.id]; return n; });
      setEditingLink(e => ({ ...e, [lead.id]: false }));
    }
    setSavingId(null);
  }

  // Saves opportunities / won / revenue for one lead. Local state updates
  // immediately so the inputs stay responsive; the DB write happens here.
  async function saveLeadFields(lead, patch) {
    setLeads(ls => ls.map(l => (l.id === lead.id ? { ...l, ...patch } : l)));
    const { error } = await supabase.from('portfolio_leads').update(patch).eq('id', lead.id);
    if (error) setMsg(error.message);
    loadSummary();
  }

  const fmt = iso => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  const money = n => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  const inputStyle = { padding: '5px 8px', borderRadius: 6, border: '0.5px solid #e0e0dd', fontSize: 12 };

  return (
    <div style={{ marginTop: 28, background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#111', marginBottom: 2 }}>Lead overview</div>
      <div style={{ fontSize: 11, color: '#999', marginBottom: 10 }}>Added automatically when a contact is marked Prospect. Click a lead to open the contact.</div>

      {!isAdmin && (
        <div style={{ marginBottom: 14, padding: 12, borderRadius: 8, background: '#f8f8f6' }}>
          {metricRows.map(m => (
            <div key={m.label} style={{ padding: '6px 0', borderTop: '0.5px solid #ebebe8' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#555' }}>
                <span>{m.label}</span>
                <span>
                  <strong style={{ color: '#111' }}>{m.fmt(m.actual)}</strong>
                  <span style={{ color: '#888' }}> / {m.target != null && Number(m.target) > 0 ? m.fmt(m.target) : 'no target'}</span>
                </span>
              </div>
              {m.target != null && Number(m.target) > 0 && (
                <div style={{ marginTop: 5, height: 5, borderRadius: 3, background: '#e5e5e2', overflow: 'hidden' }}>
                  <div style={{ width: `${ratio(m.actual, m.target)}%`, height: '100%', background: ratio(m.actual, m.target) >= 100 ? '#16a34a' : '#2563eb' }} />
                </div>
              )}
            </div>
          ))}
          <div style={{ marginTop: 6, fontSize: 11, color: '#999' }}>Pipeline {money(mine?.total_pipeline)} · targets are set by your admin</div>
        </div>
      )}

      {isAdmin && summary && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#555', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 6 }}>SDR targets</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 1fr 1.1fr 0.6fr', gap: 8, fontSize: 11, color: '#888', padding: '4px 0' }}>
            <span>SDR</span><span>Leads (target)</span><span>Opps (target)</span><span>Won (target)</span><span>Won revenue (target)</span><span></span>
          </div>
          {summary.map(r => {
            const isEditing = !!editingTargets[r.owner_id];
            const d = targetDrafts[r.owner_id] || {};
            const cell = (actual, target, fmt) => (
              <span style={{ color: '#555' }}>{fmt(actual)} <span style={{ color: '#999' }}>({target != null && Number(target) > 0 ? fmt(target) : 'none'})</span></span>
            );
            const tInput = (field, placeholder, cur) => (
              <input type="number" min="0" placeholder={placeholder}
                value={d[field] ?? (cur ?? '')}
                onChange={e => setDraft(r.owner_id, field, e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', ...inputStyle }} />
            );
            return (
              <div key={r.owner_id} style={{ borderTop: '0.5px solid #f0f0ee', padding: '6px 0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 1fr 1.1fr 0.6fr', gap: 8, alignItems: 'center', fontSize: 12 }}>
                  <span style={{ color: '#111' }}>{r.full_name || 'SDR'}</span>
                  {cell(r.leads_count, r.target, v => v)}
                  {cell(r.total_opps, r.opps_target, v => v)}
                  {cell(r.total_won, r.won_target, v => v)}
                  {cell(r.total_revenue, r.revenue_target, money)}
                  <button onClick={() => setEditingTargets(e => ({ ...e, [r.owner_id]: !isEditing }))}
                    style={{ padding: '4px 8px', borderRadius: 6, fontSize: 11, border: '0.5px solid #e0e0dd', background: '#fff', cursor: 'pointer', color: '#333' }}>
                    {isEditing ? 'Close' : 'Targets'}
                  </button>
                </div>
                {isEditing && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr auto', gap: 8, alignItems: 'center', marginTop: 8 }}>
                    {tInput('leads', 'Leads', r.target)}
                    {tInput('opps', 'Opps', r.opps_target)}
                    {tInput('won', 'Won', r.won_target)}
                    {tInput('revenue', 'Won revenue $', r.revenue_target)}
                    <button onClick={() => saveTargets(r)}
                      style={{ padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: 'none', background: '#111', color: '#fff', cursor: 'pointer' }}>
                      Save
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {msg && <div style={{ fontSize: 11, color: '#555', marginTop: 6 }}>{msg}</div>}
        </div>
      )}

      {leads === null ? (
        <div style={{ fontSize: 12, color: '#bbb' }}>Loading leads…</div>
      ) : leads.length === 0 ? (
        <div style={{ fontSize: 12, color: '#bbb' }}>No leads generated yet</div>
      ) : leads.map(l => {
        const showInput = !l.salesforce_link || editingLink[l.id];
        return (
          <div key={l.id} style={{ display: 'grid', gridTemplateColumns: '1.3fr 1.2fr 0.6fr 1fr 0.9fr 0.5fr 0.8fr', gap: 10, alignItems: 'center', fontSize: 12, padding: '8px 0', borderTop: '0.5px solid #f0f0ee' }}>
            <div>
              <button onClick={() => l.contact_id && navigate(`/contacts/${l.contact_id}`)} disabled={!l.contact_id}
                style={{ background: 'none', border: 'none', padding: 0, cursor: l.contact_id ? 'pointer' : 'default', color: '#2563eb', fontWeight: 600, fontSize: 12, textAlign: 'left' }}>
                {l.lead_name}
              </button>
              <div style={{ color: '#999', fontSize: 11 }}>{fmt(l.created_at)}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {showInput ? (
                <input placeholder="Paste Salesforce link" value={linkDrafts[l.id] ?? ''}
                  onChange={e => setLinkDrafts(d => ({ ...d, [l.id]: e.target.value }))}
                  onBlur={() => saveLink(l)}
                  style={{ flex: 1, minWidth: 0, ...inputStyle }} />
              ) : (
                <>
                  <a href={l.salesforce_link} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'none', fontSize: 12 }}>Open in Salesforce ↗</a>
                  <button onClick={() => setEditingLink(e => ({ ...e, [l.id]: true }))}
                    style={{ background: 'none', border: 'none', color: '#888', fontSize: 11, cursor: 'pointer', padding: 0 }}>Edit</button>
                </>
              )}
              {savingId === l.id && <span style={{ fontSize: 11, color: '#999' }}>Saving…</span>}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#555', fontSize: 11 }}>
              <input type="checkbox" checked={!!l.is_opportunity}
                onChange={e => saveLeadFields(l, { is_opportunity: e.target.checked })} />
              Opportunity
            </label>
            {l.is_opportunity ? (
              <select value={l.opp_stage ?? ''} onChange={e => saveLeadFields(l, { opp_stage: e.target.value || null })}
                style={{ width: '100%', boxSizing: 'border-box', ...inputStyle }}>
                <option value="">Stage…</option>
                {OPP_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            ) : <span />}
            {l.is_opportunity ? (
              <input type="date" value={l.close_date ?? ''}
                onChange={e => saveLeadFields(l, { close_date: e.target.value || null })}
                style={{ width: '100%', boxSizing: 'border-box', ...inputStyle }} />
            ) : <span />}
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#555', fontSize: 11 }}>
              <input type="checkbox" checked={!!l.won}
                onChange={e => saveLeadFields(l, { won: e.target.checked })} />
              Won
            </label>
            <input type="number" min="0" placeholder="Revenue" value={l.revenue ?? 0}
              onChange={e => setLeads(ls => ls.map(x => (x.id === l.id ? { ...x, revenue: e.target.value } : x)))}
              onBlur={e => saveLeadFields(l, { revenue: Math.max(0, Number(e.target.value || 0) || 0) })}
              style={{ width: '100%', boxSizing: 'border-box', ...inputStyle }} />
          </div>
        );
      })}
    </div>
  );
}

// ─── Portfolio Overview ─────────────────────────────────────────────────────
// One card per state/country territory the signed-in rep owns accounts in.
// Each card answers "what's it like there right now" so a rep can judge
// whether it's a sane time to reach out, and whether something big (severe
// weather) is going on in that territory today that would affect the day-to
// day life of the people they're emailing.
//
// Time: computed client-side from the territory's IANA timezone -- no API.
// Weather: Open-Meteo (free, keyless) current conditions for the state/
// country capital.
// Alerts: National Weather Service active-alerts feed (US states only,
// keyless) -- severe weather warnings/watches currently in effect.

export default function PortfolioOverview() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [territories, setTerritories] = useState([]); // [{ name, isState, count }]

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const rows = [];
        let offset = 0;
        for (;;) {
          const { data, error: err } = await supabase
            .from('accounts')
            .select('hq_state, country')
            .eq('owner_id', user.id)
            .range(offset, offset + 999);
          if (err) throw err;
          rows.push(...(data || []));
          if (!data || data.length < 1000) break;
          offset += 1000;
        }
        const counts = {};
        rows.forEach(r => {
          const state = canonicalTerritoryName((r.hq_state || '').trim());
          const country = canonicalTerritoryName((r.country || '').trim());
          let key;
          if (state && US_STATES[state]) {
            // Recognized US state name.
            key = `state:${state}`;
          } else if (state) {
            // hq_state holds something that isn't a real US state -- most often a
            // country name typed into the wrong field. Bucket it by that value as
            // a country-type territory instead of mislabeling it "US state" and
            // leaving it permanently unmapped.
            key = `country:${state}`;
          } else if (country && country.toLowerCase() !== 'united states' && country.toLowerCase() !== 'usa' && country.toLowerCase() !== 'us') {
            key = `country:${country}`;
          } else {
            return; // no usable territory on this account
          }
          counts[key] = (counts[key] || 0) + 1;
        });
        // Only the territories assigned to this SDR (admin "Territories" table),
        // not every state/country that happens to appear on their accounts.
        const { data: assigned, error: aErr } = await supabase
          .from('territories').select('unit_type, unit_value').eq('owner_id', user.id);
        if (aErr) throw aErr;
        const list = (assigned || []).map(a => {
          const isState = a.unit_type === 'state';
          const name = canonicalTerritoryName(a.unit_value || '');
          return { name, isState, count: counts[(isState ? 'state:' : 'country:') + name] || 0 };
        }).sort((a, b) => a.name.localeCompare(b.name));
        if (!cancelled) setTerritories(list);
      } catch (e) {
        if (!cancelled) setError(e.message || String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (user?.id) load();
    return () => { cancelled = true; };
  }, [user?.id]);

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111', margin: 0 }}>Portfolio Overview</h1>
        <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>
          Local time, weather, and active severe-weather alerts for every territory in your book.
        </p>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', background: '#fee2e2', color: '#991b1b', borderRadius: 8, fontSize: 13, marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Hand-picked reading sits above the territory cards and well above the
          automated region news lower down: curated first, algorithmic second. */}
      <WorthReading />

      {loading ? (
        <div style={{ textAlign: 'center', padding: 48, color: '#aaa', fontSize: 14 }}>Loading your territories…</div>
      ) : territories.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 48, color: '#aaa', fontSize: 14 }}>
          No territories are assigned to you yet. Your admin assigns states and countries under Team Members → Territories.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          {territories.map(t => (
            <TerritoryCard key={(t.isState ? 'state:' : 'country:') + t.name} territory={t} />
          ))}
        </div>
      )}

      <NewsSection territories={territories} />
      <LeadsPanel />
    </div>
  );
}

// ─── One territory card ─────────────────────────────────────────────────────

function TerritoryCard({ territory }) {
  const { name, isState, count } = territory;
  const geo = isState ? US_STATES[name] : COUNTRIES[name];
  const [now, setNow] = useState(new Date());
  const [weather, setWeather] = useState(null);     // { tempF, code }
  const [weatherErr, setWeatherErr] = useState(false);
  const [alerts, setAlerts] = useState(null);        // array, or null while loading
  const [alertsErr, setAlertsErr] = useState(false);
  const timerRef = useRef(null);

  // Live clock -- re-render once a minute, no need for per-second ticking.
  useEffect(() => {
    timerRef.current = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timerRef.current);
  }, []);

  useEffect(() => {
    if (!geo) return;
    let cancelled = false;
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current_weather=true&temperature_unit=fahrenheit`)
      .then(r => r.ok ? r.json() : Promise.reject(new Error('weather fetch failed')))
      .then(d => {
        if (cancelled) return;
        const cw = d.current_weather;
        if (cw) setWeather({ tempF: Math.round(cw.temperature), code: cw.weathercode, windMph: Math.round(cw.windspeed) });
      })
      .catch(() => { if (!cancelled) setWeatherErr(true); });
    return () => { cancelled = true; };
  }, [geo?.lat, geo?.lon]);

  useEffect(() => {
    if (!geo || !isState) { setAlerts([]); return; }
    let cancelled = false;
    fetch(`https://api.weather.gov/alerts/active?area=${geo.abbr}`)
      .then(r => r.ok ? r.json() : Promise.reject(new Error('alerts fetch failed')))
      .then(d => {
        if (cancelled) return;
        const list = (d.features || []).map(f => ({
          event: f.properties?.event,
          severity: f.properties?.severity,
          headline: f.properties?.headline,
        }));
        setAlerts(list);
      })
      .catch(() => { if (!cancelled) setAlertsErr(true); });
    return () => { cancelled = true; };
  }, [geo?.abbr, isState]);

  const timeStr = geo
    ? new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: geo.tz }).format(now)
    : '—';
  const dateStr = geo
    ? new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: geo.tz }).format(now)
    : '';
  const [weatherLabel, weatherIcon] = weather ? (WEATHER_CODES[weather.code] || ['—', '🌡️']) : ['', ''];
  const hasAlerts = alerts && alerts.length > 0;

  return (
    <div style={{
      background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 12, padding: 16,
      boxShadow: hasAlerts ? '0 0 0 1.5px #fecaca' : 'none',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#111' }}>{name}</div>
          <div style={{ fontSize: 11, color: '#999', marginTop: 1 }}>
            {count} account{count === 1 ? '' : 's'} · {isState ? 'US state' : 'Country'}
          </div>
        </div>
        {weather && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 22, lineHeight: 1 }}>{weatherIcon}</div>
          </div>
        )}
      </div>

      {!geo ? (
        <div style={{ fontSize: 12, color: '#bbb', padding: '8px 0' }}>
          Time and weather aren't mapped for this territory yet.
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
            <span style={{ fontSize: 26, fontWeight: 700, color: '#111', fontVariantNumeric: 'tabular-nums' }}>{timeStr}</span>
            <span style={{ fontSize: 12, color: '#888' }}>{dateStr}</span>
          </div>
          <div style={{ fontSize: 12, color: '#888', marginBottom: 12 }}>
            {weather
              ? <>{weather.tempF}°F · {weatherLabel} · wind {weather.windMph} mph</>
              : weatherErr
                ? 'Weather unavailable right now'
                : 'Loading weather…'}
          </div>
        </>
      )}

      {/* Severe weather alerts -- the "big events affecting day-to-day life" signal */}
      {isState && geo && (
        <div style={{ borderTop: '0.5px solid #f0f0ee', paddingTop: 10 }}>
          {alerts === null && !alertsErr ? (
            <div style={{ fontSize: 11, color: '#bbb' }}>Checking for active alerts…</div>
          ) : alertsErr ? (
            <div style={{ fontSize: 11, color: '#bbb' }}>Couldn't load weather alerts</div>
          ) : hasAlerts ? (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#b91c1c', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.3 }}>
                ⚠ {alerts.length} active alert{alerts.length === 1 ? '' : 's'}
              </div>
              {alerts.slice(0, 3).map((a, i) => (
                <div key={i} style={{ fontSize: 12, color: '#7f1d1d', marginBottom: 4 }}>
                  <strong>{a.event}</strong>{a.severity ? ` (${a.severity})` : ''}
                </div>
              ))}
              {alerts.length > 3 && (
                <div style={{ fontSize: 11, color: '#b91c1c' }}>+{alerts.length - 3} more</div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 11, color: '#16a34a' }}>✓ No active weather alerts</div>
          )}
        </div>
      )}

    </div>
  );
}
