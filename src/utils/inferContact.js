/**
 * Auto-infer persona and pitch_type from a contact's title and optional industry.
 * Returns only non-null values — caller decides whether to overwrite existing data.
 */

// Persona is read off the designation in two parts — what the person works on
// (quality, automation, devops/architecture, engineering) and how senior they
// are — rather than from a list of exact job titles, because no two companies
// spell the same job the same way.
const SENIORITY = /\b(vp|svp|evp|avp|vice president|head|director|manager|lead|leader|principal|chief)\b/;
const ARCHITECT = /\barchitect\b/;
const QUALITY   = /\b(qa|qe|quality|test|testing|sdet|validation)\b/;
const AUTOMATION= /\b(automation|sdet)\b/;
const DEVOPS    = /\b(devops|dev ops|sre|site reliability|platform engineering|cloud|infrastructure|transformation|modernization|modernisation)\b/;
const ENGINEERING = /\b(engineering|development|software|technology|technical|it|application|applications|product|digital)\b/;
const PRACTITIONER = /\b(engineer|developer|analyst|tester|consultant|specialist|programmer|administrator|associate|sdet|intern)\b/;

// Platform / packaged-app signals. A contact can carry more than one, so every
// rule is tested rather than stopping at the first hit. Aliases matter: an
// Apollo or ZoomInfo export writes "SFDC", "S/4HANA" or "D365" far more often
// than the tidy product name.
const PITCH_TYPE_RULES = [
  { pattern: /\b(salesforce|sales\s?force|sfdc|force\.com|sales cloud|service cloud|apex)\b/i, pitch_type: 'Salesforce' },
  { pattern: /\b(sap|s\/?4\s?hana|ecc|successfactors|ariba|fiori)\b/i, pitch_type: 'SAP' },
  { pattern: /\b(oracle|peoplesoft|jd edwards|jde|e-?business suite|ebs|netsuite)\b/i, pitch_type: 'Oracle' },
  { pattern: /\b(servicenow|service\s?now)\b/i, pitch_type: 'ServiceNow' },
  { pattern: /\bworkday\b/i, pitch_type: 'Workday' },
  { pattern: /\b(ms ?dynamics|microsoft dynamics|dynamics ?365|d365|dynamics)\b/i, pitch_type: 'MS Dynamics' },
  { pattern: /\b(pega|pegasystems)\b/i, pitch_type: 'Pega' },
  { pattern: /\bncino\b/i, pitch_type: 'nCino' },
  { pattern: /\bcoupa\b/i, pitch_type: 'Coupa' },
];

export function inferPersona(title) {
  if (!title) return null;
  // Normalize punctuation and spacing so "Sr. QA Mgr / Automation" reads the
  // same as "Senior QA Manager, Automation".
  const t = ' ' + String(title).toLowerCase()
    .replace(/[._/|,&()–—-]+/g, ' ')
    .replace(/\bmgr\b/g, 'manager').replace(/\bsr\b/g, 'senior').replace(/\bdir\b/g, 'director')
    .replace(/\s+/g, ' ').trim() + ' ';

  // The C-suite buys the business case, whatever function it sits over.
  if (/\b(chief [a-z]+ officer|cio|cto|cdo|ciso|cfo|ceo|coo|president|evp)\b/.test(t)) {
    return 'Executive / Economic Buyer';
  }

  const senior    = SENIORITY.test(t);
  const architect = ARCHITECT.test(t);
  const quality   = QUALITY.test(t);

  // Automation owners and test architects are the hands-on technical authority.
  if ((AUTOMATION.test(t) || (quality && architect)) && (senior || architect)) {
    return 'Automation / Technical Expert';
  }
  if (quality && senior) return 'QA / Quality Leader';
  if (DEVOPS.test(t) || architect) return 'DevOps / Transformation / Architecture';
  if (ENGINEERING.test(t) && senior) return 'Engineering Leader';
  if (PRACTITIONER.test(t)) return 'Practitioner / End User';
  if (senior) return 'Engineering Leader';
  return null;
}

// Every platform mentioned anywhere in the supplied text, in the canonical
// casing the pickers and badges use. Pass as much context as you have —
// job title, tech-stack column, pitch notes. Company name is deliberately
// NOT a good input: someone working at Oracle is not an Oracle pitch.
export function inferPitchTypes(...texts) {
  const text = texts.filter(Boolean).join(' ');
  if (!text.trim()) return [];
  const out = [];
  for (const rule of PITCH_TYPE_RULES) {
    if (rule.pattern.test(text) && !out.includes(rule.pitch_type)) out.push(rule.pitch_type);
  }
  return out;
}

export function inferPitchType(title, industry) {
  return inferPitchTypes(title, industry)[0] || null;
}

export function inferFromTitle(title, industry) {
  const types = inferPitchTypes(title, industry);
  return {
    persona: inferPersona(title),
    pitch_type: types[0] || null,
    pitch_types: types,
  };
}
