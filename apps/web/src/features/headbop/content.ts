// 全站正文的唯一来源：页面组件、llms.txt、llms-full.txt 与站点地图都从这里生成（scripts/generate-crawler-files.ts），
// 不手抄两份。本文件不导入任何模块，构建脚本可直接用 Node 运行。

export const SITE_NAME = 'Headbop Creator'
export const SITE_URL = 'https://headbopcreator.com'
export const CONTACT_EMAIL = 'contact@headbopcreator.com'
export const SITE_SUMMARY =
  'Free in-browser tool for making headbop animations synced to any BPM. Pick one of 29 original characters in 6 styles (animals, pixel & retro, doodles, cyber & street, food & things, and pop shapes) or use your own local photo, choose a motion and background (including green screen), add a copyright-free built-in beat or your own local audio, and export a looping GIF, a WebM or MP4 video (with sound in browsers that support WebCodecs audio encoding), or a transparent PNG sticker. No sign-up required, and nothing is uploaded in the free maker. Optional AI modes (sign-in and credits required) turn a photo into a 2D avatar or a short headbop video.'
/** 编辑器 BPM 滑杆范围，功能表与编辑器共用 */
export const BPM_MIN = 70
export const BPM_MAX = 190
/** AI 模式每次的积分价；模型配置（ai/models.ts）与功能表共用 */
/** AI 生成提交前必须勾选的确认：生成页与 /terms 用同一句 */
export const AI_CONSENT =
  'I confirm I am 18+ and have my own or parental/guardian permission to upload this photo (no celebrities or unauthorized third parties).'

export const AI_CREDITS = { avatar: 3, video: 8 } as const

/** AI Headbop Video 的时长（秒），与提交参数 duration 一致（structured-data.test.ts 守着） */
export const AI_VIDEO_SECONDS = 6

/** 新账号注册赠送积分，与 template.config.ts 的 billing.signupBonusCredits 一致（structured-data.test.ts 守着） */
export const SIGNUP_BONUS_CREDITS = 10

/** 积分包积分的有效天数，与售卖目录 creditExpiryDays 一致（structured-data.test.ts 守着） */
export const PACK_CREDIT_DAYS = 365

/** 分享与邀请奖励（积分）：分享每人一次；邀请人每位新朋友所得、最多计入的人数；被邀请人在注册赠送之外另得 */
export const SHARE_EARN = { share: 3, inviter: 5, invitee: 2, maxInvites: 10 } as const

/** 首页标题下的要点：免费免登录只限 2D，AI 单列并注明用积分 */
export const HOME_KEY_POINTS = {
  free: ['No login', 'No watermark', 'Local export'],
  ai: ['Photo to 2D avatar', 'Headbop video'],
} as const

/** 首页「Features & Modes」表，llms-full.txt 同源输出 */
export const FEATURES_TABLE: Table = {
  caption: 'Features & Modes',
  head: ['', 'Free 2D', 'AI Avatar', 'AI Video'],
  // 不换行空格：数字和单位不拆到两行
  rows: [
    ['Price', 'Free', `${AI_CREDITS.avatar}\u00a0credits`, `${AI_CREDITS.video}\u00a0credits`],
    ['Login', 'No', 'Google or email code', 'Google or email code'],
    ['Watermark', 'None', 'None', 'None'],
    ['Output', 'GIF, WebM, PNG', 'PNG', `MP4, ${AI_VIDEO_SECONDS}s, silent`],
    ['BPM', `${BPM_MIN}–${BPM_MAX}\u00a0BPM`, '—', 'Auto'],
    [
      'Audio',
      'Copyright-free built-in beats or your own local audio; sound in WebM/MP4 where your browser supports it',
      '—',
      'None',
    ],
    ['Green screen', 'Yes, for video', '—', '—'],
    ['Processing', 'In your browser', 'Cloud', 'Cloud'],
  ],
  note: `New accounts get ${SIGNUP_BONUS_CREDITS} free credits. If generation fails, credits are refunded automatically.`,
}

/** 站内页面首次发布日期（仓库首次提交这些页面的日期），Article 结构化数据的 datePublished */
export const CONTENT_PUBLISHED = '2026-12-14'

/** 站点地图 lastmod：正文的最后更新日期 */
export const CONTENT_UPDATED = '2026-12-14'

export interface Table {
  caption: string
  head: readonly string[]
  rows: readonly (readonly string[])[]
  note?: string
}
export interface SectionImage {
  src: string
  alt: string
  caption: string
}
export interface Section {
  heading: string
  paragraphs?: readonly string[]
  steps?: readonly { name: string; text: string }[]
  list?: readonly string[]
  table?: Table
  /**
   * 正文示例图：public 下的静态文件，统一 480 × 480，懒加载。
   * 写 { example: id } 时用 /examples 的示例：名字、替代文字与 BPM 由页面从示例清单与生成记录取（site-page.tsx sectionImages）
   */
  images?: readonly (SectionImage | { example: string })[]
}
/** 正文示例图的固有尺寸，页面写进 width/height 防止版面跳动 */
export const EXAMPLE_IMAGE_SIZE = 480
export interface Faq {
  q: string
  a: string
}
export interface SitePage {
  path: string
  /** 页面 H1 与 <title> 主体 */
  title: string
  /** <title> 主体与 H1 不同时填写 */
  headTitle?: string
  description: string
  /** 导航与 llms.txt 里的短名 */
  label: string
  group: 'tool' | 'guides' | 'site'
  intro?: string
  sections: readonly Section[]
  faq?: readonly Faq[]
  /** 正文最后一次实质修改的日期（站点地图 lastmod）；省略时用 CONTENT_UPDATED */
  updated?: string
}

/** 每拍时长（毫秒）、4 拍与 8 拍整拍循环时长（秒）、30/24 fps 下每拍帧数 */
export const BPM_VALUES = [60, 80, 90, 100, 110, 120, 128, 140, 150, 160, 174] as const
export function bpmRow(bpm: number): string[] {
  const beat = 60 / bpm
  const fixed = (value: number, digits: number) => value.toFixed(digits).replace(/\.?0+$/, '')
  return [
    String(bpm),
    `${fixed(beat * 1000, 1)} ms`,
    `${fixed(beat * 4, 3)} s`,
    `${fixed(beat * 8, 3)} s`,
    fixed(beat * 30, 2),
    fixed(beat * 24, 2),
  ]
}

const bpmTable: Table = {
  caption: 'BPM to beat length and whole-beat loop duration',
  head: [
    'BPM',
    'One beat',
    '4-beat loop',
    '8-beat loop',
    'Frames/beat (30 fps)',
    'Frames/beat (24 fps)',
  ],
  rows: BPM_VALUES.map(bpmRow),
  note: 'Beat length = 60 ÷ BPM seconds. A loop that lasts a whole number of beats repeats without a visible jump.',
}

const homeFaq: Faq[] = [
  {
    q: 'What is a headbop animation?',
    a: 'A short looping clip where a character nods in time with music. Headbop loops are popular as reaction GIFs, chat emotes, and music visuals.',
  },
  {
    q: 'Is Headbop Creator free?',
    a: `Yes. The 2D headbop animation maker runs in your browser with no account and no watermark. Optional AI modes, such as photo-to-headbop video, use credits; every new account starts with ${SIGNUP_BONUS_CREDITS}.`,
  },
  {
    q: 'Do you upload my files or use AI?',
    a: 'Not in the free headbop maker. Built-in characters, beats, and any photo or audio you choose are processed on your device and never leave it. Photos are uploaded only when you use an AI mode.',
  },
  {
    q: 'How do I match a headbop to a beat or audio file?',
    a: 'Pick any built-in beat and the headbop animation maker sets the tempo for you. For your own song, choose it under Sound to get an estimated BPM. Adjust it by tapping or dragging, then line up beats with Start at and Nod timing. Only use songs you have rights to.',
  },
  {
    q: 'Can I use the built-in beats in my videos?',
    a: 'Yes. Built-in beats are synthesized from scratch in the browser, without samples or third-party recordings, so they’re copyright-free for any post, including commercial ones. For an audio file you load yourself, you’re responsible for its rights. Prefer in-app sound libraries? Export with No sound and add music when you post.',
  },
  {
    q: 'Which export format should I pick?',
    a: 'Use the headbop GIF maker for chat apps and emotes: GIF exports support transparency but are always silent. MP4 or WebM suits social posts and video editors: sharper, on solid backgrounds, up to 24 beats long, with sound where supported. Pick Green screen under Look for easy background removal in an editor. PNG sticker gives a transparent still of your headbop.',
  },
  {
    q: 'Can I share a headbop setup with someone?',
    a: 'Yes. Click Copy share link: character, motion, BPM, background, and captions are saved in the URL. Sound settings and local files aren’t included, so photos and audio stay on your device.',
  },
  {
    q: 'What BPM works best for a headbop?',
    a: `Anything from ${BPM_MIN} to ${BPM_MAX} BPM works, and most headbop clips sit between 100 and 140. Lo-fi feels right around 85–105 BPM, pop and phonk around 110–135. For very fast songs, halve the tempo so each nod falls on every other beat instead of looking frantic.`,
  },
  {
    q: 'Can I make a headbop from my own photo?',
    a: 'Yes. Choose Your photo under Character, pick an image, then use Zoom to frame the face. Sticker outline or Cartoon body adds playful flair. The headbop animation maker processes photos locally; only pick images you’re allowed to use. Want something drawn? The AI tab turns your photo into 2D avatar art (sign-in and credits required).',
  },
  {
    q: 'Why is my headbop GIF so big?',
    a: 'GIF stores every frame in full, so file size grows with detail and color. In the headbop GIF maker, Transparent or Solid backgrounds without Beat sparkles keep files small; Gradient, Retro, and Neon increase file size. If an upload limit still blocks it, export MP4 or WebM, which is usually several times smaller.',
  },
  {
    q: 'Does the headbop GIF maker work on phones?',
    a: 'Yes. Headbop Creator runs in mobile Chrome and Safari as well as on desktop, with nothing to install. GIF and PNG export work everywhere; video export depends on what each browser supports.',
  },
  {
    q: 'How long does it take to make a headbop?',
    a: 'About a minute: pick a preset, set the tempo, and download. GIFs render in seconds, while video records in real time, so a 16-beat headbop at 120 BPM takes 8 seconds.',
  },
]

/** /ai-headbop-video 的发布日期（站点地图 lastmod） */
export const AI_PAGE_PUBLISHED = '2026-12-16'
/** /ai-headbop-video 的真实 AI 2D Avatar 示例：输入是免费工作台导出的 Shiba 贴纸，输出是线上生成结果 */
const AI_AVATAR_INPUT = '/examples/ai-avatar-input-shiba.webp'
const AI_AVATAR_EXAMPLE = '/examples/ai-avatar-result-shiba.webp'
/** 注册赠送积分的资格说明：只给符合条件的新账号（验邮后发放，封锁域名与重复领取除外），与首页导出卡同一句 */
export const BONUS_LINE = `Eligible new accounts get ${SIGNUP_BONUS_CREDITS} free AI credits`
/** 注册赠送积分够做几次 */
const BONUS_VIDEOS = Math.floor(SIGNUP_BONUS_CREDITS / AI_CREDITS.video)
const BONUS_AVATARS = Math.floor(SIGNUP_BONUS_CREDITS / AI_CREDITS.avatar)
/** 「一个 / 三个 xx」：英文数字词与单复数 */
function countText(count: number, noun: string) {
  const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
  return `${words[count] ?? count} ${count === 1 ? noun : `${noun}s`}`
}

/** /photo-headbop-maker 的发布日期（站点地图 lastmod） */
export const PHOTO_PAGE_PUBLISHED = '2026-12-17'
/** /photo-headbop-maker 的照片模式示例：把本站 AI 头像示例（由原创 Shiba 贴纸生成）当作照片放进工作台照片模式截取的画面 */
export const PHOTO_MODE_SHOTS = {
  studio: '/examples/photo-mode-studio.webp',
  sticker: '/examples/photo-mode-sticker-body.webp',
  floating: '/examples/photo-mode-oval-green.webp',
} as const

const howToFaq: Faq[] = [
  {
    q: 'How long should a headbop loop be?',
    a: 'Use a whole number of beats, usually 4 or 8. At 120 BPM a 4-beat loop is exactly 2 seconds.',
  },
  {
    q: 'What frame rate looks best?',
    a: '30 fps looks smooth for video. For GIF emotes, 15–20 fps keeps files small while keeping the nod clear.',
  },
  {
    q: 'Why does my loop jump at the end?',
    a: 'The loop length is not a whole number of beats, or the frame count rounds unevenly. Pick a BPM and fps pair from the table, or use a 4-beat loop.',
  },
]

export const PAGES: readonly SitePage[] = [
  {
    path: '/',
    title: 'Free Headbop Animation Maker',
    headTitle: 'Free Headbop Animation & GIF Maker',
    label: 'Headbop maker',
    group: 'tool',
    description:
      'Headbop maker: make a character or your photo nod to any song or built-in beat, then export a looping GIF, WebM or MP4 video, or PNG. Free, no sign-up.',
    sections: [
      { heading: 'Features & Modes', table: FEATURES_TABLE },
      {
        heading: 'How to make a headbop',
        steps: [
          {
            name: 'Pick a character or photo',
            text: 'Choose from 29 original characters in 6 styles, add your own photo, or start with any headbop preset.',
          },
          {
            name: 'Set the beat',
            text: 'Pick any copyright-free built-in beat or load an audio file, then fine-tune with Tap tempo or the Tempo slider.',
          },
          {
            name: 'Customize the look',
            text: 'Choose headbop motion, aspect ratio, background (including green screen), and optional captions.',
          },
          {
            name: 'Export',
            text: 'Download your looping headbop GIF, MP4 or WebM video with sound, or transparent PNG sticker. You can also copy your setup link to share it.',
          },
        ],
      },
      {
        heading: 'What makes a good headbop',
        paragraphs: [
          'A headbop is the simplest dance there is: just nodding in time with music. Because the motion repeats on every beat, it reads instantly even at tiny emote size. Timing is what separates great headbop loops from clumsy ones. If nods drift off the beat, viewers notice within seconds; if loops are cut mid-beat, they jump each time they restart.',
          'This free headbop animation maker drives every motion from tempo math instead of hand-drawn keyframes. Set the BPM and each nod lands exactly on the beat; change it and the preview updates instantly. Every GIF and video export covers whole beats exactly, so each headbop loops without hitches.',
          'Six motion styles change how your headbop feels. Beat Nod is short, sharp, and suits phonk or trap. Side-Tilt and Groove Sway add relaxed leaning for lo-fi. Bounce and Squash & Stretch move the whole body for high-energy tracks, while Double-Beat nods twice per beat. Intensity makes any style subtler or bigger.',
        ],
        images: [
          {
            src: '/examples/shiba-headbop.webp',
            alt: 'Shiba character mid-nod in a headbop animation at 120 BPM on a sunburst background',
            caption: 'Shiba Side-Tilt, 120 BPM',
          },
          {
            src: '/examples/pixel-knight-headbop.webp',
            alt: 'Pixel knight character in a 140 BPM headbop loop on a synthwave grid background',
            caption: 'Chiptune Knight, 140 BPM',
          },
        ],
      },
      {
        heading: 'Ways to use a headbop animation',
        paragraphs: [
          'One headbop animation maker covers chat, streams, short video, and music promo. Pick the export that fits where your clip will live:',
        ],
        list: [
          'Chat emotes and stickers: the headbop GIF maker exports square loops with transparent backgrounds that drop into Discord or Slack and repeat forever.',
          'Streams: green-screen headbop videos work as VTuber-style overlays or “now playing” corners in OBS.',
          'Short video: export 9:16 headbop clips with sound for TikTok, Reels, or Shorts, or keep them silent and add trending sounds later.',
          'Music promotion: producers and DJs set headbop characters to each track’s real tempo for visualizers, release teasers, or profile videos.',
          'Reactions and memes: turn pet photos into headbop reaction GIFs nobody else has.',
        ],
      },
      {
        heading: 'Exporting a headbop GIF, WebM, or MP4',
        paragraphs: [
          'GIF is the most portable format: it plays almost everywhere, needs no player, and is the only animated export that keeps transparency. As a headbop GIF maker, the tool renders up to 480 pixels on the long side at about 25 frames per second and keeps loops short (one to two seconds, always whole beats) so files stay small. GIFs are always silent.',
          'For social posts, the headbop animation maker also exports video, which is sharper and much smaller per second. Headbop video exports at 30 fps in 720 × 720, 540 × 960, or 960 × 540 depending on aspect ratio, and lasts 8, 16, or 24 beats. Pick Solid, Retro, Neon, Gradient, or Green screen; Transparent turns white because most players can’t show video transparency. WebM works in Chrome, Edge, and Firefox; MP4 appears in browsers that support it.',
          'Sound is where most headbop videos go wrong. With any built-in beat or your own audio selected, video exports trim the track to the exact loop length, so music and motion stay locked on every repeat (requires browser support for WebCodecs audio encoding). With your own song, check the estimated BPM, set Start at so the clip begins on the downbeat, then nudge Nod timing if the headbop feels early or late.',
        ],
      },
    ],
    faq: homeFaq,
  },
  {
    path: '/presets',
    title: 'Headbop Presets',
    label: 'Presets',
    group: 'tool',
    description:
      'Ready-made headbop setups for every character style, with tempo, motion, and background. Open one in the maker and tweak it.',
    sections: [],
  },
  {
    path: '/examples',
    title: 'Headbop Examples',
    headTitle: 'Headbop Examples and Downloads',
    label: 'Examples',
    group: 'tool',
    description:
      'Download looping headbop GIFs, transparent PNG stickers, or MP4s with sound. Open an example in the free maker and edit it.',
    intro:
      'Download a GIF, transparent PNG sticker, or MP4 with sound. Use Open in Maker to edit the setup.',
    sections: [
      {
        heading: 'How we made these examples',
        paragraphs: [
          'We exported every sample from a preset in the free maker. Each card shows the dimensions, file size, and, for animations, the length of that download.',
          'These examples use our original characters and built-in beats. You can use them in posts, streams, and commercial projects.',
          'Open in Maker loads the character, motion, tempo, and background. Want your own pet instead? Use the [photo headbop maker](/photo-headbop-maker).',
        ],
      },
      {
        heading: 'Choose a file format',
        list: [
          'GIF loops without sound. Use it for reactions or emotes. Choose a transparent background in the maker if you need one.',
          'PNG is a still image with a transparent background. Use it for stickers, thumbnails, or overlays.',
          'MP4 works well for video posts and editors. The MP4 examples include sound. If you choose a transparent background in the maker, MP4 exports use white.',
          'In the maker, use Download WebM if Download MP4 is unavailable. Sound depends on browser support.',
        ],
      },
    ],
  },
  {
    path: '/photo-headbop-maker',
    title: 'Photo Headbop Maker',
    headTitle: 'Free Photo Headbop Maker (No Upload)',
    label: 'Photo Headbop Maker',
    group: 'tool',
    updated: PHOTO_PAGE_PUBLISHED,
    description:
      'Make a photo of your pet nod to a beat, free in your browser. Frame the face, add a sticker outline, then export a GIF, video, or PNG. Nothing is uploaded.',
    intro:
      'Turn a pet photo or any picture you like into a headbop that nods on the beat. It is free, needs no account, and your photo stays on your device.',
    sections: [
      {
        heading: 'How to make a photo headbop',
        steps: [
          {
            name: 'Open photo mode',
            text: 'Use the button above, or choose Your photo under Character in the headbop maker. Select Choose a photo and pick an image from your device.',
          },
          {
            name: 'Frame the face',
            text: 'Move the Zoom slider until the face fills the shape, then drag the preview to center it. Leave a little room around the ears.',
          },
          {
            name: 'Pick a shape and style',
            text: 'Choose Circle or Oval. Sticker outline adds a white border, and Cartoon body adds a drawn neck and shoulders. Turn it off for a floating head.',
          },
          {
            name: 'Set the motion and tempo',
            text: `Pick a headbop motion such as Beat Nod or Bounce. Set the tempo from ${BPM_MIN} to ${BPM_MAX} BPM with the slider or Tap tempo, or choose a built-in beat under Sound.`,
          },
          {
            name: 'Choose a background',
            text: 'Under Look, pick an aspect ratio and a background. Transparent suits GIF and PNG stickers. Green screen suits video you plan to key out in an editor.',
          },
          {
            name: 'Export',
            text: 'Download a headbop GIF, a PNG sticker, or a WebM or MP4 video. Which video formats and sound you get depends on your browser.',
          },
        ],
      },
      {
        heading: 'What the photo controls do',
        paragraphs: [
          'Photo mode treats your picture as a cut-out head. The headbop maker crops it to a shape, places it on the character rig, and moves it with the same tempo math as the built-in headbop characters. Every nod lands on the beat you set, and exports always cover whole beats, so a photo headbop loops without a jump.',
          'Zoom scales the image inside the shape, and dragging the preview moves it. Circle is the classic sticker look. Oval is narrower and taller, which suits long faces, tall ears, and hats. Sticker outline draws a white rim around the shape so the head stands out on busy or dark backgrounds.',
          'Cartoon body draws a simple neck and shoulders under the head, so your headbop has a little body to bob on. Turn it off and the photo headbop becomes a floating head, which reads well as a small chat emote or a reaction sticker.',
        ],
        images: [
          {
            src: PHOTO_MODE_SHOTS.sticker,
            alt: 'Shiba avatar cropped to a circle with a white sticker outline and a cartoon body on a sunburst background',
            caption: 'Circle, Sticker outline, and Cartoon body',
          },
          {
            src: PHOTO_MODE_SHOTS.floating,
            alt: 'Shiba avatar cropped to an oval as a floating head on a green screen background',
            caption: 'Oval with Cartoon body off, on Green screen',
          },
        ],
      },
      {
        heading: 'Choose a photo that works',
        paragraphs: [
          'A good photo headbop starts with a clear face. The crop only shows a small area, so a picture that looks fine full size can turn into a blur once you zoom in on the head.',
        ],
        list: [
          'Pick a front view with both eyes visible. A face turned sideways looks flat when it nods.',
          'Use the original file, not a screenshot or a copy saved from a chat app. More pixels let you zoom in without blur.',
          'Choose a shot taken in daylight or a bright room, with the face in focus.',
          'Let the head fill a good part of the frame. If the face is tiny in the original, zooming in shows every pixel.',
          'Pick a plain background. Photo mode crops to a shape and does not cut around hair or fur, so whatever sits behind the head stays inside the circle.',
          'Use a PNG, JPG, or WebP. If an image will not open, save it in one of those formats and try again.',
        ],
      },
      {
        heading: 'Pet photo headbops',
        paragraphs: [
          'Pets make some of the best photo headbops: a cat that suddenly nods to a phonk beat or a dog bobbing at the right tempo gets a reaction every time. The steps are the same as for any other headbop, with a few extras.',
          'Catch your pet looking at the camera. A squeaky toy or a treat held above the lens helps. Take a burst of shots and pick the sharpest one, since pets rarely sit still and motion blur is easy to miss on a phone screen.',
          'Fit the ears inside the shape. Try Oval for rabbits, long-eared dogs, and cats with tall ears, and zoom out a little so the ear tips are not cut off. Dark fur loses detail in dim light, so a photo near a window usually beats one taken at night.',
          'For a pet headbop, Beat Nod is short and snappy, Side-Tilt has the curious head tilt pets already do, and Bounce suits a hyper dog. Prefer a drawn pet? Start from one of the animal [headbop presets](/presets) or browse [headbop examples](/examples).',
        ],
      },
      {
        heading: 'Your photo stays on your device',
        paragraphs: [
          'In photo mode, your browser opens the image, crops it, and draws every headbop frame. Nothing is uploaded to Headbop Creator, and exports are created on your device too. Closing the tab clears the picture from the maker.',
          'Copy share link saves the character, motion, tempo, background, and captions in the address, but not your photo or sound. Anyone who opens the link sees the same setup with a built-in character. Send the exported file instead if you want to share the photo headbop itself.',
          'Only use photos you have permission to use, and ask before you animate someone else’s face. See our [privacy policy](/privacy) for how the site handles data.',
        ],
      },
      {
        heading: 'Exporting your photo headbop',
        list: [
          'GIF: plays almost anywhere and keeps a transparent background. Use a headbop GIF for chat reactions and emotes. GIFs are always silent.',
          'PNG sticker: a still image of the head with a transparent background, ready for sticker packs, thumbnails, or overlays.',
          'WebM or MP4: sharper and smaller than a GIF, and can include a built-in beat or your own audio where your browser supports it. Video can’t keep transparency, so a Transparent background turns white. Pick Solid, Retro, Neon, Gradient, or Green screen instead.',
          'Green screen: export a video and key out the green in an editor or streaming app to place your photo headbop over other footage.',
        ],
      },
      {
        heading: 'Free photo mode, AI 2D Avatar, or AI Headbop Video?',
        paragraphs: [
          `Free photo mode keeps your picture exactly as it is and turns it into a headbop at the tempo you choose. AI 2D Avatar redraws a photo as a flat cartoon portrait; choose Animate in 2D studio to open it here in photo mode and set the tempo. AI Headbop Video animates the face itself in a silent ${AI_VIDEO_SECONDS}-second MP4, and the model sets the pace.`,
          `Both AI modes need sign-in, upload the image for checks and generation, and use credits. ${BONUS_LINE} after email verification. Read the [AI headbop video guide](/ai-headbop-video) for photo rules, and see credit packs on the [Pricing page](/pricing).`,
        ],
        table: {
          caption: 'Free photo mode compared with the AI modes',
          head: ['', 'Free photo mode', 'AI 2D Avatar', 'AI Headbop Video'],
          rows: [
            [
              'Cost',
              'Free',
              `${AI_CREDITS.avatar}\u00a0credits`,
              `${AI_CREDITS.video}\u00a0credits`,
            ],
            ['Sign-in', 'No', 'Yes', 'Yes'],
            ['Your photo', 'Stays on your device', 'Uploaded', 'Uploaded'],
            [
              'Result',
              'GIF, PNG, WebM or MP4',
              'Still cartoon image',
              `Silent MP4, about ${AI_VIDEO_SECONDS}\u00a0seconds`,
            ],
            [
              'Tempo',
              `You set ${BPM_MIN}–${BPM_MAX}\u00a0BPM`,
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
        a: 'Yes. Photo mode is part of the free headbop maker: no account, no credits, and no watermark from Headbop Creator. Only the optional AI modes use credits.',
      },
      {
        q: 'Is my photo uploaded anywhere?',
        a: 'No. In photo mode your browser reads and draws the image, and the file never reaches our servers. Share links leave the picture out, so send the exported headbop if you want others to see it.',
      },
      {
        q: 'Can I make my cat or dog nod?',
        a: 'Yes. Pick a sharp shot where your pet faces the camera, zoom until the face fills the shape, and try Oval for tall ears. Turn off Cartoon body if a floating headbop suits your pet better.',
      },
      {
        q: 'Why does my photo look blurry?',
        a: 'The crop shows only a small part of the picture, so zooming in on a small image enlarges its pixels. Start from the original file, not a screenshot, and pick one where the face is in focus.',
      },
      {
        q: 'Can I remove the background around the face?',
        a: 'Photo mode crops to a circle or oval and does not cut around hair or fur. Pick a shot with a plain background. With the Transparent background, everything outside the shape is transparent in GIF and PNG exports.',
      },
      {
        q: 'Can I animate an AI avatar the same way?',
        a: 'Yes. After you make an AI 2D Avatar, choose Animate in 2D studio. The avatar opens in photo mode, where you can set the headbop tempo, motion, and background for free.',
      },
      {
        q: 'Can I use a photo of someone else?',
        a: 'Only with their permission. You are responsible for having the rights to any image you add, especially if you post the headbop.',
      },
    ],
  },
  {
    path: '/ai-headbop-video',
    title: 'AI Headbop Video Generator',
    label: 'AI Headbop Video',
    group: 'tool',
    updated: AI_PAGE_PUBLISHED,
    description: `Turn one photo into a silent ${AI_VIDEO_SECONDS}-second MP4 or a flat 2D avatar. See what each mode costs and which photos to use.`,
    intro: `Make a silent ${AI_VIDEO_SECONDS}-second headbop video from a photo of yourself or your pet.`,
    sections: [
      {
        heading: 'How to make your video',
        steps: [
          {
            name: 'Sign in',
            text: `Use Google or an email code. ${BONUS_LINE} after email verification, enough for ${countText(BONUS_VIDEOS, 'video')} or ${countText(BONUS_AVATARS, 'avatar')}.`,
          },
          {
            name: 'Choose a mode',
            text: `Choose AI Headbop Video (${AI_CREDITS.video} credits) for a short MP4 or AI 2D Avatar (${AI_CREDITS.avatar} credits) for a still cartoon portrait.`,
          },
          {
            name: 'Choose a photo',
            text: 'Pick a PNG, JPG, or WebP with one face turned toward the camera. Your browser converts the image to JPEG and shrinks it if needed before uploading.',
          },
          {
            name: 'Confirm you can use the photo',
            text: 'Read the age and permission requirements in AI Studio and check the box before selecting Generate.',
          },
          {
            name: 'Generate',
            text: 'We check the photo first. If it passes, generation starts. A video often takes longer than an avatar, and wait times vary.',
          },
          {
            name: 'Download your result',
            text: 'Save your video or avatar. You can also open the avatar in the free 2D maker or use it to make a video.',
          },
        ],
      },
      {
        heading: 'Video or avatar?',
        paragraphs: [
          'Choose AI Headbop Video to animate the face in your photo. The model aims for a gentle, rhythmic nod with a steady camera. Movement and background details can vary from clip to clip. The result is a silent MP4.',
          'Choose AI 2D Avatar for a still cartoon portrait. It aims for bold outlines, flat colors and a simple background. Use the image as a sticker or profile picture, or animate it in the free 2D maker.',
          'If you are not sure which one you want, start with the avatar. It costs less, and from the result you can still go on to make a video without uploading the photo again.',
        ],
        table: {
          caption: 'AI Headbop Video compared with AI 2D Avatar',
          head: ['', 'AI Headbop Video', 'AI 2D Avatar'],
          rows: [
            ['Credits per run', `${AI_CREDITS.video} credits`, `${AI_CREDITS.avatar} credits`],
            ['Result', `Silent MP4, about ${AI_VIDEO_SECONDS} seconds`, 'Still cartoon image'],
            ['Wait', 'Usually longer', 'Usually shorter'],
            ['After download', 'Add music in a video editor', 'Use it as a sticker or animate it'],
          ],
          note: 'If generation fails, we return the credits reserved for that run.',
        },
      },
      {
        heading: 'A Shiba sticker becomes an avatar',
        paragraphs: [
          'We exported our Shiba sticker from the free 2D maker and used it to generate this avatar. The result faces forward and keeps the red bandana.',
          'In AI Studio, choose “Animate in 2D studio” to set the avatar’s tempo, motion and background. Choose “Turn into AI video” to reuse the same image, then select Generate again.',
        ],
        images: [
          {
            src: AI_AVATAR_INPUT,
            alt: 'Shiba sticker with a tilted head and a red bandana',
            caption: 'Before: Shiba sticker from the free 2D maker',
          },
          {
            src: AI_AVATAR_EXAMPLE,
            alt: 'Front-facing Shiba avatar on a white background',
            caption: `After: AI 2D Avatar (${AI_CREDITS.avatar} credits)`,
          },
        ],
      },
      {
        heading: 'How to choose a photo',
        paragraphs: [
          'For an AI headbop video, start with a clear, front-facing photo in good light.',
        ],
        list: [
          'Pick a photo of one person or one pet so there is a clear face to animate.',
          'Choose a front view with both eyes visible. A masked or shadowed face may be rejected.',
          'Frame the head and shoulders, with a little space above the head for movement.',
          'Use daylight or a bright room, and make sure the face is in focus.',
          'Use a simple background so the face stands out.',
          'For a pet photo, try a dog or cat looking toward the camera.',
        ],
      },
      {
        heading: 'Which photos you can use',
        paragraphs: [
          'Before generating, confirm you meet the age and permission requirements shown in AI Studio. Read the full photo rules in our [Terms of Use](/terms).',
          'Use a photo you have permission to upload. Everyday family and pet photos can be used if they meet the photo rules. Photos of public figures or with nudity, sexual content or graphic violence are rejected.',
          'New uploads are checked before generation. If we can’t confirm a photo meets the rules, we stop before reserving any credits. If the check is unavailable, try again in a few minutes. Our generation provider also applies its safety filters.',
          'Photos you choose in the free 2D maker stay on your device.',
        ],
      },
      {
        heading: 'What happens to your photo',
        paragraphs: [
          'Before anything leaves your device, your browser redraws the photo as a JPEG. That also drops the camera details stored in the original file, such as the date and location.',
          'We store uploads and results in your account. Cloudflare Workers AI checks new uploads. If a photo passes, we send it to fal.ai for generation. You can delete your account in settings.',
          'When you reuse your own avatar for video, we skip the second photo check. The generation provider still applies its safety filters. See our [privacy policy](/privacy).',
        ],
      },
      {
        heading: 'Credits and pricing',
        paragraphs: [
          `A video costs ${AI_CREDITS.video} credits and an avatar costs ${AI_CREDITS.avatar}. ${BONUS_LINE} after email verification. AI Studio shows your balance and the cost before you generate.`,
          `Buy a one-time credit pack if you need more. Pack credits expire ${PACK_CREDIT_DAYS} days after purchase. See current prices on the [Pricing page](/pricing). A rejected upload costs 0 credits. If generation fails, we return the credits reserved for that run.`,
          'See Share & Earn in the [Terms of Use](/terms) for referral credit eligibility.',
        ],
      },
      {
        heading: 'Adding music to an AI headbop video',
        paragraphs: [
          'The AI clip has no audio track, which leaves the soundtrack up to you. Open the clip in a video editor that supports MP4 and add a soundtrack.',
          `Because the clip is about ${AI_VIDEO_SECONDS} seconds long, you can repeat it a few times on the timeline for a longer post. Try nudging the audio left or right until the nods feel right with the music, since the model sets its own pace. Only use music you have the rights to share.`,
        ],
      },
      {
        heading: 'When to use the free 2D maker',
        paragraphs: [
          'Choose an AI headbop video when you want to animate a face directly from a photo. The model sets the pace, and the clip is silent.',
          `Use the free 2D maker if you want to pick the tempo, from ${BPM_MIN} to ${BPM_MAX} beats per minute. Add a built-in beat or your own audio and animate a character, photo or avatar. Save a GIF or transparent PNG, or export a video with audio if your browser supports it. You can use the maker without an account.`,
          'What you can export depends on your browser. GIF and PNG work in current browsers. WebM and MP4 need video encoding support, and MP4 only appears where your browser can make it. If your browser can export video but can’t add sound, the maker can save a silent clip and will let you know. If video export is unavailable, save a GIF.',
          'To time a cartoon avatar to a specific song, make the avatar in AI Studio, then choose “Animate in 2D studio” and set the tempo there.',
        ],
        images: [{ example: 'shiba-side-tilt' }, { example: 'capybara-vibe' }],
      },
    ],
    faq: [
      {
        q: 'What is an AI headbop video?',
        a: `It is a short, silent MP4 that animates a nod from one photo. The video lasts about ${AI_VIDEO_SECONDS} seconds.`,
      },
      {
        q: 'How much does a video cost?',
        a: `A video costs ${AI_CREDITS.video} credits. ${BONUS_LINE} after email verification, enough for ${countText(BONUS_VIDEOS, 'video')}. You can also use the free 2D maker.`,
      },
      {
        q: 'Can I add music?',
        a: 'The AI clip is silent. Add a soundtrack in a video editor, or use the free 2D maker to export with audio in a supported browser.',
      },
      {
        q: 'Can I set the tempo?',
        a: `The AI video model sets the pace. To choose a tempo from ${BPM_MIN} to ${BPM_MAX} beats per minute, use the free 2D maker.`,
      },
      {
        q: 'Why was my photo rejected?',
        a: 'The check may flag a photo for content that breaks the rules, or because a face isn’t clear enough to review. Try a clear photo you have permission to use. Rejected uploads use no credits.',
      },
      {
        q: 'Can I use a photo of a friend?',
        a: 'Yes, with their permission and if the photo meets the upload rules.',
      },
      {
        q: 'What happens if generation fails?',
        a: 'We automatically return the credits reserved for that run. You can try again.',
      },
      {
        q: 'Is there a watermark?',
        a: 'Headbop Creator adds no watermark to videos, avatars or free 2D exports.',
      },
    ],
  },
  {
    path: '/how-to-make-headbop-animation',
    title: 'How to Make a Headbop Animation',
    label: 'How to make a headbop',
    group: 'guides',
    description:
      'Step-by-step guide to a headbop loop that stays on beat, with a BPM to loop length table and vertical video sizes.',
    intro:
      'A good headbop has two parts: the nod lands on every beat, and the loop ends on a whole beat so it repeats cleanly.',
    sections: [
      {
        heading: 'Steps',
        steps: [
          {
            name: 'Find the tempo',
            text: 'Pick a built-in beat, load your own audio file to estimate its BPM, or use Tap tempo in the maker.',
          },
          {
            name: 'Pick a loop length',
            text: 'Use an even number of beats—usually 4 or 8. Headbop Creator snaps exports to whole beats automatically; use the table below if you’re editing in another app.',
          },
          {
            name: 'Choose the character and style',
            text: 'A small nod reads as calm; a deep bounce reads as hype.',
          },
          {
            name: 'Set the canvas size',
            text: 'Pick 1:1 for emotes and chat, 9:16 for vertical video, or 16:9 for widescreen.',
          },
          {
            name: 'Export and test',
            text: 'Export a GIF, or a WebM or MP4 video with sound included (sound needs one of the browsers that support WebCodecs audio encoding), and check that each nod lands on the beat.',
          },
        ],
      },
      { heading: 'BPM to loop length', table: bpmTable },
      {
        heading: 'Vertical video sizes',
        table: {
          caption: 'Common sizes for short vertical video',
          head: ['Platform', 'Aspect ratio', 'Size (pixels)', 'Note'],
          rows: [
            [
              'TikTok',
              '9:16',
              '1080 × 1920',
              'Keep the character away from the bottom caption area',
            ],
            [
              'Instagram Reels',
              '9:16',
              '1080 × 1920',
              'Feed previews crop to 4:5; keep the head centered.',
            ],
            ['YouTube Shorts', '9:16', '1080 × 1920', 'Square 1:1 works too, but adds black bars.'],
          ],
          note: 'These are standard upload sizes. Headbop Creator exports 9:16 video at 540 × 960; check each platform for current limits.',
        },
      },
    ],
    faq: howToFaq,
  },
  {
    path: '/vector-headbop-guide',
    title: 'Vector Headbop vs AI Video Headbop',
    label: 'Vector vs AI video',
    group: 'guides',
    description:
      'Compare 2D vector or cut-out headbop animation with AI-generated video: timing, file size, loop quality, cost and control.',
    intro:
      'There are two common ways to make a character bob its head: animate a 2D drawing, or ask an AI video model to generate the motion. They suit different jobs.',
    sections: [
      {
        heading: 'Comparison',
        table: {
          caption: '2D vector or cut-out animation compared with AI video',
          head: ['', '2D vector / cut-out', 'AI video'],
          rows: [
            [
              'Beat timing',
              'Exact: each nod is one beat at the BPM you set',
              'Approximate; motion rarely lands on a set tempo',
            ],
            [
              'Seamless loop',
              'Built in when the loop is a whole number of beats',
              'Often needs trimming or cross-fades',
            ],
            [
              'File size',
              'Small; flat colors compress well in GIF, WebM, and MP4',
              'Large; detailed video frames don’t compress well',
            ],
            [
              'Transparent background',
              'Built-in for GIF and PNG stickers; green screen option for video',
              'Usually needs background removal afterwards',
            ],
            [
              'Sound',
              'Built-in copyright-free beats or your own local audio in WebM/MP4, in browsers that support WebCodecs audio encoding',
              'Usually silent or needs audio added separately',
            ],
            ['Speed', 'Instant preview in the browser', 'Seconds to minutes per generation'],
            ['Cost', 'Free', 'Usually paid per generation'],
            ['Look', 'Clean, graphic, consistent', 'Realistic or painterly; varies between runs'],
            [
              'Best for',
              'Emotes, reaction GIFs, music loops on a fixed tempo',
              'One-off clips where realism matters more than timing',
            ],
          ],
        },
      },
      {
        heading: 'Cut-out animation in practice',
        paragraphs: [
          'Cut-out animation splits a character into a head and a body, then rotates the head around a pivot near the neck. A small rotation plus a slight squash on the downbeat is enough to read as a nod.',
          'Because the motion is driven by tempo math, changing the BPM updates the animation instantly without redrawing anything. That’s how every preset in Headbop Creator works.',
        ],
      },
    ],
  },
  {
    path: '/gif-export-tips',
    title: 'GIF and Video Export Tips',
    label: 'GIF export tips',
    group: 'guides',
    description:
      'Size, frame rate and file size quick reference for headbop GIFs, WebM and MP4 on chat apps, streaming emotes and short video.',
    intro:
      'Chat apps and emote slots have tight size limits. Values marked "limit" are published by the platform; values marked "suggested" are our recommendations.',
    sections: [
      {
        heading: 'Quick reference',
        table: {
          caption: 'GIF and video settings by platform',
          head: ['Use', 'Format', 'Size', 'Frame rate', 'File size'],
          rows: [
            [
              'Discord custom emoji',
              'GIF',
              '128 × 128 (suggested)',
              '15–20 fps (suggested)',
              'Up to 256 KB (limit)',
            ],
            [
              'Discord chat upload',
              'GIF or WebM',
              '480 px wide (suggested)',
              '20–30 fps (suggested)',
              'Up to 10 MB on free accounts (limit)',
            ],
            [
              'Twitch animated emote',
              'GIF',
              '112 × 112, with 56 and 28 versions (limit)',
              'Max 60 frames (limit)',
              'Up to 1 MB (limit)',
            ],
            [
              'Slack custom emoji',
              'GIF',
              '128 × 128 (suggested)',
              '10–15 fps (suggested)',
              'Under 128 KB (limit)',
            ],
            [
              'Short vertical video',
              'WebM or MP4',
              '1080 × 1920 (suggested)',
              '30 fps (suggested)',
              'Keep under 50 MB (suggested)',
            ],
            [
              'Website or blog',
              'WebM',
              '720 px wide (suggested)',
              '30 fps (suggested)',
              'Under 2 MB (suggested)',
            ],
          ],
          note: 'Headbop Creator exports GIFs at up to 480 px (25 fps) and videos at 720 × 720, 540 × 960, or 960 × 540 (30 fps). Platforms change their limits, so check current specs before uploading.',
        },
      },
      {
        heading: 'Keeping GIFs small',
        list: [
          'Lower the frame rate first: 15 fps halves the size of a 30 fps GIF and a nod still reads clearly.',
          'Use a solid or transparent background—gradients add colors and increase file size.',
          'Loop exactly 4 beats instead of 8.',
          'Resize emotes to 128 × 128 px in a GIF optimizer if a chat app rejects larger files.',
        ],
      },
      {
        heading: 'When to use WebM or MP4',
        paragraphs: [
          'WebM is usually 5 to 10 times smaller than a GIF of the same clip and keeps smooth edges and full color. Use it for websites, video editors and anywhere a video file is accepted. Use GIF where only images are allowed, such as emoji slots, or when you need a transparent background.',
          'Need sound? GIFs are always silent. WebM and MP4 exports (MP4 appears where your browser supports it) can include a built-in beat or your local audio for 8, 16, or 24 beats. Sound needs one of the browsers that support WebCodecs audio encoding; in other browsers the video is saved without sound and the maker tells you. Choose MP4 for phones and social apps that don’t accept WebM.',
        ],
      },
    ],
  },
  {
    path: '/about',
    title: 'About',
    label: 'About',
    group: 'site',
    description: 'What Headbop Creator is and how it works.',
    sections: [
      {
        heading: 'How it works',
        paragraphs: [
          'Headbop Creator is a small free tool for making characters nod to a beat. It started as a way to make tempo-accurate reaction loops without opening an animation app.',
          'Built-in vector characters, built-in beats, and any photo or audio file you choose are processed right in your browser, with no account and no server upload.',
          'Optional AI modes turn a photo into a flat 2D avatar or a short silent headbop video. They require signing in, use credits, and run in the cloud.',
        ],
      },
    ],
  },
  {
    path: '/privacy',
    title: 'Privacy Policy',
    label: 'Privacy',
    group: 'site',
    description: 'How Headbop Creator handles data.',
    sections: [
      {
        heading: 'Data & privacy',
        paragraphs: [
          'The free 2D maker runs entirely in your browser. Any photo or audio file you use there stays on your device—we never receive, store, or see your photos, audio files, settings, or exported files.',
          'If you sign in with Google or an email code, we store your email address, name, and credit balance to run your account. We send sign-in codes through Cloudflare’s email service.',
          'If you use an AI mode, the photo you upload and the AI result are stored in your account. Before generating, the photo is checked automatically using Cloudflare Workers AI and, if it passes, sent to our AI provider (fal.ai) to generate the result.',
          'If you arrive through an invite link, its code is kept in this browser tab’s session storage (not a cookie) until you sign in or close the tab. When you create an account with Google through an invite link, we record who invited you so we can add the invite credits and prevent duplicate claims. For the same reason, we keep a one-way fingerprint of your Google account and email after you delete your account, so share and invite credits can’t be claimed again.',
          'Payments are handled by Stripe; we don’t see your card details.',
          'You can delete your account anytime in account settings.',
          'We use a privacy-friendly page counter (pvuv.ai) to count page views. It does not use cookies for advertising and does not build a profile of you.',
          'Our hosting provider (Cloudflare) processes standard request data such as IP address to deliver the site and block abuse.',
          `Questions? Email ${CONTACT_EMAIL}. Last updated ${CONTENT_UPDATED}.`,
        ],
      },
    ],
  },
  {
    path: '/terms',
    title: 'Terms of Use',
    label: 'Terms',
    group: 'site',
    description: 'Terms for using Headbop Creator.',
    sections: [
      {
        heading: 'Using Headbop Creator',
        paragraphs: [
          'The 2D maker is free to use; optional AI modes use paid credits. The service is provided as is, without warranties.',
          'The built-in characters and built-in beats are original to this site (beats are synthesized in your browser) and are free to use in your exports, including commercially. Exports and AI results you generate are yours to use, provided you have the rights to any photo or audio file you add—you are responsible for the copyright and licensing of your own files.',
          `AI modes: Before each upload, you must confirm the statement “${AI_CONSENT}” Photos of celebrities or public figures, and nudity, sexual, or violent content are not allowed. We check every photo automatically before generating and reject it if we can’t confirm it’s allowed; rejected photos use no credits. We may remove content and close accounts that break these rules.`,
          `Credit packs are one-time purchases and expire ${PACK_CREDIT_DAYS} days after purchase. You can request a refund within 30 days of payment (subject to review); used credits are non-refundable. If an AI run fails, its credits are returned in full.`,
          `Share & Earn: Accounts with Google sign-in get ${SHARE_EARN.share} free credits the first time they share (once per person). When someone creates their first account with Google through your invite link, you get ${SHARE_EARN.inviter} credits and they get ${SHARE_EARN.invitee} bonus credits, up to ${SHARE_EARN.maxInvites} friends. Accounts that only use email-code sign-in can’t earn share or invite credits. Signing in to an existing account, deleting and recreating an account, and inviting yourself don’t count. We may remove credits and close accounts that abuse these rewards.`,
          'Do not use the site to break the law or to overload the service.',
          `We may update these terms from time to time. Last updated ${CONTENT_UPDATED}.`,
        ],
      },
    ],
  },
  {
    path: '/contact',
    title: 'Contact',
    label: 'Contact',
    group: 'site',
    description: 'How to reach Headbop Creator.',
    sections: [
      {
        heading: 'Email',
        paragraphs: ['Send ideas, bug reports, or preset requests—we read every message.'],
      },
    ],
  },
]

export function sitePage(path: string): SitePage {
  const page = PAGES.find((entry) => entry.path === path)
  if (!page) throw new Error(`Unknown site page: ${path}`)
  return page
}

/** IndexNow 密钥：协议要求公开，静态文件 /<key>.txt 的内容等于它 */
export const INDEXNOW_KEY = '3c05bc8e357d3ac7b3f3a467a5385718'
