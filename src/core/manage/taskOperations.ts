import {
	runBulkEdit,
	type BulkEditReport,
	type BulkEditVault,
} from './bulkEdit'
import {
	consolidateTasks,
	countCombinedGoalLines,
	planTaskGoalMerge,
	unionClocks,
	unionSlots,
	type ConsolidateResult,
} from './consolidate'
import {
	defaultAggregationRuleOf,
	type AggregationRuleOf,
} from 'core/model/goals'
import {
	deleteTaskLines,
	retagTaskLines,
	tagChangeApplies,
	type DeleteResult,
	type RetagResult,
	type TagChange,
} from './taskEdits'
import type {
	VaultTaskIndex,
	VaultTaskOccurrence,
} from 'core/index/vaultTaskIndex'

export type DeletionPreview = {
	notes: number
	taskLines: number
	clockLines: number
	planLines: number
	/** Task lines kept as a plain bullet, over what the user wrote there. */
	keptAsBullets: number
}

/** What deleting the tasks removes, from the index alone. */
export function previewDeletion(
	index: VaultTaskIndex,
	names: string[]
): DeletionPreview {
	const occurrences = names.flatMap((name) => index.occurrences(name))
	return {
		notes: new Set(occurrences.map((occurrence) => occurrence.path)).size,
		taskLines: occurrences.length,
		clockLines: occurrences.reduce(
			(sum, { task }) => sum + task.clocks.length + task.malformedClocks.length,
			0
		),
		planLines: occurrences.reduce(
			(sum, { task }) => sum + task.slots.length + task.malformedPlans.length,
			0
		),
		keptAsBullets: occurrences.filter(({ task }) => task.userLines.length > 0)
			.length,
	}
}

export function deleteInVault(
	vault: BulkEditVault,
	index: VaultTaskIndex,
	names: string[],
	onProgress?: (done: number, total: number) => void
): Promise<BulkEditReport<DeleteResult>> {
	return runBulkEdit(
		vault,
		affectedPaths(index, names),
		(content) => deleteTaskLines(content, names),
		onProgress
	)
}

export type RetagPreview = { notes: number; taskLines: number }

/** Lines the tag change alters, from the index alone. */
export function previewRetag(
	index: VaultTaskIndex,
	names: string[],
	change: TagChange
): RetagPreview {
	const applicable = names
		.flatMap((name) => index.occurrences(name))
		.filter(({ task }) => tagChangeApplies(task.tags, change))
	return {
		notes: new Set(applicable.map((occurrence) => occurrence.path)).size,
		taskLines: applicable.length,
	}
}

export function retagInVault(
	vault: BulkEditVault,
	index: VaultTaskIndex,
	names: string[],
	change: TagChange,
	onProgress?: (done: number, total: number) => void
): Promise<BulkEditReport<RetagResult>> {
	return runBulkEdit(
		vault,
		affectedPaths(index, names),
		(content) => retagTaskLines(content, names, change),
		onProgress
	)
}

/** Blast radius of a rename or merge, computed from the index alone. */
export type ConsolidationPreview = {
	notes: number
	removedTaskLines: number
	removedClockLines: number
	removedPlanLines: number
	/** Goal lines combined with another line's, and the notes holding them. */
	combinedGoalLines: number
	notesCombiningGoals: number
}

/**
 * What consolidating `sourceNames` into `targetName` would do, without
 * reading a file: the index keeps every occurrence with its clocks, so the
 * per-note union is replayed exactly as the engine will run it.
 */
export function previewConsolidation(
	index: VaultTaskIndex,
	sourceNames: string[],
	targetName: string,
	ruleOf: AggregationRuleOf = defaultAggregationRuleOf
): ConsolidationPreview {
	const preview: ConsolidationPreview = {
		notes: 0,
		removedTaskLines: 0,
		removedClockLines: 0,
		removedPlanLines: 0,
		combinedGoalLines: 0,
		notesCombiningGoals: 0,
	}
	for (const occurrences of occurrencesByPath(index, [
		...sourceNames,
		targetName,
	])) {
		const clocks = occurrences.flatMap(({ task }) => task.clocks)
		preview.notes++
		preview.removedTaskLines += occurrences.length - 1
		preview.removedClockLines += clocks.length - unionClocks(clocks).length
		const tasks = occurrences
			.map(({ task }) => task)
			.sort((a, b) => a.lineIndex - b.lineIndex)
		const slots = tasks.flatMap((task) => task.slots)
		preview.removedPlanLines +=
			slots.length - unionSlots(tasks, targetName).length
		const survivor = tasks.find((task) => task.name === targetName) ?? tasks[0]!
		const combined = countCombinedGoalLines(
			planTaskGoalMerge(tasks, survivor, ruleOf)
		)
		preview.combinedGoalLines += combined
		if (combined > 0) preview.notesCombiningGoals++
	}
	return preview
}

/** Rename or merge across every daily note holding one of the names. */
export function consolidateInVault(
	vault: BulkEditVault,
	index: VaultTaskIndex,
	sourceNames: string[],
	targetName: string,
	onProgress?: (done: number, total: number) => void,
	ruleOf: AggregationRuleOf = defaultAggregationRuleOf
): Promise<BulkEditReport<ConsolidateResult>> {
	const days = new Map(
		occurrencesByPath(index, [...sourceNames, targetName]).map(
			([first]) => [first!.path, first!.date] as const
		)
	)
	return runBulkEdit(
		vault,
		[...days.keys()],
		(content, path) =>
			consolidateTasks(
				content,
				days.get(path)!,
				sourceNames,
				targetName,
				ruleOf
			),
		onProgress
	)
}

/** Notes holding any of the names, oldest note first. */
export function affectedPaths(
	index: VaultTaskIndex,
	names: string[]
): string[] {
	return occurrencesByPath(index, names).map(
		(occurrences) => occurrences[0]!.path
	)
}

/** Occurrences of all the names grouped per note, oldest note first. */
function occurrencesByPath(
	index: VaultTaskIndex,
	names: string[]
): VaultTaskOccurrence[][] {
	const byPath = new Map<string, VaultTaskOccurrence[]>()
	for (const name of new Set(names)) {
		for (const occurrence of index.occurrences(name)) {
			const list = byPath.get(occurrence.path) ?? []
			list.push(occurrence)
			byPath.set(occurrence.path, list)
		}
	}
	return [...byPath.values()].sort(
		(a, b) => a[0]!.date.valueOf() - b[0]!.date.valueOf()
	)
}
