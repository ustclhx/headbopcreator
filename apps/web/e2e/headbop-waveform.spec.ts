import { readFileSync } from 'node:fs'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { waveLayout } from '../src/features/headbop/audio/waveform-peaks.ts'
import { BPM_MAX, BPM_MIN } from '../src/features/headbop/content.ts'

// 工作台本地音频的迷你波形：上传一段脚本生成的短 WAV 后波形出现，点击、拖动波形改变起点（与起点滑杆同步）。

/** 生成单声道 16 位 PCM WAV：每 0.5 秒一下衰减的 220Hz 短音，时长 seconds 秒 */
function makeWav(seconds: number, sampleRate = 22050) {
  const samples = Math.round(seconds * sampleRate)
  const buf = Buffer.alloc(44 + samples * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + samples * 2, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) {
    const t = (i % (sampleRate / 2)) / sampleRate
    const v = Math.sin(2 * Math.PI * 220 * t) * Math.exp(-t * 8) * 0.8
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2)
  }
  return buf
}

/** 英文界面原文（e2e 浏览器按默认语言英文渲染）：从文案文件按键取，复数文案按 count 选单复数，再填参数 */
const SOUND_COPY = JSON.parse(
  readFileSync(new URL('../messages/en/headbop-sound.json', import.meta.url), 'utf8'),
) as Record<string, string | [{ match: Record<string, string> }]>

function copy(key: string, params: Record<string, string | number>) {
  const raw = SOUND_COPY[key]
  if (raw === undefined) throw new Error(`messages/en/headbop-sound.json 中没有 ${key}`)
  const template =
    typeof raw === 'string'
      ? raw
      : (raw[0].match[`countPlural=${new Intl.PluralRules('en').select(Number(params.count))}`] ??
        '')
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]))
}

/** 选段的读屏描述与可见文字都对上：silent 为显示的静音秒数（没有静音时省略） */
async function expectSelection(
  page: Page,
  waveform: Locator,
  start: string,
  end: string,
  silent?: number,
) {
  const label = silent
    ? copy('headbop_waveform_label_silent', { start, end, seconds: silent, count: silent })
    : copy('headbop_waveform_label', { start, end })
  const text = silent
    ? copy('headbop_waveform_selected_silent', { start, end, seconds: silent })
    : copy('headbop_waveform_selected', { start, end })
  await expect(waveform).toHaveAttribute('aria-label', label)
  await expect(page.getByTestId('audio-selection')).toHaveText(text)
}

/** 波形下方紧跟的起点滑杆（文字不写死，按位置找） */
function startSlider(waveform: Locator) {
  return waveform.locator('xpath=following-sibling::label[1]//input[@type="range"]')
}

async function upload(page: Page, seconds: number) {
  await page.goto('/')
  // 开发服务器首次水合较慢：水合后工作台把参数写回地址栏，以此为可交互的信号再上传
  await expect(page).toHaveURL(/[?&]c=/, { timeout: 30_000 })
  const input = page.locator('input[type="file"][accept="audio/*"]')
  await input.setInputFiles({ name: 'beat.wav', mimeType: 'audio/wav', buffer: makeWav(seconds) })
  const waveform = page.getByTestId('audio-waveform')
  await expect(waveform).toBeVisible({ timeout: 15_000 })
  return waveform
}

test('上传本地音频后出现波形，点击与拖动波形改变起点', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })

  const waveform = await upload(page, 6)
  await expect(waveform).toHaveAttribute('role', 'img')
  await expect(waveform).toHaveAttribute('aria-label', /\S/)
  const slider = startSlider(waveform)
  await expect(slider).toHaveValue('0')

  // 固定节拍：Tempo 120、导出 8 拍（默认），选段 4 秒
  const tempo = page.locator(`input[type="range"][min="${BPM_MIN}"][max="${BPM_MAX}"]`)
  await tempo.fill('120')

  // 先滚到可见处再取坐标：点击会自动滚动，之后的鼠标操作按视口坐标走
  await waveform.scrollIntoViewIfNeeded()
  const box = await waveform.boundingBox()
  if (!box) throw new Error('波形没有尺寸')
  // 与页面同一套换算：音频区在左，右端留给静音区
  const at = (sec: number) => box.x + waveLayout(box.width, 6).x(sec)
  const y = box.y + box.height / 2

  // 点在 3 秒处：起点 3.0，选段到 7.0，末尾 1 秒静音（单数）
  await page.mouse.click(at(3), y)
  await expect(slider).toHaveValue('3')
  await expectSelection(page, waveform, '0:03.0', '0:07.0', 1)

  // 从 1.5 秒处拖到 4.5 秒处：起点 4.5，末尾 2.5 秒静音
  await page.mouse.move(at(1.5), y)
  await page.mouse.down()
  await page.mouse.move(at(4.5), y, { steps: 5 })
  await page.mouse.up()
  await expect(slider).toHaveValue('4.5')
  await expectSelection(page, waveform, '0:04.5', '0:08.5', 2.5)

  // 拖出右端（经过静音区）：起点停在滑杆最大值 6.0，不越界
  await page.mouse.move(at(3), y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 80, y, { steps: 3 })
  await page.mouse.up()
  await expect(slider).toHaveValue((await slider.getAttribute('max')) ?? '')
  await expectSelection(page, waveform, '0:06.0', '0:10.0', 4)

  // 键盘操作滑杆：波形读屏描述与选段文字跟着变（滑杆 → 波形同步），选段在音频内不提静音
  await slider.fill('1')
  await slider.focus()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveValue('0.5')
  await expectSelection(page, waveform, '0:00.5', '0:04.5')

  // 73 BPM 8 拍：导出按帧取整为 197/30 秒，结束 0:07.1，末尾 1.1 秒静音（复数）
  await tempo.fill('73')
  await expectSelection(page, waveform, '0:00.5', '0:07.1', 1.1)
  expect(errors).toEqual([])
})
