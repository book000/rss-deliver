import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach } from 'vitest'

const root = process.cwd()

/** Reads a file of test/fixtures/, whatever the working directory is */
export function readFixture(name: string): string {
  return fs.readFileSync(path.join(root, 'test/fixtures', name), 'utf8')
}

/** Runs every test of the current file in an empty working directory */
export function useTemporaryDirectory(): void {
  let directory = ''
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rss-deliver-'))
    process.chdir(directory)
  })
  afterEach(() => {
    process.chdir(root)
    fs.rmSync(directory, { recursive: true, force: true })
  })
}
