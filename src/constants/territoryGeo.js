// Geo lookup for the Portfolio Overview page: maps a territory name (as
// stored in accounts.hq_state for US states, or accounts.country for
// everything else) to a timezone + representative coordinates (state/country
// capital) used for the live clock and weather widgets, plus a 2-letter
// state code used to query NWS active weather alerts (US only).
//
// Multi-timezone states use the zone of their capital/largest population
// center -- this is a dashboard convenience, not a legal/precise mapping.

export const US_STATES = {
  'Alabama':        { abbr: 'AL', tz: 'America/Chicago',            lat: 32.3792,  lon: -86.3077 },
  'Alaska':         { abbr: 'AK', tz: 'America/Anchorage',          lat: 58.3019,  lon: -134.4197 },
  'Arizona':        { abbr: 'AZ', tz: 'America/Phoenix',            lat: 33.4484,  lon: -112.0740 },
  'Arkansas':       { abbr: 'AR', tz: 'America/Chicago',            lat: 34.7465,  lon: -92.2896 },
  'California':     { abbr: 'CA', tz: 'America/Los_Angeles',        lat: 38.5816,  lon: -121.4944 },
  'Colorado':       { abbr: 'CO', tz: 'America/Denver',             lat: 39.7392,  lon: -104.9903 },
  'Connecticut':    { abbr: 'CT', tz: 'America/New_York',           lat: 41.7637,  lon: -72.6851 },
  'Delaware':       { abbr: 'DE', tz: 'America/New_York',           lat: 39.1582,  lon: -75.5244 },
  'Florida':        { abbr: 'FL', tz: 'America/New_York',           lat: 30.4383,  lon: -84.2807 },
  'Georgia':        { abbr: 'GA', tz: 'America/New_York',           lat: 33.7490,  lon: -84.3880 },
  'Hawaii':         { abbr: 'HI', tz: 'Pacific/Honolulu',           lat: 21.3069,  lon: -157.8583 },
  'Idaho':          { abbr: 'ID', tz: 'America/Denver',             lat: 43.6150,  lon: -116.2023 },
  'Illinois':       { abbr: 'IL', tz: 'America/Chicago',            lat: 39.7817,  lon: -89.6501 },
  'Indiana':        { abbr: 'IN', tz: 'America/Indiana/Indianapolis', lat: 39.7684, lon: -86.1581 },
  'Iowa':           { abbr: 'IA', tz: 'America/Chicago',            lat: 41.5868,  lon: -93.6250 },
  'Kansas':         { abbr: 'KS', tz: 'America/Chicago',            lat: 39.0473,  lon: -95.6752 },
  'Kentucky':       { abbr: 'KY', tz: 'America/New_York',           lat: 38.2009,  lon: -84.8733 },
  'Louisiana':      { abbr: 'LA', tz: 'America/Chicago',            lat: 30.4515,  lon: -91.1871 },
  'Maine':          { abbr: 'ME', tz: 'America/New_York',           lat: 44.3106,  lon: -69.7795 },
  'Maryland':       { abbr: 'MD', tz: 'America/New_York',           lat: 38.9784,  lon: -76.4922 },
  'Massachusetts':  { abbr: 'MA', tz: 'America/New_York',           lat: 42.3601,  lon: -71.0589 },
  'Michigan':       { abbr: 'MI', tz: 'America/Detroit',            lat: 42.7325,  lon: -84.5555 },
  'Minnesota':      { abbr: 'MN', tz: 'America/Chicago',            lat: 44.9537,  lon: -93.0900 },
  'Mississippi':    { abbr: 'MS', tz: 'America/Chicago',            lat: 32.2988,  lon: -90.1848 },
  'Missouri':       { abbr: 'MO', tz: 'America/Chicago',            lat: 38.5767,  lon: -92.1735 },
  'Montana':        { abbr: 'MT', tz: 'America/Denver',             lat: 46.5891,  lon: -112.0391 },
  'Nebraska':       { abbr: 'NE', tz: 'America/Chicago',            lat: 40.8136,  lon: -96.7026 },
  'Nevada':         { abbr: 'NV', tz: 'America/Los_Angeles',        lat: 39.1638,  lon: -119.7674 },
  'New Hampshire':  { abbr: 'NH', tz: 'America/New_York',           lat: 43.2081,  lon: -71.5376 },
  'New Jersey':     { abbr: 'NJ', tz: 'America/New_York',           lat: 40.2206,  lon: -74.7597 },
  'New Mexico':     { abbr: 'NM', tz: 'America/Denver',             lat: 35.6870,  lon: -105.9378 },
  'New York':       { abbr: 'NY', tz: 'America/New_York',           lat: 42.6526,  lon: -73.7562 },
  'North Carolina': { abbr: 'NC', tz: 'America/New_York',           lat: 35.7796,  lon: -78.6382 },
  'North Dakota':   { abbr: 'ND', tz: 'America/Chicago',            lat: 46.8083,  lon: -100.7837 },
  'Ohio':           { abbr: 'OH', tz: 'America/New_York',           lat: 39.9612,  lon: -82.9988 },
  'Oklahoma':       { abbr: 'OK', tz: 'America/Chicago',            lat: 35.4676,  lon: -97.5164 },
  'Oregon':         { abbr: 'OR', tz: 'America/Los_Angeles',        lat: 44.9429,  lon: -123.0351 },
  'Pennsylvania':   { abbr: 'PA', tz: 'America/New_York',           lat: 40.2732,  lon: -76.8867 },
  'Rhode Island':   { abbr: 'RI', tz: 'America/New_York',           lat: 41.8240,  lon: -71.4128 },
  'South Carolina': { abbr: 'SC', tz: 'America/New_York',           lat: 34.0007,  lon: -81.0348 },
  'South Dakota':   { abbr: 'SD', tz: 'America/Chicago',            lat: 44.3683,  lon: -100.3510 },
  'Tennessee':      { abbr: 'TN', tz: 'America/Chicago',            lat: 36.1627,  lon: -86.7816 },
  'Texas':          { abbr: 'TX', tz: 'America/Chicago',            lat: 30.2672,  lon: -97.7431 },
  'Utah':           { abbr: 'UT', tz: 'America/Denver',             lat: 40.7608,  lon: -111.8910 },
  'Vermont':        { abbr: 'VT', tz: 'America/New_York',           lat: 44.2601,  lon: -72.5754 },
  'Virginia':       { abbr: 'VA', tz: 'America/New_York',           lat: 37.5407,  lon: -77.4360 },
  'Washington':     { abbr: 'WA', tz: 'America/Los_Angeles',        lat: 47.0379,  lon: -122.9007 },
  'West Virginia':  { abbr: 'WV', tz: 'America/New_York',           lat: 38.3498,  lon: -81.6326 },
  'Wisconsin':      { abbr: 'WI', tz: 'America/Chicago',            lat: 43.0731,  lon: -89.4012 },
  'Wyoming':        { abbr: 'WY', tz: 'America/Denver',             lat: 41.1400,  lon: -104.8202 },
  'District of Columbia': { abbr: 'DC', tz: 'America/New_York',     lat: 38.9072,  lon: -77.0369 },
};

// Non-US territories (accounts.country). Capital-city coordinates; no NWS
// alert coverage outside the US, so the alerts panel is skipped for these.
export const COUNTRIES = {
  'India':                { tz: 'Asia/Kolkata',      lat: 28.6139,  lon: 77.2090 },
  'United Kingdom':        { tz: 'Europe/London',      lat: 51.5074,  lon: -0.1278 },
  'Canada':                { tz: 'America/Toronto',    lat: 45.4215,  lon: -75.6972 },
  'Australia':             { tz: 'Australia/Sydney',   lat: -35.2809, lon: 149.1300 },
  'Germany':               { tz: 'Europe/Berlin',      lat: 52.5200,  lon: 13.4050 },
  'France':                { tz: 'Europe/Paris',       lat: 48.8566,  lon: 2.3522 },
  'Singapore':             { tz: 'Asia/Singapore',     lat: 1.3521,   lon: 103.8198 },
  'United Arab Emirates':  { tz: 'Asia/Dubai',         lat: 24.4539,  lon: 54.3773 },
  'Ireland':               { tz: 'Europe/Dublin',      lat: 53.3498,  lon: -6.2603 },
  'Netherlands':           { tz: 'Europe/Amsterdam',   lat: 52.3676,  lon: 4.9041 },
  'Japan':                 { tz: 'Asia/Tokyo',         lat: 35.6762,  lon: 139.6503 },
  'Brazil':                { tz: 'America/Sao_Paulo',  lat: -15.8267, lon: -47.9218 },
  'Mexico':                { tz: 'America/Mexico_City',lat: 19.4326,  lon: -99.1332 },
  'New Zealand':           { tz: 'Pacific/Auckland',   lat: -41.2865, lon: 174.7762 },
  'South Africa':          { tz: 'Africa/Johannesburg',lat: -25.7479, lon: 28.2293 },
  'Spain':                 { tz: 'Europe/Madrid',      lat: 40.4168,  lon: -3.7038 },
  'Switzerland':           { tz: 'Europe/Zurich',      lat: 46.9480,  lon: 7.4474 },
  'Finland':               { tz: 'Europe/Helsinki',    lat: 60.1699,  lon: 24.9384 },
  'Denmark':               { tz: 'Europe/Copenhagen',  lat: 55.6761,  lon: 12.5683 },
  'Poland':                { tz: 'Europe/Warsaw',      lat: 52.2297,  lon: 21.0122 },
};

// Aliases for territory names that mean the same place but get typed/CSV-imported
// differently (e.g. "USA" vs "United States", "D.C." vs "District of Columbia").
// Looked up before falling back to the raw name.
export const TERRITORY_ALIASES = {
  'usa': 'United States',
  'us': 'United States',
  'u.s.': 'United States',
  'u.s.a.': 'United States',
  'd.c.': 'District of Columbia',
  'dc': 'District of Columbia',
  'washington dc': 'District of Columbia',
  'washington d.c.': 'District of Columbia',
};

// Open-Meteo weather codes -> short label + emoji, trimmed to the common cases.
export const WEATHER_CODES = {
  0: ['Clear sky', '☀️'], 1: ['Mainly clear', '🌤️'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁️'],
  45: ['Fog', '🌫️'], 48: ['Fog', '🌫️'],
  51: ['Light drizzle', '🌦️'], 53: ['Drizzle', '🌦️'], 55: ['Heavy drizzle', '🌦️'],
  61: ['Light rain', '🌧️'], 63: ['Rain', '🌧️'], 65: ['Heavy rain', '🌧️'],
  66: ['Freezing rain', '🌧️'], 67: ['Freezing rain', '🌧️'],
  71: ['Light snow', '🌨️'], 73: ['Snow', '🌨️'], 75: ['Heavy snow', '❄️'], 77: ['Snow grains', '🌨️'],
  80: ['Rain showers', '🌦️'], 81: ['Rain showers', '🌦️'], 82: ['Violent rain showers', '⛈️'],
  85: ['Snow showers', '🌨️'], 86: ['Snow showers', '🌨️'],
  95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm w/ hail', '⛈️'], 99: ['Thunderstorm w/ hail', '⛈️'],
};

// Every US state (plus DC), for admin UI dropdowns -- derived from US_STATES so
// it can never drift out of sync with the geo table above.
export const ALL_US_STATES = Object.keys(US_STATES).sort();

// Every country in the world (ISO 3166-1 common names), for admin UI dropdowns.
// Deliberately NOT limited to the ~15 entries in COUNTRIES above -- an admin
// needs to be able to assign a territory to an owner before any account
// exists there yet. A country picked here that isn't in COUNTRIES will just
// show "time and weather aren't mapped yet" on the Portfolio Overview page,
// same as any other unmapped value.
export const ALL_COUNTRIES = [
  'Afghanistan','Albania','Algeria','Andorra','Angola','Antigua and Barbuda','Argentina','Armenia',
  'Australia','Austria','Azerbaijan','Bahamas','Bahrain','Bangladesh','Barbados','Belarus','Belgium',
  'Belize','Benin','Bhutan','Bolivia','Bosnia and Herzegovina','Botswana','Brazil','Brunei','Bulgaria',
  'Burkina Faso','Burundi','Cabo Verde','Cambodia','Cameroon','Canada','Central African Republic','Chad',
  'Chile','China','Colombia','Comoros','Congo (Brazzaville)','Congo (Kinshasa)','Costa Rica',
  "Cote d'Ivoire",'Croatia','Cuba','Cyprus','Czechia','Denmark','Djibouti','Dominica',
  'Dominican Republic','Ecuador','Egypt','El Salvador','Equatorial Guinea','Eritrea','Estonia','Eswatini',
  'Ethiopia','Fiji','Finland','France','Gabon','Gambia','Georgia','Germany','Ghana','Greece','Grenada',
  'Guatemala','Guinea','Guinea-Bissau','Guyana','Haiti','Honduras','Hungary','Iceland','India','Indonesia',
  'Iran','Iraq','Ireland','Israel','Italy','Jamaica','Japan','Jordan','Kazakhstan','Kenya','Kiribati',
  'Kosovo','Kuwait','Kyrgyzstan','Laos','Latvia','Lebanon','Lesotho','Liberia','Libya','Liechtenstein',
  'Lithuania','Luxembourg','Madagascar','Malawi','Malaysia','Maldives','Mali','Malta',
  'Marshall Islands','Mauritania','Mauritius','Mexico','Micronesia','Moldova','Monaco','Mongolia',
  'Montenegro','Morocco','Mozambique','Myanmar','Namibia','Nauru','Nepal','Netherlands','New Zealand',
  'Nicaragua','Niger','Nigeria','North Korea','North Macedonia','Norway','Oman','Pakistan','Palau',
  'Palestine','Panama','Papua New Guinea','Paraguay','Peru','Philippines','Poland','Portugal','Qatar',
  'Romania','Russia','Rwanda','Saint Kitts and Nevis','Saint Lucia','Saint Vincent and the Grenadines',
  'Samoa','San Marino','Sao Tome and Principe','Saudi Arabia','Senegal','Serbia','Seychelles',
  'Sierra Leone','Singapore','Slovakia','Slovenia','Solomon Islands','Somalia','South Africa',
  'South Korea','South Sudan','Spain','Sri Lanka','Sudan','Suriname','Sweden','Switzerland','Syria',
  'Taiwan','Tajikistan','Tanzania','Thailand','Timor-Leste','Togo','Tonga','Trinidad and Tobago',
  'Tunisia','Turkey','Turkmenistan','Tuvalu','Uganda','Ukraine','United Arab Emirates',
  'United Kingdom','United States','Uruguay','Uzbekistan','Vanuatu','Vatican City','Venezuela',
  'Vietnam','Yemen','Zambia','Zimbabwe',
];

// Resolve a raw territory string to its canonical name (e.g. "D.C." -> "District
// of Columbia", "USA" -> "United States"), or return it unchanged if there's no
// alias for it.
export function canonicalTerritoryName(name) {
  if (!name) return name;
  const alias = TERRITORY_ALIASES[name.trim().toLowerCase()];
  return alias || name;
}

export function lookupTerritory(name, isState) {
  if (!name) return null;
  const table = isState ? US_STATES : COUNTRIES;
  return table[name] || null;
}

// Countries we slice into regions when assigning territories. Everything else
// is assigned whole. A country appears here because the business works it at
// region level -- not because the account data is complete; a region with no
// accounts yet is still a legitimate thing to assign.
export const REGIONS_BY_COUNTRY = {
  'United States': ALL_US_STATES,
  'Canada': [
    'Alberta','British Columbia','Manitoba','New Brunswick','Newfoundland and Labrador',
    'Northwest Territories','Nova Scotia','Nunavut','Ontario','Prince Edward Island',
    'Quebec','Saskatchewan','Yukon',
  ],
  'Australia': [
    'Australian Capital Territory','New South Wales','Northern Territory','Queensland',
    'South Australia','Tasmania','Victoria','Western Australia',
  ],
  'India': [
    'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat',
    'Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra',
    'Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim',
    'Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  ],
};

export const COUNTRIES_WITH_REGIONS = Object.keys(REGIONS_BY_COUNTRY);
