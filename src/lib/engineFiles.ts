/**
 * Every model file BitKit fetches from somebody else, apart from the Transcribe models in transcribe.ts.
 *
 * Each address names one commit or version, and pinnedFile.ts checks each file against its size and SHA-256 before it
 * is used, so a file that changes at the other end is refused rather than run.
 */
import type { PinnedFile } from './pinnedFile'

export const CUTOUT_CACHE = 'bitkit-cutout'
export const VOICE_CACHE = 'bitkit-natural-voice'
export const VOCALS_CACHE = 'bitkit-vocals'

const SPLEETER =
  'https://huggingface.co/csukuangfj/sherpa-onnx-spleeter-2stems-fp16/resolve/93ba771920ade509f8cbd6825b1a90856c797e08/'

/**
 * Deezer's Spleeter, two stems, in the ONNX files the sherpa-onnx project publishes. Deezer gives both the code and the
 * models under the MIT licence (doi.org/10.21105/joss.02154). Demucs sounds better, but its author allows its models
 * for research only, whatever the label on copies of them says, so it cannot be used here.
 */
export const VOCALS_FILES = {
  voice: {
    url: `${SPLEETER}vocals.fp16.onnx`,
    bytes: 19_681_017,
    sha256: '24cef84aedcd1fe87c0b743ef3370ad34dc1fabf6c9014d6128a75a538c7b668',
  },
  music: {
    url: `${SPLEETER}accompaniment.fp16.onnx`,
    bytes: 19_681_024,
    sha256: 'd14cea55793cc531a5875f5f4da08207d1c5ab9292e8e0099a104eecb014fcc0',
  },
} satisfies Record<string, PinnedFile>

/** U2-Net small (Apache-2.0), an exact copy of the file the rembg project publishes. */
export const OBJECT_MODEL: PinnedFile = {
  url: 'https://huggingface.co/edgetools/u2netp/resolve/25dee37ab19c5b6ad64ba6578eba63f1ae07720c/u2netp.onnx',
  bytes: 4_574_861,
  sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
}

/** MediaPipe's selfie segmenter (Apache-2.0). */
export const PERSON_MODEL: PinnedFile = {
  url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
  bytes: 249_537,
  sha256: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
}

const PARADEE_DATA =
  'https://cdn.jsdelivr.net/gh/sahilmahendrakar/paradee@2de547e45da92840a636c499eb0782e988be1e47/paradee/data'
const MISAKI_DATA = 'https://cdn.jsdelivr.net/gh/hexgrad/misaki@fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data'

/** Paradee-8M, its pronunciation model and its letter table (all Apache-2.0). Every natural voice needs these. */
export const VOICE_FILES = {
  model: {
    url: 'https://huggingface.co/sahilmahendrakar/Paradee-8M-v1.3/resolve/b569f5efb789af5ba643a44af348427242ceb784/onnx/paradee_int8.onnx',
    bytes: 8_462_503,
    sha256: 'f68ed87562d040693dd0dd34e99c11b35ca24294e2149b840503bd1f25a2199f',
  },
  g2p: {
    url: `${PARADEE_DATA}/g2p.onnx`,
    bytes: 919_774,
    sha256: '121609f7860de960e329b882695b46b208232af0b05f8a00918dbd91bc3c5be8',
  },
  letters: {
    url: `${PARADEE_DATA}/g2p.json.gz`,
    bytes: 1_176_866,
    sha256: '021865a4b25641c47f110eec78d8f2bcab30dd8e5ebe6ca363e96624327234a5',
  },
} satisfies Record<string, PinnedFile>

/** Misaki's English word lists (Apache-2.0), one pair for each accent. */
export const ENGLISH_WORDS: Record<'en-us' | 'en-gb', PinnedFile[]> = {
  'en-us': [
    {
      url: `${MISAKI_DATA}/us_gold.json`,
      bytes: 3_000_469,
      sha256: 'dc414872a49a28ae6c141463d502fd945f3b2fde040484fdc47d00cc4612686f',
    },
    {
      url: `${MISAKI_DATA}/us_silver.json`,
      bytes: 3_099_517,
      sha256: 'de8f67be911bb6c659187b4a65fd966b6a30e56350e0f790d763210b053ac475',
    },
  ],
  'en-gb': [
    {
      url: `${MISAKI_DATA}/gb_gold.json`,
      bytes: 2_838_552,
      sha256: '29e62f4b60261c88f7f3c2c7811ca3825978948090b72d2b27d565b729282f71',
    },
    {
      url: `${MISAKI_DATA}/gb_silver.json`,
      bytes: 3_663_898,
      sha256: '48131e2d92ccc41655f4543e87e0f938e71463eb5a54be7f0693bb712ebb6bce',
    },
  ],
}
