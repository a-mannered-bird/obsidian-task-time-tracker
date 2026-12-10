import type { App, TFile } from 'obsidian'
import type {
	CheckGoal,
	GoalPeriod,
	Goal,
	MetricGoal,
	TagGoal,
} from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import {
	describeGoalDeleted,
	describeTargetRemoved,
	describeGoalRecorded,
	describeGoalSet,
	describeGoalsAdded,
	describeSuggestionsRejected,
	describeSuggestionsReset,
	daySuggestions,
	answerFor,
	answerLabels,
	goalLabel,
	unmetMetricGoals,
	NO_SUGGESTION_TO_ACCEPT,
	NO_SUGGESTION_TO_REJECT,
	NO_SUGGESTION_TO_RESET,
	pruneDismissals,
	restoreDismissals,
	type DaySuggestions,
	TIME_GOAL_LABEL,
	type GoalCard,
	periodPhrase,
	type GoalSuggestion,
} from 'core/goals/goalCards'
import {
	achievedField,
	findGoal,
	goalKeyId,
	formatTargetField,
	hasGoalKey,
	metricNameProblem,
	applyChange,
	parseTypedAnswer,
	parseTypedCount,
	parseTypedChange,
	parseTypedTarget,
	parseTypedTargetEdit,
	parseTypedTargetUnit,
	metricTargetAfter,
	parseTypedTimeTarget,
	parseTypedTimeTargetEdit,
	removeGoal,
	setGoals,
	stepAchieved,
	stepTypedTarget,
	stepTypedValue,
	timeTargetAfter,
	toggleGoalKey,
	updateGoal,
	goalKey,
	type GoalKey,
} from 'core/goals/goalEdits'
import { startOfDay } from 'core/notes/dailyNotes'
import {
	DONE_BADGE_CHOICE_NAMES,
	DONE_BADGE_CHOICES,
	metricColor,
	metricIcon,
	ownGoalBadge,
	lastPeriod,
	type DoneBadgeChoice,
} from 'core/goals/goalStyle'
import { CREATE_ICON } from 'core/model/icons'
import { iconAvailable } from 'app/kit/icon'
import { TaskNote } from 'core/model/note'
import { noteGoalCards } from 'core/goals/goalCrossings'
import { formatCardValue } from 'core/goals/periodCards'
import { metricTarget } from 'core/model/goals'
import { recordWrites, rewriteNote } from 'core/notes/noteRewrite'
import { NOTICE_ICON } from 'core/model/noticeText'
import { noteTagGoals, setTagGoals } from 'core/model/tagGoals'
import { formatLocalDate } from 'core/model/time'
import type { SoundChoice } from 'core/goals/goalSounds'
import type { WarningThreshold } from 'core/goals/goalWarnings'
import type { TaskChoice } from 'core/tracking/toggle'
import { pickOption, type PickerOption } from 'app/kit/OptionSuggestModal'
import { promptChoice } from 'app/kit/ChoiceModal'
import { promptPerPeriod } from 'app/kit/periodPrompt'
import { periodNotes } from 'app/kit/periodNotes'
import {
	promptFields,
	promptText,
	type PromptCheckbox,
} from 'app/kit/TextPromptModal'
import { showNotice } from 'app/kit/notice'
import type TaskTimeTracker from 'main'
import { chooseMetricIcon } from 'app/manage/metricActions'
import {
	currentTarget,
	noteIo,
	readTaskNote,
	targetIo,
	wrote,
} from 'app/vault/target'
import { chooseTagIcon } from 'app/manage/tagActions'
import { pickNoteTask } from 'app/vault/notePicker'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { pickGoalSound } from './SoundPickerModal'

/** Record the achieved value of a metric goal typed in a card; null clears it. */
export async function setGoalAchieved(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey,
	typed: string
): Promise<void> {
	const change = parseTypedChange(typed)
	if ('error' in change) {
		showNotice(`${NOTICE_ICON.warning} ${change.error}.`)
		return
	}
	await editGoal(
		plugin,
		file,
		key,
		(goal) =>
			goal.kind === 'metric'
				? { ...goal, achieved: applyChange(goal.achieved, change) }
				: goal,
		describeGoalRecorded
	)
}

/**
 * Answer a yes/no goal from its card: `met` for the outcome it wants (Done,
 * Kept), else the other one; clicking the answer already there clears it.
 */
export async function answerCheckGoal(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey,
	met: boolean
): Promise<void> {
	await editGoal(
		plugin,
		file,
		key,
		(goal) =>
			goal.kind === 'check'
				? { ...goal, achieved: answerFor(goal, met) }
				: goal,
		describeGoalRecorded
	)
}

/**
 * Turn a yes/no goal into its opposite: a goal to do into one to avoid, and
 * back. Its answer is dropped, meaning the opposite now.
 */
export async function flipCheckGoal(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey
): Promise<void> {
	await editGoal(
		plugin,
		file,
		key,
		(goal) =>
			goal.kind === 'check'
				? { ...goal, achieved: null, target: goal.target === false }
				: goal,
		describeGoalSet
	)
}

/** Set a goal's target typed in a card: `<` in front for at most. */
export async function setGoalTarget(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey,
	typed: string
): Promise<void> {
	if (key.metric === null) {
		const time = parseTypedTimeTargetEdit(typed)
		if ('error' in time) {
			showNotice(`${NOTICE_ICON.warning} ${time.error}.`)
			return
		}
		await editGoal(
			plugin,
			file,
			key,
			(goal) =>
				goal.kind === 'time'
					? { ...goal, ...timeTargetAfter(goal, time) }
					: goal,
			describeGoalSet
		)
		return
	}
	const target = parseTypedTargetEdit(typed)
	if ('error' in target) {
		showNotice(`${NOTICE_ICON.warning} ${target.error}.`)
		return
	}
	await editGoal(
		plugin,
		file,
		key,
		(goal) =>
			goal.kind === 'metric'
				? { ...goal, ...metricTargetAfter(goal, target) }
				: goal,
		describeGoalSet
	)
}

/** One step up or down on a metric goal's achieved value. */
export async function stepGoal(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey,
	direction: 1 | -1
): Promise<void> {
	await editGoal(
		plugin,
		file,
		key,
		(goal) =>
			goal.kind === 'metric'
				? { ...goal, achieved: stepAchieved(goal, direction) }
				: goal,
		describeGoalRecorded,
		`goal-step\n${file.path}\n${key.taskName}\n${key.metric ?? ''}`
	)
}

/** Remove the goal line from this note, with Undo. */
export async function deleteGoal(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey
): Promise<void> {
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	let deleted: Goal | null = null
	const outcome = await rewriteNote(recorder.io, (content) => {
		const task = new TaskNote(content).findTask(key.taskName)
		deleted = (task && findGoal(task, key)) ?? null
		return removeGoal(content, key)
	})
	const write = recorder.written()
	if (!wrote(outcome) || !write || !deleted) return
	showUndoNotice(plugin, edit, describeGoalDeleted(key.taskName, deleted))
}

/** Remove a metric goal's target, keeping its result: undone from its notice. */
export async function removeGoalTarget(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey
): Promise<void> {
	const edit = plugin.history.begin()
	let written: Goal | null = null
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) =>
		updateGoal(content, key, (goal) => {
			written =
				goal.kind === 'metric'
					? { ...goal, ...metricTarget(null, false) }
					: goal
			return written
		})
	)
	if (!wrote(outcome) || !written) return
	showUndoNotice(plugin, edit, describeTargetRemoved(key.taskName, written))
}

/** Write suggested goals as if typed, targets only. */
export async function addSuggestedGoals(
	plugin: TaskTimeTracker,
	file: TFile,
	suggestions: GoalSuggestion[]
): Promise<void> {
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	const forTasks = suggestions.filter((s) => s.tag === null)
	const tagGoals = suggestions.flatMap((s) =>
		s.tag !== null && s.goal.kind === 'time'
			? [
					{
						tag: s.tag,
						minutes: s.goal.minutes,
						atMost: s.goal.atMost,
						period: s.goal.period,
					},
				]
			: []
	)
	const outcome = await rewriteNote(recorder.io, (content) => {
		let next = tagGoals.length ? setTagGoals(content, tagGoals) : content
		for (const taskName of new Set(forTasks.map((s) => s.key.taskName))) {
			const goals = forTasks
				.filter((s) => s.key.taskName === taskName)
				.map((s) => s.goal)
			next = setGoals(next, { name: taskName, tags: [], goals: [] }, goals)
		}
		return next
	})
	const write = recorder.written()
	if (!wrote(outcome) || !write) return
	showUndoNotice(plugin, edit, describeGoalsAdded(suggestions.length))
}

/** Hide suggestions for the note's day; kept a week in the plugin data. */
export async function dismissGoalSuggestions(
	plugin: TaskTimeTracker,
	date: Date,
	keys: GoalKey[]
): Promise<void> {
	const { settings } = plugin
	const day = formatLocalDate(date)
	settings.dismissedGoalSuggestions = pruneDismissals(
		[
			...settings.dismissedGoalSuggestions,
			...keys.map((key) => ({ ...key, day })),
		],
		formatLocalDate(new Date())
	)
	await plugin.saveSettings()
	plugin.notifyGoalDismissals()
}

export async function rejectGoalSuggestions(
	plugin: TaskTimeTracker,
	date: Date,
	suggestions: GoalSuggestion[]
): Promise<void> {
	await dismissGoalSuggestions(
		plugin,
		date,
		suggestions.map((suggestion) => suggestion.key)
	)
	showNotice(describeSuggestionsRejected(suggestions.length))
}

/** Bring back every suggestion rejected for the note's day. */
export async function resetGoalSuggestions(
	plugin: TaskTimeTracker,
	date: Date,
	count: number
): Promise<void> {
	const { settings } = plugin
	settings.dismissedGoalSuggestions = restoreDismissals(
		settings.dismissedGoalSuggestions,
		formatLocalDate(date)
	)
	await plugin.saveSettings()
	plugin.notifyGoalDismissals()
	showNotice(describeSuggestionsReset(count))
}

/**
 * The suggestions of a note's day, from its tasks and tag goals; none until
 * the vault index is built.
 */
export function suggestionsOf(
	plugin: TaskTimeTracker,
	tasks: Task[],
	tagGoals: TagGoal[],
	date: Date
): DaySuggestions {
	const day = startOfDay(date)
	return daySuggestions(
		tasks,
		(name) => plugin.vaultTasks.recentGoals(name, day),
		plugin.settings.dismissedGoalSuggestions,
		formatLocalDate(date),
		{
			note: tagGoals,
			recent: plugin.vaultTasks.recentTagGoals(day)?.goals ?? [],
		}
	)
}

/** The command target's note and its suggestions; null without notes. */
async function targetSuggestions(plugin: TaskTimeTracker) {
	const target = await currentTarget(plugin)
	if (!target) return null
	const { file, date } = target
	const note = file ? await readTaskNote(plugin, file) : null
	await plugin.vaultTasks.ensureBuilt()
	return {
		file,
		date,
		suggestions: suggestionsOf(
			plugin,
			note?.tasks ?? [],
			note ? noteTagGoals(note.toString()) : [],
			date
		),
	}
}

async function acceptSuggestionsCommand(plugin: TaskTimeTracker) {
	const target = await targetSuggestions(plugin)
	if (!target) return
	const { file, suggestions } = target
	if (!file || suggestions.offered.length === 0) {
		showNotice(NO_SUGGESTION_TO_ACCEPT)
		return
	}
	await addSuggestedGoals(plugin, file, suggestions.offered)
}

async function rejectSuggestionsCommand(plugin: TaskTimeTracker) {
	const target = await targetSuggestions(plugin)
	if (!target) return
	const { date, suggestions } = target
	if (suggestions.offered.length === 0) {
		showNotice(NO_SUGGESTION_TO_REJECT)
		return
	}
	await rejectGoalSuggestions(plugin, date, suggestions.offered)
}

async function resetSuggestionsCommand(plugin: TaskTimeTracker) {
	const target = await targetSuggestions(plugin)
	if (!target) return
	const { date, suggestions } = target
	if (suggestions.rejected.length === 0) {
		showNotice(NO_SUGGESTION_TO_RESET)
		return
	}
	await resetGoalSuggestions(plugin, date, suggestions.rejected.length)
}

/**
 * Change one goal of the note, told by the goal's card only: the history
 * names it by `describe` of the goal written. Edits sharing `coalesce`
 * close together undo as one.
 */
async function editGoal(
	plugin: TaskTimeTracker,
	file: TFile,
	key: GoalKey,
	update: (goal: Goal) => Goal,
	describe: (taskName: string, goal: Goal) => string,
	coalesce: string | null = null
): Promise<void> {
	const edit = plugin.history.begin(coalesce)
	let written: Goal | null = null
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) =>
		updateGoal(content, key, (goal) => {
			written = update(goal)
			if (written.kind === 'time')
				plugin.goalWatch.expectCardTarget(file.path, goalKeyId(key), written)
			return written
		})
	)
	if (wrote(outcome) && written)
		commitSilently(plugin, edit, describe(key.taskName, written))
	else plugin.goalWatch.dropCardTarget(file.path, goalKeyId(key))
}

/** Switch whether the goal's streak skips the days without it. */
export async function toggleStreakSkip(
	plugin: TaskTimeTracker,
	key: GoalKey
): Promise<void> {
	const { settings } = plugin
	settings.streakSkipsMissingDays = toggleGoalKey(
		settings.streakSkipsMissingDays,
		key
	)
	await plugin.saveSettings()
}

/** Switch whether the goal takes part in "All goals reached". */
export async function toggleAllGoalsLeftOut(
	plugin: TaskTimeTracker,
	key: GoalKey
): Promise<void> {
	const { settings } = plugin
	settings.allGoalsLeftOut = toggleGoalKey(settings.allGoalsLeftOut, key)
	await plugin.saveSettings()
}

/** Whether the goal's bar is hidden under its tracker row. */
export function goalBarHidden(plugin: TaskTimeTracker, key: GoalKey): boolean {
	return hasGoalKey(plugin.settings.hiddenGoalBars, key)
}

/** Switch whether the goal's bar shows under its tracker row. */
export async function toggleGoalBar(
	plugin: TaskTimeTracker,
	key: GoalKey
): Promise<void> {
	const { settings } = plugin
	settings.hiddenGoalBars = toggleGoalKey(settings.hiddenGoalBars, key)
	await plugin.saveSettings()
}

/**
 * Ask for the icon a goal card shows, kept where it comes from: the tag
 * mapping for a tag goal, the metric's settings otherwise (`time` for time
 * goals). None goes back to the default.
 */
export async function chooseGoalIcon(
	plugin: TaskTimeTracker,
	card: Pick<GoalCard, 'goal' | 'tag'>
): Promise<boolean> {
	const { goal, tag } = card
	if (tag !== null) return chooseTagIcon(plugin, tag)
	return chooseMetricIcon(plugin, goalLabel(goal))
}

/** Set the goal's own done badge; null goes back to the "Done badge" setting. */
export async function setGoalBadge(
	plugin: TaskTimeTracker,
	key: GoalKey,
	badge: DoneBadgeChoice | null
): Promise<void> {
	const { settings } = plugin
	const others = settings.goalBadges.filter(
		(entry) => goalKeyId(entry.key) !== goalKeyId(key)
	)
	settings.goalBadges = badge === null ? others : [...others, { key, badge }]
	await plugin.saveSettings()
}

/** Pick the goal's own done badge, or the default one. */
export async function chooseGoalBadge(
	plugin: TaskTimeTracker,
	key: GoalKey
): Promise<boolean> {
	const { settings } = plugin
	const own = ownGoalBadge(settings.goalBadges, key)
	const choice = await pickOption<{ badge: DoneBadgeChoice | null }>(
		plugin.app,
		{
			placeholder: 'Which badge once done?',
			options: [
				{
					label: `Default (${DONE_BADGE_CHOICE_NAMES[settings.doneBadge]})`,
					note: own === null ? 'Current' : undefined,
					value: { badge: null },
				},
				...DONE_BADGE_CHOICES.map((badge) => ({
					label: DONE_BADGE_CHOICE_NAMES[badge],
					note: own === badge ? 'Current' : undefined,
					value: { badge },
				})),
			],
		}
	)
	if (!choice) return false
	await setGoalBadge(plugin, key, choice.badge)
	return true
}

/** Set the goal's own sound; null goes back to its type's. */
export async function setGoalSound(
	plugin: TaskTimeTracker,
	key: GoalKey,
	sound: SoundChoice | null
): Promise<void> {
	const { settings } = plugin
	const others = settings.goalSounds.filter(
		(entry) => goalKeyId(entry.key) !== goalKeyId(key)
	)
	settings.goalSounds = sound === null ? others : [...others, { key, sound }]
	await plugin.saveSettings()
}

/**
 * Set the goal's own warnings (null: its kind's, empty: none) and warning
 * sound (null: its type's).
 */
export async function setGoalWarnings(
	plugin: TaskTimeTracker,
	key: GoalKey,
	thresholds: WarningThreshold[] | null,
	sound: SoundChoice | null
): Promise<void> {
	const { settings } = plugin
	const id = goalKeyId(key)
	const warnings = settings.goalWarnings.filter(
		(entry) => goalKeyId(entry.key) !== id
	)
	settings.goalWarnings =
		thresholds === null ? warnings : [...warnings, { key, thresholds }]
	const sounds = settings.goalWarningSounds.filter(
		(entry) => goalKeyId(entry.key) !== id
	)
	settings.goalWarningSounds =
		sound === null ? sounds : [...sounds, { key, sound }]
	await plugin.saveSettings()
}

/** Pick the goal's own sound, or its type's. */
export async function chooseGoalSound(
	plugin: TaskTimeTracker,
	card: Pick<GoalCard, 'key' | 'goal'>
): Promise<boolean> {
	const picked = await pickGoalSound(plugin, card)
	if (!picked) return false
	await setGoalSound(plugin, card.key, picked.sound)
	return true
}

/**
 * What the metric picker returns: the time goal, a known metric or a new
 * one, a yes/no goal with the target of its latest line (null: new).
 */
type MetricChoice =
	| { kind: 'time' }
	| { kind: 'metric'; metric: string; unit: string | null }
	| { kind: 'check'; metric: string; target: boolean | null }

/**
 * Set goal…: pick a task (of the note, another note's, or a new one), a
 * metric (time, a known one, or a new one), then its target, and its unit
 * when the metric is new. A goal of that metric already there gets the new
 * target; a task not in the note yet is added. `choice` skips the task
 * picker (the Goals tab's Add goal card passes none).
 */
export async function setGoalFlow(
	plugin: TaskTimeTracker,
	choice?: TaskChoice
): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	const note = target.file
		? await readTaskNote(plugin, target.file)
		: new TaskNote('')
	const task =
		choice ??
		(await pickNoteTask(plugin, target.path, note, {
			choices: (version) => version.tasks,
			placeholder: 'Set a goal for which task?',
			includeVault: true,
		}))
	if (!task) return
	const metric = await pickMetric(plugin, task.name)
	if (!metric) return
	const goal = await promptGoal(
		plugin,
		task.name,
		metric,
		lastPeriod(
			plugin.vaultTasks.occurrences(task.name),
			metric.kind === 'time' ? null : metric.metric
		)
	)
	if (!goal) return

	const edit = plugin.history.begin()
	const outcome = await rewriteNote(targetIo(plugin, target, edit), (content) =>
		setGoals(content, task, [goal])
	)
	if (!wrote(outcome)) return
	showUndoNotice(plugin, edit, describeGoalSet(task.name, goal))
}

async function pickMetric(
	plugin: TaskTimeTracker,
	taskName: string
): Promise<MetricChoice | null> {
	await plugin.vaultTasks.ensureBuilt()
	const { metricSettings } = plugin.settings
	const shown = (metric: string) => ({
		id: metricIcon(metric, metricSettings, iconAvailable),
		color: metricColor(metric, metricSettings),
	})
	const options: PickerOption<MetricChoice>[] = [
		{
			label: 'Time',
			icon: shown(TIME_GOAL_LABEL),
			note: 'from the clocks',
			value: { kind: 'time' },
		},
		...plugin.vaultTasks.metrics().map(
			({ metric, unit, check }): PickerOption<MetricChoice> =>
				check
					? {
							label: metric,
							icon: shown(metric),
							note: 'yes/no',
							value: { kind: 'check', metric, target: check.target },
						}
					: {
							label: metric,
							icon: shown(metric),
							note: unit,
							value: { kind: 'metric', metric, unit },
						}
		),
	]
	return pickOption(plugin.app, {
		placeholder: `Which goal for ${taskName}? Type a name for a new one`,
		options,
		create: (query): PickerOption<MetricChoice>[] =>
			metricNameProblem(query)
				? []
				: [
						{
							label: `New metric "${query}"`,
							icon: CREATE_ICON,
							value: { kind: 'metric', metric: query, unit: null },
						},
						{
							label: `New yes/no goal "${query}"…`,
							icon: CREATE_ICON,
							value: { kind: 'check', metric: query, target: null },
						},
					],
	})
}

/** The periods with their words in a "How often?" step and its count prompt. */
const HOW_OFTEN: Record<
	Exclude<GoalPeriod, 'day'>,
	{ choice: string; unit: string }
> = {
	week: { choice: 'Times per week…', unit: 'a week' },
	month: { choice: 'Times per month…', unit: 'a month' },
	year: { choice: 'Times per year…', unit: 'a year' },
}

/**
 * How often a yes/no goal is judged: every day, or a number of days a
 * week, a month or a year (slips allowed, for one to avoid).
 */
async function promptHowOften(
	app: App,
	title: string,
	avoid: boolean,
	period: GoalPeriod
): Promise<Pick<CheckGoal, 'period' | 'times'> | null> {
	const periods = ['day', 'week', 'month', 'year'] as const
	const chosen = await promptChoice(app, {
		title,
		description: 'How often?',
		choices: periods.map((value) => ({
			label: value === 'day' ? 'Every day' : HOW_OFTEN[value].choice,
			icon: value === 'day' ? 'calendar-days' : 'calendar-range',
			value,
		})),
		preselected: periods.indexOf(period),
	})
	if (chosen === null) return null
	if (chosen === 'day') return { period: 'day', times: null }
	const { unit } = HOW_OFTEN[chosen]
	const typed = await promptText(app, {
		title,
		description: avoid
			? `How many slips are allowed ${unit}? 0 for none.`
			: `How many days ${unit}?`,
		label: avoid ? 'Slips allowed' : 'Days',
		inputType: 'number',
		placeholder: avoid ? '0' : '3',
		validate: (text) => errorOf(parseTypedCount(text, avoid)),
	})
	const count = typed === null ? null : parseTypedCount(typed, avoid)
	return count && 'times' in count
		? { period: chosen, times: count.times }
		: null
}

async function promptGoal(
	plugin: TaskTimeTracker,
	taskName: string,
	metric: MetricChoice,
	period: GoalPeriod
): Promise<Goal | null> {
	const { app } = plugin
	if (metric.kind === 'check') {
		const title = `${metric.metric} for ${taskName}`
		const target = await promptChoice(app, {
			title,
			description: `Is "${metric.metric}" something to do, or to avoid?`,
			choices: [
				{ label: 'Do it', icon: 'check', value: true },
				{ label: 'Avoid it', icon: 'ban', value: false },
			],
			preselected: metric.target === false ? 1 : 0,
		})
		if (target === null) return null
		const often = await promptHowOften(app, title, !target, period)
		return (
			often && {
				kind: 'check',
				metric: metric.metric,
				achieved: null,
				target,
				...often,
			}
		)
	}
	if (metric.kind === 'time') {
		const typed = await promptPerPeriod(
			app,
			{
				title: `Time goal for ${taskName}`,
				description: 'Type a duration. Put < in front for at most, like <30m.',
				label: 'Target',
				placeholder: '1h30m',
				validate: (text) => errorOf(parseTypedTimeTarget(text)),
			},
			period
		)
		const time = typed && parseTypedTimeTarget(typed.text)
		return typed && time && 'minutes' in time
			? { kind: 'time', ...time, period: typed.period }
			: null
	}
	if (metric.unit === null) {
		const typed = await promptPerPeriod(
			app,
			{
				title: `${metric.metric} goal for ${taskName}`,
				description:
					'Type the target and its unit, or only the unit for no target. Put < in front for at most, like <3 cups.',
				label: 'Target and unit',
				placeholder: '10 km',
				validate: (text) =>
					parseTypedAnswer(text) === null
						? errorOf(parseTypedTargetUnit(text))
						: null,
			},
			period
		)
		if (typed === null) return null
		// Not advertised: yes or no makes it a yes/no goal.
		const answer = parseTypedAnswer(typed.text)
		if (answer !== null) {
			return {
				kind: 'check',
				metric: metric.metric,
				achieved: null,
				target: answer,
				period: typed.period,
				times: null,
			}
		}
		const parsed = parseTypedTargetUnit(typed.text)
		return 'error' in parsed
			? null
			: metricGoal(metric.metric, typed.period, {
					...parsed,
					decimalComma: typed.text.includes(','),
				})
	}
	const unit = metric.unit
	const typed = await promptPerPeriod(
		app,
		{
			title: `${metric.metric} goal for ${taskName}`,
			description: [
				unit ? `In ${unit}.` : null,
				'Put < in front for at most, like <80. Leave it empty for no target.',
			]
				.filter(Boolean)
				.join(' '),
			label: 'Target (optional)',
			placeholder: '10',
			validate: (text) => errorOf(parseTypedTarget(text)),
		},
		period
	)
	if (typed === null) return null
	const parsed = parseTypedTarget(typed.text)
	return 'error' in parsed
		? null
		: metricGoal(metric.metric, typed.period, {
				...parsed,
				unit,
				decimalComma: typed.text.includes(','),
			})
}

function metricGoal(
	metric: string,
	period: GoalPeriod,
	values: Pick<MetricGoal, 'target' | 'atMost' | 'unit' | 'decimalComma'>
): MetricGoal {
	return { kind: 'metric', metric, achieved: null, ...values, period }
}

function errorOf<T extends object>(
	parsed: T | { error: string }
): string | null {
	return 'error' in parsed ? parsed.error : null
}

/**
 * Record goal result…: pick a task of the note with metric goals, the
 * metric when it has several, then the number achieved.
 */
export async function recordGoalResultFlow(
	plugin: TaskTimeTracker
): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	const { file } = target
	const note = file ? await readTaskNote(plugin, file) : null
	const withMetrics = (note?.tasks ?? []).filter((task) =>
		task.goals.some((goal) => goal.kind !== 'time')
	)
	if (!file || withMetrics.length === 0) {
		showNotice(
			`${NOTICE_ICON.info} No goal to record a result for in this note.`
		)
		return
	}
	const taskName = await pickOption(plugin.app, {
		placeholder: 'Record a result for which task?',
		options: withMetrics.map((task) => ({
			label: task.name,
			value: task.name,
		})),
	})
	const task = withMetrics.find((t) => t.name === taskName)
	if (!task) return
	const metrics = task.goals.filter(
		(goal): goal is (MetricGoal | CheckGoal) & { lineIndex: number } =>
			goal.kind !== 'time'
	)
	const goal =
		metrics.length === 1
			? metrics[0]!
			: await pickOption(plugin.app, {
					placeholder: `Which goal of ${task.name}?`,
					options: metrics.map((m) => ({
						label: goalLabel(m),
						note: m.kind === 'metric' ? m.unit : 'yes/no',
						value: m,
					})),
				})
	if (!goal) return
	await recordGoalResult(plugin, file, task.name, goal, { notice: true })
}

const SKIP_END_DAY_RESULTS = "Don't ask for goal results when ending a day"

/**
 * After tasks were ticked, ask for the result of each metric goal they have
 * not reached, one prompt after another; dismissing one skips that goal.
 * When ending the day, each prompt offers to stop asking at the end of a
 * day, which also ends this round. `notice` as for `recordGoalResult`.
 */
export async function askUnmetResults(
	plugin: TaskTimeTracker,
	file: TFile,
	taskNames: string[],
	{ notice, endingDay = false }: { notice: boolean; endingDay?: boolean }
): Promise<void> {
	const { settings } = plugin
	const note = await readTaskNote(plugin, file)
	const asked = new Set<string>()
	for (const taskName of taskNames) {
		const goals = note.tasks
			.filter((task) => task.name === taskName)
			.flatMap(unmetMetricGoals)
		for (const goal of goals) {
			if (endingDay && !settings.askGoalResultsOnEndDay) return
			if (asked.has(`${taskName}\n${goal.metric}`)) continue
			asked.add(`${taskName}\n${goal.metric}`)
			await recordGoalResult(plugin, file, taskName, goal, {
				notice,
				checkbox: endingDay
					? {
							label: SKIP_END_DAY_RESULTS,
							checked: false,
							onChange: (skip) => {
								settings.askGoalResultsOnEndDay = !skip
								void plugin.saveSettings()
							},
						}
					: undefined,
			})
		}
	}
}

/**
 * A period goal's standing for its result prompt's title, ` (this week
 * 22 / 30 km)`, as the note's card shows it; nothing for a day's goal.
 */
async function periodSoFar(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	goal: MetricGoal | CheckGoal
): Promise<string> {
	if (goal.period === 'day') return ''
	const log = await plugin.dailyLogs.loadFile(file)
	if (!log) return ''
	await plugin.vaultTasks.ensureBuilt()
	const id = goalKeyId(goalKey(taskName, goal))
	const card = noteGoalCards(log, new Date(), periodNotes(plugin)).find(
		(c) => c.id === id
	)
	if (!card || card.target === null) return ''
	const value = (amount: number) => formatCardValue(card, amount)
	return ` (${periodPhrase(goal.period)} ${value(card.achieved ?? 0)} / ${value(card.target)})`
}

/**
 * Ask for a metric goal's result, and its target alongside it, and write
 * them. A target left as it was is not written, so a target changed in the
 * note meanwhile stays. `notice` tells the result with Undo, for commands;
 * the tracker tab goes without, its goal bars showing the change.
 */
export async function recordGoalResult(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	goal: MetricGoal | CheckGoal,
	{ notice, checkbox }: { notice: boolean; checkbox?: PromptCheckbox }
): Promise<void> {
	if (goal.kind === 'check') {
		await recordAnswer(plugin, file, taskName, goal, { notice, checkbox })
		return
	}
	const shownTarget = formatTargetField(goal)
	const typed = await promptFields(plugin.app, {
		checkbox,
		title: `${taskName} · ${goal.metric}${await periodSoFar(plugin, file, taskName, goal)}`,
		fields: [
			{
				label: goal.unit ? `Result (${goal.unit})` : 'Result',
				initialValue: achievedField(goal).value,
				inputType: 'number',
				step: (text, direction) =>
					stepTypedValue(goal, 'achieved', text, direction),
				validate: (text) => errorOf(parseTypedChange(text)),
			},
			{
				label: goal.unit ? `Target (${goal.unit})` : 'Target',
				hint: 'Put < in front for at most, like <80.',
				initialValue: shownTarget,
				inputType: 'number',
				step: (text, direction) => stepTypedTarget(goal, text, direction),
				validate: (text) => errorOf(parseTypedTargetEdit(text)),
			},
		],
	})
	if (typed === null) return
	const [typedResult = '', typedTarget = ''] = typed
	const change = parseTypedChange(typedResult)
	const target =
		typedTarget === shownTarget ? null : parseTypedTargetEdit(typedTarget)
	if ('error' in change || (target && 'error' in target)) return
	const key = goalKey(taskName, goal)
	let recorded: MetricGoal | null = null
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	const outcome = await rewriteNote(recorder.io, (content) =>
		updateGoal(content, key, (current) => {
			if (current.kind !== 'metric') return current
			recorded = {
				...current,
				achieved: applyChange(current.achieved, change),
				...(target && {
					target: applyChange(current.target, target.change),
					atMost: target.atMost,
				}),
			}
			return recorded
		})
	)
	const write = recorder.written()
	if (!wrote(outcome) || !write || !recorded) return
	const message = describeGoalRecorded(taskName, recorded)
	if (notice) showUndoNotice(plugin, edit, message)
	else commitSilently(plugin, edit, message)
}

/**
 * Ask a yes/no goal's answer with two buttons worded by outcome (Done / Not
 * done, Kept / Slipped), and write it. Without a target, Yes / No.
 */
async function recordAnswer(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	goal: CheckGoal,
	{ notice, checkbox }: { notice: boolean; checkbox?: PromptCheckbox }
): Promise<void> {
	const labels =
		goal.target === null ? { met: 'Yes', missed: 'No' } : answerLabels(goal)
	const wanted = goal.target ?? true
	const answer = await promptChoice(plugin.app, {
		title: `${taskName} · ${goalLabel(goal)}${await periodSoFar(plugin, file, taskName, goal)}`,
		checkbox,
		choices: [
			{ label: labels.met, icon: 'check', value: wanted },
			{ label: labels.missed, icon: 'x', value: !wanted },
		],
	})
	if (answer === null) return
	const key = goalKey(taskName, goal)
	let recorded: CheckGoal | null = null
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	const outcome = await rewriteNote(recorder.io, (content) =>
		updateGoal(content, key, (current) => {
			if (current.kind !== 'check') return current
			recorded = { ...current, achieved: answer }
			return recorded
		})
	)
	const write = recorder.written()
	if (!wrote(outcome) || !write || !recorded) return
	const message = describeGoalRecorded(taskName, recorded)
	if (notice) showUndoNotice(plugin, edit, message)
	else commitSilently(plugin, edit, message)
}

export function registerGoalCommands(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'set-goal',
		name: 'Set goal…',
		icon: 'target',
		callback: () => void setGoalFlow(plugin),
	})
	plugin.addCommand({
		id: 'record-goal-result',
		name: 'Record goal result…',
		icon: 'list-checks',
		callback: () => void recordGoalResultFlow(plugin),
	})
	plugin.addCommand({
		id: 'accept-goal-suggestions',
		name: 'Accept all goal suggestions',
		icon: 'list-plus',
		callback: () => void acceptSuggestionsCommand(plugin),
	})
	plugin.addCommand({
		id: 'reject-goal-suggestions',
		name: 'Reject all goal suggestions',
		icon: 'x',
		callback: () => void rejectSuggestionsCommand(plugin),
	})
	plugin.addCommand({
		id: 'reset-goal-suggestions',
		name: 'Reset rejected goal suggestions',
		icon: 'rotate-ccw',
		callback: () => void resetSuggestionsCommand(plugin),
	})
}
