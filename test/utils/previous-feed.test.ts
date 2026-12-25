import fs from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/model/collect-result'
import type * as PreviousFeed from '@/utils/previous-feed'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { useTemporaryDirectory } from '../helpers/files'

useTemporaryDirectory()

// The module caches loaded feeds, so every test needs a fresh one
let feed: typeof PreviousFeed
beforeEach(async () => {
  vi.resetModules()
  feed = await import('@/utils/previous-feed')
})

const rss = (inside: string, outside = '') =>
  `<rss version="2.0"><channel><title>t</title>${inside}</channel>${outside}</rss>`
const item = (name: string) =>
  `<item><title>${name}</title><link>https://example.com/${name}</link></item>`

describe('parsePreviousFeed', () => {
  it.each([
    ['items inside channel', rss(item('a') + item('b')), ['a', 'b']],
    ['a single legacy item outside channel', rss('', item('a')), ['a']],
    ['no items', rss(''), []],
  ])('reads %s', (_, xml, titles) => {
    expect(feed.parsePreviousFeed(xml).map((i) => i.title)).toEqual(titles)
  })

  it('rejects a document that is not RSS', () => {
    expect(() =>
      feed.parsePreviousFeed('<html><body>maintenance</body></html>')
    ).toThrow('Previous feed is not an RSS document')
  })
})

describe('loadPreviousFeed', () => {
  it('fetches the published feed once and caches it', async () => {
    const xml = rss(item('a'))
    const requests = stubFetch({ 'Example.xml': xml })
    const first = await feed.loadPreviousFeed('Example')
    expect(first).toEqual({
      status: 'ok',
      items: [{ title: 'a', link: 'https://example.com/a' }],
      xml,
    })
    await expect(feed.loadPreviousFeed('Example')).resolves.toEqual(first)
    expect(requests).toEqual([
      'https://book000.github.io/rss-deliver/Example.xml',
    ])
  })

  it.each([
    ['not-found', 'a 404', 404],
    ['error', 'an HTTP error', 503],
    ['error', 'a timeout', timeoutError()],
    ['error', 'a malformed body', '<html>'],
    ['error', 'an empty 200 response', ''],
  ])('returns %s for %s', async (status, _, reply) => {
    stubFetch({ 'Example.xml': reply })
    await expect(feed.loadPreviousFeed('Example')).resolves.toEqual({
      status,
      items: [],
    })
    await expect(feed.getPreviousFeed('Example')).resolves.toEqual([])
  })
})

describe('carryOverPreviousFeed', () => {
  const hash = '0123456789abcdef0123456789abcdef'

  beforeEach(() => {
    fs.mkdirSync('output')
  })

  it.each([
    ['Fish4Koma', `fish4koma/${hash}.jpg`],
    ['PopTeamEpic', `popute/${hash}.jpg`],
    ['TdrUpdates', `tdr-updates/${hash}.png`],
  ])(
    'keeps the XML of %s unchanged and restores its own images',
    async (service, asset) => {
      const xml = rss(
        `<item><content:encoded><![CDATA[<img src="https://book000.github.io/rss-deliver/${asset}"><img src="https://example.com/image.png">]]></content:encoded></item>`
      )
      const requests = stubFetch({
        '.xml': xml,
        [asset]: 'image bytes',
      })
      await expect(feed.carryOverPreviousFeed(service)).resolves.toBe(
        'preserved'
      )
      expect(fs.readFileSync(`output/${service}.xml`, 'utf8')).toBe(xml)
      expect(fs.readFileSync(`output/${asset}`, 'utf8')).toBe('image bytes')
      expect(requests).toHaveLength(2)
    }
  )

  it('writes nothing when an image cannot be restored', async () => {
    stubFetch({
      '.xml': rss(
        `<item><description><![CDATA[<img src="/rss-deliver/fish4koma/${hash}.jpg">]]></description></item>`
      ),
      [hash]: 503,
    })
    await expect(feed.carryOverPreviousFeed('Fish4Koma')).resolves.toBe('error')
    expect(fs.existsSync('output/Fish4Koma.xml')).toBe(false)
  })

  it.each([
    ['not-found', 404],
    ['error', 503],
  ])('returns %s and writes nothing for %d', async (result, status) => {
    stubFetch({ '.xml': status })
    await expect(feed.carryOverPreviousFeed('Example')).resolves.toBe(result)
    expect(fs.readdirSync('output')).toEqual([])
  })
})

describe('inheritPubDate', () => {
  const link = 'https://example.com/a'
  const item: Item = { title: 'a', link }
  const previous = [{ title: 'a', link, pubDate: 'previous' }]
  const history = {
    version: '1.0',
    lastUpdated: '',
    articles: [
      {
        id: link,
        title: 'a',
        link,
        pubDate: 'history',
        deletedAt: '',
        serviceName: 'Example',
      },
    ],
  }

  it.each([
    ['its own date', { ...item, pubDate: 'own' }, previous, 'own'],
    ['the previous feed', item, previous, 'previous'],
    ['the deleted history', item, [], 'history'],
  ])('takes %s first', (_, target, items, expected) => {
    expect(feed.inheritPubDate(target, items, history).pubDate).toBe(expected)
  })

  it('leaves an unknown item without a date', () => {
    expect(feed.inheritPubDate(item, [], null)).toEqual(item)
  })
})
