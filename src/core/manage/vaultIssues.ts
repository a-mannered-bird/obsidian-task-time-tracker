import { TIME_GOAL_LABEL } from 'core/goals/goalCards'
import { metricRuleOf, type MetricSettings } from 'core/goals/goalStyle'
import {
	describeIssue,
	detectDayIssues,
	detectIssues,
	detectMetricIssues,
	detectTagIssues,
	issuesByTask,
	visibleIssues,
	type IssueDismissals,
	type DayIssue,
	type IssueKind,
	type TaskIssue,
} from 'core/index/issues'
import type { VaultTaskIndex } from 'core/index/vaultTaskIndex'
import type { ClockKey } from 'core/model/types/tasks'
import type { TagMapping } from 'core/model/types/tags'
import { plural } from './confirmations'
import { metricInfos, type MetricInfo } from './metricManager'
import { tagInfos, type TagInfo } from './tagManager'

/** The issues of each task, tag or metric having some, by its name. */
export type IssuesByName = Map<string, TaskIssue[]>

/** What each tab of the managers flags, and the days, which no tab lists. */
export type VaultIssues = {
	tasks: IssuesByName
	tags: IssuesByName
	metrics: IssuesByName
	/** Most recent first. */
	days: DayIssue[]
}

export const NO_VAULT_ISSUES: VaultIssues = {
	tasks: new Map(),
	tags: new Map(),
	metrics: new Map(),
	days: [],
}

type IssueSettings = IssueDismissals & {
	tagMappings: TagMapping[]
	metricSettings: MetricSettings
}

export function taskIssues(
	index: VaultTaskIndex,
	dismissals: IssueDismissals,
	now: Date
): IssuesByName {
	return issuesByTask(visibleIssues(detectIssues(index, now), dismissals))
}

export function tagIssues(
	infos: TagInfo[],
	dismissals: IssueDismissals
): IssuesByName {
	return issuesByTask(
		visibleIssues(detectTagIssues(infos.map((info) => info.tag)), dismissals)
	)
}

export function metricIssues(
	infos: MetricInfo[],
	dismissals: IssueDismissals
): IssuesByName {
	return issuesByTask(
		visibleIssues(
			detectMetricIssues(infos.filter((info) => info.kind === 'metric')),
			dismissals
		)
	)
}

/** Everything the managers flag, for the daily view to point at them. */
export function vaultIssues(
	index: VaultTaskIndex,
	settings: IssueSettings,
	now: Date
): VaultIssues {
	const notes = index.notes()
	const { tagMappings, metricSettings } = settings
	return {
		tasks: taskIssues(index, settings, now),
		tags: tagIssues(
			tagInfos(
				notes,
				tagMappings.map((mapping) => mapping.tag),
				now
			),
			settings
		),
		metrics: metricIssues(
			metricInfos(
				notes,
				Object.keys(metricSettings).filter((name) => name !== TIME_GOAL_LABEL),
				metricRuleOf(metricSettings)
			),
			settings
		),
		days: settings.ignoredIssueKinds.includes('day-marks')
			? []
			: detectDayIssues(index, now),
	}
}

/** `2 tasks, 1 tag with issues`, or null when there is nothing to look at. */
export function describeVaultIssues(issues: VaultIssues): string | null {
	const counts = [
		{ count: issues.tasks.size, noun: 'task' },
		{ count: issues.tags.size, noun: 'tag' },
		{ count: issues.metrics.size, noun: 'goal' },
		{ count: issues.days.length, noun: 'day' },
	].filter(({ count }) => count > 0)
	if (counts.length === 0) return null
	return `${counts.map(({ count, noun }) => plural(count, noun)).join(', ')} with issues`
}

/**
 * The menu entry listing the days without a start or end of day, naming
 * only what they all lack: `Issues: 3 days without an end of day`. Null
 * without any.
 */
export function describeDayIssues(days: DayIssue[]): string | null {
	if (days.length === 0) return null
	const missing = new Set(days.flatMap((day) => day.missing))
	return `Issues: ${plural(days.length, 'day')} without ${missingMarks(missing, 'a')}`
}

/** A day's entry in that list: `Thursday, December 10: no end of day`. */
export function describeDayIssue(issue: DayIssue, day: string): string {
	return `${day}: ${missingMarks(new Set(issue.missing), 'no')}`
}

function missingMarks(
	missing: Set<DayIssue['missing'][number]>,
	article: 'a' | 'no'
): string {
	if (missing.size > 1) return `${article} start or end of day`
	if (missing.has('start')) return `${article} start of day`
	return `${article === 'a' ? 'an' : 'no'} end of day`
}

/** A manager's menu entry, saying how many of its rows have issues. */
export function managerTitle(title: string, issues: IssuesByName): string {
	return issues.size > 0 ? `${title} · ${issues.size} with issues` : title
}

/**
 * The issues of a task worth showing on its row in the note at `path`: those
 * of this note's lines, and those of the task itself. A goal's units are
 * left to its card in the Goals tab, which flags them too.
 */
export function taskIssuesInNote(
	issues: IssuesByName,
	taskName: string,
	path: string
): TaskIssue[] {
	return (issues.get(taskName) ?? []).filter((issue) => {
		switch (issue.kind) {
			case 'similar-name':
			case 'tag-drift':
				return true
			case 'long-session':
			case 'clock-overlap':
			case 'reversed-clock':
			case 'clock-syntax':
			case 'plan-syntax':
			case 'stale-clock':
			case 'outside-day':
			case 'goal-syntax':
			case 'goal-results':
				return issue.path === path
			default:
				return false
		}
	})
}

const CLOCK_TIME_ISSUES: IssueKind[] = [
	'clock-overlap',
	'reversed-clock',
	'outside-day',
]

/** The issues about when a clock of the note at `path` starts and ends. */
export function clockIssues(
	issues: IssuesByName,
	clock: Pick<ClockKey, 'taskName' | 'start'>,
	path: string
): TaskIssue[] {
	return (issues.get(clock.taskName) ?? []).filter(
		(issue) =>
			CLOCK_TIME_ISSUES.includes(issue.kind) &&
			'start' in issue &&
			issue.path === path &&
			issue.start.valueOf() === clock.start.valueOf()
	)
}

/** One line per issue, the same sentence said once. */
export function issueLines(issues: TaskIssue[]): string[] {
	return [...new Set(issues.map(describeIssue))]
}
