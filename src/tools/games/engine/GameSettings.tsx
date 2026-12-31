import { useId } from 'react'
import { Volume2 } from 'lucide-react'
import { useTheme } from '../../../app/useTheme'
import { Segmented } from '../../../components/Segmented'
import { useI18n } from '../../../lib/i18n'
import { GameDialog } from './GameDialog'
import { canVibrate, setGamePrefs, useGamePrefs, type PadSize } from './gamePrefs'
import { ClearBest, type ClearScores } from './ResultHistory'
import { buzz, sfx, unlockAudio, useMuted } from './sound'
import './gameSettings.css'

/**
 * Sound, vibration, touch buttons and colours, the same for every game. Shown
 * in the settings window of each game and on the Data & settings page.
 */
export function GameSettingsFields() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const volumeId = useId()
  const prefs = useGamePrefs()
  const [muted, setMuted] = useMuted()
  const { prefs: look, setPrefs } = useTheme()
  const vibrates = canVibrate()
  const hear = () => {
    unlockAudio()
    window.setTimeout(() => sfx('coin'), 40)
  }

  return (
    <div className="game-settings">
      <div className="game-setting">
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={!muted}
            onChange={(event) => {
              setMuted(!event.target.checked)
              if (event.target.checked) hear()
            }}
          />
          {L('Sound', 'आवाज़')}
        </label>
        <div className="game-volume">
          <Volume2 size={16} aria-hidden="true" />
          <label className="visually-hidden" htmlFor={volumeId}>
            {L('Volume', 'आवाज़ कितनी तेज़')}
          </label>
          <input
            id={volumeId}
            type="range"
            min={0}
            max={100}
            step={5}
            value={prefs.volume}
            aria-valuetext={`${prefs.volume}%`}
            onChange={(event) => {
              setGamePrefs({ volume: Number(event.target.value) })
              // Moving the slider means wanting to hear something.
              if (muted) setMuted(false)
              hear()
            }}
          />
          <output htmlFor={volumeId}>{prefs.volume}%</output>
        </div>
      </div>

      <div className="game-setting">
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={vibrates && prefs.vibrate !== false}
            disabled={!vibrates}
            onChange={(event) => {
              setGamePrefs({ vibrate: event.target.checked })
              if (event.target.checked) buzz(40)
            }}
          />
          {L('Vibration', 'कंपन')}
        </label>
        {vibrates ? null : (
          <p className="hint">
            {L(
              'This device or browser cannot vibrate from a web page.',
              'यह डिवाइस या ब्राउज़र वेब पेज से कंपन नहीं कर सकता।',
            )}
          </p>
        )}
      </div>

      <div className="game-setting">
        <Segmented
          label={L('Touch buttons', 'टच बटन')}
          value={prefs.padSwap ? 'left' : 'right'}
          onChange={(value) => setGamePrefs({ padSwap: value === 'left' })}
          options={[
            { value: 'right', label: L('Right-handed', 'दाएँ हाथ के लिए') },
            { value: 'left', label: L('Left-handed', 'बाएँ हाथ के लिए') },
          ]}
        />
        <Segmented<PadSize>
          label={L('Button size', 'बटन का आकार')}
          value={prefs.padSize}
          onChange={(padSize) => setGamePrefs({ padSize })}
          options={[
            { value: 'small', label: L('Small', 'छोटा') },
            { value: 'normal', label: L('Normal', 'सामान्य') },
            { value: 'large', label: L('Large', 'बड़ा') },
          ]}
        />
        <p className="hint">
          {L(
            'Left-handed puts steering on the right and the action buttons on the left.',
            'बाएँ हाथ वाले में दिशा के बटन दाईं ओर और बाकी बटन बाईं ओर आते हैं।',
          )}
        </p>
      </div>

      <div className="game-setting">
        <Segmented
          label={L('Colours', 'रंग')}
          value={prefs.colours}
          onChange={(colours) => setGamePrefs({ colours })}
          options={[
            { value: 'standard', label: L('Standard', 'सामान्य') },
            { value: 'safe', label: L('Colour-blind friendly', 'रंग पहचानने में आसान') },
          ]}
        />
        <p className="game-swatches" data-colours={prefs.colours} aria-hidden="true">
          <i data-mark="1" />
          <i data-mark="2" />
          <i data-mark="3" />
          <i data-mark="4" />
        </p>
        <p className="hint">
          {L(
            'Uses colours that stay apart for colour-blind players, and adds marks to pieces, pads and letters.',
            'ऐसे रंग जो रंग न पहचान पाने वालों को भी अलग दिखें, और गोटियों, पैड और अक्षरों पर निशान।',
          )}
        </p>
      </div>

      <div className="game-setting">
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={look.motion === 'off'}
            onChange={(event) => setPrefs({ motion: event.target.checked ? 'off' : 'system' })}
          />
          {L('Less motion', 'कम हलचल')}
        </label>
        <p className="hint">
          {L(
            'Leaves out sparks, screen shake and flashes. This is for the whole site.',
            'चिंगारियाँ, स्क्रीन का हिलना और चमक नहीं दिखती। यह पूरी साइट पर लागू है।',
          )}
        </p>
      </div>
    </div>
  )
}

export function GameSettingsDialog({ scores, onClose }: { scores: ClearScores; onClose: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <GameDialog title={L('Game settings', 'खेल की सेटिंग')} onClose={onClose} className="game-settings-dialog">
      <p className="hint">{L('These are the same for every game.', 'ये हर खेल के लिए एक जैसी हैं।')}</p>
      <GameSettingsFields />
      {scores.has || scores.cleared ? (
        <div className="game-setting">
          <h3>{L('This game', 'यह खेल')}</h3>
          <ClearBest scores={scores} />
        </div>
      ) : null}
    </GameDialog>
  )
}
