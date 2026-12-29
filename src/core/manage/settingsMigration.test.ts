import { describe, expect, it } from 'vitest'
import {
	forgetMetrics,
	forgetTag,
	forgetTaskName,
	migrateMetrics,
	migrateMetricUnit,
	migrateTags,
	migrateTaskNames,
	type MetricKeyedSettings,
	type NameKeyedSettings,
	type TagKeyedSettings,
} from './settingsMigration'

const settings: NameKeyedSettings = {
	taskColors: { 'Deep wok': '#123456', 'Task A': 'var(--color-blue)' },
	hiddenTasks: ['Deep wok', 'Task B'],
	noteAskingTasks: ['Task B', 'Task C'],
	ignoredPlanSuggestions: [
		{ day: '2026-08-03', name: 'Deep wok' },
		{ day: '2026-08-03', name: 'Deep work' },
		{ day: '2026-08-03', name: 'Task A' },
	],
	ignoredPlanWarnings: [
		{ day: '2026-08-03', kind: 'over', name: null },
		{ day: '2026-08-03', kind: 'daily-short', name: 'Deep wok' },
		{ day: '2026-08-03', kind: 'daily-short', name: 'Deep work' },
		{ day: '2026-08-03', kind: 'over-limit', name: 'Deep wok' },
	],
	taskEstimateWarnings: [
		{ name: 'Deep wok', thresholds: [{ unit: 'minutes', value: 10 }] },
		{ name: 'Task A', thresholds: [] },
	],
	taskEstimateSounds: [{ name: 'Deep wok', sound: 'gong' }],
	dismissedIssues: [
		'["similar-name","Deep wok","Deep work"]',
		'["tag-drift","Task A","#project"]',
	],
	dismissedGoalSuggestions: [
		{ day: '2026-08-03', taskName: 'Deep wok', metric: null, unit: '' },
		{ day: '2026-08-03', taskName: 'Task A', metric: 'pages', unit: '' },
	],
	goalBarChoices: [
		{ key: { taskName: 'Deep wok', metric: null, unit: '' }, hidden: true },
		{ key: { taskName: 'Task A', metric: null, unit: '' }, hidden: true },
	],
	allGoalsLeftOut: [
		{ taskName: 'Deep wok', metric: 'pages', unit: '' },
		{ taskName: 'Task A', metric: 'pages', unit: '' },
	],
	goalSounds: [
		{ key: { taskName: 'Deep wok', metric: null, unit: '' }, sound: 'gong' },
	],
	goalWarnings: [
		{
			key: { taskName: 'Deep wok', metric: null, unit: '' },
			thresholds: [{ unit: 'minutes', value: 10 }],
		},
	],
	goalWarningSounds: [
		{ key: { taskName: 'Deep wok', metric: null, unit: '' }, sound: 'coin' },
	],
}

describe('estimate warnings of a task', () => {
	it('follow a rename, with their sound', () => {
		const migrated = migrateTaskNames(
			settings,
			['Deep wok'],
			'Deep work',
			false
		)
		expect(migrated.taskEstimateWarnings).toEqual([
			{ name: 'Task A', thresholds: [] },
			{ name: 'Deep work', thresholds: [{ unit: 'minutes', value: 10 }] },
		])
		expect(migrated.taskEstimateSounds).toEqual([
			{ name: 'Deep work', sound: 'gong' },
		])
	})

	it('give way to those of the task merged into', () => {
		const migrated = migrateTaskNames(settings, ['Deep wok'], 'Task A', true)
		expect(migrated.taskEstimateWarnings).toEqual([
			{ name: 'Task A', thresholds: [] },
		])
		expect(migrated.taskEstimateSounds).toEqual([
			{ name: 'Task A', sound: 'gong' },
		])
	})

	it('go with a deleted task', () => {
		const forgotten = forgetTaskName(settings, 'Deep wok')
		expect(forgotten.taskEstimateWarnings).toEqual([
			{ name: 'Task A', thresholds: [] },
		])
		expect(forgotten.taskEstimateSounds).toEqual([])
	})
})

describe('migrateTaskNames', () => {
	it('moves every entry of a renamed task to the new name', () => {
		const migrated = migrateTaskNames(
			settings,
			['Deep wok'],
			'Deep work',
			false
		)
		expect(migrated.taskColors).toEqual({
			'Deep work': '#123456',
			'Task A': 'var(--color-blue)',
		})
		expect(migrated.hiddenTasks).toEqual(['Task B', 'Deep work'])
		// The pair became one task: nothing left to dismiss.
		expect(migrated.dismissedIssues).toEqual([
			'["tag-drift","Task A","#project"]',
		])
		expect(migrated.goalSounds).toEqual([
			{ key: { taskName: 'Deep work', metric: null, unit: '' }, sound: 'gong' },
		])
		expect(migrated.goalWarnings).toEqual([
			{
				key: { taskName: 'Deep work', metric: null, unit: '' },
				thresholds: [{ unit: 'minutes', value: 10 }],
			},
		])
		expect(migrated.goalWarningSounds).toEqual([
			{ key: { taskName: 'Deep work', metric: null, unit: '' }, sound: 'coin' },
		])
		expect(migrated.goalBarChoices).toEqual([
			{ key: { taskName: 'Deep work', metric: null, unit: '' }, hidden: true },
			{ key: { taskName: 'Task A', metric: null, unit: '' }, hidden: true },
		])
		expect(migrated.allGoalsLeftOut).toEqual([
			{ taskName: 'Deep work', metric: 'pages', unit: '' },
			{ taskName: 'Task A', metric: 'pages', unit: '' },
		])
		// A suggestion dismissed for the old name stays dismissed.
		expect(migrated.dismissedGoalSuggestions).toEqual([
			{ day: '2026-08-03', taskName: 'Deep work', metric: null, unit: '' },
			{ day: '2026-08-03', taskName: 'Task A', metric: 'pages', unit: '' },
		])
	})

	it("keeps a day's and a week's settings of one goal apart as they move", () => {
		const migrated = migrateTaskNames(
			{
				...settings,
				goalSounds: [
					{ key: { taskName: 'Run', metric: null, unit: '' }, sound: 'gong' },
					{
						key: { taskName: 'Run', metric: null, unit: '', period: 'week' },
						sound: 'coin',
					},
				],
			},
			['Run'],
			'Running',
			false
		)
		expect(migrated.goalSounds).toEqual([
			{ key: { taskName: 'Running', metric: null, unit: '' }, sound: 'gong' },
			{
				key: { taskName: 'Running', metric: null, unit: '', period: 'week' },
				sound: 'coin',
			},
		])
	})

	it('keeps the dismissed warnings of a renamed task dismissed', () => {
		const migrated = migrateTaskNames(
			{
				...settings,
				dismissedIssues: [
					'["tag-drift","Email","#work|#work #urgent"]',
					'["long-session","Email","2026-08-03.md","2026-08-03T09:00:00"]',
					'["unit-drift","Email","count","|mails"]',
					'["similar-name","Email","Emails"]',
					// A metric named like the task is not the task.
					'["metric-units","Email","|mails"]',
				],
			},
			['Email'],
			'Inbox',
			false
		)
		expect(migrated.dismissedIssues).toEqual([
			'["tag-drift","Inbox","#work|#work #urgent"]',
			'["long-session","Inbox","2026-08-03.md","2026-08-03T09:00:00"]',
			'["unit-drift","Inbox","count","|mails"]',
			// The pair stays sorted, as the detectors' keys are.
			'["similar-name","Emails","Inbox"]',
			'["metric-units","Email","|mails"]',
		])
	})

	it('keeps one of the dismissals that meet in a merge', () => {
		const migrated = migrateTaskNames(
			{
				...settings,
				dismissedIssues: [
					'["tag-drift","Email","#a|#b"]',
					'["tag-drift","Inbox","#a|#b"]',
				],
			},
			['Email'],
			'Inbox',
			true
		)
		expect(migrated.dismissedIssues).toEqual(['["tag-drift","Inbox","#a|#b"]'])
	})

	it('lets an existing target keep its own color and visibility', () => {
		const migrated = migrateTaskNames(
			settings,
			['Deep wok', 'Task B'],
			'Task A',
			true
		)
		// Both had the setting for pages: the target keeps one.
		expect(migrated.allGoalsLeftOut).toEqual([
			{ taskName: 'Task A', metric: 'pages', unit: '' },
		])
		expect(migrated.goalBarChoices).toEqual([
			{ key: { taskName: 'Task A', metric: null, unit: '' }, hidden: true },
		])
		expect(migrated.taskColors).toEqual({ 'Task A': 'var(--color-blue)' })
		// Task A was visible; the hidden sources do not hide it.
		expect(migrated.hiddenTasks).toEqual([])
	})

	it('hides a brand-new target only when every source was hidden', () => {
		const allHidden = migrateTaskNames(
			settings,
			['Deep wok', 'Task B'],
			'Merged',
			false
		)
		expect(allHidden.hiddenTasks).toEqual(['Merged'])

		const mixed = migrateTaskNames(
			settings,
			['Deep wok', 'Task A'],
			'Merged',
			false
		)
		expect(mixed.hiddenTasks).toEqual(['Task B'])
		// Deep wok's color transfers, being the first source with one.
		expect(mixed.taskColors).toEqual({ Merged: '#123456' })
	})
})

describe('migrateTaskNames: asking for a note', () => {
	it('asks for the target when any merged task asked', () => {
		const migrated = migrateTaskNames(
			settings,
			['Deep wok', 'Task B'],
			'Task A',
			true
		)
		expect(migrated.noteAskingTasks).toEqual(['Task C', 'Task A'])
	})

	it('leaves the list alone when no merged task asked', () => {
		const migrated = migrateTaskNames(settings, ['Deep wok'], 'Task A', true)
		expect(migrated.noteAskingTasks).toEqual(['Task B', 'Task C'])
	})
})

describe('migrateTaskNames: ignored Plan suggestions', () => {
	it('lets them follow the target, once a day', () => {
		expect(
			migrateTaskNames(settings, ['Deep wok'], 'Deep work', true)
				.ignoredPlanSuggestions
		).toEqual([
			{ day: '2026-08-03', name: 'Deep work' },
			{ day: '2026-08-03', name: 'Task A' },
		])
	})
})

describe('migrateTaskNames: ignored Plan warnings', () => {
	it('lets them follow the target, once a day and kind', () => {
		expect(
			migrateTaskNames(settings, ['Deep wok'], 'Deep work', true)
				.ignoredPlanWarnings
		).toEqual([
			{ day: '2026-08-03', kind: 'over', name: null },
			{ day: '2026-08-03', kind: 'daily-short', name: 'Deep work' },
			{ day: '2026-08-03', kind: 'over-limit', name: 'Deep work' },
		])
	})
})

describe('forgetTaskName', () => {
	it("stops asking for the deleted task's note", () => {
		expect(forgetTaskName(settings, 'Task B').noteAskingTasks).toEqual([
			'Task C',
		])
	})

	it("drops the deleted task's entries", () => {
		const forgotten = forgetTaskName(settings, 'Deep wok')
		expect(forgotten.taskColors).toEqual({ 'Task A': 'var(--color-blue)' })
		expect(forgotten.hiddenTasks).toEqual(['Task B'])
		expect(forgotten.ignoredPlanSuggestions).toEqual([
			{ day: '2026-08-03', name: 'Deep work' },
			{ day: '2026-08-03', name: 'Task A' },
		])
		expect(forgotten.ignoredPlanWarnings).toEqual([
			{ day: '2026-08-03', kind: 'over', name: null },
			{ day: '2026-08-03', kind: 'daily-short', name: 'Deep work' },
		])
		expect(forgotten.dismissedIssues).toEqual([
			'["tag-drift","Task A","#project"]',
		])
		expect(forgotten.dismissedGoalSuggestions).toEqual([
			{ day: '2026-08-03', taskName: 'Task A', metric: 'pages', unit: '' },
		])
		expect(forgotten.allGoalsLeftOut).toEqual([
			{ taskName: 'Task A', metric: 'pages', unit: '' },
		])
		expect(forgotten.goalBarChoices).toEqual([
			{ key: { taskName: 'Task A', metric: null, unit: '' }, hidden: true },
		])
	})
})

const tagSettings: TagKeyedSettings = {
	tagMappings: [
		{ tag: '#job', icon: 'lucide-building', color: '#ff0000' },
		{ tag: '#sport', icon: 'lucide-volleyball' },
		{ tag: '#work', icon: 'lucide-briefcase' },
	],
	ignoredPlanWarnings: [
		{ day: null, kind: 'tag-short', name: '#job week' },
		{ day: null, kind: 'tag-short', name: '#jobs day' },
		{ day: null, kind: 'over-limit', name: 'Email' },
	],
	dismissedIssues: ['["similar-tag","#job","#jobs"]'],
	dismissedGoalSuggestions: [],
	goalBarChoices: [],
	allGoalsLeftOut: [{ taskName: '#job', metric: null, unit: '' }],
	goalSounds: [],
	goalWarnings: [],
	goalWarningSounds: [],
}

describe('migrateTags', () => {
	it("keeps the target's mapping, filling its blanks from the sources", () => {
		const migrated = migrateTags(tagSettings, ['#job'], '#work')
		expect(migrated).toEqual({
			// The merged mapping takes the place of the first involved one.
			tagMappings: [
				{ tag: '#work', icon: 'lucide-briefcase', color: '#ff0000' },
				{ tag: '#sport', icon: 'lucide-volleyball' },
			],
			ignoredPlanWarnings: [
				{ day: null, kind: 'tag-short', name: '#work week' },
				{ day: null, kind: 'tag-short', name: '#jobs day' },
				{ day: null, kind: 'over-limit', name: 'Email' },
			],
			dismissedIssues: ['["similar-tag","#jobs","#work"]'],
			dismissedGoalSuggestions: [],
			goalBarChoices: [],
			allGoalsLeftOut: [{ taskName: '#work', metric: null, unit: '' }],
			goalSounds: [],
			goalWarnings: [],
			goalWarningSounds: [],
		})
	})

	it('keeps the dismissed tag drifts of tasks dismissed', () => {
		const migrate = (key: string, target: string) =>
			migrateTags({ ...tagSettings, dismissedIssues: [key] }, ['#job'], target)
				.dismissedIssues
		// Tags and tag sets stay sorted, as the detector's keys are.
		expect(
			migrate('["tag-drift","Email","#job|#job #mail|#mail"]', '#work')
		).toEqual(['["tag-drift","Email","#mail|#mail #work|#work"]'])
		// The empty set is the lines without a tag.
		expect(migrate('["tag-drift","Email","|#job"]', '#work')).toEqual([
			'["tag-drift","Email","|#work"]',
		])
		// Merged, the lines carry the same tag: no drift left.
		expect(migrate('["tag-drift","Email","#job|#work"]', '#work')).toEqual([])
		expect(migrate('["tag-drift","Email","#job/a|#sport"]', '#work')).toEqual([
			'["tag-drift","Email","#job/a|#sport"]',
		])
	})

	it('moves the mapping to a new tag', () => {
		expect(
			migrateTags(tagSettings, ['#sport'], '#fitness').tagMappings
		).toEqual([
			{ tag: '#job', icon: 'lucide-building', color: '#ff0000' },
			{ tag: '#fitness', icon: 'lucide-volleyball' },
			{ tag: '#work', icon: 'lucide-briefcase' },
		])
	})
})

describe('forgetTag', () => {
	it("drops the tag's mapping and its goals' settings", () => {
		expect(forgetTag(tagSettings, '#job')).toEqual({
			tagMappings: [
				{ tag: '#sport', icon: 'lucide-volleyball' },
				{ tag: '#work', icon: 'lucide-briefcase' },
			],
			ignoredPlanWarnings: [
				{ day: null, kind: 'tag-short', name: '#jobs day' },
				{ day: null, kind: 'over-limit', name: 'Email' },
			],
			dismissedIssues: [],
			dismissedGoalSuggestions: [],
			goalBarChoices: [],
			allGoalsLeftOut: [],
			goalSounds: [],
			goalWarnings: [],
			goalWarningSounds: [],
		})
	})
})

const metricSettings: MetricKeyedSettings = {
	dismissedIssues: [
		'["similar-metric","dist","distance"]',
		'["metric-units","km","km|mi"]',
		// A task named like a metric: not a metric warning, so it stays.
		'["tag-drift","km","#run"]',
	],
	metricSettings: {
		distance: { color: '#00ff00' },
		km: { icon: 'lucide-footprints', color: '#ff0000' },
		dist: { rule: 'max', icon: 'lucide-bike' },
	},
	dismissedGoalSuggestions: [
		{ day: '2026-08-03', taskName: 'Run', metric: 'km', unit: 'km' },
	],
	allGoalsLeftOut: [{ taskName: 'Run', metric: 'km', unit: 'mi' }],
	goalBarChoices: [
		{ key: { taskName: 'Run', metric: 'km', unit: 'km' }, hidden: true },
		{ key: { taskName: 'Run', metric: 'distance', unit: 'km' }, hidden: true },
	],
	goalSounds: [],
	goalWarnings: [],
	goalWarningSounds: [],
}

describe('migrateMetrics', () => {
	it('fills the target metric from the sources and moves the goal settings', () => {
		const migrated = migrateMetrics(metricSettings, ['km', 'dist'], 'distance')
		// The target's color stays; the icon comes from the first source.
		expect(migrated.metricSettings).toEqual({
			distance: { color: '#00ff00', icon: 'lucide-footprints', rule: 'max' },
		})
		// Run's distance goal already had a hidden bar: it wins.
		expect(migrated.goalBarChoices).toEqual([
			{
				key: { taskName: 'Run', metric: 'distance', unit: 'km' },
				hidden: true,
			},
		])
		expect(migrated.allGoalsLeftOut).toEqual([
			{ taskName: 'Run', metric: 'distance', unit: 'mi' },
		])
		expect(migrated.dismissedGoalSuggestions).toEqual([
			{ day: '2026-08-03', taskName: 'Run', metric: 'distance', unit: 'km' },
		])
		expect(migrated.dismissedIssues).toEqual([
			'["metric-units","distance","km|mi"]',
			'["tag-drift","km","#run"]',
		])
	})

	it('keeps the dismissed warnings of a renamed metric dismissed', () => {
		const migrated = migrateMetrics(
			{
				...metricSettings,
				dismissedIssues: [
					'["similar-metric","dist","dust"]',
					'["unit-drift","Run","dist","|km"]',
					// A task named like the metric is not the metric.
					'["unit-drift","dist","pace","|min/km"]',
				],
			},
			['dist'],
			'length'
		)
		expect(migrated.dismissedIssues).toEqual([
			'["similar-metric","dust","length"]',
			'["unit-drift","Run","length","|km"]',
			'["unit-drift","dist","pace","|min/km"]',
		])
	})
})

describe('forgetMetrics', () => {
	it("drops the metrics' settings and their goals' settings", () => {
		const forgotten = forgetMetrics(metricSettings, ['km'])
		expect(Object.keys(forgotten.metricSettings)).toEqual(['distance', 'dist'])
		expect(forgotten.allGoalsLeftOut).toEqual([])
	})
})

describe('migrateMetricUnit', () => {
	it('moves the goal settings of the changed units only', () => {
		const migrated = migrateMetricUnit(metricSettings, 'km', ['mi'], 'km')
		expect(migrated.allGoalsLeftOut).toEqual([
			{ taskName: 'Run', metric: 'km', unit: 'km' },
		])
	})
})
