// 全站正文的唯一来源：页面组件、llms.txt、llms-full.txt 与站点地图都从这里生成（scripts/generate-crawler-files.ts），
// 不手抄两份。本文件不导入任何模块，构建脚本可直接用 Node 运行。

export const SITE_NAME = 'Headbop Creator'
export const SITE_URL = 'https://headbopcreator.com'
export const CONTACT_EMAIL = 'contact@headbopcreator.com'
export const SITE_SUMMARY =
  'Free in-browser tool for making headbop animations synced to any BPM. Pick one of 29 original characters in 6 styles (animals, pixel & retro, doodles, cyber & street, food & things, and pop shapes) or use your own local photo, choose a motion and background (including green screen), add a copyright-free built-in beat or your own local audio, and export a looping GIF, a WebM or MP4 video (with sound in browsers that support WebCodecs audio encoding), or a transparent PNG sticker. No sign-up, no server uploads, no AI.'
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
}
export interface Faq {
  q: string
  a: string
}
export interface SitePage {
  path: string
  /** 页面 H1 与 <title> 主体 */
  title: string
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
    a: 'A short looping clip where a character nods in time with a beat. It’s popular for reaction GIFs, chat emotes, and looping music clips.',
  },
  {
    q: 'Is Headbop Creator free?',
    a: 'Yes. Everything runs in your browser—no account and no watermark.',
  },
  {
    q: 'Do you upload my files or use AI?',
    a: 'No. Built-in characters, the built-in beats, and any photo or audio file you choose are processed right in your browser. Nothing is sent to a server, and no AI is used.',
  },
  {
    q: 'How do I match the nod to a beat or audio file?',
    a: 'Pick a built-in beat and the tempo is set for you. For your own audio file, choose it under Sound—the maker estimates the BPM, and you can adjust the tempo with Tap tempo or the Tempo slider, then line up the beats with Start at and Nod timing. Your file stays on your device; only use audio you have the right to use.',
  },
  {
    q: 'Can I use the built-in beats in my videos?',
    a: 'Yes. The built-in beats are synthesized in your browser—no samples or third-party recordings—so they’re copyright-free to use in your posts, including commercially. That only applies to the built-in beats; if you load your own audio file, you’re responsible for having the rights to use it. Want to use a platform’s built-in sound library instead? Export with No sound and add the audio when you post.',
  },
  {
    q: 'Which export format should I pick?',
    a: 'Use GIF for chat apps and emotes (supports transparent backgrounds, always silent). Use WebM or MP4 (where your browser supports it) for social posts and video editors—they’re sharper, use a solid background, last 8, 16, or 24 beats, and include your beat or audio in browsers that support WebCodecs audio encoding. Pick Green screen under Look to remove the background in a video editor. Use PNG sticker for a transparent still image without background or text.',
  },
  {
    q: 'Can I share a setup with someone?',
    a: 'Yes. Click Copy share link—your character, motion, BPM, background, and captions are saved in the URL. Sound settings and local photo or audio files aren’t included in the link—your files stay on your device.',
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
    title: 'Headbop Animation Maker',
    label: 'Headbop maker',
    group: 'tool',
    description:
      'Make a character or photo nod on beat. Add a copyright-free built-in beat or your own audio, then export a GIF, video (with sound in browsers that support WebCodecs audio encoding), or PNG sticker. Free, no sign-up.',
    sections: [
      {
        heading: 'How to make a headbop',
        steps: [
          {
            name: 'Pick a character or photo',
            text: 'Choose from 29 original characters in 6 styles, add your own photo, or start from a preset.',
          },
          {
            name: 'Set the beat',
            text: 'Pick a copyright-free built-in beat, load your own audio file, use Tap tempo, or drag the Tempo slider.',
          },
          {
            name: 'Customize the look',
            text: 'Pick a motion style, aspect ratio, background (including green screen), and optional captions.',
          },
          {
            name: 'Export',
            text: 'Download a looping GIF, a WebM or MP4 video (with or without sound), or a transparent PNG sticker—or copy a link to share your setup.',
          },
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
          'Built-in vector characters, built-in beats, and any photo or audio file you choose are processed right in your browser. There’s no account, no server upload, and no AI.',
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
          'Animations are made entirely in your browser. Any photo or audio file you choose stays on your device—we never receive, store, or see your photos, audio files, settings, or exported files.',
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
          'Headbop Creator is provided free and as is, without warranties.',
          'The built-in characters and built-in beats are original to this site (beats are synthesized in your browser) and are free to use in your exports, including commercially. Animations you export are yours to use, provided you have the rights to any photo or audio file you add—you are responsible for the copyright and licensing of your own files.',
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
