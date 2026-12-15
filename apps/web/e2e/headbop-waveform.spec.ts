import { expect, type Locator, type Page, test } from '@playwright/test'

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

  // 先滚到可见处再取坐标：点击会自动滚动，之后的鼠标操作按视口坐标走
  await waveform.scrollIntoViewIfNeeded()
  const box = await waveform.boundingBox()
  if (!box) throw new Error('波形没有尺寸')
  // 点在正中：起点约为时长的一半（6 秒 → 3 秒）
  await waveform.click({ position: { x: box.width / 2, y: box.height / 2 } })
  await expect.poll(async () => Number(await slider.inputValue())).toBeCloseTo(3, 0)
  const labelAtMiddle = await waveform.getAttribute('aria-label')

  // 从四分之一拖到四分之三：起点跟着到约 4.5 秒，读屏描述随之更新
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + (box.width * 3) / 4, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => Number(await slider.inputValue())).toBeCloseTo(4.5, 0)
  await expect(waveform).not.toHaveAttribute('aria-label', labelAtMiddle ?? '')

  // 拖出右端：起点停在滑杆最大值，不越界
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 80, box.y + box.height / 2, { steps: 3 })
  await page.mouse.up()
  await expect(slider).toHaveValue((await slider.getAttribute('max')) ?? '')

  // 滑杆改回 0：波形描述跟着变（双向同步）
  await slider.fill('0')
  await expect(slider).toHaveValue('0')
  expect(errors).toEqual([])
})
