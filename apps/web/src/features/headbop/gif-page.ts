// /headbop-gif-maker 的完整正文：只由本页路由按需加载（loader 里动态 import）和抓取文件生成脚本使用，
// 不进所有路由共用的 content.ts 目录，免得首页包带上本页正文。目录里的地址、标题与摘要从 sitePage 取。
import { BPM_MAX, BPM_MIN, GIF_PAGE_PATH, type SitePage, sitePage } from './content.ts'
import { RATIOS } from './engine.ts'
import { makerHref } from './presets.ts'
import { GIF_SIZES, gifDimensions } from './settings.ts'

/** 主按钮：透明背景、默认 480 px 的 Shiba 贴纸设置（与预设 Shiba Sticker 相同）；次按钮在此基础上选 128 px */
export const GIF_START_HREF = makerHref({
  character: 'shiba',
  style: 'snappy',
  bpm: 120,
  background: 'transparent',
})
export const EMOTE_START_HREF = `${GIF_START_HREF}&gif=128`

/**
 * 本页配图：在工作台用本站原创角色真实导出的 GIF，固有尺寸写进 width/height。
 * 默认显示 still（GIF 第一帧导出的静态 WebP），点 Play 才换成会循环的 GIF（WCAG 2.2.2，与 /examples 相同）
 */
export const GIF_PAGE_IMAGES = {
  loop: {
    src: '/gif-maker/frog-groove-480.gif',
    still: '/gif-maker/frog-groove-480.webp',
    width: 480,
    height: 480,
  },
  emote: {
    src: '/gif-maker/shiba-emote-128.gif',
    still: '/gif-maker/shiba-emote-128.webp',
    width: 128,
    height: 128,
  },
} as const

/** 各比例下两种 GIF 尺寸的实际像素，由导出用的同一个计算得出 */
const sizeRows = GIF_SIZES.map((size) => [
  `${size} px`,
  ...RATIOS.map((ratio) => {
    const { w, h } = gifDimensions(ratio, size)
    return `${w} × ${h}`
  }),
])

export const GIF_PAGE: SitePage = {
  ...sitePage(GIF_PAGE_PATH),
  intro:
    'Make a character or photo nod to a beat. Download a looping GIF for free, with no sign-up or watermark.',
  sections: [
    {
      heading: 'How to make a headbop GIF',
      steps: [
        {
          name: 'Pick a character or photo',
          text: 'Under Character, choose a character from Built-in, or select Your photo to open an image from your device.',
        },
        {
          name: 'Set the motion and tempo',
          text: `Under Motion, choose a style such as Beat Nod or Bounce. Set Tempo to ${BPM_MIN}–${BPM_MAX} BPM, or use Tap tempo beside the preview.`,
        },
        {
          name: 'Choose a background',
          text: 'Under Look, choose Transparent to leave the canvas clear, Solid for one color, or Green screen if you plan to replace the backdrop in a video editor. Add text at the top or bottom if you like.',
        },
        {
          name: 'Pick the GIF size',
          text: 'Under Export, set GIF size to 480 px for posts and threads or 128 px for emotes. Tempo sets the length of a GIF loop. Video length applies to WebM and MP4.',
        },
        {
          name: 'Download the GIF',
          text: 'Select Download GIF. The confirmation below the buttons shows its dimensions, frame count, and file size.',
        },
      ],
    },
    {
      heading: 'GIF loop length',
      paragraphs: [
        'The maker builds short loops of 2, 4, or 6 beats at about 25 frames per second, so the length changes with Tempo. At 90 BPM the loop spans two beats and lasts about 1.3 seconds. At 120 BPM it spans four beats and lasts two seconds.',
        'For a longer clip or to keep sound, choose WebM or MP4 when your browser supports it. Under Video length, pick 8, 16, or 24 beats. The [BPM to loop calculator](/bpm-to-loop-calculator) shows the video length for each beat count at your tempo.',
      ],
    },
    {
      heading: 'Transparent GIF or PNG sticker?',
      paragraphs: [
        'In Look, choose Transparent to clear the GIF’s canvas background. The character, captions, and Beat sparkles still appear. With a photo, the background inside its crop stays, and so do Sticker outline and Cartoon body if they’re on.',
        'GIF transparency has no partially see-through pixels, so edges can look harder than in the preview. Check the GIF on both a light and a dark background.',
        'PNG sticker saves the current pose as a 1024 × 1024 still with a transparent background. It keeps soft edges, and leaves out captions and sparkles. Use it for a sticker or thumbnail.',
      ],
    },
    {
      heading: 'Which GIF size to pick',
      paragraphs: [
        'Choose a size for your headbop GIF. GIF size sets the long side of the image, and the other side follows your aspect ratio. Built-in characters are drawn at the size you pick, while a photo is resized to fit. How sharp the GIF looks and how big the file gets depend on the image, aspect ratio, and background.',
      ],
      list: [
        '128 px suits chat emotes. Choose 1:1 for a square image and check your app’s size and file limits before uploading. A simple character or a clear, close-up photo works best, since small details are harder to see.',
        '480 px is the default. Use it where GIFs play inline, such as in some chats or forum posts.',
        'For more pixels, choose WebM or MP4. Depending on Aspect ratio, video is 720 × 720, 540 × 960, or 960 × 540.',
        'Use one short word for an emote caption, or leave the text blank.',
        'If the file is over your app’s limit, try a Solid or Transparent background. Download it again and check the new size.',
      ],
      table: {
        caption: 'GIF pixel size by aspect ratio',
        head: ['GIF size', ...RATIOS.map((ratio) => ratio.id)],
        rows: sizeRows,
      },
    },
    {
      heading: 'GIF, WebM, or MP4?',
      paragraphs: [
        'Use GIF for short, silent loops when a site accepts images or you want a transparent background. GIFs have up to 256 colors.',
        'For sound or a longer clip, choose WebM or MP4 where supported. The videos can include a built-in beat or your own audio, and a transparent canvas turns white.',
        'File size depends on the dimensions, length, audio, and background. If size matters, download both formats and compare. Read [GIF export tips](/gif-export-tips) for more ways to keep files small.',
      ],
    },
    {
      heading: 'Check your headbop GIF before uploading',
      paragraphs: [
        'After you download a GIF, the confirmation below the export buttons shows its width and height in pixels, frame count, and file size. For video, the confirmation shows the beat count and duration. You can also check the file’s dimensions and size in its properties or info panel.',
        'Check the GIF against light and dark backgrounds. If a color behind the character stays the same, check Transparent under Look. The background inside a photo crop stays visible. GIFs are silent. If you added sound to a video, play the downloaded file and listen once.',
      ],
      list: [
        'If the app rejects the upload, check its message for the size or format it accepts.',
        'Pixel dimensions — change GIF size or Aspect ratio, then export again.',
        'File size — try 128 px or a Solid background. Export again and compare file sizes.',
        'File format — choose PNG sticker if the app asks for a still image. If it asks for video, choose whichever of WebM or MP4 it accepts.',
      ],
    },
    {
      heading: 'Free, no sign-up, no watermark',
      paragraphs: [
        'Make and download a GIF without an account. We add no watermark. The photo you choose and the file you download stay on your device. The free 2D maker runs in your browser without AI and doesn’t upload your photo or audio. AI modes are separate and optional; they require an account and credits, and upload your photo when you generate.',
        'You can use the built-in characters and beats in commercial projects. Use your own photo or one you have permission to animate. Browse [headbop presets](/presets) or download [examples](/examples) for ideas.',
      ],
    },
  ],
  faq: [
    {
      q: 'Is the headbop GIF maker free?',
      a: 'Yes. You can make and download a GIF for free without an account or watermark. Optional AI modes use credits.',
    },
    {
      q: 'How do I make a chat emote?',
      a: 'Choose 1:1 and Transparent under Look. Under Export, set GIF size to 128 px, then select Download GIF. Check your app’s rules before uploading.',
    },
    {
      q: 'Why does my transparent GIF still show a background?',
      a: 'Choose Transparent to clear the canvas behind the character. The area inside a photo crop is still visible. For a floating head, turn off Cartoon body and Sticker outline.',
    },
    {
      q: 'Can a GIF have sound?',
      a: 'GIFs are silent. To keep sound, pick a beat or add an audio file under Sound. Choose WebM or MP4 if your browser supports exporting audio.',
    },
    {
      q: 'Can I change the length of a GIF loop?',
      a: 'The loop length follows Tempo. For a longer clip, choose WebM or MP4 and set Video length to 8, 16, or 24 beats.',
    },
    {
      q: 'Can I turn a photo of my pet into a nodding GIF?',
      a: 'Yes. Under Character, select Your photo. Drag and zoom to frame your pet, then select Download GIF. The photo stays on your device.',
    },
    {
      q: 'Can I use the GIF commercially?',
      a: 'Yes. You can use our built-in characters and beats commercially. Make sure you have permission to use and share any photo you include.',
    },
  ],
}
