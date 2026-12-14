// 纯静态 SVG：预设缩略图与角色选择按钮的头像，服务端可直接渲染。插画用色是常量。
import type { ReactNode } from 'react'
import { ART } from './art-colors.ts'
import { type CharacterId, getCharacter, INK } from './characters.ts'
import type { BackgroundId } from './engine.ts'
import type { Preset } from './presets.ts'

const S = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

function Eyes({ y = 54, dx = 14, r = 5 }: { y?: number; dx?: number; r?: number }) {
  return (
    <g fill={INK}>
      <ellipse cx={60 - dx} cy={y} rx={r * 0.85} ry={r} />
      <ellipse cx={60 + dx} cy={y} rx={r * 0.85} ry={r} />
      <circle cx={60 - dx + 1.6} cy={y - 2} r={1.6} fill={ART.cfff} />
      <circle cx={60 + dx + 1.6} cy={y - 2} r={1.6} fill={ART.cfff} />
    </g>
  )
}

function Blush({ y = 64, dx = 26 }: { y?: number; dx?: number }) {
  return (
    <g fill={ART.blush}>
      <ellipse cx={60 - dx} cy={y} rx={6} ry={3.5} />
      <ellipse cx={60 + dx} cy={y} rx={6} ry={3.5} />
    </g>
  )
}

const W = <path d="M52 68 q4 4 8 0 q4 4 8 0" fill="none" {...S} strokeWidth={3} />

function face(id: CharacterId): ReactNode {
  switch (id) {
    case 'shiba':
      return (
        <>
          <path d="M28 46 L34 14 L52 32Z M92 46 L86 14 L68 32Z" fill={ART.cf2a541} {...S} />
          <ellipse cx={60} cy={58} rx={40} ry={34} fill={ART.cf2a541} {...S} />
          <path
            d="M22 66 q19 -14 38 -2 q19 -12 38 2 q-6 24 -38 26 q-32 -2 -38 -26Z"
            fill={ART.cfff3dc}
          />
          <Eyes />
          <ellipse cx={60} cy={62} rx={5} ry={3.5} fill={INK} />
          {W}
          <Blush />
        </>
      )
    case 'cat':
      return (
        <>
          <path d="M26 48 L30 12 L54 30Z M94 48 L90 12 L66 30Z" fill={ART.cf7924a} {...S} />
          <ellipse cx={60} cy={60} rx={42} ry={34} fill={ART.cf7924a} {...S} />
          <path
            d="M52 30 v8 M60 28 v9 M68 30 v8"
            stroke={ART.cd9662a}
            strokeWidth={4}
            strokeLinecap="round"
          />
          <Eyes y={56} dx={16} />
          {W}
          <Blush dx={30} />
        </>
      )
    case 'frog':
      return (
        <>
          <circle cx={40} cy={36} r={15} fill={ART.c6cc65a} {...S} />
          <circle cx={80} cy={36} r={15} fill={ART.c6cc65a} {...S} />
          <ellipse cx={60} cy={64} rx={44} ry={28} fill={ART.c6cc65a} {...S} />
          <circle cx={40} cy={36} r={9} fill={ART.cfff} />
          <circle cx={80} cy={36} r={9} fill={ART.cfff} />
          <circle cx={40} cy={37} r={4.5} fill={INK} />
          <circle cx={80} cy={37} r={4.5} fill={INK} />
          <path d="M38 66 q22 16 44 0" fill="none" {...S} />
          <Blush y={70} dx={32} />
        </>
      )
    case 'robot':
      return (
        <>
          <path d="M60 26 V12" {...S} />
          <circle cx={60} cy={10} r={6} fill={ART.cff5d6c} {...S} />
          <rect x={20} y={26} width={80} height={64} rx={16} fill={ART.c8fb3cf} {...S} />
          <rect x={32} y={38} width={56} height={40} rx={10} fill={ART.c23314a} />
          <rect x={41} y={48} width={10} height={13} rx={4} fill={ART.c5ef0ff} />
          <rect x={69} y={48} width={10} height={13} rx={4} fill={ART.c5ef0ff} />
          <path
            d="M53 68 q7 5 14 0"
            fill="none"
            stroke={ART.c5ef0ff}
            strokeWidth={3}
            strokeLinecap="round"
          />
        </>
      )
    case 'duck':
      return (
        <>
          <path d="M58 22 q-8 -14 4 -14 q-6 8 2 14Z" fill={ART.cffd44a} {...S} />
          <circle cx={60} cy={58} r={38} fill={ART.cffd44a} {...S} />
          <Eyes y={50} />
          <ellipse cx={60} cy={68} rx={17} ry={7} fill={ART.cff9a3c} {...S} />
          <Blush y={60} dx={27} />
        </>
      )
    case 'alien':
      return (
        <>
          <path d="M48 24 q-6 -12 -14 -16 M72 24 q6 -12 14 -16" fill="none" {...S} />
          <circle cx={34} cy={8} r={5} fill={ART.cff6bd6} {...S} />
          <circle cx={86} cy={8} r={5} fill={ART.cff6bd6} {...S} />
          <path
            d="M60 20 C96 20 106 52 96 68 C86 88 70 94 60 94 C50 94 34 88 24 68 C14 52 24 20 60 20Z"
            fill={ART.c9be36b}
            {...S}
          />
          <ellipse cx={43} cy={56} rx={10} ry={14} transform="rotate(25 43 56)" fill={INK} />
          <ellipse cx={77} cy={56} rx={10} ry={14} transform="rotate(-25 77 56)" fill={INK} />
          <path d="M54 78 q6 4 12 0" fill="none" {...S} strokeWidth={3} />
        </>
      )
    case 'panda':
      return (
        <>
          <circle cx={30} cy={30} r={13} fill={ART.c2f2a36} {...S} />
          <circle cx={90} cy={30} r={13} fill={ART.c2f2a36} {...S} />
          <ellipse cx={60} cy={58} rx={42} ry={36} fill={ART.cfff} {...S} />
          <ellipse
            cx={44}
            cy={56}
            rx={10}
            ry={13}
            transform="rotate(30 44 56)"
            fill={ART.c2f2a36}
          />
          <ellipse
            cx={76}
            cy={56}
            rx={10}
            ry={13}
            transform="rotate(-30 76 56)"
            fill={ART.c2f2a36}
          />
          <circle cx={45} cy={55} r={3.5} fill={ART.cfff} />
          <circle cx={75} cy={55} r={3.5} fill={ART.cfff} />
          <ellipse cx={60} cy={68} rx={5} ry={3.5} fill={INK} />
          {W}
          <Blush y={70} dx={28} />
        </>
      )
    case 'ghost':
      return (
        <>
          <path
            d="M22 60 C22 30 40 18 60 18 C80 18 98 30 98 60 V96 q-9 8 -15 0 q-8 8 -15 0 q-8 8 -16 0 q-7 8 -15 0 q-7 8 -15 0Z"
            fill={ART.cf3efff}
            {...S}
          />
          <Eyes y={54} dx={15} r={6} />
          <ellipse cx={60} cy={70} rx={5} ry={6} fill={ART.cff6b8f} {...S} strokeWidth={3} />
          <Blush y={66} dx={27} />
        </>
      )
    case 'bunny':
      return (
        <>
          <ellipse
            cx={44}
            cy={22}
            rx={9}
            ry={24}
            transform="rotate(-8 44 22)"
            fill={ART.cfff4f8}
            {...S}
          />
          <ellipse
            cx={76}
            cy={22}
            rx={9}
            ry={24}
            transform="rotate(8 76 22)"
            fill={ART.cfff4f8}
            {...S}
          />
          <ellipse cx={44} cy={24} rx={4} ry={16} transform="rotate(-8 44 24)" fill={ART.cffb3cc} />
          <ellipse cx={76} cy={24} rx={4} ry={16} transform="rotate(8 76 24)" fill={ART.cffb3cc} />
          <ellipse cx={60} cy={66} rx={38} ry={32} fill={ART.cfff4f8} {...S} />
          <Eyes y={62} />
          <path d="M57 70 h6 l-3 3Z" fill={ART.cff7a9c} />
          {W}
          <Blush y={72} dx={25} />
        </>
      )
    case 'capybara':
      return (
        <>
          <ellipse cx={32} cy={28} rx={7} ry={6} fill={ART.c9c6e46} {...S} />
          <ellipse cx={88} cy={28} rx={7} ry={6} fill={ART.c9c6e46} {...S} />
          <rect x={22} y={26} width={76} height={64} rx={26} fill={ART.cb8865a} {...S} />
          <rect x={35} y={56} width={50} height={28} rx={13} fill={ART.c9c6e46} {...S} />
          <path d="M40 48 a6 6 0 0 0 12 0Z M68 48 a6 6 0 0 0 12 0Z" fill={INK} />
          <ellipse cx={52} cy={65} rx={3} ry={4} fill={INK} />
          <ellipse cx={68} cy={65} rx={3} ry={4} fill={INK} />
        </>
      )
  }
}

/** 角色头像（120×100 视框） */
export function CharacterFace({ id, className }: { id: CharacterId; className?: string }) {
  return (
    <svg viewBox="0 0 120 100" className={className} aria-hidden="true">
      {face(id)}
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
  const body = getCharacter(preset.character)
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={preset.name} className="h-auto w-full">
      <clipPath id={`${preset.id}-clip`}>
        <rect width="120" height="120" rx="16" />
      </clipPath>
      <g clipPath={`url(#${preset.id}-clip)`}>
        {bgFill(preset.background, preset.id)}
        <path d="M34 120 C34 98 44 90 60 90 C76 90 86 98 86 120Z" fill={body.body} {...S} />
        <g transform="translate(60 62) rotate(-10) translate(-60 -62) translate(0 6) scale(1)">
          {face(preset.character)}
        </g>
      </g>
    </svg>
  )
}
