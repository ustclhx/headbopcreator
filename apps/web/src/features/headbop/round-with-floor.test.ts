import { describe, expect, it } from 'vitest'
import { roundWithFloor } from './round-with-floor.ts'

describe('roundWithFloor', () => {
  it('精确 0 单独一类', () => {
    expect(roundWithFloor(0, 0.1)).toEqual({ kind: 'zero' })
  })

  it('阈值之下的非零数（正负都算）不取整，即使取整后会变成 0.1', () => {
    for (const v of [0.083326, -0.08334, 0.08, -0.08, 0.0999, -0.0999, 1e-9, -1e-9]) {
      expect(roundWithFloor(v, 0.1)).toEqual({ kind: 'under' })
    }
  })

  it('恰为阈值与阈值之上正常取整并保留正负', () => {
    const r = (v: number) => roundWithFloor(v, 0.1)
    expect(r(0.1)).toEqual({ kind: 'value', rounded: 0.1 })
    expect(r(-0.1)).toEqual({ kind: 'value', rounded: -0.1 })
    expect(r(0.14)).toEqual({ kind: 'value', rounded: 0.1 })
    expect(r(16.74)).toEqual({ kind: 'value', rounded: 16.7 })
    expect(r(-400)).toEqual({ kind: 'value', rounded: -400 })
  })
})
