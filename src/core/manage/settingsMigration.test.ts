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
	dismissedIssues: [
		'["similar-name","Deep wok","Deep work"]',
		'["tag-drift","Task A","#project"]',
	],
	dismissedGoalSuggestions: [
		{ day: '2026-08-03', taskName: 'Deep wok', metric: null, unit: '' },
		{ day: '2026-08-03', taskName: 'Task A', metric: 'pages', unit: '' },
	],
	streakSkipsMissingDays: [
		{ taskName: 'Deep wok', metric: 'pages', unit: '' },
		{ taskName: 'Task A', metric: 'pages', unit: '' },
	],
	goalBarChoices: [
		{ key: { taskName: 'Deep wok', metric: null, unit: '' }, hidden: true },
		{ key: { taskName: 'Task A', metric: null, unit: '' }, hidden: true },
	],
	allGoalsLeftOut: [{ taskName: 'Deep wok', metric: 'pages', unit: '' }],
	goalBadges: [
		{ key: { taskName: 'Deep wok', metric: null, unit: '' }, badge: 'star' },
		{
			key: { taskName: 'Deep wok', metric: 'pages', unit: '' },
			badge: 'flame',
		},
		{ key: { taskName: 'Task A', metric: 'pages', unit: '' }, badge: 'random' },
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
		expect(migrated.goalBadges).toEqual([
			{ key: { taskName: 'Deep work', metric: null, unit: '' }, badge: 'star' },
			{
				key: { taskName: 'Deep work', metric: 'pages', unit: '' },
				badge: 'flame',
			},
			{
				key: { taskName: 'Task A', metric: 'pages', unit: '' },
				badge: 'random',
			},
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
				goalBadges: [
					{ key: { taskName: 'Run', metric: null, unit: '' }, badge: 'star' },
					{
						key: { taskName: 'Run', metric: null, unit: '', period: 'week' },
						badge: 'trophy',
					},
				],
			},
			['Run'],
			'Running',
			false
		)
		expect(migrated.goalBadges).toEqual([
			{ key: { taskName: 'Running', metric: null, unit: '' }, badge: 'star' },
			{
				key: { taskName: 'Running', metric: null, unit: '', period: 'week' },
				badge: 'trophy',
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
		expect(migrated.streakSkipsMissingDays).toEqual([
			{ taskName: 'Task A', metric: 'pages', unit: '' },
		])
		expect(migrated.goalBarChoices).toEqual([
			{ key: { taskName: 'Task A', metric: null, unit: '' }, hidden: true },
		])
		// The target's own badge for pages wins; the time goal's moves over.
		expect(migrated.goalBadges).toEqual([
			{ key: { taskName: 'Task A', metric: null, unit: '' }, badge: 'star' },
			{
				key: { taskName: 'Task A', metric: 'pages', unit: '' },
				badge: 'random',
			},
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
		expect(forgotten.dismissedIssues).toEqual([
			'["tag-drift","Task A","#project"]',
		])
		expect(forgotten.dismissedGoalSuggestions).toEqual([
			{ day: '2026-08-03', taskName: 'Task A', metric: 'pages', unit: '' },
		])
		expect(forgotten.streakSkipsMissingDays).toEqual([
			{ taskName: 'Task A', metric: 'pages', unit: '' },
		])
		expect(forgotten.goalBarChoices).toEqual([
			{ key: { taskName: 'Task A', metric: null, unit: '' }, hidden: true },
		])
		expect(forgotten.goalBadges).toEqual([
			{
				key: { taskName: 'Task A', metric: 'pages', unit: '' },
				badge: 'random',
			},
		])
	})
})

const tagSettings: TagKeyedSettings = {
	tagMappings: [
		{ tag: '#job', icon: 'lucide-building', color: '#ff0000' },
		{ tag: '#sport', icon: 'lucide-volleyball' },
		{ tag: '#work', icon: 'lucide-briefcase' },
	],
	dismissedIssues: ['["similar-tag","#job","#jobs"]'],
	dismissedGoalSuggestions: [],
	streakSkipsMissingDays: [{ taskName: '#job', metric: null, unit: '' }],
	goalBarChoices: [],
	allGoalsLeftOut: [{ taskName: '#job', metric: null, unit: '' }],
	goalBadges: [
		{ key: { taskName: '#job', metric: null, unit: '' }, badge: 'star' },
		{ key: { taskName: '#work', metric: null, unit: '' }, badge: 'flame' },
	],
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
			dismissedIssues: ['["similar-tag","#jobs","#work"]'],
			dismissedGoalSuggestions: [],
			streakSkipsMissingDays: [{ taskName: '#work', metric: null, unit: '' }],
			goalBarChoices: [],
			allGoalsLeftOut: [{ taskName: '#work', metric: null, unit: '' }],
			goalBadges: [
				{ key: { taskName: '#work', metric: null, unit: '' }, badge: 'flame' },
			],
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
			dismissedIssues: [],
			dismissedGoalSuggestions: [],
			streakSkipsMissingDays: [],
			goalBarChoices: [],
			allGoalsLeftOut: [],
			goalBadges: [
				{ key: { taskName: '#work', metric: null, unit: '' }, badge: 'flame' },
			],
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
	streakSkipsMissingDays: [{ taskName: 'Run', metric: 'km', unit: 'mi' }],
	allGoalsLeftOut: [{ taskName: 'Run', metric: 'km', unit: 'km' }],
	goalBarChoices: [
		{ key: { taskName: 'Run', metric: 'km', unit: 'km' }, hidden: true },
		{ key: { taskName: 'Run', metric: 'distance', unit: 'km' }, hidden: true },
	],
	goalBadges: [
		{ key: { taskName: 'Run', metric: 'km', unit: 'km' }, badge: 'tick' },
		{ key: { taskName: 'Run', metric: 'distance', unit: 'km' }, badge: 'star' },
		{ key: { taskName: 'Bike', metric: 'km', unit: 'km' }, badge: 'flame' },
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
		// Run's distance goal already had a badge and a hidden bar: they win.
		expect(migrated.goalBadges).toEqual([
			{
				key: { taskName: 'Run', metric: 'distance', unit: 'km' },
				badge: 'star',
			},
			{
				key: { taskName: 'Bike', metric: 'distance', unit: 'km' },
				badge: 'flame',
			},
		])
		expect(migrated.goalBarChoices).toEqual([
			{
				key: { taskName: 'Run', metric: 'distance', unit: 'km' },
				hidden: true,
			},
		])
		expect(migrated.streakSkipsMissingDays).toEqual([
			{ taskName: 'Run', metric: 'distance', unit: 'mi' },
		])
		expect(migrated.allGoalsLeftOut).toEqual([
			{ taskName: 'Run', metric: 'distance', unit: 'km' },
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
		expect(forgotten.goalBadges).toEqual([
			{
				key: { taskName: 'Run', metric: 'distance', unit: 'km' },
				badge: 'star',
			},
		])
		expect(forgotten.streakSkipsMissingDays).toEqual([])
	})
})

describe('migrateMetricUnit', () => {
	it('moves the goal settings of the changed units only', () => {
		const migrated = migrateMetricUnit(metricSettings, 'km', ['mi'], 'km')
		expect(migrated.streakSkipsMissingDays).toEqual([
			{ taskName: 'Run', metric: 'km', unit: 'km' },
		])
		expect(migrated.goalBadges).toEqual(metricSettings.goalBadges)
	})
})
