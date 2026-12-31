import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop your audio files, or a video to take the sound out of.',
      'Choose MP3, M4A, OGG, FLAC or WAV, and the quality.',
      'Convert, then download the files one by one or as a ZIP.',
    ],
    opens: 'MP3, M4A, WAV, OGG, FLAC and AIFF, and the sound in MP4, WebM and MKV videos',
    saves: 'MP3, M4A (AAC), OGG (Opus), FLAC and WAV',
    limits: [
      'One file can be up to about 1.9 GB, and a ZIP up to about 1.2 GB.',
      'Turning an MP3 into WAV or FLAC makes it bigger, not better. What was lost stays lost.',
    ],
    questions: [
      {
        q: 'Which format should I choose?',
        a: 'MP3 plays everywhere. M4A sounds a little better at the same size. Choose FLAC or WAV when you want to edit the sound later.',
      },
      {
        q: 'Which bitrate is good?',
        a: '192 kbps suits music, and 64 to 96 kbps in mono is enough for speech.',
      },
      {
        q: 'Can it convert songs from a streaming service?',
        a: 'No. Those files are locked, and BitKit does not remove such locks.',
      },
    ],
  },
  hi: {
    steps: [
      'ऑडियो फ़ाइलें डालें, या वह वीडियो जिसकी आवाज़ निकालनी है।',
      'MP3, M4A, OGG, FLAC या WAV और क्वालिटी चुनें।',
      'बदलें, फिर फ़ाइलें एक-एक करके या ZIP में डाउनलोड करें।',
    ],
    opens: 'MP3, M4A, WAV, OGG, FLAC और AIFF, और MP4, WebM व MKV वीडियो की आवाज़',
    saves: 'MP3, M4A (AAC), OGG (Opus), FLAC और WAV',
    limits: [
      'एक फ़ाइल लगभग 1.9 GB तक और ZIP लगभग 1.2 GB तक हो सकती है।',
      'MP3 को WAV या FLAC बनाने से वह बड़ी होती है, बेहतर नहीं। जो खो गया वह वापस नहीं आता।',
    ],
    questions: [
      {
        q: 'कौन सा फ़ॉर्मैट चुनूँ?',
        a: 'MP3 हर जगह चलता है। M4A उतने ही आकार में थोड़ा बेहतर लगता है। आवाज़ को बाद में एडिट करना हो तो FLAC या WAV लें।',
      },
      {
        q: 'कितना बिटरेट ठीक है?',
        a: 'संगीत के लिए 192 kbps, और बोली के लिए मोनो में 64 से 96 kbps काफ़ी है।',
      },
      {
        q: 'क्या स्ट्रीमिंग सेवा के गाने बदल सकता है?',
        a: 'नहीं। वे फ़ाइलें बंद होती हैं, और BitKit ऐसे ताले नहीं हटाता।',
      },
    ],
  },
}

export default notes
