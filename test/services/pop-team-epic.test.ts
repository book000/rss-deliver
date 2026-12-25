import fs from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import PopTeamEpic from '@/services/pop-team-epic'
import { quadrantImage } from '../helpers/binaries'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { useTemporaryDirectory } from '../helpers/files'
import { popTeamEpicRoutes } from '../helpers/upstreams'

useTemporaryDirectory()

const IMAGE =
  /https:\/\/book000\.github\.io\/rss-deliver\/(popute\/[a-f0-9]{32}\.jpg)/

it('lists the episodes of the official RSS with restored page images', async () => {
  stubFetch(await popTeamEpicRoutes())
  const service = new PopTeamEpic()
  const { status, items } = await service.collect()
  expect(status).toBe(true)
  expect(
    items.map(({ title, link, pubDate }) => ({ title, link, pubDate }))
  ).toEqual([
    {
      title: '2026/12/15 season10-45',
      link: 'https://takecomic.jp/episodes/c099132b9259d',
      pubDate: 'Mon, 14 Dec 2026 15:00:00 GMT',
    },
    {
      title: '2026/12/14 season10-44',
      link: 'https://takecomic.jp/episodes/28e061bf96ca8',
      pubDate: 'Sun, 13 Dec 2026 15:00:00 GMT',
    },
    {
      title: '2026/12/13 season10-43',
      link: 'https://takecomic.jp/episodes/748116cd93ee0',
      pubDate: 'Sat, 12 Dec 2026 15:00:00 GMT',
    },
  ])
  expect(service.information()).toMatchObject({
    title: 'ポプテピピック',
    link: 'https://takecomic.jp/series/8f3616ce97c36',
    description: 'ポプテピピック / 大川ぶくぶ / 竹コミ！',
  })
  const saved = IMAGE.exec(items[0]['content:encoded'] ?? '')?.[1]
  expect(fs.existsSync(`output/${saved}`)).toBe(true)
})

it('puts the scrambled tiles back in column-major order', async () => {
  const routes = await popTeamEpicRoutes()
  stubFetch({
    ...routes,
    '/api/book/contentsInfo': JSON.stringify({
      totalPages: 1,
      result: [
        {
          imageUrl: 'https://images.example.com/page.png',
          scramble: '[1,2,3,0]',
        },
      ],
    }),
    'images.example.com/': await quadrantImage(64),
  })
  const { items } = await new PopTeamEpic().collect()
  const saved = IMAGE.exec(items[0]['content:encoded'] ?? '')?.[1]
  const { data, info } = await sharp(`output/${saved}`)
    .raw()
    .toBuffer({ resolveWithObject: true })
  // 64px page plus a 10px white margin
  expect([info.width, info.height]).toEqual([84, 84])
  const pixel = (x: number, y: number) => {
    const offset = (y * info.width + x) * info.channels
    return [...data.subarray(offset, offset + 3)].map((v) => v > 128)
  }
  // top-left, bottom-left, top-right, bottom-right: green, blue, black, red
  expect([pixel(26, 26), pixel(26, 58), pixel(58, 26), pixel(58, 58)]).toEqual([
    [false, true, false],
    [false, false, true],
    [false, false, false],
    [true, false, false],
  ])
})

it('has no feed information before collect()', () => {
  expect(() => new PopTeamEpic().information()).toThrow(
    'Service is not initialized'
  )
})

it('reports unavailable when the series page fails', async () => {
  stubFetch({ '/series/': 503 })
  await expect(new PopTeamEpic().collect()).resolves.toEqual({
    status: false,
    items: [],
  })
})

describe('official RSS failures', () => {
  it.each([
    ['an HTTP error', 503, 'Failed to fetch official RSS (503)'],
    ['a timeout', timeoutError(), 'timeout'],
    ['an empty 200 response', '', 'Failed to parse official RSS'],
    ['malformed XML', '<rss><channel></rss>', 'Failed to parse official RSS'],
    [
      'a feed without items',
      '<rss><channel></channel></rss>',
      'No item entries in official RSS',
    ],
    [
      'a feed without usable items',
      '<rss><channel><item><title>Title</title></item></channel></rss>',
      'No usable item entries in official RSS',
    ],
  ])('throws on %s', async (_, reply, message) => {
    stubFetch({
      ...(await popTeamEpicRoutes()),
      '/series/8f3616ce97c36/rss': reply,
    })
    await expect(new PopTeamEpic().collect()).rejects.toThrow(message)
  })
})

it('falls back to the thumbnail when the episode page fails', async () => {
  const image = await quadrantImage(64)
  const requests = stubFetch({
    ...(await popTeamEpicRoutes()),
    'takecomic.jp/episodes/': 503,
    'cdn-public.comici.jp/episode/': image,
  })
  const { items } = await new PopTeamEpic().collect()
  expect(items).toHaveLength(3)
  expect(items[0]['content:encoded']).toMatch(IMAGE)
  expect(requests).toContain(
    'https://cdn-public.comici.jp/episode/637163/d6168f953ebab107.webp'
  )
})

it('throws instead of publishing an episode without images', async () => {
  stubFetch({
    ...(await popTeamEpicRoutes()),
    'takecomic.jp/episodes/': 503,
    'cdn-public.comici.jp/episode/': 503,
  })
  await expect(new PopTeamEpic().collect()).rejects.toThrow(
    'No images for season10-45'
  )
})

it('throws when only one of the episodes has no image', async () => {
  stubFetch({
    'cdn-public.comici.jp/episode/637162/': 503,
    ...(await popTeamEpicRoutes()),
    'takecomic.jp/episodes/': 503,
    'cdn-public.comici.jp/episode/': await quadrantImage(64),
  })
  await expect(new PopTeamEpic().collect()).rejects.toThrow(
    'No images for season10-44'
  )
})

it('throws when an episode has neither page images nor a thumbnail', async () => {
  stubFetch({
    ...(await popTeamEpicRoutes()),
    '/series/8f3616ce97c36/rss':
      '<rss><channel><item><title>Episode</title><link>https://takecomic.jp/episodes/a</link></item></channel></rss>',
    'takecomic.jp/episodes/': 503,
  })
  await expect(new PopTeamEpic().collect()).rejects.toThrow(
    'No images for Episode'
  )
})
