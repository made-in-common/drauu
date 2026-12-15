import { defineConfig } from 'tsdown'
import { StaleGuardRecorder } from 'tsdown-stale-guard'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  exports: true,
  publint: true,
  deps: {
    onlyBundle: ['nanoevents', 'perfect-freehand'],
  },
  plugins: [
    StaleGuardRecorder(),
  ],
})
