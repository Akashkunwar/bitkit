import { useI18n } from '../../../lib/i18n'
import { useMedia } from '../../../lib/useMedia'

/** A phone or tablet with no mouse or trackpad: nobody there can click or press a key. */
const TOUCH_ONLY = '(hover: none) and (pointer: coarse)'

/**
 * Words that fit the way someone plays. On a phone "Tap" rather than "Click",
 * and never the name of a key.
 */
export const useTouchOnly = (): boolean => useMedia(TOUCH_ONLY)

/**
 * A prompt in the player's language that names what they really have in hand:
 * `say(['Tap to flap', '…'], ['Click or press Space to flap', '…'])` gives the
 * first pair on a touch screen, the second with a mouse or keyboard.
 */
export function usePrompt() {
  const touch = useTouchOnly()
  const { language } = useI18n()
  return (onTouch: [en: string, hi: string], withKeys: [en: string, hi: string]) =>
    (touch ? onTouch : withKeys)[language === 'hi' ? 1 : 0]
}
