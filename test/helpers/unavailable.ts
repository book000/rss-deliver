import { expect } from 'vitest'
import type CollectResult from '@/model/collect-result'

/** main.ts keeps the previous feed when collect() reports failure or throws */
export async function expectUnavailable(
  collect: Promise<CollectResult>
): Promise<void> {
  const result = await collect.catch(() => ({ status: false }))
  expect(result.status).toBe(false)
}
