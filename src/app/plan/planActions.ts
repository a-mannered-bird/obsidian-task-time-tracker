import { moment, type TFile } from 'obsidian'
import { formatLocalDate } from 'core/model/time'
import { ownTaskSound } from 'core/goals/goalSounds'
import { rewriteNote } from 'core/notes/noteRewrite'
import { ESTIMATE_ICON } from 'core/model/estimate'
import { TaskNote } from 'core/model/note'
import { weekdayHistory } from 'core/plan/capacity'
import {
	ignoreSuggestion,
	ignoreWarning,
	resetIgnored,
	restoreSuggestion,
	restoreWarning,
	type IgnoredFor,
	type IgnoredSuggestion,
	type IgnoredWarning,
	type WarningKey,
} from 'core/plan/ignored'
import { ownTaskWarnings } from 'core/plan/estimateWarnings'
import {
	describeDayFixed,
	describeNoFix,
	type DayFix,
} from 'core/plan/dayFixes'
import { needsHistory } from 'core/plan/dayShort'
import { offeredEstimate, typedEstimate } from 'core/plan/estimateField'
import {
	moveEstimate,
	writeEstimates,
	type EstimateEntry,
	type EstimateMove,
} from 'core/plan/planEdits'
import {
	describeEstimateMoved,
	describeEstimateSet,
	describeSuggestionsAdded,
	describeUsualSpread,
} from 'core/plan/planText'
import type { DailyLog } from 'core/notes/dailyLogs'
import type { DailyTarget } from 'core/notes/dailyNotes'
import type { Suggestion } from 'core/plan/suggestions'
import {
	describePlannedBound,
	plannedBoundsOf,
	withPlannedBound,
	type BoundMark,
} from 'core/plan/plannedBounds'
import type { Edit } from 'core/history/history'
import { planTasks } from 'core/plan/planTasks'
import { usualTime, type UsualTime } from 'core/plan/usual'
import type { TaskChoice } from 'core/tracking/toggle'
import { chooseOwnWarnings } from 'app/goals/GoalWarningsModal'
import { showNotice } from 'app/kit/notice'
import { promptText } from 'app/kit/TextPromptModal'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { pickNoteTask } from 'app/vault/notePicker'
import { savePlannedBounds } from 'app/vault/plannedBounds'
import {
	currentTarget,
	noteIo,
	readTaskNote,
	targetIo,
	wrote,
} from 'app/vault/target'
import type TaskTimeTracker from 'main'
import { dayRoomOf } from './planData'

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

/** Ask which other task a task's estimate should move to. */
export async function pickEstimateTarget(
	plugin: TaskTimeTracker,
	file: TFile,
	name: string
): Promise<TaskChoice | null> {
	return pickNoteTask(plugin, file.path, await readTaskNote(plugin, file), {
		choices: (version) => version.tasks.filter((task) => task.name !== name),
		placeholder: `Migrate the estimate of ${name} to…`,
		includeVault: true,
	})
}

/** Move a task's estimate to another. False when nothing was written. */
export async function migrateEstimate(
	plugin: TaskTimeTracker,
	file: TFile,
	name: string,
	target: TaskChoice
): Promise<boolean> {
	const edit = plugin.history.begin()
	const moves: EstimateMove[] = []
	const outcome = await rewriteNote(
		noteIo(plugin, file, edit),
		(content, day) => {
			const move = moveEstimate(content, day, name, target)
			if (move) moves.push(move)
			return move?.content ?? null
		}
	)
	// The last one is what was written: a note changed meanwhile is redone.
	const written = moves[moves.length - 1]
	if (!wrote(outcome) || !written) return false
	showUndoNotice(
		plugin,
		edit,
		describeEstimateMoved(name, target.name, written)
	)
	return true
}

/**
 * Set the start or end of the note's day in the tab, or take it back (null). Recorded
 * at once: the caller commits the edit without waiting for the save, so an
 * undo pressed right after finds it.
 */
function writePlannedBound(
	plugin: TaskTimeTracker,
	log: DailyLog,
	mark: BoundMark,
	minutes: number | null,
	edit: Edit
): Promise<void> {
	const before = plugin.settings.plannedDayBounds
	const after = withPlannedBound(before, log, mark, minutes, new Date())
	const { path } = log.file
	edit.recordPlannedBound(path, log.date, mark, before, after)
	return savePlannedBounds(plugin, after, [path])
}

/** The same from the tab's fields, with Undo but no notice (see setEstimate). */
export async function setPlannedBound(
	plugin: TaskTimeTracker,
	log: DailyLog,
	mark: BoundMark,
	minutes: number | null
): Promise<void> {
	// A phone's picker can give a time for every turn of its wheel.
	const key = minutes === null ? null : `planned-${mark} ${log.file.path}`
	const edit = plugin.history.begin(key)
	const saved = writePlannedBound(plugin, log, mark, minutes, edit)
	commitSilently(plugin, edit, describePlannedBound(mark, minutes))
	await saved
}

/** Make a day too short fit its estimates. False when nothing was written. */
export async function fixDay(
	plugin: TaskTimeTracker,
	log: DailyLog,
	fix: DayFix
): Promise<boolean> {
	if (fix.kind === 'end-later') {
		const edit = plugin.history.begin()
		const saved = writePlannedBound(plugin, log, 'end', fix.end, edit)
		showUndoNotice(plugin, edit, describeDayFixed(fix))
		await saved
		return true
	}
	const entries = fix.estimates.map((estimate) => ({
		...estimate,
		tags: [],
		goals: [],
	}))
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(
		noteIo(plugin, log.file, edit),
		(content, day) => writeEstimates(content, day, entries)
	)
	if (!wrote(outcome)) return false
	showUndoNotice(plugin, edit, describeDayFixed(fix))
	return true
}

/**
 * The same from a notice, which can be long there: the fix is worked out
 * from the note and the time as they are when its button is pressed.
 */
export async function fixDayNow(
	plugin: TaskTimeTracker,
	file: TFile,
	kind: DayFix['kind']
): Promise<void> {
	const { dailyLogs, settings, vaultTasks } = plugin
	const log = await dailyLogs.loadFile(file)
	if (!log) return
	const overrides = plannedBoundsOf(settings.plannedDayBounds, log)
	if (needsHistory({ ...log, now: new Date(), ...overrides }))
		await vaultTasks.ensureBuilt()
	const room = dayRoomOf(plugin, log, new Date())
	if (room.ended || room.over <= 0) return
	const fix = room.fixes.find((other) => other.kind === kind)
	if (fix) await fixDay(plugin, log, fix)
	else showNotice(describeNoFix(kind))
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
	choice: TaskChoice,
	known: KnownTimes
): Promise<void> {
	const target = await currentTarget(plugin)
	if (target) await promptEstimate(plugin, target, choice, known)
}

/** What the prompt starts with: see offeredEstimate. */
type KnownTimes = { estimate: number | null; usual: UsualTime | null }

async function promptEstimate(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	{ name, tags, goals }: TaskChoice,
	known: KnownTimes
): Promise<void> {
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

/**
 * Pick a task (of the note, another note's, or a new one) and estimate it,
 * as the Plan tab's search does. The note's ticked tasks are offered too: a
 * past day's estimates can still be corrected.
 */
async function estimateTask(plugin: TaskTimeTracker): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	const readNote = async () =>
		target.file
			? readTaskNote(plugin, target.file)
			: new TaskNote('', target.date)
	const choice = await pickNoteTask(plugin, target.path, await readNote(), {
		choices: (version) => version.tasks,
		placeholder: 'Which task to estimate?',
		includeVault: true,
	})
	if (!choice) return
	const { name } = choice
	await plugin.vaultTasks.ensureBuilt()
	const now = new Date()
	const history = weekdayHistory(plugin.vaultTasks.notes(), target.date, now)
	// Read again: the note can have changed while the picker was open.
	const { tasks } = await readNote()
	const planned = planTasks(tasks, now).find((task) => task.name === name)
	await promptEstimate(plugin, target, choice, {
		estimate: planned?.estimate ?? null,
		usual: usualTime(history, name, now),
	})
}

export function registerEstimateCommand(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'estimate-task',
		name: 'Estimate a task',
		icon: ESTIMATE_ICON,
		callback: () => void estimateTask(plugin),
	})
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

/** Set a suggestion aside for the note's day or always, on every device. */
export function ignoreSuggestionOn(
	plugin: TaskTimeTracker,
	date: Date,
	name: string,
	until: IgnoredFor
): Promise<void> {
	const { ignoredPlanSuggestions } = plugin.settings
	const day = formatLocalDate(date)
	return saveIgnored(
		plugin,
		ignoreSuggestion(ignoredPlanSuggestions, day, name, until, new Date())
	)
}

/** Bring back a suggestion ignored on the note's day or always. */
export function restoreSuggestionOn(
	plugin: TaskTimeTracker,
	date: Date,
	name: string
): Promise<void> {
	const { ignoredPlanSuggestions } = plugin.settings
	return saveIgnored(
		plugin,
		restoreSuggestion(
			ignoredPlanSuggestions,
			formatLocalDate(date),
			name,
			new Date()
		)
	)
}

/** Bring back the suggestions ignored on the note's day only. */
export function resetIgnoredOn(
	plugin: TaskTimeTracker,
	date: Date
): Promise<void> {
	return saveIgnored(
		plugin,
		resetIgnored(
			plugin.settings.ignoredPlanSuggestions,
			formatLocalDate(date),
			new Date()
		)
	)
}

async function saveIgnoredWarnings(
	plugin: TaskTimeTracker,
	ignored: IgnoredWarning[]
): Promise<void> {
	plugin.settings.ignoredPlanWarnings = ignored
	await plugin.saveSettings()
}

/** Set a warning aside for the note's day or always, on every device. */
export function ignoreWarningOn(
	plugin: TaskTimeTracker,
	date: Date,
	key: WarningKey,
	until: IgnoredFor
): Promise<void> {
	const { ignoredPlanWarnings } = plugin.settings
	return saveIgnoredWarnings(
		plugin,
		ignoreWarning(
			ignoredPlanWarnings,
			formatLocalDate(date),
			key,
			until,
			new Date()
		)
	)
}

/** Bring back a warning ignored on the note's day or always. */
export function restoreWarningOn(
	plugin: TaskTimeTracker,
	date: Date,
	key: WarningKey
): Promise<void> {
	const { ignoredPlanWarnings } = plugin.settings
	return saveIgnoredWarnings(
		plugin,
		restoreWarning(ignoredPlanWarnings, formatLocalDate(date), key, new Date())
	)
}

/** Bring back the warnings ignored on the note's day only. */
export function resetIgnoredWarningsOn(
	plugin: TaskTimeTracker,
	date: Date
): Promise<void> {
	return saveIgnoredWarnings(
		plugin,
		resetIgnored(
			plugin.settings.ignoredPlanWarnings,
			formatLocalDate(date),
			new Date()
		)
	)
}
