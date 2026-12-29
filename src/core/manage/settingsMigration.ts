import type { GoalSuggestionDismissal } from 'core/goals/goalCards'
import { goalKeyId, type GoalKey } from 'core/goals/goalEdits'
import type { GoalOwnSound, TaskOwnSound } from 'core/goals/goalSounds'
import type { GoalOwnWarnings } from 'core/goals/goalWarnings'
import {
	tagMapping,
	type GoalBarChoice,
	type MetricSetting,
	type MetricSettings,
} from 'core/goals/goalStyle'
import {
	issueKeyNames,
	metricIssueKeyNames,
	moveIssueKey,
	moveIssueKeyMetric,
	moveIssueKeyTags,
} from 'core/index/issues'
import type { TagMapping } from 'core/model/types/tags'
import {
	forgetIgnoredTag,
	renameIgnored,
	renameIgnoredTags,
	renameIgnoredWarnings,
	type IgnoredSuggestion,
	type IgnoredWarning,
} from 'core/plan/ignored'
import type { TaskOwnWarnings } from 'core/plan/estimateWarnings'
import { replaceTags } from './tagOperations'

/**
 * The settings keyed by a goal's owner: a task name, or a tag for tag
 * goals (see tagGoalKey), plus the dismissed warnings naming one.
 */
type GoalKeyedSettings = {
	/** Dismissed warning keys (see issueKey); they follow their task or tag. */
	dismissedIssues: string[]
	/** Goal suggestions dismissed for a day; they follow their task. */
	dismissedGoalSuggestions: GoalSuggestionDismissal[]
	/** Tracker bars hidden or shown by hand; they follow their task. */
	goalBarChoices: GoalBarChoice[]
	/** Goals left out of "All goals reached"; they follow their task. */
	allGoalsLeftOut: GoalKey[]
	/** Goals with a sound of their own; they follow their task. */
	goalSounds: GoalOwnSound[]
	/** Goals with warnings of their own; they follow their task. */
	goalWarnings: GoalOwnWarnings[]
	/** Goals with a warning sound of their own; they follow their task. */
	goalWarningSounds: GoalOwnSound[]
}

/** The settings keyed by task name. */
export type NameKeyedSettings = GoalKeyedSettings & {
	taskColors: Record<string, string>
	hiddenTasks: string[]
	/** Tasks whose note is asked for whenever they are ticked. */
	noteAskingTasks: string[]
	/** Plan tab suggestions ignored; they follow their task. */
	ignoredPlanSuggestions: IgnoredSuggestion[]
	/** Plan tab warnings ignored; they follow their task. */
	ignoredPlanWarnings: IgnoredWarning[]
	/** Tasks with estimate warnings of their own. */
	taskEstimateWarnings: TaskOwnWarnings[]
	/** Tasks with an estimate warning sound of their own. */
	taskEstimateSounds: TaskOwnSound[]
}

/** The settings keyed by tag. */
export type TagKeyedSettings = GoalKeyedSettings & {
	tagMappings: TagMapping[]
	/** Plan tab warnings ignored; those on a tag's goals follow it. */
	ignoredPlanWarnings: IgnoredWarning[]
}

/**
 * Follow a rename or merge in the name-keyed settings, silently — these
 * migrations preserve intent (a color stays with its task after a rename).
 *
 * Colors: the target's own wins, else the first source with one transfers.
 * Hidden: the target's own flag when it already existed as a task, else
 * hidden only when every source was. Asking for a note: when any of the
 * merged tasks did. Ignored Plan suggestions and warnings follow the target.
 * Estimate warnings and their sound: the target's own, else the first source's.
 * Source entries are dropped. Goal settings follow as moveGoalKeyed says.
 */
export function migrateTaskNames(
	settings: NameKeyedSettings,
	sourceNames: string[],
	targetName: string,
	targetExists: boolean
): NameKeyedSettings {
	const sources = sourceNames.filter((name) => name !== targetName)
	const isSource = (name: string) => sources.includes(name)

	const taskColors = Object.fromEntries(
		Object.entries(settings.taskColors).filter(([name]) => !isSource(name))
	)
	const color =
		settings.taskColors[targetName] ??
		sourceNames.map((name) => settings.taskColors[name]).find(Boolean)
	if (color !== undefined) taskColors[targetName] = color

	const hidden = new Set(settings.hiddenTasks)
	const targetHidden = targetExists
		? hidden.has(targetName)
		: sources.every((name) => hidden.has(name))
	const hiddenTasks = settings.hiddenTasks.filter(
		(name) => !isSource(name) && name !== targetName
	)
	if (targetHidden) hiddenTasks.push(targetName)

	const merged = (name: string) => isSource(name) || name === targetName
	const noteAskingTasks = settings.noteAskingTasks.filter(
		(name) => !merged(name)
	)
	if (settings.noteAskingTasks.some(merged)) noteAskingTasks.push(targetName)

	return {
		taskColors,
		hiddenTasks,
		noteAskingTasks,
		ignoredPlanSuggestions: renameIgnored(
			settings.ignoredPlanSuggestions,
			isSource,
			targetName
		),
		ignoredPlanWarnings: renameIgnoredWarnings(
			settings.ignoredPlanWarnings,
			isSource,
			targetName
		),
		taskEstimateWarnings: renameOwn(
			settings.taskEstimateWarnings,
			sources,
			targetName
		),
		taskEstimateSounds: renameOwn(
			settings.taskEstimateSounds,
			sources,
			targetName
		),
		...moveGoalKeyed(settings, isSource, targetName),
	}
}

/** One entry per task: the target's own, else its first source's with one. */
function renameOwn<T extends { name: string }>(
	entries: readonly T[],
	sources: readonly string[],
	target: string
): T[] {
	const merged = [target, ...sources]
	const kept = merged
		.map((name) => entries.find((entry) => entry.name === name))
		.find((entry) => entry !== undefined)
	return [
		...entries.filter(({ name }) => !merged.includes(name)),
		...(kept ? [{ ...kept, name: target }] : []),
	]
}

/**
 * Follow a tag rename or merge in the tag-keyed settings. The target's
 * mapping keeps its icon and color and takes the first source's for those
 * it lacks; the tag goals' settings move as a task's do.
 * Dismissed tag drifts of tasks follow the tags their lines now carry.
 */
export function migrateTags(
	settings: TagKeyedSettings,
	sourceTags: string[],
	targetTag: string
): TagKeyedSettings {
	const sources = sourceTags.filter((tag) => tag !== targetTag)
	const isSource = (tag: string) => sources.includes(tag)
	const moved = moveGoalKeyed(settings, isSource, targetTag)
	return {
		tagMappings: mergeTagMappings(settings.tagMappings, sources, targetTag),
		ignoredPlanWarnings: renameIgnoredTags(
			settings.ignoredPlanWarnings,
			isSource,
			targetTag
		),
		...moved,
		dismissedIssues: remapIssueKeys(moved.dismissedIssues, (key) =>
			moveIssueKeyTags(key, (tags) =>
				replaceTags(tags, { sources, target: targetTag })
			)
		),
	}
}

function mergeTagMappings(
	mappings: TagMapping[],
	sources: string[],
	target: string
): TagMapping[] {
	const own = mappings.find((mapping) => mapping.tag === target)
	const absorbed = sources.flatMap((tag) =>
		mappings.filter((mapping) => mapping.tag === tag)
	)
	const icon =
		own?.icon ?? absorbed.map((mapping) => mapping.icon).find(Boolean)
	const color =
		own?.color ?? absorbed.map((mapping) => mapping.color).find(Boolean)
	const merged = tagMapping(target, icon, color)
	const involved = (mapping: TagMapping) =>
		mapping.tag === target || sources.includes(mapping.tag)
	const at = mappings.findIndex(involved)
	return mappings.flatMap((mapping, index) => {
		if (index === at) return merged
		return involved(mapping) ? [] : [mapping]
	})
}

/** Drop the deleted tag's mapping, ignored warnings and tag goals' settings. */
export function forgetTag(
	settings: TagKeyedSettings,
	tag: string
): TagKeyedSettings {
	return {
		tagMappings: settings.tagMappings.filter((mapping) => mapping.tag !== tag),
		ignoredPlanWarnings: forgetIgnoredTag(settings.ignoredPlanWarnings, tag),
		...forgetGoalKeyed(settings, tag),
	}
}

/**
 * Dismissed warnings and goal suggestions and per-goal streak, bar, badge,
 * sound and warning settings move to the target; for a goal both had, the
 * target's own win, else the first source's.
 */
function moveGoalKeyed(
	settings: GoalKeyedSettings,
	isSource: (name: string) => boolean,
	targetName: string
): GoalKeyedSettings {
	return {
		dismissedIssues: remapIssueKeys(settings.dismissedIssues, (key) =>
			moveIssueKey(key, isSource, targetName)
		),
		...remapGoalKeys(settings, (key) =>
			isSource(key.taskName) ? { ...key, taskName: targetName } : key
		),
	}
}

/** Each dismissal key through `remap`, null dropping it; one of those that meet stays. */
function remapIssueKeys(
	keys: string[],
	remap: (key: string) => string | null
): string[] {
	return [...new Set(keys.flatMap((key) => remap(key) ?? []))]
}

function forgetGoalKeyed(
	settings: GoalKeyedSettings,
	name: string
): GoalKeyedSettings {
	return {
		dismissedIssues: settings.dismissedIssues.filter(
			(key) => !issueKeyNames(key).includes(name)
		),
		...remapGoalKeys(settings, (key) => (key.taskName === name ? null : key)),
	}
}

/** The settings keyed by a goal (task or tag, metric and unit). */
type GoalKeySettings = Omit<GoalKeyedSettings, 'dismissedIssues'>

/**
 * Each entry's key through `remap`: the same key keeps the entry, a new one
 * moves it, null drops it. An entry moved onto a key an untouched entry
 * holds gives way to it, and among moved ones the first wins, so a
 * target's own settings always survive a migration.
 */
function remapGoalKeys(
	settings: GoalKeySettings,
	remap: (key: GoalKey) => GoalKey | null
): GoalKeySettings {
	const byKey = <T extends GoalKey>(entry: T, key: GoalKey): T => ({
		...entry,
		...key,
	})
	return {
		dismissedGoalSuggestions: remapEntries(
			settings.dismissedGoalSuggestions,
			(entry) => entry,
			byKey,
			(entry) => `${entry.day}\n${goalKeyId(entry)}`,
			remap
		),
		goalBarChoices: remapEntries(
			settings.goalBarChoices,
			(entry) => entry.key,
			(entry, key) => ({ ...entry, key }),
			(entry) => goalKeyId(entry.key),
			remap
		),
		allGoalsLeftOut: remapEntries(
			settings.allGoalsLeftOut,
			(key) => key,
			byKey,
			goalKeyId,
			remap
		),
		goalSounds: remapEntries(
			settings.goalSounds,
			(entry) => entry.key,
			(entry, key) => ({ ...entry, key }),
			(entry) => goalKeyId(entry.key),
			remap
		),
		goalWarnings: remapEntries(
			settings.goalWarnings,
			(entry) => entry.key,
			(entry, key) => ({ ...entry, key }),
			(entry) => goalKeyId(entry.key),
			remap
		),
		goalWarningSounds: remapEntries(
			settings.goalWarningSounds,
			(entry) => entry.key,
			(entry, key) => ({ ...entry, key }),
			(entry) => goalKeyId(entry.key),
			remap
		),
	}
}

function remapEntries<T>(
	entries: T[],
	keyOf: (entry: T) => GoalKey,
	withKey: (entry: T, key: GoalKey) => T,
	idOf: (entry: T) => string,
	remap: (key: GoalKey) => GoalKey | null
): T[] {
	const remapped = entries.flatMap((entry) => {
		const key = keyOf(entry)
		const next = remap(key)
		if (next === null) return []
		const moved = goalKeyId(next) !== goalKeyId(key)
		return [{ entry: moved ? withKey(entry, next) : entry, moved }]
	})
	const held = new Set(
		remapped.filter(({ moved }) => !moved).map(({ entry }) => idOf(entry))
	)
	const placed = new Set<string>()
	return remapped.flatMap(({ entry, moved }) => {
		const id = idOf(entry)
		if (moved ? held.has(id) || placed.has(id) : placed.has(id)) return []
		placed.add(id)
		return [entry]
	})
}

/** The settings keyed by metric name. */
export type MetricKeyedSettings = GoalKeySettings & {
	metricSettings: MetricSettings
	/** Dismissed warnings; those about a metric follow it. */
	dismissedIssues: string[]
}

/**
 * Follow a metric rename or merge: the target's settings keep their fields
 * and fill their blanks from the sources' (the first source with one wins);
 * the goals' own settings move to the target metric, the target's winning;
 * dismissed warnings about a source follow it.
 */
export function migrateMetrics(
	settings: MetricKeyedSettings,
	sourceMetrics: string[],
	targetMetric: string
): MetricKeyedSettings {
	const sources = sourceMetrics.filter((metric) => metric !== targetMetric)
	const metricSettings = { ...settings.metricSettings }
	const merged = [targetMetric, ...sources].reduce<MetricSetting>(
		(sum, metric) => ({ ...settings.metricSettings[metric], ...sum }),
		{}
	)
	for (const metric of sources) delete metricSettings[metric]
	if (Object.keys(merged).length) metricSettings[targetMetric] = merged
	return {
		metricSettings,
		dismissedIssues: remapIssueKeys(settings.dismissedIssues, (key) =>
			moveIssueKeyMetric(
				key,
				(metric) => sources.includes(metric),
				targetMetric
			)
		),
		...remapGoalKeys(settings, (key) =>
			key.metric !== null && sources.includes(key.metric)
				? { ...key, metric: targetMetric }
				: key
		),
	}
}

/** Drop the deleted metrics' settings and their goals' own settings. */
export function forgetMetrics(
	settings: MetricKeyedSettings,
	metrics: string[]
): MetricKeyedSettings {
	const metricSettings = { ...settings.metricSettings }
	for (const metric of metrics) delete metricSettings[metric]
	return {
		metricSettings,
		dismissedIssues: settings.dismissedIssues.filter(
			(key) => !metricIssueKeyNames(key).some((name) => metrics.includes(name))
		),
		...remapGoalKeys(settings, (key) =>
			key.metric !== null && metrics.includes(key.metric) ? null : key
		),
	}
}

/** Follow a unit change: the goals' own settings move to the new unit. */
export function migrateMetricUnit(
	settings: MetricKeyedSettings,
	metric: string,
	fromUnits: string[],
	toUnit: string
): MetricKeyedSettings {
	return {
		metricSettings: settings.metricSettings,
		dismissedIssues: settings.dismissedIssues,
		...remapGoalKeys(settings, (key) =>
			key.metric === metric && fromUnits.includes(key.unit)
				? { ...key, unit: toUnit }
				: key
		),
	}
}

/**
 * Drop the deleted task's own entries (color, hide flag, note asking,
 * ignored Plan suggestions and warnings, estimate warnings, dismissed
 * warnings and goal suggestions, per-goal settings).
 */
export function forgetTaskName(
	settings: NameKeyedSettings,
	name: string
): NameKeyedSettings {
	const taskColors = { ...settings.taskColors }
	delete taskColors[name]
	return {
		taskColors,
		hiddenTasks: settings.hiddenTasks.filter((hidden) => hidden !== name),
		noteAskingTasks: settings.noteAskingTasks.filter(
			(asking) => asking !== name
		),
		ignoredPlanSuggestions: settings.ignoredPlanSuggestions.filter(
			(entry) => entry.name !== name
		),
		ignoredPlanWarnings: settings.ignoredPlanWarnings.filter(
			(entry) => entry.name !== name
		),
		taskEstimateWarnings: settings.taskEstimateWarnings.filter(
			(entry) => entry.name !== name
		),
		taskEstimateSounds: settings.taskEstimateSounds.filter(
			(entry) => entry.name !== name
		),
		...forgetGoalKeyed(settings, name),
	}
}
