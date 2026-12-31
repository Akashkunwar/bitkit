import type { Language } from '../../lib/i18n'
import { CHATS, POSTS } from '../../lib/mockups'
import { DROPPED, SCREENS, type ScreenSpec } from '../../lib/socialScreens'
import { isHelper } from './paintScreen'

export const GROUPS = ['chats', 'posts', 'screens', 'helpers'] as const
export type Group = (typeof GROUPS)[number]
/** One card in the gallery. The id is also what stands in the address. */
export type Look = { id: string; label: string; group: Group; spec?: ScreenSpec }

/** "Instagram story" is `instagram-story` in the address. */
export const screenIdOf = (feature: string) =>
  feature
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export const LOOKS: Look[] = [
  ...CHATS.map(({ id, label }): Look => ({ id, label, group: 'chats' })),
  ...POSTS.map(({ id, label }): Look => ({ id, label, group: 'posts' })),
  ...SCREENS.map((spec): Look => ({
    id: screenIdOf(spec.feature),
    label: spec.feature,
    group: isHelper(spec) ? 'helpers' : 'screens',
    spec,
  })),
]

/** Addresses from before the gallery, /mockup?mode=chat and ?mode=post, and screens that are gone. */
const OLD: Record<string, string> = { chat: CHATS[0].id, post: POSTS[0].id, ...DROPPED }
export const LOOK_IDS = [...LOOKS.map((look) => look.id), ...Object.keys(OLD)]

export const lookById = (id: string): Look => LOOKS.find((look) => look.id === (OLD[id] ?? id)) ?? LOOKS[0]
export const groupOf = (id: string): Group => lookById(id).group
export const looksIn = (group: Group): Look[] => LOOKS.filter((look) => look.group === group)

/** App names stay as they are. The words around them have a Hindi form. */
const HINDI: Record<string, string> = {
  comment: 'टिप्पणी',
  post: 'पोस्ट',
  messages: 'संदेश',
}
const WHOLE: Record<string, string> = {
  'Post on X': 'X पर पोस्ट',
  'X direct': 'X संदेश',
  'Instagram story': 'Instagram स्टोरी',
  'Instagram reel': 'Instagram रील',
  'Instagram profile': 'Instagram प्रोफ़ाइल',
  'Phone call': 'फ़ोन कॉल',
  'Lock-screen notification': 'लॉक स्क्रीन सूचना',
  'Notes page': 'नोट्स का पेज',
  'Screen Time': 'स्क्रीन टाइम',
  'Year in review': 'साल पर एक नज़र',
  'Wanted poster': 'वॉन्टेड पोस्टर',
  'Pixel achievement': 'पिक्सेल गेम की उपलब्धि',
  'Instagram unfollowers': 'Instagram पर कौन वापस फ़ॉलो नहीं करता',
  'Discord timestamp': 'Discord समय टैग',
  'Line distribution': 'किसने कितना गाया',
  'Bias sorter': 'पसंद का क्रम',
}

export function nameOf({ label }: Look, language: Language): string {
  if (language !== 'hi') return label
  return (
    WHOLE[label] ??
    label
      .split(' ')
      .map((word) => HINDI[word.toLowerCase()] ?? word)
      .join(' ')
  )
}
