import { afterEach, expect, it, vi } from 'vitest'
import { BaseService } from '@/base-service'
import { stubFetch } from './helpers/fetch'

class Example extends BaseService {
  information = () => ({ title: 't', link: 'l', description: 'd' })
  collect = () => Promise.resolve({ status: true, items: [] })
}

afterEach(() => {
  vi.useRealTimers()
})

it('takes pubDate from the item, the previous feed, the history, then the current time', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T00:00:00Z') })
  stubFetch({
    'Example.xml':
      '<rss><channel><item><title>b</title><link>b</link><pubDate>previous</pubDate></item></channel></rss>',
    'deleted-articles-history.json': JSON.stringify({
      articles: [{ id: 'c', pubDate: 'history' }],
    }),
  })
  const items = await new Example().processPubDates([
    { title: 'a', link: 'a', pubDate: 'own' },
    { title: 'b', link: 'b' },
    { title: 'c', link: 'c' },
    { title: 'd', link: 'd' },
  ])
  expect(items.map((item) => item.pubDate)).toEqual([
    'own',
    'previous',
    'history',
    'Fri, 25 Dec 2026 00:00:00 GMT',
  ])
})
