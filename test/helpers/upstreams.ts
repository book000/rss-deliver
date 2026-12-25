import { emptyPdf, quadrantImage } from './binaries'
import type { Reply } from './fetch'
import { readFixture } from './files'

// The *Routes functions return the stubFetch routes of a successful run; some are shared by several services
export const lodestoneRoutes = (): Record<string, Reply> => ({
  '/lodestone/news/detail/': readFixture('ff14-lodestone-detail.html.txt'),
  'finalfantasyxiv.com/lodestone/': readFixture('ff14-lodestone.html.txt'),
})

export const lettuceClubRoutes = (): Record<string, Reply> => ({
  '/news/serial/': readFixture('lettuceclub-serial.html.txt'),
  '/news/article/1178991/': readFixture('lettuceclub-article.html.txt'),
  '/news/article/1178703/': 404,
})

export const zennRoutes = (): Record<string, Reply> => ({
  'info.zenn.dev/rss/feed.xml': readFixture('zenn-feed.xml'),
  'info.zenn.dev/2026': readFixture('zenn-article.html.txt'),
})

export const dev1andRoutes = (): Record<string, Reply> => ({
  'feed.dev1and.com/api/v1/dashboard': readFixture('dev1and-dashboard.json'),
})

export const githubRoutes = (): Record<string, Reply> => ({
  'calendar.google.com': readFixture('github-events.ics'),
})

export const tdrRoutes = (): Record<string, Reply> => ({
  '/tdr/news/update.html': readFixture('tdr-update.html.txt'),
  '/tdr/news/detail/':
    '<html><body><div id="mainArea"><p>detail</p></div></body></html>',
  'media.example.com/guide.pdf': emptyPdf(2),
})

export async function popTeamEpicRoutes(): Promise<Record<string, Reply>> {
  const image = await quadrantImage(64)
  return {
    '/series/8f3616ce97c36/rss': readFixture('takecomic-feed.xml'),
    '/series/8f3616ce97c36': readFixture('takecomic-series.html.txt'),
    'takecomic.jp/episodes/': readFixture('takecomic-episode.html.txt'),
    '/api/book/contentsInfo': JSON.stringify({
      totalPages: 1,
      result: [
        {
          imageUrl: 'https://images.example.com/page.png',
          scramble: '[0,1,2,3]',
        },
      ],
    }),
    'images.example.com/': image,
  }
}

export async function fish4KomaRoutes(): Promise<Record<string, Reply>> {
  const large = await quadrantImage(64)
  const small = await quadrantImage(16)
  return {
    'index.rdf': readFixture('fish-4koma-index.rdf'),
    '/archives/': readFixture('fish-4koma-article.html.txt'),
    'af90b2ff.jpg': large,
    'livedoor.blogimg.jp/': small,
  }
}

export const disneyRoutes = (): Record<string, Reply> => ({
  'disneyparks.disney.go.com': readFixture('dpb.xml'),
  'news.disneylandparis.com': readFixture('paris.xml'),
  'news.hongkongdisneyland.com': readFixture('hk.xml'),
  'shcorporate.shanghaidisneyresort.com': readFixture('shanghai.xml'),
  'www.olc.co.jp': readFixture('olc-news.html.txt'),
})

/** Routes of every upstream, without the published GitHub Pages files */
export async function allUpstreamRoutes(): Promise<Record<string, Reply>> {
  return {
    ...lodestoneRoutes(),
    ...lettuceClubRoutes(),
    ...zennRoutes(),
    ...dev1andRoutes(),
    ...githubRoutes(),
    ...tdrRoutes(),
    ...(await popTeamEpicRoutes()),
    ...(await fish4KomaRoutes()),
    ...disneyRoutes(),
  }
}
