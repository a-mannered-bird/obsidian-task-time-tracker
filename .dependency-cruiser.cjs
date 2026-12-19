/**
 * Import rules for src/ (ARCHITECTURE.md; decisions in PLAN.md, "Decisions
 * (2026-12-01): source layout"). Both stacks list their folders bottom up: a
 * folder imports only the ones before it. When a rule refuses an import, move
 * the module down rather than adding an exception.
 */
const CORE_STACK = [
	'model',
	'notes',
	'goals',
	'stats',
	'index',
	'plan',
	'manage',
	'tracking',
	'history',
]
const FEATURES = [
	'tracking',
	'timeline',
	'goals',
	'stats',
	'manage',
	'notes',
	'history',
	'plan',
]
const SHELL = ['daily-view', 'settings']
const APP_FOLDERS = ['kit', 'vault', ...FEATURES, ...SHELL]

const either = (names) => `(${names.join('|')})`
const RUNTIME = { dependencyTypesNot: ['type-only'] }

/** core/<folder> never imports a core folder above it. */
const coreOrder = CORE_STACK.slice(0, -1).map((folder, index) => ({
	name: `core-order-${folder}`,
	comment: `core/${folder} may import: ${CORE_STACK.slice(0, index).join(', ') || 'no other core folder'}.`,
	severity: 'error',
	from: { path: `^src/core/${folder}/` },
	to: { path: `^src/core/${either(CORE_STACK.slice(index + 1))}/` },
}))

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: 'core-no-svelte',
			comment:
				'core is pure TypeScript, unit-tested without a UI. Which obsidian imports core may use is checked by ESLint, which sees import names.',
			severity: 'error',
			from: { path: '^src/core/' },
			to: { path: '^svelte($|/)|node_modules/svelte/' },
		},
		{
			name: 'core-no-app',
			comment:
				'core sits below everything else and never imports the app layer.',
			severity: 'error',
			from: { path: '^src/core/' },
			to: { path: '^src/(app/|main\\.ts$)' },
		},
		...coreOrder,
		{
			name: 'kit-imports-core-only',
			comment:
				'app/kit holds generic widgets: they import core and each other, nothing of the app.',
			severity: 'error',
			from: { path: '^src/app/kit/' },
			to: { path: '^src/(app/(?!kit/)|main\\.ts$)', ...RUNTIME },
		},
		{
			name: 'vault-below-features',
			comment:
				'app/vault is how commands reach notes; it never imports a feature or the shell.',
			severity: 'error',
			from: { path: '^src/app/vault/' },
			to: {
				path: `^src/(app/${either([...FEATURES, ...SHELL])}/|main\\.ts$)`,
				...RUNTIME,
			},
		},
		{
			name: 'features-below-shell',
			comment:
				'Features import core, kit, vault and each other (without cycles), never the shell that assembles them.',
			severity: 'error',
			from: { path: `^src/app/${either(FEATURES)}/` },
			to: { path: `^src/(app/${either(SHELL)}/|main\\.ts$)`, ...RUNTIME },
		},
		{
			name: 'known-folders-only',
			comment:
				'Every file of core and app sits in a folder of its stack, so the order rules see it. A new folder gets its place in this file first.',
			severity: 'error',
			from: {
				path: '^src/(core|app)/',
				pathNot: `^src/(core/${either(CORE_STACK)}|app/${either(APP_FOLDERS)})/`,
			},
			to: {},
		},
		{
			name: 'no-circular',
			comment:
				'Two modules in a cycle cannot be read, moved or tested apart. Type-only imports (import type TaskTimeTracker from main) are erased at build time and do not count.',
			severity: 'error',
			from: { path: '^src/' },
			to: {
				circular: true,
				viaOnly: RUNTIME,
			},
		},
		{
			name: 'not-to-unresolvable',
			comment: 'An import that resolves to nothing.',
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
			conditionNames: [
				'import',
				'require',
				'node',
				'default',
				'types',
				'svelte',
			],
			mainFields: ['module', 'main', 'types', 'typings'],
			extensions: ['.ts', '.svelte', '.js', '.mjs', '.cjs', '.json', '.d.ts'],
		},
		reporterOptions: {
			mermaid: { minify: false },
		},
	},
}
