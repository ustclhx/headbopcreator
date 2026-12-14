// 缩略图 SVG 的插画用色（与 Canvas 角色同色），不属于页面主题 token
export const ART = {
  c23314a: '#23314a',
  c00b140: '#00b140',
  c24104f: '#24104f',
  c2f2a36: '#2f2a36',
  c5ef0ff: '#5ef0ff',
  c6cc65a: '#6cc65a',
  c7fd8ff: '#7fd8ff',
  c8fb3cf: '#8fb3cf',
  c9be36b: '#9be36b',
  c9c6e46: '#9c6e46',
  cb79cff: '#b79cff',
  cb8865a: '#b8865a',
  cd9662a: '#d9662a',
  ce6e6ee: '#e6e6ee',
  cf2a541: '#f2a541',
  cf3efff: '#f3efff',
  cf7924a: '#f7924a',
  cff4fd8: '#ff4fd8',
  cff5d6c: '#ff5d6c',
  cff6b8f: '#ff6b8f',
  cff6bd6: '#ff6bd6',
  cff7a9c: '#ff7a9c',
  cff7ab8: '#ff7ab8',
  cff9a3c: '#ff9a3c',
  cff9ad5: '#ff9ad5',
  cffb347: '#ffb347',
  cffb3cc: '#ffb3cc',
  cffd44a: '#ffd44a',
  cffd56b: '#ffd56b',
  cffd84d: '#ffd84d',
  cfff3dc: '#fff3dc',
  cfff4f8: '#fff4f8',
  cfff: '#fff',
  blush: 'rgba(255,120,140,0.55)',
} as const

/** 工作台强调色：沿用插画的暖黄与深紫描边 */
export const STUDIO = { accent: '#ffd23f', ink: '#2a1f3d' } as const

/** 在工作台范围内覆盖主色 token：主按钮、选中态、滑块都变成暖黄底配深紫字 */
export const STUDIO_THEME = {
  '--primary': STUDIO.accent,
  '--primary-foreground': STUDIO.ink,
} as Record<string, string>

/** 舞台外框：暖黄底、深紫描边、贴纸式硬阴影 */
export const STAGE_FRAME = {
  backgroundColor: STUDIO.accent,
  borderColor: STUDIO.ink,
  boxShadow: `6px 6px 0 ${STUDIO.ink}`,
} as const

/** 选中的角色格：内描边，不会被横滑容器裁掉 */
export const SELECTED_TILE = {
  backgroundColor: STUDIO.accent,
  boxShadow: `inset 0 0 0 3px ${STUDIO.ink}`,
} as const
export const ACCENT_DOT = { backgroundColor: STUDIO.accent, borderColor: STUDIO.ink } as const
