import fs from 'node:fs'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import TdrUpdates from '@/services/tdr-updates'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { useTemporaryDirectory } from '../helpers/files'
import { expectUnavailable } from '../helpers/unavailable'
import { tdrRoutes } from '../helpers/upstreams'

useTemporaryDirectory()

it('lists the updates, rendering every PDF page to an image', async () => {
  stubFetch(tdrRoutes())
  const { status, items } = await new TdrUpdates().collect()
  expect(status).toBe(true)
  expect(items[0]).toEqual({
    title: 'ショーの公演時間を更新しました',
    link: 'https://www.tokyodisneyresort.jp/tdr/news/detail/240101.html',
    pubDate: 'Fri, 03 Jul 2026 15:00:00 GMT',
    'content:encoded': '<p>detail</p>',
  })
  expect(items[1]).toMatchObject({
    link: 'https://media.example.com/guide.pdf',
    pubDate: 'Sat, 19 Dec 2026 15:00:00 GMT',
  })
  const images = (items[1]['content:encoded'] ?? '')
    .matchAll(
      /https:\/\/book000\.github\.io\/rss-deliver\/(tdr-updates\/[a-f0-9]{32}\.png)/g
    )
    .map((match) => `output/${match[1]}`)
    .toArray()
  const sizes = await Promise.all(
    images.map(async (image) => {
      const { width, height } = await sharp(fs.readFileSync(image)).metadata()
      return [width, height]
    })
  )
  expect(sizes).toEqual([
    [100, 50],
    [110, 50],
  ])
})

it('uses the category and title when the article page fails', async () => {
  stubFetch({ ...tdrRoutes(), '/tdr/news/detail/': 500 })
  const { items } = await new TdrUpdates().collect()
  expect(items[0]['content:encoded']).toBe(
    '<p><strong>パーク</strong></p><p>ショーの公演時間を更新しました</p>'
  )
})

it.each([
  ['an HTTP error', 503, 'Failed to fetch: 503'],
  ['a timeout', timeoutError(), 'timeout'],
])('throws on %s', async (_, reply, message) => {
  stubFetch({ '/tdr/news/update.html': reply })
  await expect(new TdrUpdates().collect()).rejects.toThrow(message)
})

it('throws when a PDF cannot be fetched', async () => {
  stubFetch({ ...tdrRoutes(), 'media.example.com/guide.pdf': 404 })
  await expect(new TdrUpdates().collect()).rejects.toThrow(
    'Failed to fetch pdf: 404'
  )
})

// Known defect: an unexpected page is published as an empty feed
it.fails.each([
  ['an empty 200 response', ''],
  ['a malformed body', '<html><bo'],
])('reports unavailable on %s', async (_, body) => {
  stubFetch({ '/tdr/news/update.html': body })
  await expectUnavailable(new TdrUpdates().collect())
})
