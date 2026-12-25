import { describe, expect, it } from 'vitest'
import PhysicalUpLettuceClub from '@/services/physical-up-lettuce-club'
import Rikei2LettuceClub from '@/services/rikei-2-lettuce-club'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { expectUnavailable } from '../helpers/unavailable'
import { lettuceClubRoutes } from '../helpers/upstreams'

describe.each([PhysicalUpLettuceClub, Rikei2LettuceClub])('%o', (Service) => {
  it('lists each article once with its own images, skipping unavailable pages', async () => {
    const requests = stubFetch(lettuceClubRoutes())
    await expect(new Service().collect()).resolves.toEqual({
      status: true,
      items: [
        {
          title:
            '誰かと一緒に汗を流すのって楽しい！ 家族でボウリングに行ってみた／体力アップ１年生（9）',
          link: 'https://www.lettuceclub.net/news/article/1178991/',
          'content:encoded':
            '<img src="https://www.lettuceclub.net/i/N1/1178991/12620154.jpg?w=680"><br><img src="https://www.lettuceclub.net/i/N1/1178991/12620370.jpg?w=680">',
          pubDate: 'Fri, 09 Feb 2024 12:50:04 GMT',
        },
      ],
    })
    expect(new Set(requests).size).toBe(requests.length)
  })

  it.each([
    ['an HTTP error', 503, 'Failed to fetch: 503'],
    ['a timeout', timeoutError(), 'timeout'],
  ])('throws on %s', async (_, reply, message) => {
    stubFetch({ '/news/serial/': reply })
    await expect(new Service().collect()).rejects.toThrow(message)
  })

  // Known defect: an unexpected page is published as an empty feed
  it.fails.each([
    ['an empty 200 response', ''],
    ['a malformed body', '<html><bo'],
  ])('reports unavailable on %s', async (_, body) => {
    stubFetch({ '/news/serial/': body })
    await expectUnavailable(new Service().collect())
  })
})
