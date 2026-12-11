export default {
  base: './',
  build: { outDir: 'dist', assetsDir: 'assets', chunkSizeWarningLimit: 8000, target: 'es2022' },
  worker: { format: 'es' }
}
