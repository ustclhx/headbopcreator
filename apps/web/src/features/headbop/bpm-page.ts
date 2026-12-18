// /bpm-to-loop-calculator 的完整正文：只由本页路由按需加载（loader 里动态 import）和抓取文件生成脚本使用，
// 不进所有路由共用的 content.ts 目录。正文里的数字全部由计算器同一组函数算出，不手写。
import { EXPORT_FPS, GIF_FPS, GIF_MIN_DELAY_CS } from './audio/export-length.ts'
import { BPM_MAX, BPM_MIN, BPM_PAGE_PATH, type SitePage, sitePage } from './content.ts'
import {
  CALC_BEATS_MAX,
  CALC_BEATS_MIN,
  CALC_BPM_MAX,
  CALC_BPM_MIN,
  type CalcInput,
  FPS_CHOICES,
  fixed,
  LOOP_REPEATS,
  type LoopMath,
  loopMath,
  makerBpm,
  makerGif,
  seconds3,
  signedMs,
  wholeFrameTempos,
} from './loop-calculator.ts'

/** 正文用的计算结果：示例参数都在合法范围内 */
function calc(input: CalcInput): LoopMath {
  const result = loopMath(input)
  if (!result) throw new Error(`Invalid example: ${JSON.stringify(input)}`)
  return result
}

/** 常用 BPM 对照表：30 fps、8 拍 */
export const TABLE_BPMS = [90, 100, 120, 128, 140, 150, 174] as const
const TABLE_BEATS = 8

const tableRows = TABLE_BPMS.map((bpm) => {
  const r = calc({ bpm, beats: TABLE_BEATS, fps: EXPORT_FPS })
  return [
    String(bpm),
    seconds3(r.loopSeconds),
    fixed(r.exactFrames, 2),
    String(r.frames),
    signedMs(r.driftMs),
  ]
})

const ex = calc({ bpm: 128, beats: 8, fps: EXPORT_FPS })
const ex16 = calc({ bpm: 128, beats: 16, fps: EXPORT_FPS })
const clean = calc({ bpm: 120, beats: 8, fps: EXPORT_FPS })
const fast8 = calc({ bpm: 174, beats: 8, fps: EXPORT_FPS })
const fast16 = calc({ bpm: 174, beats: 16, fps: EXPORT_FPS })
const gif128 = makerGif(128)
const fast = 260

const cleanTempoList = FPS_CHOICES.map(
  (fps) => `${fps} fps: ${wholeFrameTempos(fps, BPM_MIN, BPM_MAX).join(', ')} BPM`,
)

export const BPM_PAGE: SitePage = {
  ...sitePage(BPM_PAGE_PATH),
  intro:
    'Enter a tempo, beat count, and frame rate to find your loop’s length in seconds and frames. See how rounding affects video timing, then open the headbop maker.',
  sections: [
    {
      heading: 'How to use the BPM loop calculator',
      steps: [
        {
          name: 'Enter the tempo',
          text: `Enter ${CALC_BPM_MIN}–${CALC_BPM_MAX} BPM. You can use up to two decimal places, for example, 128.25 BPM. If you don’t know the BPM, upload the song in the maker to get an estimate.`,
        },
        {
          name: 'Choose the beat count',
          text: `Pick 4, 8, 16, 24, or 32 beats, or enter any whole number from ${CALC_BEATS_MIN} to ${CALC_BEATS_MAX}. In 4/4 time, four beats make one bar.`,
        },
        {
          name: 'Choose a frame rate',
          text: `Pick 24, 25, 30, or 60 fps to match your video project. The maker exports video at ${EXPORT_FPS} fps.`,
        },
        {
          name: 'Read the results',
          text: 'Use the loop length to set your cut. Use the rounded frame count for video, and check the drift if you’ll repeat the clip over music. The Maker GIF result shows the frames and delay the maker’s GIF uses at the tempo it will open with.',
        },
        {
          name: 'Open the maker',
          text: `The button shows the tempo the maker will use. The maker accepts whole-number tempos from ${BPM_MIN} to ${BPM_MAX} BPM. The beat count and frame rate don’t carry over, so choose the video length again in the maker. Copy the address to share your calculator settings.`,
        },
      ],
    },
    {
      heading: 'BPM to seconds and frames',
      paragraphs: [
        'BPM means beats per minute. Divide 60 by the BPM to find the length of one beat in seconds.',
        `At 128 BPM, one beat lasts about ${fixed(ex.beatMs, 1)} ms and eight beats last ${seconds3(ex.loopSeconds)}. At ${EXPORT_FPS} fps that is ${fixed(ex.exactFrames, 2)} frames before rounding, so the video uses ${ex.frames} frames and lasts ${seconds3(ex.frameSeconds)}.`,
      ],
      list: [
        'One beat (seconds) = 60 ÷ BPM',
        'Loop length (seconds) = beats × 60 ÷ BPM',
        'Frames before rounding = loop length in seconds × frames per second',
        'Frames per beat = 60 × frames per second ÷ BPM',
      ],
    },
    {
      heading: 'Why rounding to whole frames causes drift',
      paragraphs: [
        `A video file can’t stop halfway through a frame, so the frame count is rounded to the nearest whole number. At 128 BPM, 8 beats, and ${EXPORT_FPS} fps, the loop needs ${fixed(ex.exactFrames, 2)} frames and gets ${ex.frames}. Each copy ends ${fixed(Math.abs(ex.driftMs), 1)} ms later than the matching music.`,
        'When the picture and its own sound restart together, the offset doesn’t accumulate across repeats. If you repeat clips over a continuous track, each repeat adds the same offset.',
        `After ${LOOP_REPEATS} copies of this 128 BPM example, the video ends about ${fixed(Math.abs(ex.repeatDriftMs), 1)} ms late. Use the per-loop and after-${LOOP_REPEATS}-repeat figures to decide whether you need a different cut.`,
      ],
    },
    {
      heading: 'Choose a beat count and frame rate',
      paragraphs: [
        `If 60 × fps ÷ BPM is a whole number, each beat lands on a frame. At 120 BPM and ${EXPORT_FPS} fps, eight beats are exactly ${clean.frames} video frames. A loop can also end on a frame when individual beats fall between frames.`,
        `Try another beat count or frame rate, then check the drift. At 128 BPM and ${EXPORT_FPS} fps, 8 beats need ${fixed(ex.exactFrames, 2)} frames, while 16 beats need exactly ${fixed(ex16.exactFrames, 2)}. More beats don’t always help: at 174 BPM and ${EXPORT_FPS} fps, the drift grows from ${signedMs(fast8.driftMs)} with 8 beats to ${signedMs(fast16.driftMs)} with 16.`,
        `At these whole-number tempos in the maker’s ${BPM_MIN}–${BPM_MAX} BPM range, each beat lands on a video frame:`,
      ],
      list: cleanTempoList,
    },
    {
      heading: 'Common BPM loop lengths at 30 fps',
      paragraphs: [
        `These are 8-beat loops at the maker’s ${EXPORT_FPS} fps video rate. A plus sign means the video ends late. A minus sign means it ends early.`,
      ],
      table: {
        caption: `8-beat loop length and frame count at ${EXPORT_FPS} fps`,
        head: [
          'BPM',
          'Loop length',
          'Frames before rounding',
          'Rounded frames',
          'Video drift per loop',
        ],
        rows: tableRows,
        note: `Calculated with the same rounding the maker uses when it exports video at ${EXPORT_FPS} fps.`,
      },
    },
    {
      heading: 'GIF frame delays',
      paragraphs: [
        'GIF stores a delay for each frame in hundredths of a second. At 25 fps, 40 ms per frame is exactly 4 hundredths of a second.',
        'A 30 fps frame lasts about 33.3 ms. With one fixed delay, a GIF can use 30 ms or 40 ms, so it can’t hold exactly 30 fps. Mixing delays, such as 30, 30, and 40 ms, can average 30 fps.',
        `The maker’s GIF doesn’t follow the beat count or frame rate above. It picks 2, 4, or 6 beats from the tempo, takes about ${GIF_FPS} frames per second, and gives every frame the same delay. At 128 BPM it saves ${gif128.beats} beats as ${gif128.frames} frames of ${gif128.frameMs} ms, so the GIF plays in ${seconds3(gif128.gifSeconds)} instead of ${seconds3(gif128.beatSeconds)} (${signedMs(gif128.errorMs)}). The Maker GIF result shows these numbers for the tempo the maker will use.`,
        `This calculator and the maker use at least ${GIF_MIN_DELAY_CS * 10} ms per GIF frame. Browser playback of shorter delays can vary. If the clip needs to stay on beat over a song, export video and check the drift.`,
      ],
    },
    {
      heading: 'Use the result in the headbop maker',
      paragraphs: [
        `Open in maker carries over the tempo shown on the button. The [headbop maker](/) rounds decimals and uses its ${BPM_MIN}–${BPM_MAX} BPM range. At ${fast} BPM, the button opens the maker at ${makerBpm(fast)} BPM; you can set ${fast / 2} BPM manually to nod on every other beat.`,
        `In the maker, choose a Video length of 8, 16, or 24 beats. For matching video numbers here, choose the same beat count and ${EXPORT_FPS} fps. See the [headbop GIF maker](/headbop-gif-maker) for how its GIF length is picked.`,
      ],
    },
  ],
  faq: [
    {
      q: 'How many seconds is one beat at 120 BPM?',
      a: `One beat at 120 BPM lasts ${fixed(clean.beatMs / 1000, 3)} seconds (${fixed(clean.beatMs, 1)} ms). Divide 60 by the BPM to get the length of a beat in seconds.`,
    },
    {
      q: 'How do I convert BPM to frames?',
      a: `Multiply 60 by fps and divide by BPM for frames per beat. For the whole loop, use beats × 60 × fps ÷ BPM, then round once to get the video frame count. At 128 BPM and ${EXPORT_FPS} fps, eight beats give ${fixed(ex.exactFrames, 2)} frames before rounding.`,
    },
    {
      q: 'How long is an 8-beat loop?',
      a: `Eight beats last 480 ÷ BPM seconds. At 120 BPM that is ${seconds3(clean.loopSeconds)}, and at 128 BPM it is ${seconds3(ex.loopSeconds)}.`,
    },
    {
      q: 'Why does my loop drift out of sync with the song?',
      a: 'Rounding can make a clip end early or late. When repeated over continuous music, each clip adds the same error. Try another beat count or frame rate, and look for 0 ms of video drift.',
    },
    {
      q: 'Can a GIF use the same delay on every frame at exactly 30 fps?',
      a: 'No. A fixed 30 fps frame lasts about 33.3 ms. GIF can store 30 ms or 40 ms. Different delays can average 30 fps; a fixed 40 ms delay gives 25 fps.',
    },
    {
      q: `What if my song is faster than ${BPM_MAX} BPM?`,
      a: `For a ${fast} BPM song, set the maker to ${fast / 2} BPM to nod on every other beat. The calculator accepts up to ${CALC_BPM_MAX} BPM. The button opens the maker at ${makerBpm(fast)} BPM for the ${fast} BPM example.`,
    },
  ],
}
