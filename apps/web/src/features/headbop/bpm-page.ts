// /bpm-to-loop-calculator 的完整正文：只由本页路由按需加载（loader 里动态 import）和抓取文件生成脚本使用，
// 不进所有路由共用的 content.ts 目录。正文里的数字全部由计算器同一组函数算出，不手写。
import { EXPORT_FPS } from './audio/export-length.ts'
import { BPM_MAX, BPM_MIN, BPM_PAGE_PATH, type SitePage, sitePage } from './content.ts'
import { GIF_MIN_DELAY_CS } from './gif.ts'
import {
  CALC_BPM_MAX,
  CALC_BPM_MIN,
  type CalcInput,
  FPS_CHOICES,
  fixed,
  LOOP_REPEATS,
  type LoopMath,
  loopMath,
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
const gif30 = calc({ bpm: 120, beats: 8, fps: 30 })
const gif25 = calc({ bpm: 120, beats: 8, fps: 25 })
const gif24 = calc({ bpm: 120, beats: 8, fps: 24 })
const gif60 = calc({ bpm: 120, beats: 8, fps: 60 })
const fast = 260

const cleanTempoList = FPS_CHOICES.map(
  (fps) => `${fps} fps: ${wholeFrameTempos(fps, BPM_MIN, BPM_MAX).join(', ')} BPM`,
)

export const BPM_PAGE: SitePage = {
  ...sitePage(BPM_PAGE_PATH),
  intro:
    'Enter a tempo, a beat count, and a frame rate to get the exact loop length in seconds and frames. See how much rounding to whole frames shifts the loop, then open the maker.',
  sections: [
    {
      heading: 'How to use the BPM loop calculator',
      steps: [
        {
          name: 'Enter the tempo',
          text: `Type the song’s BPM, from ${CALC_BPM_MIN} to ${CALC_BPM_MAX}. Decimals such as 128.5 work too. If you don’t know the tempo, load the song in the maker and it estimates the BPM for you.`,
        },
        {
          name: 'Pick the number of beats',
          text: 'Choose 4, 8, 16, 24, or 32 beats, or type any whole number. Four beats make one bar in most pop, hip-hop, and dance music.',
        },
        {
          name: 'Choose a frame rate',
          text: `Pick 24, 25, 30, or 60 fps to match your video project. The maker exports video at ${EXPORT_FPS} fps.`,
        },
        {
          name: 'Read the results',
          text: 'The results show one beat in milliseconds, the loop in seconds, the exact and rounded frame counts, the drift that rounding adds, and the delay each frame gets in a GIF.',
        },
        {
          name: 'Open the maker',
          text: `Select Open in maker to start the headbop maker at your tempo. Tempos outside ${BPM_MIN}–${BPM_MAX} BPM open at the nearest one the maker supports. The address bar keeps your numbers, so you can copy the link and share the result.`,
        },
      ],
    },
    {
      heading: 'BPM to seconds and frames: the formulas',
      paragraphs: [
        'Three short formulas turn a tempo into a loop length and frame count. BPM means beats per minute, so one beat lasts 60 divided by the BPM, in seconds.',
        `For example, at 128 BPM one beat is ${fixed(ex.beatMs, 1)} ms. Eight beats last ${seconds3(ex.loopSeconds)}, and at ${EXPORT_FPS} fps that is ${fixed(ex.exactFrames, 2)} frames. Because video can only hold whole frames, the clip gets ${ex.frames} frames and lasts ${seconds3(ex.frameSeconds)}.`,
      ],
      list: [
        'One beat (seconds) = 60 ÷ BPM',
        'Loop length (seconds) = beats × 60 ÷ BPM',
        'Frames = loop length × frames per second',
        'Frames per beat = 60 × frames per second ÷ BPM',
      ],
    },
    {
      heading: 'Why rounding to whole frames causes drift',
      paragraphs: [
        `A video file can’t stop halfway through a frame, so the frame count is rounded to the nearest whole number. At 128 BPM, 8 beats, and ${EXPORT_FPS} fps, the loop needs ${fixed(ex.exactFrames, 2)} frames and gets ${ex.frames}. That makes each copy of the clip ${signedMs(ex.driftMs)} longer than the music.`,
        'One loop that plays by itself never shows this. The player restarts the clip and its sound together, so nothing builds up. Drift matters when you repeat the clip over a song that keeps playing, for example by placing several copies in a row on a video editor’s timeline.',
        `Each copy adds the same error, so after ${LOOP_REPEATS} copies at 128 BPM the nod is ${signedMs(ex.repeatDriftMs)} away from the beat. The calculator shows the drift per loop and after ${LOOP_REPEATS} loops so you can decide whether it matters. A few milliseconds are hard to see. Once the error reaches about one frame, the nods start to look early or late.`,
      ],
    },
    {
      heading: 'How to pick a beat count and frame rate for a clean loop',
      paragraphs: [
        `A loop is cleanest when every beat starts exactly on a frame. That happens when 60 × fps ÷ BPM is a whole number. At 120 BPM and ${EXPORT_FPS} fps, each beat is exactly ${fixed(clean.framesPerBeat, 2)} frames, so an 8-beat loop is ${clean.frames} frames with no drift at all.`,
        `If your tempo doesn’t divide evenly, try a longer loop. At 128 BPM an 8-beat loop needs ${fixed(ex.exactFrames, 2)} frames, but a 16-beat loop needs ${fixed(ex16.exactFrames, 2)}, which is whole. Doubling the beat count often removes the rounding error.`,
        `These whole-number tempos in the maker’s range (${BPM_MIN}–${BPM_MAX} BPM) give a whole number of frames for every beat:`,
      ],
      list: cleanTempoList,
    },
    {
      heading: 'Common BPM loop lengths at 30 fps',
      paragraphs: [
        `The table lists 8-beat loops at ${EXPORT_FPS} fps, the frame rate the maker uses for WebM and MP4. Drift is the rounded length minus the exact length for one loop; a plus sign means the video runs a little longer than the music.`,
      ],
      table: {
        caption: `8-beat loop length and frame count at ${EXPORT_FPS} fps`,
        head: ['BPM', '8-beat loop', 'Exact frames', 'Rounded', 'Drift per loop'],
        rows: tableRows,
        note: `Calculated with the same rounding the maker uses when it exports video at ${EXPORT_FPS} fps.`,
      },
    },
    {
      heading: 'GIF frame delays',
      paragraphs: [
        `A GIF doesn’t store a frame rate. Each frame has a delay written in hundredths of a second, so only some frame lengths are possible. At 25 fps each frame is ${fixed(gif25.gif.idealFrameMs, 1)} ms, which a GIF can store exactly as ${gif25.gif.delayCs}/100 s.`,
        `At 30 fps a frame should last ${fixed(gif30.gif.idealFrameMs, 1)} ms, but the closest delay is ${gif30.gif.delayCs}/100 s, or ${gif30.gif.frameMs} ms. If every frame uses that delay, an 8-beat loop at 120 BPM plays in ${seconds3(gif30.gif.loopSeconds)} instead of ${seconds3(gif30.loopSeconds)}, ${signedMs(gif30.gif.driftMs)} off. At 24 fps the delay rounds to ${gif24.gif.delayCs}/100 s, and at 60 fps to ${gif60.gif.delayCs}/100 s.`,
        `Delays shorter than ${GIF_MIN_DELAY_CS}/100 s are unreliable because many browsers play them more slowly, so the calculator never goes below ${GIF_MIN_DELAY_CS}/100 s. For beat-accurate timing over a song, export a video. For a silent loop, a GIF is still fine: it repeats on its own, so the small timing difference never builds up.`,
      ],
    },
    {
      heading: 'Use the result in the headbop maker',
      paragraphs: [
        `Open in maker starts the [headbop maker](/) at the calculator’s tempo. The maker’s Tempo control goes from ${BPM_MIN} to ${BPM_MAX} BPM, so a faster or slower tempo opens at the nearest end of that range. For a fast song, try half the tempo, such as ${fast / 2} BPM for a ${fast} BPM track. The nod then falls on every other beat.`,
        `For video, choose a Video length of 8, 16, or 24 beats. The maker rounds the length to whole frames at ${EXPORT_FPS} fps, exactly as this calculator does, and trims the sound to fit. The [headbop GIF maker](/headbop-gif-maker) explains how GIF loop length follows the tempo.`,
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
      a: `Multiply 60 by the frame rate, then divide by the BPM. At 128 BPM and ${EXPORT_FPS} fps, one beat is ${fixed(ex.framesPerBeat, 2)} frames. Multiply by the number of beats to get the loop’s frame count.`,
    },
    {
      q: 'How long is an 8-beat loop?',
      a: `Eight beats last 480 ÷ BPM seconds. At 120 BPM that is ${seconds3(clean.loopSeconds)}, and at 128 BPM it is ${seconds3(ex.loopSeconds)}.`,
    },
    {
      q: 'Why does my loop drift out of sync with the song?',
      a: 'The loop’s frame count was rounded to a whole number, so each copy is a little longer or shorter than the music. Repeat it enough times and the gap becomes visible. Pick a tempo and frame rate that give whole frames per beat, or use a longer loop.',
    },
    {
      q: 'Can a GIF play at exactly 30 fps?',
      a: `No. GIF frame delays are counted in hundredths of a second, so the closest a GIF gets to 30 fps is ${gif30.gif.frameMs} ms per frame. Use 25 fps for exact GIF timing, or export a video.`,
    },
    {
      q: `What if my song is faster than ${BPM_MAX} BPM?`,
      a: `Halve the tempo. A ${fast} BPM song works at ${fast / 2} BPM, with one nod every other beat. The calculator accepts up to ${CALC_BPM_MAX} BPM, and the maker opens at its nearest tempo.`,
    },
  ],
}
