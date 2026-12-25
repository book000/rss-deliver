import fs from 'node:fs'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import Fish4Koma from '@/services/fish-4koma'
import { quadrantImage } from '../helpers/binaries'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { readFixture, useTemporaryDirectory } from '../helpers/files'
import { expectUnavailable } from '../helpers/unavailable'
import { fish4KomaRoutes } from '../helpers/upstreams'

useTemporaryDirectory()

const IMAGE =
  /<img src="https:\/\/book000\.github\.io\/rss-deliver\/(fish4koma\/[a-f0-9]{32}\.jpg)">/

async function savedWidth(content = '') {
  const saved = IMAGE.exec(content)?.[1]
  const { width } = await sharp(fs.readFileSync(`output/${saved}`)).metadata()
  return width
}

it('lists the entries with the largest comic image of each article', async () => {
  stubFetch(await fish4KomaRoutes())
  const { status, items } = await new Fish4Koma().collect()
  expect(status).toBe(true)
  expect(items).toHaveLength(2)
  expect(items[0]).toMatchObject({
    title: '魚の4コマ「ならおk」',
    link: 'https://nyopenasu.livedoor.blog/archives/31266301.html',
    pubDate: '2026-12-25T11:55:43+09:00',
  })
  // 64px image plus a 10px margin
  expect(await savedWidth(items[0]['content:encoded'])).toBe(84)
})

// Known defect: the "-s" thumbnail suffix is only removed when no extension follows it
it.fails('requests the original of a thumbnail without a link', async () => {
  const requests = stubFetch({
    'index.rdf': readFixture('fish-4koma-index.rdf'),
    '/archives/':
      '<div class="article-body-inner"><img src="https://livedoor.blogimg.jp/comic-s.jpg"></div>',
    'livedoor.blogimg.jp/': await quadrantImage(64),
  })
  await new Fish4Koma().collect()
  expect(requests).toContain('https://livedoor.blogimg.jp/comic.jpg')
})

it.each([
  ['an HTTP error', 500],
  ['a timeout', timeoutError()],
  ['a malformed body', '<rdf:RDF><item'],
  ['an empty 200 response', ''],
  ['a feed without items', '<rdf:RDF></rdf:RDF>'],
])('reports unavailable on %s of the index', async (_, reply) => {
  stubFetch({ 'index.rdf': reply })
  await expectUnavailable(new Fish4Koma().collect())
})

it.each([
  ['an article page fails', { '/archives/31258859': 503 }],
  ['an article has no images', { '/archives/31258859': '' }],
  ['no image can be downloaded', { 'livedoor.blogimg.jp/': 503 }],
])('publishes nothing when %s', async (_, failure) => {
  const routes = await fish4KomaRoutes()
  if ('livedoor.blogimg.jp/' in failure) delete routes['af90b2ff.jpg']
  stubFetch({ ...failure, ...routes, ...failure })
  await expect(new Fish4Koma().collect()).resolves.toEqual({
    status: false,
    items: [],
  })
})

it('publishes nothing when only one article loses its image', async () => {
  stubFetch({
    '/archives/31258859':
      '<div class="article-body-inner"><img src="https://livedoor.blogimg.jp/gone.jpg"></div>',
    'gone.jpg': 503,
    ...(await fish4KomaRoutes()),
  })
  await expect(new Fish4Koma().collect()).resolves.toEqual({
    status: false,
    items: [],
  })
})

it('lists a feed that has a single entry', async () => {
  stubFetch({
    ...(await fish4KomaRoutes()),
    'index.rdf': readFixture('fish-4koma-index.rdf').replace(
      /<item rdf:about="[^"]*31258859[\s\S]*?<\/item>/,
      ''
    ),
  })
  const { status, items } = await new Fish4Koma().collect()
  expect(status).toBe(true)
  expect(items.map((item) => item.title)).toEqual(['魚の4コマ「ならおk」'])
})
