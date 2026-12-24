import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.js'

export default mergeConfig(viteConfig, defineConfig({
  test: {
    include: ['tests/{unit,db,app}/**/*.test.js'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Chile: los errores de fechas "un día antes" solo aparecen con una zona al oeste de UTC.
    env: { TZ: 'America/Santiago' }
  }
}))
