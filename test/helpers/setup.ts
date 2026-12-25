import { afterAll, afterEach, expect, vi } from 'vitest'
import { unexpectedRequests } from './fetch'

// Assigned rather than stubbed, so that unstubbing restores this guard and never the real fetch
globalThis.fetch = (input) => {
  const url = input instanceof Request ? input.url : input.toString()
  unexpectedRequests.push(url)
  return Promise.reject(new Error(`Unexpected request: ${url}`))
}

const fromPinnedDefects: string[] = []

// Services swallow fetch errors, so an unexpected request has to fail the test here.
// A failure inside it.fails would count as the expected one, so those are reported after the file.
afterEach(({ task }) => {
  vi.unstubAllGlobals()
  const requests = unexpectedRequests.splice(0)
  if (task.fails) fromPinnedDefects.push(...requests)
  else expect(requests).toEqual([])
})

afterAll(() => {
  expect(fromPinnedDefects).toEqual([])
})
