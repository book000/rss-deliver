import { Logger } from '@book000/node-utils'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import TdrUpdates from '@/services/tdr-updates'
import {
  extractArticleContent,
  fetchArticleWithCache,
} from '@/utils/article-fetcher'
import { stubFetch } from '../helpers/fetch'
import { useTemporaryDirectory } from '../helpers/files'

useTemporaryDirectory()

const DAY_MS = 86_400_000
const URL = 'https://example.com/article'
const page = (body: string) =>
  `<html><body><header>h</header><div id="mainArea">${body}<script>s</script></div><footer>f</footer></body></html>`
const fetchArticle = () =>
  fetchArticleWithCache(URL, new TdrUpdates(), Logger.configure('test'))
const cacheFiles = () =>
  fs.existsSync('.article-cache/tdr-updates')
    ? fs.readdirSync('.article-cache/tdr-updates')
    : []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T00:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

it.each([
  ['the main area without noise', page('<p>a</p>'), '<p>a</p>'],
  [
    'the body when there is no main area',
    '<body><nav class="breadcrumbs">n</nav><p>b</p></body>',
    '<p>b</p>',
  ],
])('extracts %s', (_, html, content) => {
  expect(extractArticleContent(html)).toBe(content)
})

it('serves the cache for 7 days and fetches again afterwards', async () => {
  stubFetch({ [URL]: page('<p>first</p>') })
  await expect(fetchArticle()).resolves.toBe('<p>first</p>')

  const requests = stubFetch({ [URL]: page('<p>second</p>') })
  vi.advanceTimersByTime(7 * DAY_MS - 1)
  await expect(fetchArticle()).resolves.toBe('<p>first</p>')
  expect(requests).toEqual([])

  vi.advanceTimersByTime(1)
  await expect(fetchArticle()).resolves.toBe('<p>second</p>')
})

it('fetches again when the cache file is broken', async () => {
  stubFetch({ [URL]: page('<p>first</p>') })
  await fetchArticle()
  fs.writeFileSync(
    path.join('.article-cache/tdr-updates', cacheFiles()[0]),
    '{'
  )
  stubFetch({ [URL]: page('<p>second</p>') })
  await expect(fetchArticle()).resolves.toBe('<p>second</p>')
})

it('throws on a status other than 200 and caches nothing', async () => {
  stubFetch({ [URL]: 503 })
  await expect(fetchArticle()).rejects.toThrow(
    `Failed to fetch article: 503 ${URL}`
  )
  expect(cacheFiles()).toEqual([])
})

it('does not cache empty content', async () => {
  stubFetch({ [URL]: page('') })
  await expect(fetchArticle()).resolves.toBe('')
  expect(cacheFiles()).toEqual([])
})
