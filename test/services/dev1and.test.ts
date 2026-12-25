import { expect, it } from 'vitest'
import Dev1and from '@/services/dev1and'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { expectUnavailable } from '../helpers/unavailable'
import { dev1andRoutes } from '../helpers/upstreams'

it('builds one weekly digest item identified by year, month and week', async () => {
  stubFetch(dev1andRoutes())
  const { status, items } = await new Dev1and().collect()
  expect(status).toBe(true)
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({
    title: '週間ブログ・記事・はてなブックマーク (2026/12 #4)',
    link: 'https://dev1and.com/?2026-12--4',
    guid: { '@_isPermaLink': false, '#text': '2026-12--4' },
    pubDate: 'Fri, 25 Dec 2026 20:00:34 GMT',
  })
  const content = items[0]['content:encoded']
  expect(content).toContain(
    '<li><a href="https://feed.dev1and.com/api/v1/feeds/168958819/hit/api">マイナポータル 不正アクセス 約30万人分の個人情報漏えいか</a> [476, 2]</li>'
  )
  expect(content?.match(/<li>/g)).toHaveLength(4)
})

it.each([
  ['an HTTP error', 500],
  ['a timeout', timeoutError()],
  ['a malformed body', '{"data":'],
  ['an empty 200 response', ''],
])('reports unavailable on %s', async (_, reply) => {
  stubFetch({ 'feed.dev1and.com': reply })
  await expectUnavailable(new Dev1and().collect())
})
