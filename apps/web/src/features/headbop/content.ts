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
    ['Output', 'GIF, WebM, PNG', 'PNG', 'MP4, 6s, silent'],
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
  note: 'New accounts get 10 free credits. If generation fails, credits are refunded automatically.',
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
export interface Section {
  heading: string
  paragraphs?: readonly string[]
  steps?: readonly { name: string; text: string }[]
  list?: readonly string[]
  table?: Table
  /** 正文示例图：public 下的静态文件，统一 480 × 480，懒加载 */
  images?: readonly { src: string; alt: string; caption: string }[]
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
    a: 'Yes. The 2D headbop animation maker runs in your browser with no account and no watermark. Optional AI modes, such as photo-to-headbop video, use credits; every new account starts with 10.',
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
    headTitle: 'Headbop Examples: GIF, MP4 & PNG Downloads',
    label: 'Examples',
    group: 'tool',
    description:
      'Download real headbop exports from the free maker: looping GIFs, transparent PNG stickers, and MP4s with a built-in beat. Open any one in the maker.',
    intro:
      'Every file here was exported from the free headbop maker and left unedited. Check its real size and length, download it, or open the same setup in the maker.',
    sections: [
      {
        heading: 'How these examples were made',
        paragraphs: [
          'Each example starts from a preset. We opened the preset in the maker and clicked Download GIF, PNG sticker, or Download MP4, the same buttons you use. Nothing was edited or compressed afterwards, so the size and length on each card are what a fresh export gives you.',
          'The characters and beats are original to Headbop Creator, and the beats are generated in the browser, so you can use these files in posts, streams, and commercial projects.',
          'Open in Maker loads the character, motion, tempo, and background. Share links don’t include sound, so for a video example, pick the beat named on its card under Sound before you download.',
        ],
      },
      {
        heading: 'Which format to choose',
        list: [
          'GIF: for chat apps, emotes, and reaction posts. Plays almost everywhere and keeps transparent backgrounds, but it’s always silent and grows quickly with detail.',
          'PNG sticker: one transparent frame for stickers, thumbnails, and overlays. The smallest file on this page.',
          'MP4: for TikTok, Reels, Shorts, and video editors. Sharper than GIF and carries the beat; transparent backgrounds turn white because most players can’t show video transparency.',
          'WebM: the same video in a format Chrome, Edge, and Firefox play natively. Use it on websites, or when your browser has no MP4 button.',
        ],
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
          'Credit packs are one-time purchases and expire 365 days after purchase. You can request a refund within 30 days of payment (subject to review); used credits are non-refundable. If an AI run fails, its credits are returned in full.',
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
