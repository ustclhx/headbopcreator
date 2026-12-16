// /examples 的示例定义（纯数据，不导入任何模块）：/ai-headbop-video 正文也从这里取示例名、替代文字，
// 让 content.ts 不必载入角色与节拍代码（jobs 也会编译 content.ts，没有浏览器音频类型）。
// 节拍与背景 id 的合法性由 examples.ts 按 BeatId / BackgroundId 收窄类型时检查。说明见 examples.ts 顶部。

export type ExampleFormat = 'gif' | 'png' | 'mp4' | 'webm'

export interface ExampleDefOf<Beat extends string = string, Background extends string = string> {
  /** 文件名主体：public/examples/<id>.<ext>，外部可能直链，已有的不改名 */
  id: string
  name: string
  /** 生成用的预设：角色、动作、BPM、背景、闪光取自它（只在生成脚本里用） */
  preset: string
  /** 覆盖预设背景（透明贴纸） */
  background?: Background
  format: ExampleFormat
  /** 视频写进文件的内置节拍；节拍的 BPM 与推荐动作须与预设一致，选中时工作台不会改动作和速度 */
  beat?: Beat
  /** 按预览画面写的替代文字（规格行已给出动作、速度与格式） */
  alt: string
}

/** 顺序即页面顺序：按品类排，覆盖全部 6 个品类与 GIF、透明 PNG、带声音视频三种导出 */
export const EXAMPLE_DEF_LIST = [
  {
    id: 'shiba-side-tilt',
    name: 'Shiba Side-Tilt',
    preset: 'shiba-classic',
    format: 'gif',
    alt: 'Shiba tilting its head against an orange sunburst',
  },
  {
    id: 'capybara-vibe',
    name: 'Capybara Vibe',
    preset: 'capy-vibe',
    format: 'gif',
    alt: 'Capybara with an orange on its head, swaying on a yellow background',
  },
  {
    id: 'shiba-sticker',
    name: 'Shiba Sticker',
    preset: 'shiba-sticker',
    format: 'png',
    alt: 'Shiba with a transparent background',
  },
  {
    id: 'chiptune-knight',
    name: 'Chiptune Knight',
    preset: 'knight-chiptune',
    format: 'gif',
    alt: 'Pixel-art knight nodding on a purple neon grid',
  },
  {
    id: 'alien-phonk',
    name: 'Alien Phonk',
    preset: 'alien-phonk',
    format: 'mp4',
    beat: 'classic-phonk',
    alt: 'Pixel alien on a purple grid',
  },
  {
    id: 'ghost-squish',
    name: 'Ghost Squish',
    preset: 'ghost-squash',
    format: 'gif',
    alt: 'Smiling ghost squishing up and down among sparkles on a purple grid',
  },
  {
    id: 'stick-buddy-dance',
    name: 'Stick Buddy Dance',
    preset: 'stick-dance',
    format: 'gif',
    alt: 'Stick figure bouncing on a yellow background',
  },
  {
    id: 'tv-synthwave',
    name: 'TV Synthwave',
    preset: 'crt-synthwave',
    format: 'gif',
    alt: 'TV-headed character in an orange hoodie swaying on a purple grid',
  },
  {
    id: 'burger-bop',
    name: 'Burger Bop',
    preset: 'burger-swag',
    format: 'gif',
    alt: 'Burger wearing sunglasses tilting against an orange sunburst',
  },
  {
    id: 'boba-bounce',
    name: 'Boba Bounce',
    preset: 'boba-bounce',
    format: 'mp4',
    beat: 'br-funk',
    alt: 'Boba tea cup on a pink and blue gradient',
  },
  {
    id: 'spring-boing',
    name: 'Spring Boing',
    preset: 'spring-boing',
    format: 'gif',
    alt: 'Smiley face bouncing on a spring against a yellow background',
  },
  {
    id: 'pop-art-sticker',
    name: 'Pop Art Sticker',
    preset: 'pop-face-nod',
    background: 'transparent',
    format: 'png',
    alt: 'Pop-art character with a square red face and a transparent background',
  },
] as const satisfies readonly ExampleDefOf[]
