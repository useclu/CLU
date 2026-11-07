import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['utils/**/*.test.ts', 'game/**/*.test.ts'], environment: 'node' } })
