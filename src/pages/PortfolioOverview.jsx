import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { US_STATES, COUNTRIES, WEATHER_CODES, canonicalTerritoryName } from '../constants/territoryGeo';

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

function LeadsPanel({ territory }) {
  const { user } = useAuth();
  const [leads, setLeads] = useState([]);
  const [form, setForm] = useState({ lead_name: '', salesforce_link: '' });
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    supabase.from('portfolio_leads').select('*')
      .eq('owner_id', user.id)
      .eq('territory_type', territory.isState ? 'state' : 'country')
      .eq('territory_name', territory.name)
      .order('created_at', { ascending: false })
      .then(({ data }) => setLeads(data || []));
  }, [open, territory.name, territory.isState, user.id]);

  async function addLead() {
    if (!form.lead_name.trim()) return;
    setSaving(true);
    const { data, error } = await supabase.from('portfolio_leads').insert({
      owner_id: user.id,
      territory_type: territory.isState ? 'state' : 'country',
      territory_name: territory.name,
      lead_name: form.lead_name.trim(),
      salesforce_link: form.salesforce_link.trim() || null,
    }).select().single();
    if (!error && data) {
      setLeads(l => [data, ...l]);
      setForm({ lead_name: '', salesforce_link: '' });
    }
    setSaving(false);
  }

  return (
    <div style={{ borderTop: '0.5px solid #f0f0ee', paddingTop: 10, marginTop: 10 }}>
      <button onClick={() => setOpen(o => !o)} style={{ fontSize: 11, fontWeight: 700, color: '#555', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textTransform: 'uppercase', letterSpacing: 0.3 }}>
        Leads created {open ? '▴' : '▾'}
      </button>
      {open && (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <input placeholder="Lead / company name" value={form.lead_name}
              onChange={e => setForm(f => ({ ...f, lead_name: e.target.value }))}
              style={{ flex: 1, padding: '5px 8px', borderRadius: 6, border: '0.5px solid #e0e0dd', fontSize: 12 }} />
            <input placeholder="Salesforce link" value={form.salesforce_link}
              onChange={e => setForm(f => ({ ...f, salesforce_link: e.target.value }))}
              style={{ flex: 1, padding: '5px 8px', borderRadius: 6, border: '0.5px solid #e0e0dd', fontSize: 12 }} />
            <button onClick={addLead} disabled={saving || !form.lead_name.trim()}
              style={{ padding: '5px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: 'none', background: '#111', color: '#fff', cursor: 'pointer' }}>
              Add
            </button>
          </div>
          {leads.length === 0 ? (
            <div style={{ fontSize: 11, color: '#bbb' }}>No leads created in this territory yet</div>
          ) : leads.map(l => (
            <div key={l.id} style={{ fontSize: 12, marginBottom: 4 }}>
              {l.salesforce_link
                ? <a href={l.salesforce_link} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'none' }}>{l.lead_name}</a>
                : <span style={{ color: '#111' }}>{l.lead_name}</span>}
            </div>
          ))}
        </div>
      )}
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
        const list = Object.entries(counts).map(([key, count]) => {
          const [kind, name] = key.split(/:(.+)/);
          return { name, isState: kind === 'state', count };
        }).sort((a, b) => b.count - a.count);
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

      {loading ? (
        <div style={{ textAlign: 'center', padding: 48, color: '#aaa', fontSize: 14 }}>Loading your territories…</div>
      ) : territories.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 48, color: '#aaa', fontSize: 14 }}>
          No state or country is set on any of your accounts yet — add one from the Accounts page and it'll show up here.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          {territories.map(t => (
            <TerritoryCard key={(t.isState ? 'state:' : 'country:') + t.name} territory={t} />
          ))}
        </div>
      )}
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

      <NewsPanel territoryName={name} />
      <LeadsPanel territory={territory} />
    </div>
  );
}
