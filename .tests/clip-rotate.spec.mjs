import { test, expect } from '@playwright/test'
import { execFileSync } from 'child_process'
import { mkdirSync, rmSync, existsSync } from 'fs'
import path from 'path'

const CLIPS = path.resolve('library/sources')
const ID = 'zz-turn-fixture'
const dir = path.join(CLIPS, ID)

// The clip page's Rotate tool: it turns the clip itself and the proxy beside it.
test.describe('clip rotate', () => {
  test.setTimeout(90000)

  test.beforeAll(() => {
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    for (const f of ['master.mp4', 'proxy.mp4']) {
      // With a timecode track, as a DJI file has: `-map 0` chokes on it, which is
      // what made the first version of this answer a 500.
      execFileSync('ffmpeg', [
        '-y',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=640x360:d=2:r=30',
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=48000:cl=stereo',
        '-shortest',
        '-timecode',
        '01:00:00:00',
        '-vf',
        'drawbox=x=0:y=0:w=80:h=360:color=red@1:t=fill',
        '-pix_fmt',
        'yuv420p',
        path.join(dir, f),
      ])
    }
  })
  test.afterAll(() => rmSync(dir, { recursive: true, force: true }))

  const rotationOf = (f) =>
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream_side_data=rotation',
        '-of',
        'default=nw=1:nk=1',
        path.join(dir, f),
      ],
      { encoding: 'utf-8' },
    ).trim()

  test('turns the clip and its proxy, and says where it is', async ({ page }) => {
    await page.goto(`/clip/${ID}`)
    await expect(page.getByText('Rotate', { exact: true })).toBeVisible()

    await page.getByTitle('Turn a quarter anticlockwise').click()
    // It asks first: the turn rewrites the clip and its proxy in place.
    await expect(page.getByText('Turn this clip to 90°?')).toBeVisible()
    await page.getByRole('button', { name: 'Turn' }).click()
    await expect(page.getByText('90°', { exact: true }).last()).toBeVisible()
    await expect.poll(() => rotationOf('master.mp4')).toBe('90')
    expect(rotationOf('proxy.mp4')).toBe('90')

    // Clockwise takes it back, and Upright is there while it is turned.
    await page.getByTitle('Turn a quarter clockwise').click()
    await page.getByRole('button', { name: 'Turn' }).click()
    await expect.poll(() => rotationOf('master.mp4') || '0').toBe('0')
    expect(existsSync(path.join(dir, 'master.mp4'))).toBe(true)
  })
})
