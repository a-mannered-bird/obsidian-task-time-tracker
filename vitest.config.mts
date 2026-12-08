import { fileURLToPath } from 'node:url'
import { coverageConfigDefaults, defineConfig } from 'vitest/config'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
	plugins: [tsconfigPaths()],
	resolve: {
		alias: {
			obsidian: fileURLToPath(
				new URL('./src/test/obsidian-mock.ts', import.meta.url)
			),
		},
	},
	test: {
		include: ['src/**/*.test.ts'],
		coverage: {
			// app/ is exercised by the E2E suite, which Vitest cannot measure.
			include: ['src/core/**/*.ts'],
			// Type-only modules compile to nothing and would show as 0%.
			exclude: [...coverageConfigDefaults.exclude, 'src/core/model/types/**'],
			reporter: ['text', 'html'],
			// A floor under the current totals, raised by hand as they
			// grow: autoUpdate would rewrite this file on every better run.
			thresholds: {
				lines: 95,
				statements: 95,
				branches: 94,
				functions: 93,
			},
		},
	},
})
