import { fileURLToPath } from 'node:url'
import { guardStaleBuild } from 'tsdown-stale-guard'
import { describePackagesApiSnapshots } from 'tsnapi/vitest'
import { beforeAll, describe } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const packages = [
  fileURLToPath(new URL('../packages/core', import.meta.url)),
  fileURLToPath(new URL('../packages/drauu', import.meta.url)),
]

describe('packages api', () => {
  beforeAll(async () => {
    await Promise.all(packages.map(pkg => guardStaleBuild({ root: pkg })))
  })

  describePackagesApiSnapshots({
    cwd: root,
    packages,
  })
})
