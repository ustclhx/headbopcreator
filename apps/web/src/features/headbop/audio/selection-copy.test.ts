import { describe, expect, it } from 'vitest'
import { m } from '../../../paraglide/messages.js'
import { exportAudioSeconds } from './export-length.ts'
import { selectionCopy, silentAmount } from './selection-copy.ts'
import { selection } from './waveform-peaks.ts'

const RATE = 48000
const sel = (start: number, seconds: number, duration: number) =>
  selection(start, seconds, Math.round(duration * RATE), RATE)

describe('selectionCopy', () => {
  it('静音 1 秒用单数：55 秒音频从 52 秒起、120 BPM 8 拍', () => {
    const copy = selectionCopy(sel(52, exportAudioSeconds(4), 55), 'en')
    const times = { start: '0:52.0', end: '0:56.0' }
    expect(copy.label).toBe(
      m.headbop_waveform_label_silent({ ...times, seconds: '1', count: 1 }, { locale: 'en' }),
    )
    expect(copy.label).not.toBe(
      m.headbop_waveform_label_silent({ ...times, seconds: '1', count: 2 }, { locale: 'en' }),
    )
    expect(copy.text).toBe(
      m.headbop_waveform_selected_silent({ ...times, seconds: '1' }, { locale: 'en' }),
    )
  })

  it('静音按导出时长：55.02 秒音频从 54 秒起、73 BPM 8 拍，结束 1:00.6、静音 5.5 秒', () => {
    const copy = selectionCopy(sel(54, exportAudioSeconds((8 * 60) / 73), 55.02), 'en')
    expect(copy.text).toBe(
      m.headbop_waveform_selected_silent(
        { start: '0:54.0', end: '1:00.6', seconds: '5.5' },
        { locale: 'en' },
      ),
    )
  })

  it('选段在音频内时不提静音', () => {
    const copy = selectionCopy(sel(54, 4, 180), 'en')
    expect(copy.label).toBe(
      m.headbop_waveform_label({ start: '0:54.0', end: '0:58.0' }, { locale: 'en' }),
    )
  })
})

describe('silentAmount', () => {
  it('不足 0.1 秒的正数写「不到 0.1」，用复数', () => {
    expect(silentAmount(0.03, 'en')).toEqual({
      seconds: m.headbop_waveform_under_tenth({}, { locale: 'en' }),
      count: 0.1,
    })
  })

  it('边界：0.07 秒写「不到 0.1」，0.1 秒起显示 0.1', () => {
    const under = { seconds: m.headbop_waveform_under_tenth({}, { locale: 'en' }), count: 0.1 }
    expect(silentAmount(0.07, 'en')).toEqual(under)
    expect(silentAmount(0.0999, 'en')).toEqual(under)
    expect(silentAmount(0.1, 'en')).toEqual({ seconds: '0.1', count: 0.1 })
    expect(silentAmount(0.12, 'en')).toEqual({ seconds: '0.1', count: 0.1 })
  })

  it('其余取到 0.1 秒', () => {
    expect(silentAmount(5.5467, 'en')).toEqual({ seconds: '5.5', count: 5.5 })
    expect(silentAmount(1.0000001, 'en')).toEqual({ seconds: '1', count: 1 })
  })
})
