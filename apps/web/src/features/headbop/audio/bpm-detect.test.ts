import { describe, expect, it } from 'vitest'
import { detectBpm } from './bpm-detect.ts'

/** 合成一段点击音：每拍一个 80Hz 的短促低音加一下高频点击 */
function clickTrack(bpm: number, seconds: number, sampleRate = 48000) {
  const data = new Float32Array(Math.round(seconds * sampleRate))
  const beat = (60 / bpm) * sampleRate
  for (let b = 0; b * beat < data.length; b++) {
    const at = Math.round(b * beat)
    for (let i = 0; i < 0.08 * sampleRate && at + i < data.length; i++) {
      const t = i / sampleRate
      const decay = Math.exp(-t * 40)
      data[at + i] = 0.8 * Math.sin(2 * Math.PI * 80 * t) * decay + (i < 40 ? 0.5 : 0)
    }
  }
  return data
}

describe('detectBpm', () => {
  for (const bpm of [90, 105, 120, 135, 160]) {
    it(`finds ${bpm} BPM in a click track`, () => {
      const detected = detectBpm([clickTrack(bpm, 20)], 48000)
      expect(detected).not.toBeNull()
      expect(Math.abs((detected ?? 0) - bpm)).toBeLessThanOrEqual(1)
    })
  }

  it('starts from the given offset', () => {
    const silence = new Float32Array(48000 * 10)
    const track = clickTrack(120, 20)
    const joined = new Float32Array(silence.length + track.length)
    joined.set(track, silence.length)
    expect(detectBpm([joined], 48000, 10)).toBe(120)
  })

  it('returns null for silence or very short audio', () => {
    expect(detectBpm([new Float32Array(48000 * 10)], 48000)).toBeNull()
    expect(detectBpm([clickTrack(120, 2)], 48000)).toBeNull()
  })
})
