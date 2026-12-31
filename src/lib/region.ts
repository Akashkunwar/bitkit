/**
 * The country the device is set up for, worked out on the device and sent
 * nowhere. The clock comes first: many phones and computers in India speak
 * "English (United States)", but their time zone is Kolkata.
 */

const ZONES: Record<string, string> = {
  IN: 'Asia/Kolkata Asia/Calcutta',
  PK: 'Asia/Karachi',
  BD: 'Asia/Dhaka Asia/Dacca',
  NP: 'Asia/Kathmandu Asia/Katmandu',
  LK: 'Asia/Colombo',
  AE: 'Asia/Dubai',
  SA: 'Asia/Riyadh',
  SG: 'Asia/Singapore Singapore',
  GB: 'Europe/London Europe/Belfast GB',
  CH: 'Europe/Zurich Europe/Busingen',
  IE: 'Europe/Dublin',
  DE: 'Europe/Berlin',
  FR: 'Europe/Paris',
  ES: 'Europe/Madrid Atlantic/Canary Africa/Ceuta',
  IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam',
  BE: 'Europe/Brussels',
  AT: 'Europe/Vienna',
  PT: 'Europe/Lisbon Atlantic/Madeira Atlantic/Azores',
  GR: 'Europe/Athens',
  FI: 'Europe/Helsinki',
  LU: 'Europe/Luxembourg',
  MT: 'Europe/Malta',
  CY: 'Asia/Nicosia Europe/Nicosia Asia/Famagusta',
  SK: 'Europe/Bratislava',
  SI: 'Europe/Ljubljana',
  EE: 'Europe/Tallinn',
  LV: 'Europe/Riga',
  LT: 'Europe/Vilnius',
  HR: 'Europe/Zagreb',
  US: 'America/New_York America/Chicago America/Denver America/Phoenix America/Los_Angeles America/Anchorage America/Detroit America/Boise America/Juneau America/Adak America/Indianapolis America/Louisville Pacific/Honolulu',
  CA: 'America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Montreal America/Moncton America/Whitehorse America/Yellowknife America/Iqaluit',
}

function regionOfZone(zone: string): string | null {
  if (zone.startsWith('Australia/')) return 'AU'
  if (/^(US|America\/(Indiana|Kentucky|North_Dakota))\//.test(zone)) return 'US'
  if (zone.startsWith('Canada/')) return 'CA'
  return Object.keys(ZONES).find((region) => ZONES[region].split(' ').includes(zone)) ?? null
}

/** Two capital letters, or null when neither the clock nor the languages tell. */
export function regionFrom(zone: string, languages: readonly string[]): string | null {
  const byClock = regionOfZone(zone)
  if (byClock) return byClock
  for (const language of languages) {
    const region = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?-([A-Z]{2})\b/.exec(language)?.[1]
    if (region) return region
  }
  return languages.some((language) => /^hi\b/.test(language)) ? 'IN' : null
}

export function deviceRegion(): string | null {
  // While pages are built there is no visitor, only the computer that builds them.
  if (typeof window === 'undefined') return null
  let zone = ''
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    /* a browser without time zones still has languages */
  }
  return regionFrom(zone, navigator.languages ?? (navigator.language ? [navigator.language] : []))
}
