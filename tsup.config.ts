import { defineConfig } from 'tsup'

export default defineConfig({
  entry: { server: 'src/server.ts', cli: 'src/cli.ts' },
  format: ['esm'],
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // sharp 是原生模块，不能打进 bundle
  external: ['sharp'],
})
