import { describe, expect, it } from 'vitest'
import FF14LodestoneMaintenance from '@/services/ff14-lodestone-maintenance'
import FF14LodestoneNews from '@/services/ff14-lodestone-news'
import FF14LodestoneObstacle from '@/services/ff14-lodestone-obstacle'
import FF14LodestoneUpdate from '@/services/ff14-lodestone-update'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { useTemporaryDirectory } from '../helpers/files'
import { expectUnavailable } from '../helpers/unavailable'
import { lodestoneRoutes } from '../helpers/upstreams'

useTemporaryDirectory()

const BASE = 'https://jp.finalfantasyxiv.com/lodestone/news/detail/'

describe.each([
  [
    FF14LodestoneNews,
    'エターナルセレモニーの予約／実施ができない時間について',
    'f5b6b0d6f2bd9efdeb4dbd6b2ba90383b136673f',
    4,
  ],
  [
    FF14LodestoneMaintenance,
    '[メンテナンス][Primal] Hyperionワールド 緊急メンテナンス作業のお知らせ(12/25)',
    undefined,
    2,
  ],
  [
    FF14LodestoneUpdate,
    'コンパニオンアプリ 更新のお知らせ(12/18)',
    undefined,
    2,
  ],
  [
    FF14LodestoneObstacle,
    '[復旧]アカウント管理システム 障害復旧のお知らせ(12/15)',
    undefined,
    2,
  ],
])('%o', (Service, firstTitle, firstId, count) => {
  it('lists the articles of its own news box with the article body', async () => {
    stubFetch(lodestoneRoutes())
    const { status, items } = await new Service().collect()
    expect(status).toBe(true)
    expect(items).toHaveLength(count)
    expect(items[0].title).toBe(firstTitle)
    expect(items[0].link.startsWith(BASE)).toBe(true)
    if (firstId) expect(items[0].link).toBe(BASE + firstId)
    expect(items[0]['content:encoded']).toContain(
      'エターナルバンドのセレモニー会場の予約'
    )
  })

  it('uses the title as the content when the article page fails', async () => {
    stubFetch({ ...lodestoneRoutes(), '/lodestone/news/detail/': 500 })
    const { items } = await new Service().collect()
    expect(items[0]['content:encoded']).toBe(`<p>${firstTitle}</p>`)
  })

  it('reports unavailable during site maintenance', async () => {
    stubFetch({
      'finalfantasyxiv.com': new Response('メンテナンス中', { status: 503 }),
    })
    await expect(new Service().collect()).resolves.toEqual({
      status: false,
      items: [],
    })
  })

  it.each([
    ['an HTTP error', 500, 'Failed to fetch: 500'],
    ['a timeout', timeoutError(), 'timeout'],
  ])('throws on %s', async (_, reply, message) => {
    stubFetch({ 'finalfantasyxiv.com': reply })
    await expect(new Service().collect()).rejects.toThrow(message)
  })

  // Known defect: an unexpected page is published as an empty feed
  it.fails.each([
    ['an empty 200 response', ''],
    ['a malformed body', '<html><bo'],
  ])('reports unavailable on %s', async (_, body) => {
    stubFetch({ 'finalfantasyxiv.com': body })
    await expectUnavailable(new Service().collect())
  })
})

it('lists at most 10 articles', async () => {
  const entry = (i: number) =>
    `<li class="news__list"><a href="/lodestone/news/detail/${i}"><p>title ${i}</p></a></li>`
  const list = Array.from({ length: 11 }, (_, i) => entry(i)).join('')
  stubFetch({
    ...lodestoneRoutes(),
    'finalfantasyxiv.com/lodestone/': `<div id="toptabchanger_newsarea"><div></div><div class="toptabchanger_newsbox"><ul>${list}</ul></div></div>`,
  })
  const { items } = await new FF14LodestoneNews().collect()
  expect(items.map((item) => item.title)).toEqual(
    Array.from({ length: 10 }, (_, i) => `title ${i}`)
  )
})
