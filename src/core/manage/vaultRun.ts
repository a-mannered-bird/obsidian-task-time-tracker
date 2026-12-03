import type { NoteFailure } from './bulkEdit'
import { plural } from './confirmations'

/*
 * What the screen of a vault-wide run says and when it shows
 * (app/kit/VaultRunModal.ts).
 */

/** A run over before this never shows the screen. */
export const SHOW_AFTER_MS = 300
/** Once shown, the screen stays at least this long: no flash. */
const MIN_SHOWN_MS = 1500
/** And this long after the last note, for the last facets to land. */
const LANDING_MS = 600

/**
 * How long the screen still stays once the run is over, given how long ago
 * it showed; null when it never did.
 */
export function remainingDisplay(shownFor: number | null): number {
	return shownFor === null ? 0 : Math.max(MIN_SHOWN_MS - shownFor, LANDING_MS)
}

/** What the manager's tabs list, as their texts call it. */
export type ManagedKind = 'task' | 'tag' | 'goal'

/** Tags stand out by their `#`; tasks and goals are quoted. */
function named(kind: ManagedKind, name: string): string {
	return kind === 'tag' ? name : `"${name}"`
}

/** The name when there is one, the count otherwise. */
function namedOrCounted(kind: ManagedKind, names: readonly string[]): string {
	const [first] = names
	return first !== undefined && names.length === 1
		? named(kind, first)
		: plural(names.length, kind)
}

/** A rename (one source) or a merge (several). */
export function consolidationTitle(
	kind: ManagedKind,
	sources: readonly string[],
	target: string
): string {
	const verb = sources.length === 1 ? 'Renaming' : 'Merging'
	const link = sources.length === 1 ? 'to' : 'into'
	return `${verb} ${namedOrCounted(kind, sources)} ${link} ${named(kind, target)}`
}

export function deletionTitle(
	kind: ManagedKind,
	names: readonly string[]
): string {
	return `Deleting ${namedOrCounted(kind, names)}`
}

export function retagTitle(names: readonly string[]): string {
	return `Changing the tags of ${namedOrCounted('task', names)}`
}

export function unitChangeTitle(metric: string): string {
	return `Changing the unit of ${named('goal', metric)}`
}

export const KEEP_OPEN = 'Keep Obsidian open until this finishes.'

export function progressText(done: number, total: number): string {
	return total === 0 ? 'Starting…' : `${done} of ${plural(total, 'note')}`
}

/** How the screen ends when it has something to say. */
export type RunProblem = { message: string; failures: NoteFailure[] }

/** Null when every note went through: the screen then closes by itself. */
export function describeFailures(
	failures: NoteFailure[],
	done: 'updated' | 'moved'
): RunProblem | null {
	if (failures.length === 0) return null
	return {
		message: `${plural(failures.length, 'note')} could not be ${done}. Run the operation again to finish it.`,
		failures,
	}
}

export function describeCrash(error: unknown): RunProblem {
	const reason = error instanceof Error ? error.message : String(error)
	return {
		message: `The operation stopped before the end: ${reason}`,
		failures: [],
	}
}
