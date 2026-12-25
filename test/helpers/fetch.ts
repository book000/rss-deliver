import { vi } from 'vitest'

/** Requests no route answered; setup.ts turns them into a test failure */
export const unexpectedRequests: string[] = []

/** A response, a status code with an empty body, a body for 200, or an error to reject with */
export type Reply = Response | Error | number | string | Uint8Array

/**
 * Replaces fetch with a route table. The first route whose key is contained in the URL wins.
 * @param routes URL substring to reply
 * @returns Requested URLs in order
 */
export function stubFetch(routes: Record<string, Reply>): string[] {
  const requests: string[] = []
  vi.stubGlobal('fetch', (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString()
    requests.push(url)
    const key = Object.keys(routes).find((route) => url.includes(route))
    if (key === undefined) {
      unexpectedRequests.push(url)
      return Promise.reject(new Error(`Unexpected request: ${url}`))
    }
    const reply = routes[key]
    if (reply instanceof Error) return Promise.reject(reply)
    if (reply instanceof Response) return Promise.resolve(reply.clone())
    if (typeof reply === 'number') {
      return Promise.resolve(new Response(null, { status: reply }))
    }
    return Promise.resolve(
      new Response(typeof reply === 'string' ? reply : new Uint8Array(reply))
    )
  })
  return requests
}

/** The error fetch rejects with when AbortSignal.timeout() fires */
export const timeoutError = () =>
  new DOMException('The operation was aborted due to timeout', 'TimeoutError')
