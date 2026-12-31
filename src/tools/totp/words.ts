import { STANDARD_OTP, type OtpAlgorithm, type OtpSettings } from '../../lib/totp'

export const ALGORITHM_NAMES: Record<OtpAlgorithm, string> = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }

export const isStandard = ({ algorithm, digits, period }: OtpSettings) =>
  algorithm === STANDARD_OTP.algorithm && digits === STANDARD_OTP.digits && period === STANDARD_OTP.period

/** Only what differs from the standard is stored, so accounts from before look the same as new ones. */
export const storedSettings = ({ algorithm, digits, period }: OtpSettings): Partial<OtpSettings> => ({
  ...(algorithm === STANDARD_OTP.algorithm ? {} : { algorithm }),
  ...(digits === STANDARD_OTP.digits ? {} : { digits }),
  ...(period === STANDARD_OTP.period ? {} : { period }),
})

/** "8 digits · 60 seconds · SHA-256", or nothing for a standard account. */
export function describeSettings(settings: OtpSettings, language: string): string {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return [
    settings.digits === STANDARD_OTP.digits ? '' : L(`${settings.digits} digits`, `${settings.digits} अंक`),
    settings.period === STANDARD_OTP.period ? '' : L(`${settings.period} seconds`, `${settings.period} सेकंड`),
    settings.algorithm === STANDARD_OTP.algorithm ? '' : ALGORITHM_NAMES[settings.algorithm].replace('-', '\u2011'),
  ]
    .filter(Boolean)
    .join(' · ')
}
