import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeletedArticle } from '@/model/deleted-article'
import {
  detectDeletedArticles,
  fetchDeletedArticlesHistory,
  getItemId,
  saveDeletedArticlesHistory,
  updateDeletedArticlesHistory,
} from '@/utils/deleted-articles-tracker'
import { stubFetch, timeoutError } from '../helpers/fetch'
import { useTemporaryDirectory } from '../helpers/files'

useTemporaryDirectory()

const NOW = new Date('2026-12-25T00:00:00.000Z')
const DAY_MS = 86_400_000

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const article = (id: string, deletedDaysAgo = 0): DeletedArticle => ({
  id,
  title: id,
  link: `https://example.com/${id}`,
  pubDate: '2026-01-01T00:00:00.000Z',
  deletedAt: new Date(NOW.getTime() - deletedDaysAgo * DAY_MS).toISOString(),
  serviceName: 'Example',
})
const history = (...articles: DeletedArticle[]) => ({
  version: '1.0',
  lastUpdated: NOW.toISOString(),
  articles,
})

it.each([
  ['the guid', { guid: { '#text': 'guid' }, link: 'link', title: 't' }, 'guid'],
  ['the link', { link: 'link', title: 't' }, 'link'],
  ['the title', { link: '', title: 't' }, 't'],
])('identifies an item by %s', (_, item, id) => {
  expect(getItemId(item)).toBe(id)
})

it('detects the previous items that are no longer collected', () => {
  const item = (name: string) => ({ title: name, link: name })
  expect(
    detectDeletedArticles(
      [item('kept'), item('gone')],
      [item('kept'), item('new')],
      'Example'
    )
  ).toEqual([
    {
      id: 'gone',
      title: 'gone',
      link: 'gone',
      pubDate: NOW.toISOString(),
      deletedAt: NOW.toISOString(),
      serviceName: 'Example',
    },
  ])
})

describe('updateDeletedArticlesHistory', () => {
  it('creates a history when there is none', () => {
    expect(updateDeletedArticlesHistory(null, [article('a')])).toEqual(
      history(article('a'))
    )
  })

  it('adds nothing when the same run is repeated', () => {
    const first = updateDeletedArticlesHistory(history(), [article('a')])
    expect(updateDeletedArticlesHistory(first, [article('a')])).toEqual(first)
  })

  it('drops entries deleted more than 30 days ago', () => {
    const updated = updateDeletedArticlesHistory(
      history(article('kept', 30), article('old', 31)),
      []
    )
    expect(updated.articles.map((a) => a.id)).toEqual(['kept'])
  })
})

describe('fetchDeletedArticlesHistory', () => {
  it('returns the published history', async () => {
    stubFetch({
      'deleted-articles-history.json': JSON.stringify(history(article('a'))),
    })
    await expect(fetchDeletedArticlesHistory()).resolves.toEqual(
      history(article('a'))
    )
  })

  it('returns null when it was never published', async () => {
    stubFetch({ 'deleted-articles-history.json': 404 })
    await expect(fetchDeletedArticlesHistory()).resolves.toBeNull()
  })

  it.each([
    ['an HTTP error', 503, 'HTTP 503'],
    ['a timeout', timeoutError(), 'timeout'],
    ['a network failure', new Error('Network failure'), 'Network failure'],
    ['a malformed body', 'invalid json', 'not valid JSON'],
    ['an empty 200 response', '', 'Unexpected end of JSON input'],
    ['an unexpected shape', '{}', 'Invalid deleted articles history'],
  ])('throws on %s', async (_, reply, message) => {
    stubFetch({ 'deleted-articles-history.json': reply })
    await expect(fetchDeletedArticlesHistory()).rejects.toThrow(message)
  })
})

describe('saveDeletedArticlesHistory', () => {
  it('writes the history into output/', () => {
    fs.mkdirSync('output')
    saveDeletedArticlesHistory(history(article('a')))
    expect(
      JSON.parse(
        fs.readFileSync('output/deleted-articles-history.json', 'utf8')
      )
    ).toEqual(history(article('a')))
  })

  it('keeps the previous file when the replacement fails', () => {
    fs.mkdirSync('output')
    saveDeletedArticlesHistory(history(article('a')))
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('Simulated rename failure')
    })
    expect(() => {
      saveDeletedArticlesHistory(history(article('b')))
    }).toThrow('Simulated rename failure')
    expect(
      JSON.parse(
        fs.readFileSync('output/deleted-articles-history.json', 'utf8')
      )
    ).toEqual(history(article('a')))
  })

  it('throws when it cannot be written', () => {
    fs.writeFileSync('output', 'not a directory')
    expect(() => {
      saveDeletedArticlesHistory(history())
    }).toThrow(/ENOTDIR|EEXIST/)
  })
})
