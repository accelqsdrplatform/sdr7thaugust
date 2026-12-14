// Fills in what the domain already knows. Reps are asked for a website on every
// account, so country, state, industry and size shouldn't also be typed by hand —
// blank geography is what makes an account invisible to territory routing.
// Only empty columns are written: anything a human entered is left alone.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Apollo's industry labels mapped onto the GICS list the platform uses. Values
// with no confident match return null and are left for a human, rather than
// polluting the industry filter with a one-off string.
const INDUSTRY_MAP: Record<string, string> = {
  'information technology & services': 'IT Services',
  'computer software': 'Software',
  'internet': 'Software',
  'computer & network security': 'Software',
  'banking': 'Banks',
  'financial services': 'Financial Services',
  'insurance': 'Insurance',
  'capital markets': 'Capital Markets',
  'investment banking': 'Capital Markets',
  'investment management': 'Capital Markets',
  'hospital & health care': 'Health Care Providers & Services',
  'pharmaceuticals': 'Pharmaceuticals',
  'biotechnology': 'Biotechnology',
  'medical devices': 'Health Care Equipment & Supplies',
  'retail': 'Specialty Retail',
  'supermarkets': 'Consumer Staples Distribution & Retail',
  'consumer goods': 'Household Durables',
  'food & beverages': 'Food Products',
  'food production': 'Food Products',
  'automotive': 'Automobiles',
  'airlines/aviation': 'Passenger Airlines',
  'telecommunications': 'Diversified Telecommunication Services',
  'wireless': 'Wireless Telecommunication Services',
  'oil & energy': 'Oil, Gas & Consumable Fuels',
  'utilities': 'Electric Utilities',
  'mining & metals': 'Metals & Mining',
  'construction': 'Construction & Engineering',
  'civil engineering': 'Construction & Engineering',
  'machinery': 'Machinery',
  'industrial automation': 'Machinery',
  'electrical/electronic manufacturing': 'Electronic Equipment, Instruments & Components',
  'semiconductors': 'Semiconductors & Semiconductor Equipment',
  'logistics & supply chain': 'Air Freight & Logistics',
  'transportation/trucking/railroad': 'Ground Transportation',
  'real estate': 'Real Estate Management & Development',
  'management consulting': 'Professional Services',
  'staffing & recruiting': 'Professional Services',
  'accounting': 'Professional Services',
  'legal services': 'Professional Services',
  'higher education': 'Diversified Consumer Services',
  'education management': 'Diversified Consumer Services',
  'government administration': 'Professional Services',
  'defense & space': 'Aerospace & Defense',
  'aviation & aerospace': 'Aerospace & Defense',
  'hospitality': 'Hotels, Restaurants & Leisure',
  'restaurants': 'Hotels, Restaurants & Leisure',
  'leisure, travel & tourism': 'Hotels, Restaurants & Leisure',
  'apparel & fashion': 'Textiles, Apparel & Luxury Goods',
  'chemicals': 'Chemicals',
  'paper & forest products': 'Paper & Forest Products',
  'packaging & containers': 'Containers & Packaging',
  'media production': 'Media',
  'broadcast media': 'Media',
  'marketing & advertising': 'Media',
};

function mapIndustry(raw: unknown): string | null {
  if (!raw) return null;
  return INDUSTRY_MAP[String(raw).trim().toLowerCase()] ?? null;
}

function domainOf(website: unknown): string | null {
  if (!website) return null;
  let s = String(website).trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].split('?')[0];
  return s.includes('.') ? s : null;
}

// Only fills a column that is currently empty.
function fillBlank(target: Record<string, unknown>, current: unknown, key: string, value: unknown) {
  if (value === null || value === undefined || value === '') return;
  if (current === null || current === undefined || String(current).trim() === '') {
    target[key] = value;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: userData } = await admin.auth.getUser(token);
    const user = userData?.user;
    if (!user) return json({ error: 'not signed in' }, 401);

    const { data: me } = await admin.from('org_hierarchy')
      .select('role').eq('user_id', user.id).maybeSingle();
    if (!me) return json({ error: 'not allowed' }, 403);
    const isAdmin = me.role === 'admin';

    const body = await req.json().catch(() => ({}));
    const accountIds: string[] = Array.isArray(body.account_ids) ? body.account_ids : [];
    const limit = Math.min(Number(body.limit) || 100, 500);
    const scope = body.scope === 'all' && isAdmin ? 'all' : 'mine';

    let q = admin.from('accounts')
      .select('id, name, website, country, hq_state, hq_city, industry, employee_count, annual_revenue, linkedin_url, description, owner_id');

    if (accountIds.length > 0) {
      q = q.in('id', accountIds.slice(0, 500));
    } else {
      // Nothing named: work through the accounts the rules can't see — no country.
      q = q.or('country.is.null,country.eq.').limit(limit);
    }
    if (scope === 'mine') q = q.eq('owner_id', user.id);

    const { data: accounts, error: accErr } = await q;
    if (accErr) return json({ error: accErr.message }, 500);
    if (!accounts || accounts.length === 0) return json({ enriched: 0, skipped: 0, no_match: 0, accounts: [] });

    const { data: setting } = await admin.from('org_settings')
      .select('value').eq('key', 'apollo_api_key').single();
    if (!setting?.value) return json({ error: 'Apollo API key not configured. Add it in Settings.' }, 400);

    const withDomain = accounts
      .map((a) => ({ a, domain: domainOf(a.website) }))
      .filter((x) => x.domain) as { a: Record<string, unknown>; domain: string }[];

    const noDomain = accounts.length - withDomain.length;
    let enriched = 0, noMatch = 0, unchanged = 0;
    const report: Record<string, unknown>[] = [];

    // Apollo takes up to 10 domains per bulk call.
    for (let i = 0; i < withDomain.length; i += 10) {
      const batch = withDomain.slice(i, i + 10);
      const params = batch.map((b) => 'domains[]=' + encodeURIComponent(b.domain)).join('&');

      const res = await fetch('https://api.apollo.io/api/v1/organizations/bulk_enrich?' + params, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'X-Api-Key': setting.value },
      });

      if (!res.ok) {
        const text = await res.text();
        return json({ error: 'Apollo error ' + res.status + ': ' + text, enriched }, res.status);
      }

      const payload = await res.json();
      const orgs: Record<string, unknown>[] = payload.organizations || [];
      const byDomain = new Map<string, Record<string, unknown>>();
      for (const o of orgs) {
        const d = domainOf(o.primary_domain || o.website_url);
        if (d) byDomain.set(d, o);
      }

      for (const { a, domain } of batch) {
        const org = byDomain.get(domain);
        if (!org) { noMatch++; report.push({ id: a.id, name: a.name, result: 'no match' }); continue; }

        const patch: Record<string, unknown> = {};
        fillBlank(patch, a.country,        'country',        org.country);
        fillBlank(patch, a.hq_state,       'hq_state',       org.state);
        fillBlank(patch, a.hq_city,        'hq_city',        org.city);
        fillBlank(patch, a.industry,       'industry',       mapIndustry(org.industry));
        fillBlank(patch, a.employee_count, 'employee_count', org.estimated_num_employees);
        fillBlank(patch, a.annual_revenue, 'annual_revenue', org.annual_revenue);
        fillBlank(patch, a.linkedin_url,   'linkedin_url',   org.linkedin_url);
        fillBlank(patch, a.description,    'description',    org.short_description);

        if (Object.keys(patch).length === 0) {
          unchanged++; report.push({ id: a.id, name: a.name, result: 'already complete' }); continue;
        }

        patch.updated_at = new Date().toISOString();
        const { error: upErr } = await admin.from('accounts').update(patch).eq('id', a.id);
        if (upErr) { report.push({ id: a.id, name: a.name, result: 'error: ' + upErr.message }); continue; }

        enriched++;
        report.push({ id: a.id, name: a.name, result: 'filled', fields: Object.keys(patch).filter((k) => k !== 'updated_at') });
      }
    }

    return json({ enriched, no_match: noMatch, already_complete: unchanged, no_website: noDomain, accounts: report });
  } catch (e) {
    console.error('enrich-accounts error:', e);
    return json({ error: String(e) }, 500);
  }
});
