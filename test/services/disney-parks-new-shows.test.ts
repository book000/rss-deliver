import XMLBuilder from 'fast-xml-builder'
import { expect, it, vi } from 'vitest'
import type { Item } from '@/model/collect-result'
import DisneyParksNewShows, {
  type Candidate,
  mergeItems,
  parseOlcHtml,
  parseWordPressFeed,
  resolveDpbRegion,
  type SourceFetcher,
} from '@/services/disney-parks-new-shows'
import { detectDeletedArticles } from '@/utils/deleted-articles-tracker'
import { parsePreviousFeed } from '@/utils/previous-feed'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { readFixture } from '../helpers/files'
import { disneyRoutes } from '../helpers/upstreams'

const NOW = new Date('2026-10-27T00:00:00Z')
const DAY_MS = 86_400_000
const BASE_URL = 'https://example.com/'

/** Named assertion, so a failure says which case broke */
function check(name: string, actual: unknown, expected: unknown): void {
  expect(actual, name).toEqual(expected)
}

/**
 * Returns the time the given number of milliseconds before NOW.
 * @param ms Elapsed milliseconds
 * @returns Time
 */
function ago(ms: number): Date {
  return new Date(NOW.getTime() - ms)
}

/**
 * Creates an item for verification.
 * @param path The part of the link after BASE_URL
 * @param publishedAt Publication time
 * @param title Title (path if omitted)
 * @returns Item
 */
function makeItem(path: string, publishedAt: Date, title = path): Item {
  const link = `${BASE_URL}${path}`
  return {
    title,
    link,
    guid: { '#text': link },
    pubDate: publishedAt.toUTCString(),
  }
}

/**
 * Creates a candidate for verification.
 * @param path The part of the link after BASE_URL
 * @param title Title
 * @param publishedAt Publication time
 * @param region Region name
 * @returns Candidate
 */
function makeCandidate(
  path: string,
  title: string,
  publishedAt: Date | undefined,
  region = 'A'
): Candidate {
  return {
    region,
    title,
    link: `${BASE_URL}${path}`,
    pubDate: publishedAt,
    summary: 's',
    bodyText: '',
  }
}

/**
 * Creates a source for verification. Passing an Error makes the fetch fail.
 * @param name Name of the source
 * @param result Candidates to return, or the exception to throw
 * @returns Source
 */
function makeSource(name: string, result: Candidate[] | Error): SourceFetcher {
  return {
    name,
    fetch: () =>
      result instanceof Error
        ? Promise.reject(result)
        : Promise.resolve(result),
  }
}

/**
 * Creates a successful source that only returns one article that the classifier rejects.
 * @param name Name of the source
 * @returns Source
 */
function makeFillerSource(name: string): SourceFetcher {
  return makeSource(name, [
    makeCandidate(`${name}-filler`, 'Merchandise Guide', ago(DAY_MS), name),
  ])
}

/**
 * Comparison function that sorts strings in dictionary order.
 * @param a String
 * @param b String
 * @returns Comparison result
 */
function compareText(a: string, b: string): number {
  return a.localeCompare(b)
}

/**
 * Returns the links of the items.
 * @param items Items
 * @returns Links
 */
function links(items: Item[]): string[] {
  return items.map((item) => item.link)
}

it('parses the saved samples of every source', () => {
  const dpbXml = readFixture('dpb.xml')
  check('dpb: all items', parseWordPressFeed(dpbXml, 'x').length, 10)
  const dpb = parseWordPressFeed(dpbXml, resolveDpbRegion)
  check('dpb: target-resort items', dpb.length, 4)
  check(
    'dpb: regions',
    dpb.map((candidate) => candidate.region).toSorted(compareText),
    [
      'Disneyland Resort (California)',
      'Walt Disney World Resort (Florida)',
      'Walt Disney World Resort (Florida)',
      'Walt Disney World Resort (Florida)',
    ]
  )

  const paris = parseWordPressFeed(readFixture('paris.xml'), 'Disneyland Paris')
  check('paris: items', paris.length, 10)
  check(
    'paris: title keeps the original text (entities decoded, U+00A0 kept)',
    paris[0].title,
    'Indiana Jones™ et le Temple du Péril\u00A0: une rénovation d’envergure à partir de janvier 2027'
  )

  check(
    'hk: items',
    parseWordPressFeed(readFixture('hk.xml'), 'Hong Kong Disneyland Resort')
      .length,
    10
  )
  const shanghai = parseWordPressFeed(
    readFixture('shanghai.xml'),
    'Shanghai Disney Resort'
  )
  check('shanghai: items', shanghai.length, 10)
  check(
    'shanghai: every item has a date and an https link',
    shanghai.every(
      (candidate) =>
        candidate.pubDate !== undefined && candidate.link.startsWith('https://')
    ),
    true
  )

  const olc = parseOlcHtml(
    readFixture('olc-news.html.txt'),
    'https://www.olc.co.jp/ja/news.html'
  )
  check('olc: items', olc.length, 12)
  check(
    'olc: first title',
    olc[0].title,
    '日本初のディズニークルーズの船名を「ディズニー・イマジネーション」に決定'
  )
  check(
    'olc: first link is resolved to an absolute url',
    olc[0].link,
    'https://www.olc.co.jp/ja/news/news_olc/20261014_01/main/0/link/20261014_01.pdf'
  )
  check(
    'olc: first date is JST midnight',
    olc[0].pubDate?.toISOString(),
    '2026-10-13T15:00:00.000Z'
  )
  check('olc: region', olc[0].region, 'Tokyo Disney Resort')
})

it('merges current and previous items', () => {
  const current = [
    makeItem('a', ago(6 * DAY_MS)),
    makeItem('b', ago(7 * DAY_MS)),
    makeItem('c', ago(7 * DAY_MS + 1000)),
  ]
  check(
    'merge: keeps current items up to 7 days old',
    links(mergeItems(current, [], NOW)),
    [`${BASE_URL}a`, `${BASE_URL}b`]
  )
  check(
    'merge: old current items are not published as new when previous items exist',
    links(
      mergeItems(current, [makeItem('unrelated', ago(DAY_MS))], NOW)
    ).toSorted(compareText),
    [`${BASE_URL}a`, `${BASE_URL}b`, `${BASE_URL}unrelated`]
  )
  check(
    'merge: an old previous item is kept while an old current item is not added',
    links(
      mergeItems(
        [makeItem('old-current', ago(30 * DAY_MS))],
        [makeItem('old-previous', ago(30 * DAY_MS))],
        NOW
      )
    ),
    [`${BASE_URL}old-previous`]
  )

  const previous = [
    makeItem('d89', ago(89 * DAY_MS)),
    makeItem('d90', ago(90 * DAY_MS)),
    makeItem('d90s', ago(90 * DAY_MS + 1000)),
    makeItem('d91', ago(91 * DAY_MS)),
  ]
  check(
    'merge: carries previous items up to 90 days old',
    links(mergeItems([], previous, NOW)),
    [`${BASE_URL}d89`, `${BASE_URL}d90`]
  )

  const overwritten = mergeItems(
    [makeItem('a', ago(DAY_MS), 'new content')],
    [makeItem('a/?x=1#y', ago(2 * DAY_MS), 'old content')],
    NOW
  )
  check(
    'merge: same normalized id gives one item',
    overwritten.map((item) => item.title),
    ['new content']
  )

  const sameTime = ago(DAY_MS)
  check(
    'merge: same pubDate is ordered by link',
    links(
      mergeItems([makeItem('z', sameTime), makeItem('y', sameTime)], [], NOW)
    ),
    [`${BASE_URL}y`, `${BASE_URL}z`]
  )
})

/**
 * Returns whether there is a start tag with an attribute without a value (e.g. `<guid isPermaLink>`).
 * @param xml XML string
 * @returns true if there is an attribute without a value
 */
function hasBareAttribute(xml: string): boolean {
  return /<[A-Za-z][\w:.-]*(?:\s+[\w:.-]+)+\s*>/.test(xml)
}

it('writes XML that can be read back as a previous feed', async () => {
  const service = new DisneyParksNewShows()
  const result = await service.collectFrom(
    [
      makeSource('A', [makeCandidate('a/?x=1', 'New Parade', ago(DAY_MS))]),
      makeFillerSource('B'),
    ],
    [],
    NOW
  )
  const builder = new XMLBuilder({ ignoreAttributes: false, format: true })
  const xml = builder.build({
    rss: {
      '@_version': '2.0',
      channel: { ...service.information(), item: result.items },
    },
  })
  check(
    'output xml: no attribute without a value',
    hasBareAttribute(xml),
    false
  )
  check(
    'output xml: guid has no attribute',
    xml.includes(`<guid>${BASE_URL}a/?x=1</guid>`),
    true
  )
  check(
    'output xml: detects a bare attribute (guard for the check itself)',
    hasBareAttribute('<item><guid isPermaLink>x</guid></item>'),
    true
  )
  check(
    'output xml: items are read back as previous items',
    parsePreviousFeed(xml).map((item) => item.link),
    [`${BASE_URL}a/?x=1`]
  )
})

it('isolates failing sources and keeps previous items', async () => {
  const service = new DisneyParksNewShows()

  const converted = await service.collectFrom(
    [
      makeSource('A', [
        makeCandidate('a/?x=1', 'New Parade', ago(DAY_MS)),
        makeCandidate('nodate', 'New Show', undefined),
        {
          ...makeCandidate('js', 'New Show', ago(DAY_MS)),
          link: 'javascript:alert(1)',
        },
        makeCandidate('guide', 'Merchandise Guide', ago(DAY_MS)),
      ]),
      makeSource('B', [
        makeCandidate('a#frag', 'New Parade', ago(DAY_MS), 'B'),
      ]),
      makeFillerSource('C'),
      makeFillerSource('D'),
      makeFillerSource('E'),
    ],
    [],
    NOW
  )
  check('collect: status', converted.status, true)
  check('collect: one item for the same article', converted.items, [
    {
      title: 'New Parade',
      link: `${BASE_URL}a/?x=1`,
      description: '[A, B] s',
      category: 'A, B',
      guid: { '#text': `${BASE_URL}a/?x=1` },
      pubDate: ago(DAY_MS).toUTCString(),
    },
  ])

  const previousItems = [
    makeItem('failed-region', ago(30 * DAY_MS)),
    makeItem('other', ago(10 * DAY_MS)),
  ]
  const isolated = await service.collectFrom(
    [
      makeSource('A', new Error('connection reset')),
      makeSource('B', [makeCandidate('b', 'New Show', ago(2 * DAY_MS), 'B')]),
      makeFillerSource('C'),
      makeFillerSource('D'),
      makeFillerSource('E'),
    ],
    previousItems,
    NOW
  )
  check('isolation: status', isolated.status, true)
  check('isolation: keeps new and previous items', links(isolated.items), [
    `${BASE_URL}b`,
    `${BASE_URL}other`,
    `${BASE_URL}failed-region`,
  ])
  check(
    'isolation: a failed source is not detected as deleted',
    detectDeletedArticles(previousItems, isolated.items, 'DisneyParksNewShows')
      .length,
    0
  )
  const repeated = await service.collectFrom(
    [
      makeSource('A', new Error('connection reset')),
      makeSource('B', [makeCandidate('b', 'New Show', ago(2 * DAY_MS), 'B')]),
      makeFillerSource('C'),
      makeFillerSource('D'),
      makeFillerSource('E'),
    ],
    previousItems,
    NOW
  )
  check('isolation: output is idempotent', repeated, isolated)

  const expired = makeItem('expired', ago(91 * DAY_MS))
  const afterExpiry = await service.collectFrom(
    [
      makeSource('A', [makeCandidate('b', 'New Show', ago(2 * DAY_MS), 'B')]),
      makeFillerSource('B'),
      makeFillerSource('C'),
      makeFillerSource('D'),
      makeFillerSource('E'),
    ],
    [...previousItems, expired],
    NOW
  )
  check(
    'expiry: items older than 90 days are dropped',
    links(afterExpiry.items).includes(expired.link),
    false
  )
  check(
    'expiry: only the expired item is detected as deleted',
    detectDeletedArticles(
      [...previousItems, expired],
      afterExpiry.items,
      'DisneyParksNewShows'
    ).map((article) => article.id),
    [expired.link]
  )

  const allFailed = await service.collectFrom(
    ['A', 'B', 'C', 'D', 'E'].map((name) =>
      makeSource(name, new Error('connection reset'))
    ),
    previousItems,
    NOW
  )
  check('all failed: status', allFailed.status, false)
  const allEmpty = await service.collectFrom(
    ['A', 'B', 'C', 'D', 'E'].map((name) => makeSource(name, [])),
    previousItems,
    NOW
  )
  check('all empty: status', allEmpty.status, false)
})

it('collects from the five official sources', async () => {
  const requests = stubFetch({
    'DisneyParksNewShows.xml': 404,
    ...disneyRoutes(),
  })
  const { status } = await new DisneyParksNewShows().collect()
  expect(status).toBe(true)
  expect(requests).toHaveLength(6)
})

it.each([
  ['an HTTP error', 503],
  ['a timeout', timeoutError()],
  ['a malformed body', '<rss><chan'],
  ['an empty 200 response', ''],
])('reports unavailable when every source returns %s', async (name, reply) => {
  stubFetch({
    'DisneyParksNewShows.xml': 404,
    ...Object.fromEntries(
      Object.keys(disneyRoutes()).map((key) => [key, reply])
    ),
  })
  await expect(new DisneyParksNewShows().collect(), name).resolves.toEqual({
    status: false,
    items: [],
  })
})

it('skips the run when the previous feed cannot be loaded', async () => {
  vi.resetModules()
  const { default: Service } = await import('@/services/disney-parks-new-shows')
  const requests = stubFetch({ 'DisneyParksNewShows.xml': 503 })
  await expect(new Service().collect()).resolves.toEqual({
    status: false,
    items: [],
  })
  expect(requests).toHaveLength(1)
})
