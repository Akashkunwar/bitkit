import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import type { ScreenKind, ScreenSpec } from '../../lib/socialScreens'
import { useRemoval } from '../../lib/useRemoval'
import { MakerFrame } from './MakerFrame'
import { PhotoButton, PhotoFailed } from './PhotoButton'
import { drawScreen, screenSize } from './paintScreen'
import { photoIn, smallPhoto, usePastedPhoto, usePictures } from './pictures'
import type { Change, Output, Work } from './work'

const PHOTO_SIDE = 1500
const TILES = 12

type Props = { spec: ScreenSpec; id: string; label: string; output: Output; work: Work; change: Change }
type Key = { [K in keyof Work]-?: Work[K] extends string ? K : never }[keyof Work]

/** What each screen asks for. "avatar", "photo" and "tiles" are pictures; `rows` makes a larger box. */
type Ask = Key | 'avatar' | 'photo' | 'tiles'
const ASKS: Partial<Record<ScreenKind, Ask[]>> = {
  story: ['photo', 'caption', 'handle', 'ago', 'avatar'],
  reel: ['photo', 'caption', 'handle', 'sound', 'likes', 'comments', 'shares', 'avatar'],
  profile: ['name', 'handle', 'bio', 'posts', 'followers', 'following', 'avatar', 'tiles'],
  call: ['name', 'callState', 'clock', 'avatar', 'photo'],
  lock: ['app', 'name', 'notice', 'ago', 'clock', 'day', 'avatar', 'photo'],
  note: ['noteTitle', 'note', 'day', 'clock'],
  usage: ['usage', 'day', 'clock'],
  year: ['yearTitle', 'yearNumber', 'yearUnit', 'yearList', 'name', 'avatar'],
  wanted: ['name', 'crime', 'reward', 'photo'],
  award: ['awardTitle', 'award', 'badge'],
}
const ROWS: Partial<Record<Ask, number>> = { caption: 3, bio: 3, notice: 3, note: 7, usage: 6, yearList: 5 }
const SHORT = new Set<Ask>([
  'ago',
  'likes',
  'comments',
  'shares',
  'posts',
  'followers',
  'following',
  'clock',
  'badge',
  'yearNumber',
])

export function ScreenMaker({ id, spec, label, output, work, change }: Props) {
  const { language } = useI18n()
  const hindi = language === 'hi'
  const L = (en: string, hi: string) => (hindi ? hi : en)
  const takeOut = useRemoval()
  const tiles = work.tiles ?? []
  const pictures = usePictures([work.avatar, work.photo, ...tiles])
  const asks = ASKS[spec.kind] ?? []
  const pasteFailed = usePastedPhoto(PHOTO_SIDE, (address) =>
    change((now) =>
      asks.includes('photo')
        ? { photo: address }
        : asks.includes('tiles')
          ? { tiles: [...(now.tiles ?? []), address].slice(0, TILES) }
          : asks.includes('avatar')
            ? { avatar: address }
            : {},
    ),
  )
  const input = useRef<HTMLInputElement>(null)
  const [failed, setFailed] = useState(false)
  const addTiles = async (files: File[]) => {
    setFailed(false)
    const room = files.filter((file) => photoIn([file])).slice(0, TILES - tiles.length)
    const read = await Promise.allSettled(room.map((file) => smallPhoto(file, 440)))
    const fresh = read.flatMap((item) => (item.status === 'fulfilled' ? [item.value] : []))
    if (fresh.length < room.length || !room.length) setFailed(true)
    change((now) => ({ tiles: [...(now.tiles ?? []), ...fresh].slice(0, TILES) }))
  }

  const NAMES: Record<Exclude<Ask, 'avatar' | 'photo' | 'tiles'>, string> = {
    name: L('Name', 'नाम'),
    handle: L('Username', 'यूज़रनेम'),
    status: L('Status', 'स्टेटस'),
    body: L('Text', 'टेक्स्ट'),
    when: L('Date and time', 'तारीख और समय'),
    caption: L('Text', 'टेक्स्ट'),
    ago: L('How long ago', 'कितनी देर पहले'),
    sound: L('Sound', 'आवाज़'),
    likes: L('Likes', 'लाइक'),
    comments: L('Comments', 'टिप्पणियाँ'),
    shares: L('Shares', 'शेयर'),
    bio: L('About', 'परिचय'),
    posts: L('Posts', 'पोस्ट'),
    followers: L('Followers', 'फ़ॉलोअर'),
    following: L('Following', 'फ़ॉलो'),
    callState: L('Line above the name', 'नाम के ऊपर की पंक्ति'),
    clock: L('Clock', 'घड़ी'),
    day: L('Date', 'तारीख'),
    app: L('App', 'ऐप'),
    notice: L('Message', 'संदेश'),
    noteTitle: L('Heading', 'शीर्षक'),
    note: L('Note', 'नोट'),
    usage: L('Apps and times, one on each line', 'ऐप और समय, हर पंक्ति में एक'),
    yearTitle: L('Heading', 'शीर्षक'),
    yearNumber: L('Big number', 'बड़ी संख्या'),
    yearUnit: L('What the number counts', 'संख्या किस चीज़ की है'),
    yearList: L('Top five, one on each line', 'पहले पाँच, हर पंक्ति में एक'),
    crime: L('What for', 'किस लिए'),
    reward: L('Reward', 'इनाम'),
    badge: L('Emoji', 'इमोजी'),
    awardTitle: L('First line', 'पहली पंक्ति'),
    award: L('Second line', 'दूसरी पंक्ति'),
  }

  const box = (key: Key) => (
    <label key={key} className="field">
      <span>{NAMES[key]}</span>
      {ROWS[key] ? (
        <textarea
          className="text-input"
          rows={ROWS[key]}
          value={work[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      ) : (
        <input className="text-input" value={work[key]} onChange={(event) => change({ [key]: event.target.value })} />
      )}
    </label>
  )

  // Short boxes that follow each other share a row.
  const groups: Ask[][] = []
  for (const ask of asks) {
    const last = groups[groups.length - 1]
    if (last && SHORT.has(ask) && SHORT.has(last[0])) last.push(ask)
    else groups.push([ask])
  }
  const words = asks.filter((ask) => !['avatar', 'photo', 'tiles', 'badge'].includes(ask)) as Key[]

  return (
    <MakerFrame
      output={output}
      width={screenSize(spec).width}
      file={`${id}.png`}
      label={L(
        `A made-up ${label}. ${words.map((key) => work[key]).join('. ')}`,
        `नमूना: ${label}। ${words.map((key) => work[key]).join('। ')}`,
      ).slice(0, 600)}
      draw={(canvas, scale, mark) =>
        drawScreen(
          canvas,
          spec,
          work,
          {
            avatar: work.avatar ? pictures.get(work.avatar) : undefined,
            photo: work.photo ? pictures.get(work.photo) : undefined,
            tiles: tiles.map((tile) => pictures.get(tile)),
          },
          hindi,
          mark,
          scale,
        )
      }
    >
      <h2>{label}</h2>
      {groups.map((group) => {
        if (group.length > 1)
          return (
            <div key={group[0]} className="mock-counts">
              {group.map((ask) => box(ask as Key))}
            </div>
          )
        const [ask] = group
        if (ask === 'photo')
          return (
            <PhotoButton
              key={ask}
              photo={work.photo}
              side={PHOTO_SIDE}
              onPhoto={(photo) => change({ photo })}
              onRemove={() => change({ photo: undefined })}
              removeLabel={L('Remove the photo', 'फ़ोटो हटाएँ')}
            >
              {work.photo
                ? L('Change photo', 'फ़ोटो बदलें')
                : spec.kind === 'wanted'
                  ? L('Add a photo', 'फ़ोटो जोड़ें')
                  : L('Add a background photo', 'पीछे की फ़ोटो जोड़ें')}
            </PhotoButton>
          )
        if (ask === 'avatar')
          return (
            <PhotoButton
              key={ask}
              photo={work.avatar}
              side={480}
              onPhoto={(avatar) => change({ avatar })}
              onRemove={() => change({ avatar: undefined })}
              removeLabel={L('Remove the profile picture', 'प्रोफ़ाइल फ़ोटो हटाएँ')}
            >
              {work.avatar ? L('Change picture', 'फ़ोटो बदलें') : L('Add a profile picture', 'प्रोफ़ाइल फ़ोटो जोड़ें')}
            </PhotoButton>
          )
        if (ask === 'tiles')
          return (
            <div key={ask} className="stack">
              <div className="row mock-tiles">
                {tiles.map((tile, index) => (
                  <button
                    key={`${index}-${tile.length}`}
                    type="button"
                    className="mock-tile"
                    aria-label={L(`Remove photo ${index + 1}`, `फ़ोटो ${index + 1} हटाएँ`)}
                    onClick={() =>
                      takeOut(
                        tiles,
                        (next) =>
                          change((now) => ({
                            tiles: typeof next === 'function' ? next(now.tiles ?? []) : next,
                          })),
                        tiles.filter((_, at) => at !== index),
                      )
                    }
                  >
                    <img src={tile} alt="" />
                  </button>
                ))}
                {tiles.length < TILES ? (
                  <button type="button" className="btn" onClick={() => input.current?.click()}>
                    <ImagePlus size={16} aria-hidden="true" />
                    {L('Add photos to the grid', 'ग्रिड में फ़ोटो जोड़ें')}
                  </button>
                ) : null}
              </div>
              {tiles.length ? <p className="hint">{L('Press a photo to take it out.', 'फ़ोटो दबाकर हटाएँ।')}</p> : null}
              <input
                ref={input}
                type="file"
                hidden
                multiple
                accept="image/*,.heic,.heif"
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])]
                  event.target.value = ''
                  if (files.length) void addTiles(files)
                }}
              />
              {failed ? <PhotoFailed /> : null}
            </div>
          )
        return box(ask)
      })}
      {spec.kind === 'usage' ? (
        <p className="hint">{L('Like “Maps 1h 20m” or “Maps 80”.', 'जैसे “नक्शा 1घं 20मि” या “नक्शा 80”।')}</p>
      ) : null}
      {pasteFailed ? <PhotoFailed /> : null}
    </MakerFrame>
  )
}
