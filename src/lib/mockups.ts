export type Shade = 'light' | 'dark'

export type ChatColours = {
  bg: string
  header: string
  headerText: string
  mine: string
  mineText: string
  theirs: string
  theirsText: string
}

export type ChatTheme = {
  id: string
  label: string
  /** The shade people know the app by. */
  usual: Shade
  /** Ticks beside each message, or a word such as "Read" under the last one. */
  receipts: 'marks' | 'words'
  /** The picture sits above the name, in the middle. */
  centred?: boolean
} & Record<Shade, ChatColours>

export type PostColours = { bg: string; card: string; ink: string; muted: string; accent: string }

export type PostTheme = { id: string; label: string; usual: Shade } & Record<Shade, PostColours>

export const CHATS: ChatTheme[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    usual: 'light',
    receipts: 'marks',
    light: {
      bg: '#efe7de',
      header: '#075e54',
      headerText: '#ffffff',
      mine: '#d9fdd3',
      mineText: '#111111',
      theirs: '#ffffff',
      theirsText: '#111111',
    },
    dark: {
      bg: '#0b141a',
      header: '#202c33',
      headerText: '#e9edef',
      mine: '#005c4b',
      mineText: '#e9edef',
      theirs: '#202c33',
      theirsText: '#e9edef',
    },
  },
  {
    id: 'imessage',
    label: 'iMessage',
    usual: 'light',
    receipts: 'words',
    centred: true,
    light: {
      bg: '#ffffff',
      header: '#f6f6f6',
      headerText: '#111111',
      mine: '#0b7ef6',
      mineText: '#ffffff',
      theirs: '#e9e9eb',
      theirsText: '#111111',
    },
    dark: {
      bg: '#000000',
      header: '#1c1c1e',
      headerText: '#ffffff',
      mine: '#0b7ef6',
      mineText: '#ffffff',
      theirs: '#26262a',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'instagram',
    label: 'Instagram',
    usual: 'light',
    receipts: 'words',
    light: {
      bg: '#ffffff',
      header: '#ffffff',
      headerText: '#111111',
      mine: '#3797f0',
      mineText: '#ffffff',
      theirs: '#efefef',
      theirsText: '#111111',
    },
    dark: {
      bg: '#000000',
      header: '#000000',
      headerText: '#ffffff',
      mine: '#3797f0',
      mineText: '#ffffff',
      theirs: '#262626',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'messenger',
    label: 'Messenger',
    usual: 'light',
    receipts: 'words',
    light: {
      bg: '#ffffff',
      header: '#ffffff',
      headerText: '#111111',
      mine: '#0084ff',
      mineText: '#ffffff',
      theirs: '#f0f0f0',
      theirsText: '#111111',
    },
    dark: {
      bg: '#000000',
      header: '#000000',
      headerText: '#ffffff',
      mine: '#0084ff',
      mineText: '#ffffff',
      theirs: '#303030',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'telegram',
    label: 'Telegram',
    usual: 'light',
    receipts: 'marks',
    light: {
      bg: '#d6e7f5',
      header: '#517da2',
      headerText: '#ffffff',
      mine: '#efffde',
      mineText: '#111111',
      theirs: '#ffffff',
      theirsText: '#111111',
    },
    dark: {
      bg: '#0e1621',
      header: '#17212b',
      headerText: '#ffffff',
      mine: '#2b5278',
      mineText: '#ffffff',
      theirs: '#182533',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'android',
    label: 'Android messages',
    usual: 'light',
    receipts: 'marks',
    light: {
      bg: '#ffffff',
      header: '#1a73e8',
      headerText: '#ffffff',
      mine: '#1a73e8',
      mineText: '#ffffff',
      theirs: '#f1f3f4',
      theirsText: '#111111',
    },
    dark: {
      bg: '#1f1f1f',
      header: '#2d2e30',
      headerText: '#e8eaed',
      mine: '#8ab4f8',
      mineText: '#111111',
      theirs: '#303134',
      theirsText: '#e8eaed',
    },
  },
  {
    id: 'discord',
    label: 'Discord',
    usual: 'dark',
    receipts: 'words',
    light: {
      bg: '#ffffff',
      header: '#f2f3f5',
      headerText: '#111111',
      mine: '#5865f2',
      mineText: '#ffffff',
      theirs: '#f2f3f5',
      theirsText: '#111111',
    },
    dark: {
      bg: '#313338',
      header: '#2b2d31',
      headerText: '#f2f3f5',
      mine: '#5865f2',
      mineText: '#ffffff',
      theirs: '#2b2d31',
      theirsText: '#f2f3f5',
    },
  },
  {
    id: 'snapchat',
    label: 'Snapchat',
    usual: 'dark',
    receipts: 'words',
    light: {
      bg: '#ffffff',
      header: '#ffffff',
      headerText: '#111111',
      mine: '#0a8de0',
      mineText: '#ffffff',
      theirs: '#f2f2f2',
      theirsText: '#111111',
    },
    dark: {
      bg: '#111111',
      header: '#111111',
      headerText: '#ffffff',
      mine: '#0a8de0',
      mineText: '#ffffff',
      theirs: '#262626',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'teams',
    label: 'Teams',
    usual: 'light',
    receipts: 'marks',
    light: {
      bg: '#f5f5f5',
      header: '#4b53bc',
      headerText: '#ffffff',
      mine: '#e8ebfa',
      mineText: '#111111',
      theirs: '#ffffff',
      theirsText: '#111111',
    },
    dark: {
      bg: '#1f1f1f',
      header: '#2b2b40',
      headerText: '#ffffff',
      mine: '#3d3e78',
      mineText: '#ffffff',
      theirs: '#333333',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'signal',
    label: 'Signal',
    usual: 'light',
    receipts: 'marks',
    light: {
      bg: '#ffffff',
      header: '#3a76f0',
      headerText: '#ffffff',
      mine: '#3a76f0',
      mineText: '#ffffff',
      theirs: '#f3f4f6',
      theirsText: '#111111',
    },
    dark: {
      bg: '#121212',
      header: '#1b1c1f',
      headerText: '#ffffff',
      mine: '#2c6bed',
      mineText: '#ffffff',
      theirs: '#2e2e2e',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'x',
    label: 'X direct',
    usual: 'dark',
    receipts: 'words',
    light: {
      bg: '#ffffff',
      header: '#ffffff',
      headerText: '#111111',
      mine: '#1d9bf0',
      mineText: '#ffffff',
      theirs: '#eff3f4',
      theirsText: '#111111',
    },
    dark: {
      bg: '#000000',
      header: '#000000',
      headerText: '#ffffff',
      mine: '#1d9bf0',
      mineText: '#ffffff',
      theirs: '#202327',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    usual: 'dark',
    receipts: 'words',
    light: {
      bg: '#ffffff',
      header: '#ffffff',
      headerText: '#111111',
      mine: '#fe2c55',
      mineText: '#ffffff',
      theirs: '#f1f1f2',
      theirsText: '#111111',
    },
    dark: {
      bg: '#000000',
      header: '#000000',
      headerText: '#ffffff',
      mine: '#fe2c55',
      mineText: '#ffffff',
      theirs: '#1f1f1f',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'slack',
    label: 'Slack',
    usual: 'light',
    receipts: 'words',
    light: {
      bg: '#ffffff',
      header: '#3f0e40',
      headerText: '#ffffff',
      mine: '#1164a3',
      mineText: '#ffffff',
      theirs: '#f8f8f8',
      theirsText: '#111111',
    },
    dark: {
      bg: '#1a1d21',
      header: '#19171d',
      headerText: '#ffffff',
      mine: '#1164a3',
      mineText: '#ffffff',
      theirs: '#222529',
      theirsText: '#ffffff',
    },
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    usual: 'light',
    receipts: 'words',
    light: {
      bg: '#f3f2ef',
      header: '#0a66c2',
      headerText: '#ffffff',
      mine: '#0a66c2',
      mineText: '#ffffff',
      theirs: '#ffffff',
      theirsText: '#111111',
    },
    dark: {
      bg: '#1b1f23',
      header: '#1d2226',
      headerText: '#ffffff',
      mine: '#0a66c2',
      mineText: '#ffffff',
      theirs: '#38434f',
      theirsText: '#ffffff',
    },
  },
]

export const POSTS: PostTheme[] = [
  {
    id: 'tweet',
    label: 'Post on X',
    usual: 'dark',
    light: { bg: '#ffffff', card: '#ffffff', ink: '#111111', muted: '#536471', accent: '#1d9bf0' },
    dark: { bg: '#000000', card: '#000000', ink: '#ffffff', muted: '#8b98a5', accent: '#1d9bf0' },
  },
  {
    id: 'ig-post',
    label: 'Instagram post',
    usual: 'light',
    light: { bg: '#ffffff', card: '#ffffff', ink: '#111111', muted: '#737373', accent: '#e1306c' },
    dark: { bg: '#000000', card: '#000000', ink: '#ffffff', muted: '#a8a8a8', accent: '#e1306c' },
  },
  {
    id: 'facebook',
    label: 'Facebook post',
    usual: 'light',
    light: { bg: '#f0f2f5', card: '#ffffff', ink: '#111111', muted: '#65676b', accent: '#1877f2' },
    dark: { bg: '#18191a', card: '#242526', ink: '#e4e6eb', muted: '#b0b3b8', accent: '#2d88ff' },
  },
  {
    id: 'linkedin-post',
    label: 'LinkedIn post',
    usual: 'light',
    light: { bg: '#f3f2ef', card: '#ffffff', ink: '#111111', muted: '#666666', accent: '#0a66c2' },
    dark: { bg: '#000000', card: '#1d2226', ink: '#ffffff', muted: '#a5abb0', accent: '#70b5f9' },
  },
  {
    id: 'reddit',
    label: 'Reddit post',
    usual: 'light',
    light: { bg: '#dae0e6', card: '#ffffff', ink: '#1a1a1b', muted: '#686b6d', accent: '#ff4500' },
    dark: { bg: '#0b1416', card: '#131f23', ink: '#e5ebee', muted: '#8ba2ad', accent: '#ff4500' },
  },
  {
    id: 'youtube',
    label: 'YouTube comment',
    usual: 'dark',
    light: { bg: '#ffffff', card: '#ffffff', ink: '#0f0f0f', muted: '#606060', accent: '#ff0033' },
    dark: { bg: '#0f0f0f', card: '#0f0f0f', ink: '#ffffff', muted: '#aaaaaa', accent: '#ff0033' },
  },
  {
    id: 'threads',
    label: 'Threads',
    usual: 'light',
    light: { bg: '#ffffff', card: '#ffffff', ink: '#000000', muted: '#737373', accent: '#000000' },
    dark: { bg: '#101010', card: '#101010', ink: '#f3f5f7', muted: '#8a8a8a', accent: '#f3f5f7' },
  },
  {
    id: 'bluesky',
    label: 'Bluesky',
    usual: 'light',
    light: { bg: '#ffffff', card: '#ffffff', ink: '#0c1b33', muted: '#5c6680', accent: '#1185fe' },
    dark: { bg: '#000000', card: '#000000', ink: '#f1f3f5', muted: '#99a5b8', accent: '#208bfe' },
  },
]

export function chatById(id: string): ChatTheme {
  return CHATS.find((theme) => theme.id === id) ?? CHATS[0]
}

export function postById(id: string): PostTheme {
  return POSTS.find((theme) => theme.id === id) ?? POSTS[0]
}

export const RECEIPTS = ['sent', 'delivered', 'read'] as const
export type Receipt = (typeof RECEIPTS)[number]

export type ChatMessage = {
  id: number
  kind: 'message' | 'date'
  mine: boolean
  text: string
  /** 24-hour time, such as 09:05. Empty for none. */
  time: string
  receipt: Receipt
  /** A picture as a data address. */
  photo?: string
}

let lastId = 0
export const newMessage = (part: Partial<Omit<ChatMessage, 'id'>>): ChatMessage => ({
  kind: 'message',
  mine: false,
  text: '',
  time: '',
  receipt: 'read',
  ...part,
  id: (lastId += 1),
})

const isTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

/** Messages from a saved draft, including drafts from before there were times and pictures. */
export function readMessages(saved: unknown): ChatMessage[] {
  if (!Array.isArray(saved)) return []
  return saved.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return []
    const { kind, mine, text, time, receipt, photo } = item as Record<string, unknown>
    if (typeof text !== 'string') return []
    return [
      newMessage({
        kind: kind === 'date' ? 'date' : 'message',
        mine: mine === true,
        text,
        time: isTime(time) ? time : '',
        receipt: RECEIPTS.find((one) => one === receipt) ?? 'read',
        ...(typeof photo === 'string' && photo.startsWith('data:image/') ? { photo } : {}),
      }),
    ]
  })
}

/** A minute after this one, so a new message gets a likely time. */
export function minuteAfter(time: string): string {
  if (!isTime(time)) return ''
  const minutes = (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + 1) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export function clockText(time: string, hours: '12' | '24'): string {
  if (!isTime(time)) return ''
  if (hours === '24') return time
  const hour = Number(time.slice(0, 2))
  return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? 'AM' : 'PM'}`
}

/**
 * How much to enlarge a drawing. Phones refuse a picture of more than about 16
 * million dots, so a very long chat is drawn a little smaller instead.
 */
export function drawingScale(width: number, height: number, wanted: number): number {
  return Math.min(wanted, Math.sqrt(16_000_000 / (width * height)), 16_000 / Math.max(width, height))
}
