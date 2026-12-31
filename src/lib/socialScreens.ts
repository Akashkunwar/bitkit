/** The screens and small helpers of the fake chat and post maker. */

export type ScreenKind =
  | 'story'
  | 'reel'
  | 'profile'
  | 'call'
  | 'lock'
  | 'note'
  | 'usage'
  | 'year'
  | 'wanted'
  | 'award'
  | 'lists'
  | 'stamp'
  | 'share'
  | 'bias'

export type ScreenSpec = { feature: string; kind: ScreenKind }

/** Ten screens with a layout of their own, then four helpers that draw no picture. */
export const SCREENS: ScreenSpec[] = [
  { feature: 'Instagram story', kind: 'story' },
  { feature: 'Instagram reel', kind: 'reel' },
  { feature: 'Instagram profile', kind: 'profile' },
  { feature: 'Phone call', kind: 'call' },
  { feature: 'Lock-screen notification', kind: 'lock' },
  { feature: 'Notes page', kind: 'note' },
  { feature: 'Screen Time', kind: 'usage' },
  { feature: 'Year in review', kind: 'year' },
  { feature: 'Wanted poster', kind: 'wanted' },
  { feature: 'Pixel achievement', kind: 'award' },
  { feature: 'Instagram unfollowers', kind: 'lists' },
  { feature: 'Discord timestamp', kind: 'stamp' },
  { feature: 'Line distribution', kind: 'share' },
  { feature: 'Bias sorter', kind: 'bias' },
]

/** Screens that were dropped because they all drew the same thing. Old links open the nearest one that is left. */
export const DROPPED: Record<string, string> = Object.fromEntries(
  Object.entries({
    'instagram-story': ['instagram-live', 'facebook-story', 'whatsapp-status', 'snapchat-caption', 'instagram-filters'],
    'instagram-reel': ['tiktok-post', 'tiktok-live', 'youtube-shorts'],
    'instagram-profile': [
      'instagram-notes',
      'tiktok-profile',
      'youtube-channel',
      'discord-profile',
      'hinge-profile',
      'tinder-profile',
      'bumble-profile',
      'photo-dump',
      'photocard',
      'k-pop-photo-booth',
    ],
    'phone-call': [
      'iphone-call-screen',
      'iphone-call-history',
      'instagram-call',
      'whatsapp-call',
      'facetime',
      'discord-call',
    ],
    'notes-page': ['iphone-notes', 'lyrics-card'],
    'screen-time': ['android-screen-time'],
    'year-in-review': [
      'instagram-wrapped',
      'tiktok-wrapped',
      'youtube-wrapped',
      'whatsapp-wrapped',
      'spotify-wrapped',
      'apple-music-wrapped',
      'spotify-receipt',
      'netflix-wrapped',
      'letterboxd-wrapped',
      'strava-wrapped',
      'discord-wrapped',
      'steam-wrapped',
      'twitter-ad-revenue',
      'album-chart',
    ],
    'wanted-poster': [
      'one-piece-bounty',
      'missing-poster',
      'gta-wasted',
      'gta-mission-passed',
      'you-died',
      'album-cover',
    ],
    'pixel-achievement': [
      'minecraft-achievement',
      'xbox-achievement',
      'playstation-trophy',
      'steam-achievement',
      'emoji-kitchen',
      'emoji-mixer',
      'emoji-kitchen-game',
    ],
    whatsapp: ['generic-fake-chat'],
    discord: ['discord-message', 'twitch-chat', 'chatgpt-conversation'],
    'ig-post': ['instagram-feed', 'instagram-comments', 'tiktok-comments', 'pinterest-pin'],
    tweet: ['tweet-to-image'],
    facebook: ['facebook-comments'],
    youtube: ['youtube-watch-page', 'youtube-comments'],
  }).flatMap(([kept, old]) => old.map((id) => [id, kept])),
)

/** Names you follow who do not follow you back. Matching ignores case. */
export function unfollowers(following: string[], followers: string[]): string[] {
  const back = new Set(followers.map((name) => name.trim().toLowerCase()).filter(Boolean))
  const seen = new Set<string>()
  const missing: string[] = []
  for (const name of following) {
    const trimmed = name.trim()
    const key = trimmed.toLowerCase()
    if (!trimmed || seen.has(key) || back.has(key)) continue
    seen.add(key)
    missing.push(trimmed)
  }
  return missing
}

/** The Discord timestamp tag plus each of its style letters, and the unix number. */
export function discordStamp(date: Date): string[] {
  const unix = Math.floor(date.getTime() / 1000)
  const tags = ['', 't', 'T', 'd', 'D', 'f', 'F', 'R'].map((style) => (style ? `<t:${unix}:${style}>` : `<t:${unix}>`))
  return [...tags, String(unix)]
}

export function lineShares(taps: Record<string, number>): { name: string; share: number }[] {
  const names = Object.keys(taps)
  const total = names.reduce((sum, name) => sum + taps[name], 0)
  if (!total) return names.map((name) => ({ name, share: 0 }))
  return names.map((name) => ({ name, share: taps[name] / total }))
}

export function nextPair(names: string[], step: number): [string, string] | null {
  const people = names.map((name) => name.trim()).filter(Boolean)
  if (people.length < 2) return null
  const left = ((step % people.length) + people.length) % people.length
  let right = (left + 1 + (Math.abs(step) % (people.length - 1))) % people.length
  if (right === left) right = (left + 1) % people.length
  return [people[left], people[right]]
}

export function addPoint(scores: Record<string, number>, name: string): Record<string, number> {
  return { ...scores, [name]: (scores[name] ?? 0) + 1 }
}
