// /photo-headbop-maker 的完整正文：只由本页路由按需加载（loader 里动态 import）和抓取文件生成脚本使用，
// 不进所有路由共用的 content.ts 目录，免得首页包带上本页正文。目录里的地址、标题与摘要从 sitePage 取。
import {
  AI_CREDITS,
  AI_VIDEO_SECONDS,
  BONUS_LINE,
  BPM_MAX,
  BPM_MIN,
  PHOTO_PAGE_PATH,
  type SitePage,
  sitePage,
} from './content.ts'

/** 照片模式示例：把只露头部的本站原创 Shiba 头像当作照片放进工作台照片模式截取的画面 */
export const PHOTO_MODE_SHOTS = {
  studio: '/examples/photo-mode-studio.webp',
  sticker: '/examples/photo-mode-sticker-body.webp',
  floating: '/examples/photo-mode-oval-green.webp',
} as const

export const PHOTO_PAGE: SitePage = {
  ...sitePage(PHOTO_PAGE_PATH),
  intro:
    'Make your pet’s photo or your own portrait nod to a beat. It’s free, and your photo stays on your device.',
  sections: [
    {
      heading: 'How to make a photo headbop',
      steps: [
        {
          name: 'Choose a photo',
          text: 'Select Your photo under Character, then select Choose a photo and pick an image from your device.',
        },
        {
          name: 'Frame the face',
          text: 'Drag the photo in the preview to center the face. Use Zoom to leave room for the ears.',
        },
        {
          name: 'Pick a shape and style',
          text: 'Choose Circle or Oval. Keep Sticker outline on for a white border. Turn off Cartoon body for a floating head.',
        },
        {
          name: 'Set the motion and tempo',
          text: `Under Motion, pick Beat Nod or Bounce and set Tempo to ${BPM_MIN}–${BPM_MAX} BPM. You can also use Tap tempo or pick a built-in beat under Sound.`,
        },
        {
          name: 'Choose a background',
          text: 'Under Look, choose a size and background. Choose Transparent for a GIF without a backdrop; the background inside your photo stays. Choose Green screen if you’ll remove the background in a video editor.',
        },
        {
          name: 'Export',
          text: 'Under Export, download a GIF, a PNG sticker, or a video. Your browser determines which video formats and sound options are available.',
        },
      ],
    },
    {
      heading: 'What the photo controls do',
      paragraphs: [
        'The maker crops your image to a circle or oval and moves it at the tempo you choose. GIF and video loops are timed in whole beats.',
        'Zoom changes how much of the image fits in the shape. Drag the image to move it. Try Oval for long faces or tall ears. Sticker outline adds a white rim.',
        'Cartoon body adds a neck and shoulders. Turn it off for a floating head you can use as a chat sticker.',
      ],
      images: [
        {
          src: PHOTO_MODE_SHOTS.sticker,
          alt: 'Shiba head cropped to a circle with a white sticker outline and a cartoon body on a sunburst background',
          caption: 'Circle with Sticker outline and Cartoon body',
        },
        {
          src: PHOTO_MODE_SHOTS.floating,
          alt: 'Oval Shiba head on a green background',
          caption: 'Oval on Green screen, with Cartoon body off',
        },
      ],
    },
    {
      heading: 'Pick a clear photo',
      paragraphs: [
        'The crop uses only part of the image. A face that looks sharp full-size can blur when you zoom in.',
      ],
      list: [
        'Pick a shot taken straight on, with both eyes visible.',
        'Use the original file if you have it. Screenshots and app copies often have fewer pixels.',
        'Use daylight or a bright room and check that the face is in focus.',
        'Choose one where the face is large enough to crop.',
        'A plain backdrop helps. The crop leaves the original background inside the circle or oval.',
        'If your image won’t open, try a PNG, JPG, or WebP copy.',
      ],
    },
    {
      heading: 'Tips for pet photos',
      paragraphs: [
        'For cats and dogs, start with a sharp shot where your pet looks toward the camera.',
        'Hold a treat or toy just above the camera. Take a few shots and keep the sharpest one.',
        'Try Oval for long ears, and zoom out until you can see both tips. For dark fur, try shooting near a window.',
        'Try Beat Nod for a quick nod, Side-Tilt for a head tilt, or Bounce for a bigger motion. Browse animal [headbop presets](/presets) or [examples](/examples) for ideas.',
      ],
    },
    {
      heading: 'Your photo stays on your device',
      paragraphs: [
        'Your browser crops the image and makes the animation and exports on your device. The maker clears the photo when you close the tab.',
        'Copy share link saves the motion, tempo, and other settings. The link opens with a built-in character and leaves out your photo and sound. Send the exported file to share the animation itself.',
        'Ask permission before animating someone else’s photo. Read our [privacy policy](/privacy) for more about how the site handles data.',
      ],
    },
    {
      heading: 'Choose an export format',
      list: [
        'GIF: use it for a short, silent loop. Choose Transparent under Look to leave out the canvas background. Cartoon body, Sticker outline, and captions still show, and so does the background inside your photo.',
        'PNG sticker: a still of the head with a transparent background, whatever you pick under Look. It keeps Cartoon body and Sticker outline if they’re on.',
        'WebM or MP4: use video when you want sound or a longer clip, in browsers that support it. A Transparent background exports as white in video.',
        'Green screen: choose it if you want to replace the background in a video editor.',
      ],
    },
    {
      heading: 'Free photo mode, AI 2D Avatar, or AI Headbop Video?',
      paragraphs: [
        `Free photo mode crops and moves your original picture at the tempo you choose. AI 2D Avatar draws a cartoon portrait you can animate in the free maker. AI Headbop Video makes a silent MP4 of about ${AI_VIDEO_SECONDS} seconds and sets its own pace.`,
        `AI modes require an account and credits. They upload new photos for checks and generation. ${BONUS_LINE} after email verification. Read the [AI headbop video guide](/ai-headbop-video) for photo rules, and see credit packs on the [Pricing page](/pricing).`,
      ],
      table: {
        caption: 'Free photo mode compared with the AI modes',
        head: ['', 'Free photo mode', 'AI 2D Avatar', 'AI Headbop Video'],
        rows: [
          ['Cost', 'Free', `${AI_CREDITS.avatar} credits`, `${AI_CREDITS.video} credits`],
          ['Sign-in', 'No', 'Yes', 'Yes'],
          ['Your photo', 'Stays on your device', 'Uploaded', 'Uploaded'],
          [
            'Result',
            'GIF, PNG, or video where supported',
            'Still cartoon image',
            `Silent MP4, about ${AI_VIDEO_SECONDS} seconds`,
          ],
          [
            'Tempo',
            `You set ${BPM_MIN}–${BPM_MAX} BPM`,
            'Set it in the free maker',
            'Set by the model',
          ],
        ],
      },
    },
  ],
  faq: [
    {
      q: 'Is the photo headbop maker free?',
      a: 'Yes. You can use photo mode without an account, credits, or a watermark. The optional AI modes use credits.',
    },
    {
      q: 'Does free photo mode upload my photo?',
      a: 'No. Your photo stays in your browser. The share link leaves out the image, so send the downloaded file to share it.',
    },
    {
      q: 'Can I make my cat or dog nod?',
      a: 'Yes. Pick a clear photo of your pet facing the camera. Try Oval for tall ears, and turn off Cartoon body for a floating head.',
    },
    {
      q: 'Why does my photo look blurry?',
      a: 'Zooming in enlarges the pixels in the crop. Try the original file, with a larger face in focus.',
    },
    {
      q: 'Can I remove the background around the face?',
      a: 'The maker crops to a circle or oval and keeps everything inside the shape, including the picture’s own background. Transparent removes the canvas background in a GIF, and PNG stickers always have a transparent background. Turn off Cartoon body and Sticker outline to keep just the head.',
    },
    {
      q: 'Can I animate an AI avatar the same way?',
      a: 'Yes. In AI Studio, select Animate in 2D studio after generating an avatar. The free maker opens in photo mode so you can set the tempo, motion, and background.',
    },
    {
      q: 'Can I use a photo of someone else?',
      a: 'Use a photo only if you have permission to use it and animate the person in it. Check that you have permission to share the result too.',
    },
  ],
}

/** 抓取文件（llms-full.txt）用的完整页面清单：目录里正文另放的页面换成完整版 */
export function fullPages(pages: readonly SitePage[]): SitePage[] {
  return pages.map((page) => (page.path === PHOTO_PAGE.path ? PHOTO_PAGE : page))
}
