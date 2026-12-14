import tseslint from 'typescript-eslint'
import obsidianmd from 'eslint-plugin-obsidianmd'
import globals from 'globals'
import { globalIgnores } from 'eslint/config'

export default tseslint.config(
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.js', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		// Test stand-in for the `obsidian` package: it must import moment directly.
		files: ['src/test/obsidian-mock.ts'],
		rules: {
			'no-restricted-imports': 'off',
			'import/no-extraneous-dependencies': 'off',
		},
	},
	{
		// Core purity (AGENTS.md, Layout). Lives here rather than in
		// .dependency-cruiser.cjs because only ESLint sees import names. The
		// typescript-eslint rule keeps obsidianmd's own no-restricted-imports.
		files: ['src/core/**/*.ts'],
		ignores: ['src/core/**/*.test.ts'],
		rules: {
			'@typescript-eslint/no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: 'obsidian',
							allowTypeImports: true,
							allowImportNames: ['moment', 'normalizePath'],
							message:
								'core runs without Obsidian: import types only, or the pure helpers moment and normalizePath (mocked in src/test/obsidian-mock.ts).',
						},
					],
				},
			],
		},
	},
	{
		// Test stubs build fake Obsidian objects; casting is the point there.
		files: ['src/**/*.test.ts', 'src/test/**/*.ts'],
		rules: {
			'obsidianmd/no-tfile-tfolder-cast': 'off',
		},
	},
	{
		// Svelte modules: the runes are compiler globals.
		files: ['src/**/*.svelte.ts'],
		languageOptions: {
			globals: {
				$state: 'readonly',
				$derived: 'readonly',
				$effect: 'readonly',
			},
		},
	},
	{
		// E2E specs and the documentation screenshots: mocha globals via
		// @wdio/mocha-framework, dev-only deps.
		files: ['test/specs/**/*.ts', 'test/screenshots/**/*.ts'],
		languageOptions: {
			globals: {
				...globals.mocha,
			},
		},
		rules: {
			'import/no-extraneous-dependencies': 'off',
			// Specs run in Node; the rule guards the plugin bundle (mobile).
			'import/no-nodejs-modules': 'off',
		},
	},
	{
		// Writes a new vault from Node, whose config folder is `.obsidian`.
		files: ['test/screenshots/demoVault.ts'],
		rules: {
			'obsidianmd/hardcoded-config-path': 'off',
		},
	},
	globalIgnores([
		// Claude Code worktrees: full copies of the repository.
		'.claude',
		'node_modules',
		'dist',
		// The HTML report of npm run test:coverage.
		'coverage',
		// npm run test:mutation: its report, and its sandbox, a copy of the repository.
		'reports',
		'.stryker-tmp',
		// The E2E downloads: Obsidian, and Templater's built main.js.
		'.obsidian-cache',
		'esbuild.config.mjs',
		'eslint.config.js',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'vitest.config.mts',
	])
)
