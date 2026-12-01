/**
 * Import rules for src/ (PLAN.md, "Decisions (2026-12-01): source layout").
 * Baseline for the current layout: core purity is enforced, cycles are only
 * reported until the prep step fixes them; the folder stacks land with the
 * move to src/core/<domain>/ and src/app/<feature>/.
 */
const CORE = '^src/core/'
const APP = '^src/(commands|ui|components|views|main\\.ts|settings\\.ts)'

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: 'core-no-svelte',
			comment:
				'core is pure TypeScript, unit-tested without a UI (AGENTS.md, Layout). Which obsidian imports core may use is checked by ESLint, which sees import names.',
			severity: 'error',
			from: { path: CORE },
			to: { path: '^svelte($|/)|node_modules/svelte/' },
		},
		{
			name: 'core-no-app',
			comment: 'core sits below everything else and never imports the app layer.',
			severity: 'error',
			from: { path: CORE },
			to: { path: APP },
		},
		{
			name: 'no-circular',
			comment:
				'Two modules in a cycle cannot be read, moved or tested apart. Type-only imports (import type TaskTimeTracker from main) are erased at build time and do not count.',
			severity: 'warn',
			from: { path: '^src/' },
			to: {
				circular: true,
				viaOnly: { dependencyTypesNot: ['type-only'] },
			},
		},
		{
			name: 'not-to-unresolvable',
			comment: 'An import that resolves to nothing: a path that a move left behind.',
			severity: 'error',
			from: {},
			to: { couldNotResolve: true, pathNot: '^obsidian$' },
		},
	],
	options: {
		doNotFollow: { path: 'node_modules' },
		tsPreCompilationDeps: true,
		tsConfig: { fileName: 'tsconfig.json' },
		enhancedResolveOptions: {
			exportsFields: ['exports'],
			conditionNames: ['import', 'require', 'node', 'default', 'types', 'svelte'],
			mainFields: ['module', 'main', 'types', 'typings'],
			extensions: ['.ts', '.svelte', '.js', '.mjs', '.cjs', '.json', '.d.ts'],
		},
		reporterOptions: {
			mermaid: { minify: false },
		},
	},
}
