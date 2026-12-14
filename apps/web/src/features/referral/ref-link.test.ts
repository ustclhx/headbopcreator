import { describe, expect, it } from 'vitest'
import { REF_CODE, withRef } from './ref-link.ts'

describe('withRef', () => {
  it('keeps preset parameters and adds the invite code', () => {
    expect(withRef('https://headbopcreator.com/?c=cat&bpm=120', 'abcd2345')).toBe(
      'https://headbopcreator.com/?c=cat&bpm=120&ref=abcd2345',
    )
  })
  it('replaces an existing ref instead of adding a second one', () => {
    expect(withRef('https://headbopcreator.com/?ref=zzzz9999', 'abcd2345')).toBe(
      'https://headbopcreator.com/?ref=abcd2345',
    )
  })
  it('returns the link unchanged for guests', () => {
    expect(withRef('https://headbopcreator.com/?c=cat', null)).toBe(
      'https://headbopcreator.com/?c=cat',
    )
  })
  it('matches the server code alphabet', () => {
    expect(REF_CODE.test('abcd2345')).toBe(true)
    expect(REF_CODE.test('abcd1234')).toBe(false)
    expect(REF_CODE.test('ABCD2345')).toBe(false)
  })
})
