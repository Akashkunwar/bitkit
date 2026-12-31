import { useI18n } from '../../lib/i18n'
import { drawPost, POST_WIDTH } from '../../lib/mockupPaint'
import type { PostTheme, Shade } from '../../lib/mockups'
import { MakerFrame } from './MakerFrame'
import { PhotoButton, PhotoFailed } from './PhotoButton'
import { usePastedPhoto, usePictures } from './pictures'
import type { Change, Output, Work } from './work'

const PHOTO_SIDE = 1300

type Props = {
  theme: PostTheme
  shade: Shade
  output: Output
  work: Work
  change: Change
}

export function PostMaker({ theme, shade, output, work, change }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { body, photo, when, likes, comments, shares } = work
  const pictures = usePictures([work.avatar, photo])
  const pasteFailed = usePastedPhoto(PHOTO_SIDE, (address) => change({ photo: address }))

  return (
    <MakerFrame
      output={output}
      width={POST_WIDTH}
      file={`${theme.id}.png`}
      label={L(
        `A made-up ${theme.label} by ${work.name}. ${body}`,
        `${work.name} की नमूना पोस्ट (${theme.label})। ${body}`,
      ).slice(0, 600)}
      draw={(canvas, scale, mark) =>
        drawPost(
          canvas,
          {
            colours: theme[shade],
            name: work.name,
            handle: work.handle,
            body,
            when,
            likes,
            comments,
            shares,
            avatar: work.avatar ? pictures.get(work.avatar) : undefined,
            photo: photo ? pictures.get(photo) : undefined,
            words: { mark, read: '', delivered: '', sent: '', name: L('Name', 'नाम') },
          },
          scale,
        )
      }
    >
      <h2>{L('Post', 'पोस्ट')}</h2>
      <label className="field">
        <span>{L('Text', 'टेक्स्ट')}</span>
        <textarea
          className="text-input"
          rows={5}
          value={body}
          onChange={(event) => change({ body: event.target.value })}
        />
      </label>
      <PhotoButton
        photo={photo}
        side={PHOTO_SIDE}
        onPhoto={(address) => change({ photo: address })}
        onRemove={() => change({ photo: undefined })}
        removeLabel={L('Remove the photo', 'फ़ोटो हटाएँ')}
      >
        {photo ? L('Change photo', 'फ़ोटो बदलें') : L('Add a photo', 'फ़ोटो जोड़ें')}
      </PhotoButton>
      {pasteFailed ? <PhotoFailed /> : null}
      <label className="field">
        <span>{L('Date and time', 'तारीख और समय')}</span>
        <input className="text-input" value={when} onChange={(event) => change({ when: event.target.value })} />
      </label>
      <div className="mock-counts">
        {(
          [
            [L('Likes', 'लाइक'), 'likes'],
            [L('Comments', 'टिप्पणियाँ'), 'comments'],
            [L('Shares', 'शेयर'), 'shares'],
          ] as const
        ).map(([label, key]) => (
          <label key={key} className="field">
            <span>{label}</span>
            <input
              className="text-input"
              value={work[key]}
              onChange={(event) => change({ [key]: event.target.value })}
            />
          </label>
        ))}
      </div>
      <h2>{L('Person', 'व्यक्ति')}</h2>
      <label className="field">
        <span>{L('Name', 'नाम')}</span>
        <input className="text-input" value={work.name} onChange={(event) => change({ name: event.target.value })} />
      </label>
      <label className="field">
        <span>{L('Username', 'यूज़रनेम')}</span>
        <input
          className="text-input"
          value={work.handle}
          onChange={(event) => change({ handle: event.target.value })}
        />
      </label>
      <PhotoButton
        photo={work.avatar}
        side={240}
        onPhoto={(avatar) => change({ avatar })}
        onRemove={() => change({ avatar: undefined })}
        removeLabel={L('Remove the profile picture', 'प्रोफ़ाइल फ़ोटो हटाएँ')}
      >
        {work.avatar ? L('Change picture', 'फ़ोटो बदलें') : L('Add a profile picture', 'प्रोफ़ाइल फ़ोटो जोड़ें')}
      </PhotoButton>
    </MakerFrame>
  )
}
