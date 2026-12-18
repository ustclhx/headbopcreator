// 选段的可见文字与读屏描述：波形与 Sound 面板共用，静音时长只在这里舍入成文字。
import { m } from '../../../paraglide/messages.js'
import type { Locale } from '../../../paraglide/runtime.js'
import { roundWithFloor } from '../round-with-floor.ts'
import { formatSeconds, formatTime } from './format-time.ts'
import type { selection } from './waveform-peaks.ts'

type Selection = ReturnType<typeof selection>

/** 静音时长的文字与复数依据：按原始秒数判断：不足 0.1 秒的写「不到 0.1」，其余取到 0.1 秒 */
export function silentAmount(silent: number, locale: Locale) {
  const r = roundWithFloor(silent, 0.1)
  if (r.kind === 'value') return { seconds: formatSeconds(r.rounded), count: r.rounded }
  return { seconds: m.headbop_waveform_under_tenth({}, { locale }), count: 0.1 }
}

export function selectionCopy(sel: Selection, locale: Locale) {
  const times = { start: formatTime(sel.start), end: formatTime(sel.end) }
  if (sel.silent <= 0) {
    return {
      text: m.headbop_waveform_selected(times, { locale }),
      label: m.headbop_waveform_label(times, { locale }),
    }
  }
  const amount = silentAmount(sel.silent, locale)
  return {
    text: m.headbop_waveform_selected_silent({ ...times, seconds: amount.seconds }, { locale }),
    label: m.headbop_waveform_label_silent({ ...times, ...amount }, { locale }),
  }
}
