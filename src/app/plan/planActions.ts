import type { TFile } from 'obsidian'
import { formatLocalDate } from 'core/model/time'
import { rewriteNote } from 'core/notes/noteRewrite'
import {
	ignoreSuggestions,
	resetIgnored,
	type IgnoredSuggestion,
} from 'core/plan/ignored'
import { writeEstimates, type EstimateEntry } from 'core/plan/planEdits'
import {
	describeEstimateSet,
	describeSuggestionsAdded,
} from 'core/plan/planText'
import type { Suggestion } from 'core/plan/suggestions'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { noteIo, wrote } from 'app/vault/target'
import type TaskTimeTracker from 'main'

/**
 * Set a task's estimate in the note, with Undo but no notice: it follows
 * the user's hand on the hourglass.
 */
export async function setEstimate(
	plugin: TaskTimeTracker,
	file: TFile,
	name: string,
	minutes: number | null
): Promise<void> {
	const edit = plugin.history.begin()
	const entry: EstimateEntry = { name, minutes, tags: [], goals: [] }
	const outcome = await rewriteNote(
		noteIo(plugin, file, edit),
		(content, day) => writeEstimates(content, day, [entry])
	)
	if (wrote(outcome)) {
		commitSilently(plugin, edit, describeEstimateSet(name, minutes))
	}
}

/** Plan suggested tasks with their suggested estimates, as one edit. */
export async function addSuggestions(
	plugin: TaskTimeTracker,
	file: TFile,
	suggestions: readonly Suggestion[],
	minutesOf: (suggestion: Suggestion) => number = (s) => s.estimate.minutes
): Promise<void> {
	if (suggestions.length === 0) return
	const entries = suggestions.map((suggestion) => ({
		name: suggestion.name,
		minutes: minutesOf(suggestion),
		tags: suggestion.tags,
		goals: suggestion.goals,
	}))
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(
		noteIo(plugin, file, edit),
		(content, day) => writeEstimates(content, day, entries)
	)
	if (!wrote(outcome)) return
	showUndoNotice(
		plugin,
		edit,
		describeSuggestionsAdded(
			entries.map(({ name, minutes }) => ({ name, minutes: minutes ?? 0 }))
		)
	)
}

async function saveIgnored(
	plugin: TaskTimeTracker,
	ignored: IgnoredSuggestion[]
): Promise<void> {
	plugin.settings.ignoredPlanSuggestions = ignored
	await plugin.saveSettings()
}

/** Set suggestions aside for the note's day, on every device. */
export function ignoreSuggestionsOn(
	plugin: TaskTimeTracker,
	date: Date,
	names: readonly string[]
): Promise<void> {
	return saveIgnored(
		plugin,
		ignoreSuggestions(
			plugin.settings.ignoredPlanSuggestions,
			formatLocalDate(date),
			names
		)
	)
}

/** Bring back the suggestions ignored on the note's day. */
export function resetIgnoredOn(
	plugin: TaskTimeTracker,
	date: Date
): Promise<void> {
	return saveIgnored(
		plugin,
		resetIgnored(plugin.settings.ignoredPlanSuggestions, formatLocalDate(date))
	)
}
