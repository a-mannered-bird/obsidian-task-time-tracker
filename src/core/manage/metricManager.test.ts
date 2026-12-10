import { describe, expect, it } from 'vitest'
import { fakeVault } from 'test/fakeVault'
import { metricRuleOf } from 'core/goals/goalStyle'
import {
	describeMetricPeriods,
	describeMetricTags,
	describeMetricTotal,
	isCheckMetric,
	filterMetricInfos,
	metricInfos,
	sortMetricInfos,
	totalShowsOptions,
	type MetricInfo,
} from './metricManager'
import { VaultTaskIndex } from 'core/index/vaultTaskIndex'

const NOTES: Record<string, string> = {
	'2026-08-03.md': [
		'---',
		'tag_goals:',
		'  - "#sport 1h"',
		'---',
		'- [ ] Run',
		'      [goal::distance 8/10 km]',
		'      [goal::pace 5.2/<6 min/km]',
		'- [ ] Deep work',
		'      [goal::2h]',
		'      [clock::2026-08-03T09:00:00--2026-08-03T09:45:00]',
	].join('\n'),
	'2026-08-01.md': [
		'- [ ] Run',
		'      [goal::distance 3/5 mi]',
		'- [ ] Deep work',
		'      [goal::2h]',
		'      [clock::2026-08-01T09:00:00--2026-08-01T10:00:00]',
	].join('\n'),
	'2026-08-02.md': [
		'---',
		'tag_goals:',
		'  - "#work <6h"',
		'  - "#sport 1h"',
		'---',
		'- [ ] Run',
		'      [goal::distance 5/10 km]',
		'      [goal::pace 5.5/<6 min/km]',
		'- [ ] Bike',
		'      [goal::distance /20 km]',
	].join('\n'),
}

async function notes() {
	const index = new VaultTaskIndex(fakeVault(NOTES).source)
	await index.ensureBuilt()
	return index.notes()
}

const names = (infos: MetricInfo[]) => infos.map((info) => info.metric)

describe('metricInfos', () => {
	it('aggregates the time goals, each metric and the metrics with settings', async () => {
		const infos = metricInfos(
			await notes(),
			['steps', 'distance'],
			metricRuleOf({})
		)
		expect(infos).toEqual([
			{
				kind: 'metric',
				metric: 'distance',
				taskCount: 2,
				noteCount: 3,
				tags: [],
				tagNoteCount: 0,
				periods: ['day'],
				unit: 'km',
				units: [
					{ unit: 'km', count: 3 },
					{ unit: 'mi', count: 1 },
				],
				// In km only: Bike has no result, the 3 mi are left out.
				results: [5, 8],
				total: 5 + 8,
				leftOut: 1,
				checkLines: 0,
				yesCount: 0,
			},
			{
				kind: 'metric',
				metric: 'pace',
				taskCount: 1,
				noteCount: 2,
				tags: [],
				tagNoteCount: 0,
				periods: ['day'],
				unit: 'min/km',
				units: [{ unit: 'min/km', count: 2 }],
				results: [5.5, 5.2],
				// A rate averages by default: (5.5 + 5.2) / 2.
				total: 5.35,
				leftOut: 0,
				checkLines: 0,
				yesCount: 0,
			},
			{
				kind: 'time',
				metric: 'time',
				taskCount: 1,
				noteCount: 2,
				// Counted apart: tag goals do not add to the task notes.
				tags: ['#sport', '#work'],
				tagNoteCount: 2,
				periods: ['day'],
				total: null,
			},
			{
				kind: 'metric',
				metric: 'steps',
				taskCount: 0,
				noteCount: 0,
				tags: [],
				tagNoteCount: 0,
				periods: [],
				unit: '',
				units: [],
				results: [],
				total: null,
				leftOut: 0,
				checkLines: 0,
				yesCount: 0,
			},
		])
	})

	it("notes the periods in use and counts each day's result once", async () => {
		const index = new VaultTaskIndex(
			fakeVault({
				'2026-08-03.md': [
					'---',
					'tag_goals:',
					'  - "#sport 5h @week"',
					'---',
					'- [ ] Run',
					'      [goal::distance 8/10 km]',
					'      [goal::distance /30 km @week]',
					'      [goal::1h @month]',
					'- [ ] Stretch',
					'      [goal::stretched yes/yes]',
					'      [goal::stretched /yes 3x @week]',
				].join('\n'),
				// A result written on two lines, the day's counting.
				'2026-08-04.md': [
					'- [ ] Run',
					'      [goal::distance 5/10 km]',
					'      [goal::distance 7/30 km @week]',
				].join('\n'),
			}).source
		)
		await index.ensureBuilt()
		const infos = metricInfos(index.notes(), [], metricRuleOf({}))
		const info = (metric: string) =>
			infos.find((candidate) => candidate.metric === metric)!
		expect(info('distance')).toMatchObject({
			periods: ['day', 'week'],
			results: [8, 5],
		})
		expect(info('time').periods).toEqual(['week', 'month'])
		expect(info('stretched')).toMatchObject({ checkLines: 1, yesCount: 1 })
		expect(describeMetricPeriods(info('distance'))).toBe('day, week')
		expect(describeMetricPeriods(info('time'))).toBe('week, month')
	})

	it('has no periods to note for daily goals only', async () => {
		const infos = metricInfos(await notes(), [], metricRuleOf({}))
		expect(infos.map(describeMetricPeriods)).toEqual([null, null, null])
	})

	it("combines a metric's results with the rule set for it, in date order", async () => {
		const totalOf = async (rule: 'last' | 'min') => {
			const infos = metricInfos(
				await notes(),
				[],
				metricRuleOf({ distance: { rule } })
			)
			return infos.find((info) => info.metric === 'distance')?.total
		}
		// The notes are listed out of order; `last` still takes the 3rd's 8.
		expect(await totalOf('last')).toBe(8)
		expect(await totalOf('min')).toBe(5)
	})
})

describe('filterMetricInfos and sortMetricInfos', () => {
	it('filters case-insensitively', async () => {
		const infos = metricInfos(await notes(), ['steps'], metricRuleOf({}))
		expect(names(filterMetricInfos(infos, 'ST'))).toEqual(['distance', 'steps'])
		expect(filterMetricInfos(infos, ' ')).toEqual(infos)
	})

	it('sorts the time row with the others, the rows without a total last', async () => {
		const infos = metricInfos(await notes(), ['steps'], metricRuleOf({}))
		expect(names(sortMetricInfos(infos, 'metric', false))).toEqual([
			'time',
			'steps',
			'pace',
			'distance',
		])
		expect(names(sortMetricInfos(infos, 'metric'))).toEqual([
			'distance',
			'pace',
			'steps',
			'time',
		])
		// pace and time tie on one task: alphabetical.
		expect(names(sortMetricInfos(infos, 'tasks'))).toEqual([
			'distance',
			'pace',
			'time',
			'steps',
		])
		expect(names(sortMetricInfos(infos, 'total'))).toEqual([
			'distance',
			'pace',
			'steps',
			'time',
		])
		expect(names(sortMetricInfos(infos, 'total', true))).toEqual([
			'pace',
			'distance',
			'steps',
			'time',
		])
	})
})

describe('describeMetricTotal', () => {
	it('gives the total its unit and names the results left out', async () => {
		const infos = metricInfos(await notes(), ['steps'], metricRuleOf({}))
		const total = (metric: string) =>
			describeMetricTotal(infos.find((info) => info.metric === metric)!)
		expect(total('time')).toEqual({ text: '—', title: null })
		expect(total('distance')).toEqual({
			text: '13 km',
			title: 'Leaves out 1 value in mi',
		})
		expect(total('steps')).toEqual({ text: '—', title: null })
	})
})

describe('yes/no metrics', () => {
	const checkNotes = async (lines: Record<string, string>) => {
		const index = new VaultTaskIndex(fakeVault(lines).source)
		await index.ensureBuilt()
		return metricInfos(index.notes(), [], metricRuleOf({}))
	}

	it('counts the yes answers out of the goal lines, without units', async () => {
		const [snacks] = (
			await checkNotes({
				'2026-08-01.md': '- [ ] Evening\n      [goal::snacks yes/no]',
				'2026-08-02.md': '- [ ] Evening\n      [goal::snacks no/no]',
				'2026-08-03.md': '- [ ] Evening\n      [goal::snacks yes/no]',
			})
		).filter((info) => info.kind === 'metric')
		expect(snacks).toMatchObject({ checkLines: 3, yesCount: 2, units: [] })
		expect(isCheckMetric(snacks!)).toBe(true)
		expect(describeMetricTotal(snacks!)).toEqual({
			text: '2 of 3 yes',
			title: null,
		})
	})

	it('is no yes/no metric once a number line uses its name', async () => {
		const [snacks] = (
			await checkNotes({
				'2026-08-01.md': '- [ ] Evening\n      [goal::snacks yes/no]',
				'2026-08-02.md': '- [ ] Evening\n      [goal::snacks 2/<0]',
			})
		).filter((info) => info.kind === 'metric')
		expect(isCheckMetric(snacks!)).toBe(false)
		expect(snacks).toMatchObject({ checkLines: 1, total: 2 })
	})
})

describe('totalShowsOptions', () => {
	it('previews the total of each option, in the current unit', async () => {
		const infos = metricInfos(
			await notes(),
			['steps'],
			// The rule set does not change what the options would give.
			metricRuleOf({ pace: { rule: 'max' } })
		)
		const previews = (metric: string) =>
			infos
				.filter((info) => info.kind === 'metric')
				.filter((info) => info.metric === metric)
				.flatMap(totalShowsOptions)
				.map((option) => option.preview)
		expect(previews('pace')).toEqual([
			'Default (average): 5.35 min/km',
			'Sum of results: 10.7 min/km',
			'Average result: 5.35 min/km',
			'Latest result: 5.2 min/km',
			'Lowest result: 5.2 min/km',
			'Highest result: 5.5 min/km',
		])
		// No result to combine: the labels alone.
		expect(previews('steps').slice(0, 2)).toEqual([
			'Default (sum)',
			'Sum of results',
		])
	})
})

describe('describeMetricTags', () => {
	it('counts the tags and the notes setting their goals', async () => {
		const infos = metricInfos(await notes(), [], metricRuleOf({}))
		expect(
			describeMetricTags(infos.find((info) => info.kind === 'time')!)
		).toBe('2 tags with a time goal, on 2 notes: #sport, #work')
	})
})
