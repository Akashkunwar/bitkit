import { StripError, type StripResult } from '../../lib/exif'

export type Say = (en: string, hi: string) => string

export function stripSuccessText(result: StripResult, L: Say): string {
  const parts = [
    result.method === 'reencode'
      ? L(
          'The picture was saved again as a PNG, which leaves its tags behind.',
          'तस्वीर को नई PNG के रूप में सेव किया गया, इसलिए टैग पीछे छूट गए।',
        )
      : L(
          'Tags were removed and the picture itself was not changed.',
          'टैग हटा दिए गए और तस्वीर में कोई बदलाव नहीं हुआ।',
        ),
  ]
  if (Object.keys(result.kept).length) {
    parts.push(L('What you chose to keep is still in it.', 'आपने जो रखने को कहा, वह उसमें है।'))
  }
  if (result.keptCredentials) {
    parts.push(
      L(
        'The Content Credentials are still in it. A checker will say that the file changed after it was signed.',
        'Content Credentials अब भी उसमें हैं। जाँचने वाला टूल बताएगा कि साइन के बाद फ़ाइल बदली गई है।',
      ),
    )
  }
  if (result.keptRotation) {
    parts.push(
      L(
        'The rotation tag stays, so the photo still opens the right way up.',
        'घुमाव वाला टैग रहता है, ताकि फ़ोटो सीधी खुले।',
      ),
    )
  }
  return parts.join(' ')
}

export function stripFailureText(err: unknown, L: Say): string {
  if (err instanceof StripError && err.reason === 'undecodable') {
    return L(
      'BitKit could not open this picture, so it could not make a clean copy. The original still has its tags.',
      'यह तस्वीर नहीं खुल सकी, इसलिए साफ़ कॉपी नहीं बनी। मूल फ़ाइल में टैग अब भी हैं।',
    )
  }
  if (err instanceof StripError && err.reason === 'signedPlace') {
    return L(
      'The Content Credentials hold a location too, so they cannot stay. Untick them and try again.',
      'Content Credentials में भी लोकेशन है, इसलिए वे नहीं रह सकते। उनका निशान हटाकर फिर कोशिश करें।',
    )
  }
  if (err instanceof StripError) {
    return L(
      'Some hidden data could not be removed, so no copy was made. The original still has its tags.',
      'कुछ छिपा डेटा नहीं हट सका, इसलिए कॉपी नहीं बनाई गई। मूल फ़ाइल में टैग अब भी हैं।',
    )
  }
  return L('Could not remove the tags.', 'टैग नहीं हटाए जा सके।')
}
