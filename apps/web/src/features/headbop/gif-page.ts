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

/** 本页配图：在工作台用本站原创角色真实导出的 GIF，固有尺寸写进 width/height */
export const GIF_PAGE_IMAGES = {
  loop: { src: '/gif-maker/frog-groove-480.gif', width: 480, height: 480 },
  emote: { src: '/gif-maker/shiba-emote-128.gif', width: 128, height: 128 },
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
    'Make a character or your photo nod to a beat and save it as a looping headbop GIF. It’s free, with no sign-up and no watermark.',
  sections: [
    {
      heading: 'How to make a headbop GIF',
      steps: [
        {
          name: 'Pick a character or photo',
          text: 'Under Character, pick one of our original characters on the Built-in tab, or select Your photo and choose an image from your device.',
        },
        {
          name: 'Set the motion and tempo',
          text: `Under Motion, pick a style such as Beat Nod or Bounce and set Tempo to ${BPM_MIN}–${BPM_MAX} BPM. Tap tempo next to the preview sets the speed from your taps.`,
        },
        {
          name: 'Choose a background',
          text: 'Under Look, choose Transparent to leave out the canvas background, Solid for one flat color, or Green screen if you plan to key it out later. Add top or bottom text if you like.',
        },
        {
          name: 'Pick the GIF size',
          text: 'Under Export, set GIF size to 480 px for posts and threads or 128 px for emotes. Video length only applies to WebM and MP4. A GIF’s length follows the tempo.',
        },
        {
          name: 'Download',
          text: 'Select Download GIF. The note below the buttons lists the pixel size, frame count, and file size of the headbop GIF you saved.',
        },
      ],
    },
    {
      heading: 'How long a headbop GIF runs',
      paragraphs: [
        'The maker keeps each headbop GIF short so it stays easy to share. It rounds the loop to an even number of whole beats, usually one to two seconds, and draws about 25 frames per second.',
        'Faster tempos fit more nods into each loop. At 120 BPM, a headbop GIF covers four beats in two seconds. At 90 BPM, it covers two.',
        'Want a longer clip or one with sound? Export WebM or MP4 instead and choose 8, 16, or 24 beats under Video length.',
      ],
    },
    {
      heading: 'Transparent GIF or PNG sticker?',
      paragraphs: [
        'Transparent under Look removes the canvas background from the headbop GIF. Everything else you add stays: the character or photo, captions, Beat sparkles, and in photo mode Sticker outline and Cartoon body. If you animate a photo, the background inside the photo stays too.',
        'A GIF pixel is either fully shown or fully clear, so the soft edges you see in the preview become hard edges in the file. Before you upload a transparent headbop GIF, check it on both a light and a dark background.',
        'PNG sticker saves one still frame at 1024 × 1024 with a transparent background, whatever you chose under Look. It captures the pose in the preview when you click, keeps soft edges, and leaves out captions and sparkles. Use it for still stickers, thumbnails, or as the base for an emote you finish in another editor.',
      ],
    },
    {
      heading: 'Which GIF size to pick',
      paragraphs: [
        'GIF size sets the long side of the image, and the other side follows your aspect ratio. At 128 px, the maker draws every frame at that size rather than shrinking a larger one, so lines stay sharp.',
      ],
      list: [
        '128 px: for custom emoji and reaction slots in chat apps. These slots are usually small and square and often cap the file size, so check the current rules of your app. Keep the 1:1 aspect ratio for a square emote.',
        '480 px: the default. Use it for comments, forum posts, and chat messages where the headbop GIF plays inline.',
        'Bigger or sharper: GIFs stop at 480 px. For a larger clip, export WebM or MP4, which use 720 × 720, 540 × 960, or 960 × 540 depending on the aspect ratio.',
        'Captions get tiny at emote size. One short word reads best, or skip the text.',
        'If an app rejects the file, try a Solid or Transparent background. They use fewer colors than Retro or Gradient, which usually means a smaller GIF.',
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
        'Pick GIF when a site accepts only images, such as an emoji slot, or when you need a transparent background in motion. GIFs are always silent and hold up to 256 colors.',
        'Pick WebM or MP4 when you want sound or a longer clip. Video can run 8, 16, or 24 beats and can include a built-in beat or your own audio in browsers that support it. A Transparent background turns white in video.',
        'File size depends on the pixel size, length, and background, so a video isn’t always smaller than a GIF. If size matters, download both and compare. For frame rates and file sizes by use, see our [GIF export tips](/gif-export-tips).',
      ],
    },
    {
      heading: 'Free, no sign-up, no watermark',
      paragraphs: [
        'The headbop GIF maker runs in your browser. You don’t need an account, and we add no watermark, logo, or end card to your headbop GIF. Your browser draws and saves the file on your device; we don’t upload it.',
        'Our characters and built-in beats are original to this site, so you can use your GIFs in posts, streams, and commercial projects. If you animate a photo, make sure you have permission to use it. For ideas, browse ready-made [headbop presets](/presets) or download finished [examples](/examples).',
      ],
    },
  ],
  faq: [
    {
      q: 'Is the headbop GIF maker free?',
      a: 'Yes. Making and downloading a GIF needs no account and no credits, and the file has no watermark. Only the optional AI modes use credits.',
    },
    {
      q: 'How do I make a headbop emote for a chat app?',
      a: 'Keep the 1:1 aspect ratio, choose Transparent under Look, set GIF size to 128 px, and select Download GIF. Then upload it as a custom emoji. Each app sets its own size rules, so check them first.',
    },
    {
      q: 'Why does my transparent GIF still show a background?',
      a: 'Check that Transparent is selected under Look. In photo mode, the background inside your photo stays, and Sticker outline and Cartoon body are part of the image. Turn those off to keep just the head.',
    },
    {
      q: 'Can a headbop GIF have sound?',
      a: 'No. GIF files can’t store audio. To keep the music with the motion, pick a beat under Sound and download WebM or MP4 in a browser that supports sound in video.',
    },
    {
      q: 'Can I make a headbop GIF loop longer?',
      a: 'Not as a GIF. The maker keeps GIF loops to a couple of seconds so files stay manageable. For 8, 16, or 24 beats, export WebM or MP4.',
    },
    {
      q: 'Can I turn a photo of my pet into a nodding GIF?',
      a: 'Yes. Select Your photo under Character, drag and zoom to frame the face, then export as usual. Your photo stays on your device.',
    },
    {
      q: 'Can I use my headbop GIFs commercially?',
      a: 'Yes, when they use our built-in characters and beats. If you animate a photo, you need the rights to that photo.',
    },
  ],
}
