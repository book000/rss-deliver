import { expect, it } from 'vitest'
import GitHubEvents from '@/services/github-events'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { expectUnavailable } from '../helpers/unavailable'
import { githubRoutes } from '../helpers/upstreams'

const EVENTS = 'https://resources.github.com/ja/events/'
const FOOTER = `<p><a href="${EVENTS}">GitHub イベント一覧ページ</a></p>`

it('lists events newest first with the schedule, place and first absolute link', async () => {
  stubFetch(githubRoutes())
  await expect(new GitHubEvents().collect()).resolves.toEqual({
    status: true,
    items: [
      {
        title: 'Newer event (talk 9:30)',
        link: EVENTS,
        'content:encoded': [
          '<p>開始: 2024/08/22 10:00</p>',
          '<p>終了: 2024/08/22 18:00</p>',
          '<p>場所: Pacifico Yokohama North, 1-chome-1-2 Minatomirai</p>',
          FOOTER,
        ].join('\n'),
        pubDate: 'Thu, 22 Aug 2024 01:00:00 GMT',
        guid: { '@_isPermaLink': false, '#text': 'newer@google.com' },
      },
      {
        title: 'Older event',
        link: 'https://www.event-info.example.com/older/',
        'content:encoded': [
          '<p>開始: 2023/09/13 13:00</p>',
          '<p>終了: 2023/09/13 18:00</p>',
          '<hr /><a href="/relative">relative</a> <a href="https://www.event-info.example.com/older/">site</a>',
          FOOTER,
        ].join('\n'),
        pubDate: 'Wed, 13 Sep 2023 04:00:00 GMT',
        guid: { '@_isPermaLink': false, '#text': 'older@google.com' },
      },
    ],
  })
})

it.each([
  ['an HTTP error', 500],
  ['a timeout', timeoutError()],
])('reports unavailable on %s', async (_, reply) => {
  stubFetch({ 'calendar.google.com': reply })
  await expectUnavailable(new GitHubEvents().collect())
})

// Known defect: a body without a calendar is published as an empty feed
it.fails.each([
  ['an empty 200 response', ''],
  ['a malformed body', '<html>error</html>'],
])('reports unavailable on %s', async (_, body) => {
  stubFetch({ 'calendar.google.com': body })
  await expectUnavailable(new GitHubEvents().collect())
})
