import { XMLParser } from 'fast-xml-parser'
import fs from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { stubFetch, type Reply } from './helpers/fetch'
import { useTemporaryDirectory } from './helpers/files'
import { allUpstreamRoutes } from './helpers/upstreams'

useTemporaryDirectory()

const SERVICES = [
  'DisneyParksNewShows',
  'Dev1and',
  'FF14LodestoneMaintenance',
  'FF14LodestoneNews',
  'FF14LodestoneObstacle',
  'FF14LodestoneUpdate',
  'Fish4Koma',
  'GitHubEvents',
  'PhysicalUpLettuceClub',
  'PopTeamEpic',
  'Rikei2LettuceClub',
  'TdrUpdates',
  'ZennChangelog',
]
const PAGES = 'book000.github.io/rss-deliver/'
const HISTORY = 'deleted-articles-history.json'

let template: string
beforeEach(() => {
  template = fs.readFileSync(
    new URL('../template.html', import.meta.url),
    'utf8'
  )
  fs.writeFileSync('template.html', template)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-27T00:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
  process.exitCode = undefined
})

/** Imports main.ts, which runs on import, and waits until it succeeds or fails */
async function run(
  routes: Record<string, Reply>,
  prepare?: () => void
): Promise<void> {
  vi.resetModules()
  fs.rmSync('output', { recursive: true, force: true })
  prepare?.()
  stubFetch(routes)
  await import('../src/main')
  await vi.waitFor(
    () => {
      expect(fs.existsSync('output/index.html') || process.exitCode === 1).toBe(
        true
      )
    },
    { timeout: 20_000, interval: 50 }
  )
}

const firstRun = async (): Promise<Record<string, Reply>> => ({
  [HISTORY]: 404,
  [PAGES]: 404,
  ...(await allUpstreamRoutes()),
})

function readItems(service: string): { title: string; link: string }[] {
  const feed = new XMLParser({ isArray: (name) => name === 'item' }).parse(
    fs.readFileSync(`output/${service}.xml`, 'utf8')
  ) as { rss: { channel: { item?: { title: string; link: string }[] } } }
  return feed.rss.channel.item ?? []
}

const readHistory = () =>
  JSON.parse(fs.readFileSync(`output/${HISTORY}`, 'utf8')) as {
    articles: { id: string }[]
  }

/** The feeds and the history as the next run sees them on GitHub Pages */
function published(): Record<string, Reply> {
  return Object.fromEntries(
    [...SERVICES.map((service) => `${service}.xml`), HISTORY].map((file) => [
      PAGES + file,
      fs.readFileSync(`output/${file}`, 'utf8'),
    ])
  )
}

it('writes every feed, the index and the history', async () => {
  await run(await firstRun())
  expect(process.exitCode).toBeUndefined()
  const feeds = fs.readdirSync('output').filter((f) => f.endsWith('.xml'))
  expect(new Set(feeds)).toEqual(
    new Set(SERVICES.map((service) => `${service}.xml`))
  )
  const index = fs.readFileSync('output/index.html', 'utf8')
  for (const service of SERVICES) {
    expect(index).toContain(`<a href='${service}.xml'>`)
  }
  expect(readItems('ZennChangelog')).toHaveLength(3)
  expect(readHistory().articles).toEqual([])
}, 30_000)

it('gives the same items and history when nothing changed upstream', async () => {
  const routes = await firstRun()
  await run(routes)
  const first = Object.fromEntries(SERVICES.map((s) => [s, readItems(s)]))
  const firstPublished = published()

  await run({ ...firstPublished, ...routes })
  expect(process.exitCode).toBeUndefined()
  expect(Object.fromEntries(SERVICES.map((s) => [s, readItems(s)]))).toEqual(
    first
  )
  expect(readHistory().articles).toEqual([])
}, 60_000)

it('records a removed article once', async () => {
  const routes = await firstRun()
  await run(routes)
  const zenn = routes['info.zenn.dev/rss/feed.xml'] as string
  const shorter = {
    'info.zenn.dev/rss/feed.xml': zenn.replace(
      /<item>(?:(?!<item>).)*?auto-post-detection.*?<\/item>/s,
      ''
    ),
  }
  await run({ ...published(), ...routes, ...shorter })
  const removed = 'https://info.zenn.dev/2026-12-09-auto-post-detection'
  expect(readHistory().articles.map((a) => a.id)).toEqual([removed])

  await run({ ...published(), ...routes, ...shorter })
  expect(readHistory().articles.map((a) => a.id)).toEqual([removed])
}, 90_000)

it.each([
  ['an HTTP error', 503],
  ['a malformed body', '<rss><chan'],
  ['an empty 200 response', ''],
])(
  'keeps the previous feed when an upstream returns %s',
  async (_, reply) => {
    const routes = await firstRun()
    await run(routes)
    const previous = fs.readFileSync('output/ZennChangelog.xml', 'utf8')

    await run({
      ...published(),
      ...routes,
      'info.zenn.dev/rss/feed.xml': reply,
    })
    expect(process.exitCode).toBeUndefined()
    expect(fs.readFileSync('output/ZennChangelog.xml', 'utf8')).toBe(previous)
  },
  60_000
)

it('leaves no history file when the published one cannot be fetched', async () => {
  await run({ ...(await firstRun()), [HISTORY]: 503 })
  expect(fs.existsSync(`output/${HISTORY}`)).toBe(false)
}, 30_000)

it.each([
  ['the history cannot be fetched', { [HISTORY]: 503 }],
  [
    'a failed feed cannot be preserved',
    { 'info.zenn.dev/rss/feed.xml': 503, [`${PAGES}ZennChangelog.xml`]: 503 },
  ],
])(
  'fails the run when %s',
  async (_, failure) => {
    await run({ ...failure, ...(await firstRun()), ...failure })
    expect(process.exitCode).toBe(1)
    expect(fs.existsSync('output/index.html')).toBe(false)
  },
  30_000
)

it('fails the run when the history cannot be saved', async () => {
  // A directory in place of the file makes the atomic rename fail
  await run(await firstRun(), () => {
    fs.mkdirSync(`output/${HISTORY}`, { recursive: true })
  })
  expect(process.exitCode).toBe(1)
  expect(fs.existsSync('output/index.html')).toBe(false)
}, 30_000)
