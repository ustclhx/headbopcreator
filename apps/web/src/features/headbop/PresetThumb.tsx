// 纯静态 SVG：预设缩略图与角色选择按钮的头像，服务端可直接渲染。
// 角色图形与 Canvas 动画共用同一份绘制代码（characters/svg-pen.ts 录制），背景插画用色是常量。
import { type ReactNode, useId } from 'react'
import { ART } from './art-colors.ts'
import {
  type CharacterId,
  drawBuiltIn,
  getCharacter,
  HEAD_OFFSET,
  REST_POSE,
} from './characters/index.ts'
import { FACE_BOX } from './characters/pen.ts'
import { recordSvg, type SvgDrawing, type SvgNode } from './characters/svg-pen.ts'
import type { BackgroundId } from './engine.ts'
import type { Preset } from './presets.ts'

// 静态缩略图都画静止姿态，同一角色只录一次
const faces = new Map<CharacterId, SvgDrawing>()
const figures = new Map<CharacterId, SvgDrawing>()

function faceDrawing(id: CharacterId): SvgDrawing {
  let d = faces.get(id)
  if (!d) {
    const def = getCharacter(id)
    d = recordSvg((pen) => {
      pen.lineJoin = 'round'
      pen.lineCap = 'round'
      def.drawHead(pen, REST_POSE, 'face')
    })
    faces.set(id, d)
  }
  return d
}

function figureDrawing(id: CharacterId): SvgDrawing {
  let d = figures.get(id)
  if (!d) {
    d = recordSvg((pen) => drawBuiltIn(pen, id, { ...REST_POSE, tilt: -0.14 }))
    figures.set(id, d)
  }
  return d
}

function renderNodes(nodes: readonly SvgNode[], uid: string): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.kind) {
      case 'path':
        return (
          <path
            // biome-ignore lint/suspicious/noArrayIndexKey: 录制结果是固定顺序的静态图形
            key={i}
            d={node.d}
            transform={node.transform}
            fill={node.fill ?? 'none'}
            stroke={node.stroke}
            strokeWidth={node.strokeWidth}
            strokeLinecap={node.cap}
            strokeLinejoin={node.join}
            opacity={node.opacity === 1 ? undefined : node.opacity}
          />
        )
      case 'rect':
        return (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: 录制结果是固定顺序的静态图形
            key={i}
            x={node.x}
            y={node.y}
            width={node.w}
            height={node.h}
            transform={node.transform}
            fill={node.fill}
            opacity={node.opacity === 1 ? undefined : node.opacity}
          />
        )
      default:
        // clip：剪裁分组
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: 录制结果是固定顺序的静态图形
          <g key={i} clipPath={`url(#${uid}-c${node.clip})`}>
            {renderNodes(node.children, uid)}
          </g>
        )
    }
  })
}

function Drawing({ drawing, transform }: { drawing: SvgDrawing; transform?: string }) {
  const uid = useId().replace(/[^\w-]/g, '')
  return (
    <g transform={transform}>
      {drawing.clips.length > 0 && (
        <defs>
          {drawing.clips.map((c) => (
            <clipPath key={c.id} id={`${uid}-c${c.id}`}>
              <path d={c.d} transform={c.transform} />
            </clipPath>
          ))}
        </defs>
      )}
      {renderNodes(drawing.nodes, uid)}
    </g>
  )
}

/** 角色头像（正方形视框） */
export function CharacterFace({ id, className }: { id: CharacterId; className?: string }) {
  const [x, y, size] = getCharacter(id).faceBox ?? FACE_BOX
  return (
    <svg viewBox={`${x} ${y} ${size} ${size}`} className={className} aria-hidden="true">
      <Drawing drawing={faceDrawing(id)} />
    </svg>
  )
}

function bgFill(bg: BackgroundId, uid: string): ReactNode {
  switch (bg) {
    case 'transparent':
      return (
        <>
          <defs>
            <pattern id={`${uid}-ck`} width="16" height="16" patternUnits="userSpaceOnUse">
              <rect width="16" height="16" fill={ART.cfff} />
              <rect width="8" height="8" fill={ART.ce6e6ee} />
              <rect x="8" y="8" width="8" height="8" fill={ART.ce6e6ee} />
            </pattern>
          </defs>
          <rect width="120" height="120" fill={`url(#${uid}-ck)`} />
        </>
      )
    case 'solid':
      return <rect width="120" height="120" fill={ART.cffd84d} />
    case 'green':
      return <rect width="120" height="120" fill={ART.c00b140} />
    case 'radial':
      return (
        <>
          <rect width="120" height="120" fill={ART.cffb347} />
          <g fill={ART.cffd56b}>
            {Array.from({ length: 8 }, (_, i) => {
              const a0 = (i * Math.PI) / 4
              const a1 = a0 + Math.PI / 8
              const p = (a: number) =>
                `${(60 + Math.cos(a) * 120).toFixed(1)} ${(66 + Math.sin(a) * 120).toFixed(1)}`
              return <path key={a0} d={`M60 66 L${p(a0)} L${p(a1)}Z`} />
            })}
          </g>
        </>
      )
    case 'grid':
      return (
        <>
          <rect width="120" height="120" fill={ART.c24104f} />
          <path d="M38 78 a22 22 0 0 1 44 0Z" fill={ART.cff7ab8} />
          <g stroke={ART.cff4fd8} strokeWidth="1.5" opacity="0.85">
            <path d="M0 78 H120 M0 86 H120 M0 98 H120 M0 114 H120" />
            <path d="M60 78 V120 M48 78 L24 120 M72 78 L96 120 M36 78 L-12 120 M84 78 L132 120" />
          </g>
        </>
      )
    case 'gradient':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-g`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={ART.cff9ad5} />
              <stop offset="0.5" stopColor={ART.cb79cff} />
              <stop offset="1" stopColor={ART.c7fd8ff} />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill={`url(#${uid}-g)`} />
        </>
      )
  }
}

export function PresetThumb({ preset }: { preset: Preset }) {
  // 半身像：颈部放在 (60, 84)，头部完整入框，身体被下边缘裁掉
  const scale = 0.3
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={preset.name} className="h-auto w-full">
      <clipPath id={`${preset.id}-clip`}>
        <rect width="120" height="120" rx="16" />
      </clipPath>
      <g clipPath={`url(#${preset.id}-clip)`}>
        {bgFill(preset.background, preset.id)}
        <Drawing
          drawing={figureDrawing(preset.character)}
          transform={`translate(60 ${54 + HEAD_OFFSET * scale}) scale(${scale})`}
        />
      </g>
    </svg>
  )
}
