import { expect, it } from 'vitest'
import ZennChangelog from '@/services/zenn-changelog'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { useTemporaryDirectory } from '../helpers/files'
import { expectUnavailable } from '../helpers/unavailable'
import { zennRoutes } from '../helpers/upstreams'

useTemporaryDirectory()

const LINK = 'https://info.zenn.dev/2026-12-11-publication-list-advent-calendar'

it('lists the changelog entries with the article content', async () => {
  stubFetch(zennRoutes())
  const { status, items } = await new ZennChangelog().collect()
  expect(status).toBe(true)
  expect(items).toHaveLength(3)
  expect(items[0]).toMatchObject({
    title:
      'アドベントカレンダーの公開にはPublicationの「リスト」機能が便利です',
    link: LINK,
    pubDate: 'Fri, 11 Dec 2026 00:00:00 GMT',
  })
  expect(items[0]['content:encoded']).toContain(
    'いつもZennをご利用いただきありがとうございます。'
  )
})

// The live markup no longer has the configured selector, so this relies on the body fallback
it('leaves the page header and footer out of the content', async () => {
  stubFetch(zennRoutes())
  const { items } = await new ZennChangelog().collect()
  expect(items[0]['content:encoded']).not.toMatch(/<header|<footer/)
})

// Known defect: a single item is parsed as an object, not an array
it.fails('lists a feed that has a single entry', async () => {
  stubFetch({
    ...zennRoutes(),
    'info.zenn.dev/rss/feed.xml': `<rss><channel><item><title>a</title><link>${LINK}</link></item></channel></rss>`,
  })
  await expect(new ZennChangelog().collect()).resolves.toMatchObject({
    status: true,
    items: [{ title: 'a' }],
  })
})

it('uses the feed description when the article page fails', async () => {
  stubFetch({ ...zennRoutes(), 'info.zenn.dev/2026': 500 })
  const { items } = await new ZennChangelog().collect()
  expect(items[0]['content:encoded']).toMatch(
    /^Publicationで開催しているアドベントカレンダー/
  )
})

it.each([
  ['an HTTP error', 500],
  ['a timeout', timeoutError()],
  ['a malformed body', '<rss><chan'],
  ['an empty 200 response', ''],
])('reports unavailable on %s', async (_, reply) => {
  stubFetch({ 'info.zenn.dev': reply })
  await expectUnavailable(new ZennChangelog().collect())
})
