import { moment, type TFile } from 'obsidian'
import { formatLocalDate } from 'core/model/time'
import { ownTaskSound } from 'core/goals/goalSounds'
import { rewriteNote } from 'core/notes/noteRewrite'
import {
	ignoreSuggestions,
	resetIgnored,
	type IgnoredSuggestion,
} from 'core/plan/ignored'
import { ownTaskWarnings } from 'core/plan/estimateWarnings'
import { offeredEstimate, typedEstimate } from 'core/plan/estimateField'
import { writeEstimates, type EstimateEntry } from 'core/plan/planEdits'
import {
	describeEstimateSet,
	describeSuggestionsAdded,
	describeUsualSpread,
} from 'core/plan/planText'
import type { Suggestion } from 'core/plan/suggestions'
import type { UsualTime } from 'core/plan/usual'
import type { TaskChoice } from 'core/tracking/toggle'
import { chooseOwnWarnings } from 'app/goals/GoalWarningsModal'
import { promptText } from 'app/kit/TextPromptModal'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { currentTarget, noteIo, targetIo, wrote } from 'app/vault/target'
import type TaskTimeTracker from 'main'

/**
 * Set a task's estimate in the note, with Undo but no notice: it follows
 * the user's hand on the hourglass. False when nothing was written.
 */
export async function setEstimate(
	plugin: TaskTimeTracker,
	file: TFile,
	name: string,
	minutes: number | null
): Promise<boolean> {
	const edit = plugin.history.begin()
	const entry: EstimateEntry = { name, minutes, tags: [], goals: [] }
	const outcome = await rewriteNote(
		noteIo(plugin, file, edit),
		(content, day) => writeEstimates(content, day, [entry])
	)
	if (!wrote(outcome)) return false
	commitSilently(plugin, edit, describeEstimateSet(name, minutes))
	return true
}

/** Choose a task's own estimate warnings and their sound. */
export function chooseEstimateWarnings(
	plugin: TaskTimeTracker,
	name: string
): Promise<boolean> {
	const { settings } = plugin
	return chooseOwnWarnings(plugin, {
		title: `Estimate warnings of ${name}`,
		desc: 'While its clock runs, before its estimate is used up. Kept for every day.',
		base: 'estimate',
		general: settings.estimateWarnings,
		thresholds: ownTaskWarnings(settings.taskEstimateWarnings, name),
		soundType: 'estimate-near',
		sound: ownTaskSound(settings.taskEstimateSounds, name),
		save: async (thresholds, sound) => {
			const warnings = settings.taskEstimateWarnings.filter(
				(entry) => entry.name !== name
			)
			settings.taskEstimateWarnings =
				thresholds === null ? warnings : [...warnings, { name, thresholds }]
			const sounds = settings.taskEstimateSounds.filter(
				(entry) => entry.name !== name
			)
			settings.taskEstimateSounds =
				sound === null ? sounds : [...sounds, { name, sound }]
			await plugin.saveSettings()
		},
	})
}

/**
 * Ask how long a task picked in the search should take, then plan it: added
 * to the day's note when it is not there yet (the note created if needed).
 */
export async function planPickedTask(
	plugin: TaskTimeTracker,
	{ name, tags, goals }: TaskChoice,
	known: { estimate: number | null; usual: UsualTime | null }
): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	const read = (text: string) => typedEstimate(text, known.estimate ?? 0)
	const typed = await promptText(plugin.app, {
		title: `Plan ${name}`,
		label: 'Estimate',
		hint: 'The time it should take that day, like 45m or 1h30m',
		initialValue: offeredEstimate(known.estimate, known.usual),
		confirmText: 'Plan',
		validate: (text) => {
			const result = read(text)
			return 'error' in result ? result.error : null
		},
		preview: () =>
			describeUsualSpread(known.usual, moment(target.date).format('dddd')),
	})
	if (typed === null) return
	const result = read(typed)
	if ('error' in result) return
	const { minutes } = result
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(
		targetIo(plugin, target, edit),
		(content, day) =>
			writeEstimates(content, day, [{ name, minutes, tags, goals }])
	)
	if (!wrote(outcome)) return
	showUndoNotice(plugin, edit, describeSuggestionsAdded([{ name, minutes }]))
}

/** Plan suggested tasks as one edit. False when nothing was written. */
export async function addSuggestions(
	plugin: TaskTimeTracker,
	file: TFile,
	suggestions: readonly Suggestion[],
	minutesOf: (suggestion: Suggestion) => number
): Promise<boolean> {
	if (suggestions.length === 0) return false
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
	if (!wrote(outcome)) return false
	showUndoNotice(
		plugin,
		edit,
		describeSuggestionsAdded(
			entries.map(({ name, minutes }) => ({ name, minutes }))
		)
	)
	return true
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
