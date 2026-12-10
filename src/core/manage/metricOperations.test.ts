import { describe, expect, it } from 'vitest'
import { fakeVault } from 'test/fakeVault'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { metricRuleOf } from 'core/goals/goalStyle'
import {
	editMetricsInNote,
	editMetricsInVault,
	mergeKindsProblem,
	metricNameProblem,
	previewMetricEdit,
	unitProblem,
	type MetricOperation,
} from './metricOperations'
import { VaultTaskIndex } from 'core/index/vaultTaskIndex'
import { plainNoticeText } from 'core/model/noticeText'

const NOTE = [
	'- [ ] Run',
	'      [goal::km 3/5 km]',
	'      [goal::pace 5,2/<6 min/km]',
	'      [goal::distance 5/10 km]',
	'      [clock::2026-08-01T07:00:00--2026-08-01T07:30:00]',
	'- [ ] Bike',
	'      [goal::km 20 km]',
	'- [ ] Swim',
	'      [goal::km 1/2 mi]',
	'      [goal::distance 1/2 km]',
].join('\n')

const mergeKm: MetricOperation = {
	kind: 'consolidate',
	sources: ['km'],
	target: 'distance',
	ruleOf: defaultAggregationRuleOf,
}

describe('editMetricsInNote', () => {
	it('merges a metric into another, combining the lines in the same unit', () => {
		const result = editMetricsInNote(NOTE, mergeKm)
		expect(result.content).toBe(
			[
				'- [ ] Run',
				'      [goal::pace 5,2/<6 min/km]',
				// The target's line stays in place and sums both: 5 + 3, 10 + 5.
				'      [goal::distance 8/15 km]',
				'      [clock::2026-08-01T07:00:00--2026-08-01T07:30:00]',
				'- [ ] Bike',
				'      [goal::distance 20 km]',
				'- [ ] Swim',
				// Miles and kilometres do not combine: both lines stay.
				'      [goal::distance 1/2 mi]',
				'      [goal::distance 1/2 km]',
			].join('\n')
		)
		expect(result).toMatchObject({ changedGoalLines: 4, combinedGoalLines: 2 })
		// Idempotent: nothing is left to merge.
		expect(editMetricsInNote(result.content, mergeKm).changed).toBe(false)
	})

	it("keeps each period's line, the day's result on the shortest", () => {
		const { content } = editMetricsInNote(
			[
				'- [ ] Run',
				'      [goal::km 3 km]',
				'      [goal::km /20 km @week]',
				'      [goal::distance 5/30 km @week]',
			].join('\n'),
			mergeKm
		)
		// The weekly lines combine; the 5 on the weekly line joins the day's 3.
		expect(content).toBe(
			[
				'- [ ] Run',
				'      [goal::distance 8 km]',
				'      [goal::distance /50 km @week]',
			].join('\n')
		)
	})

	it("combines with the target metric's rule", () => {
		const { content } = editMetricsInNote(NOTE, {
			...mergeKm,
			ruleOf: metricRuleOf({ distance: { rule: 'max' }, km: { rule: 'sum' } }),
		})
		expect(content.split('\n')[2]).toBe('      [goal::distance 5/10 km]')
	})

	it('renames onto a name with a digit, keeping the decimal comma', () => {
		const { content } = editMetricsInNote(NOTE, {
			...mergeKm,
			sources: ['pace'],
			target: '5k pace',
		})
		expect(content.split('\n')[2]).toBe('      [goal::5k pace: 5,2/<6 min/km]')
	})

	it('deletes every goal line of the metrics', () => {
		const result = editMetricsInNote(NOTE, { kind: 'delete', metrics: ['km'] })
		expect(result.content).toBe(
			[
				'- [ ] Run',
				'      [goal::pace 5,2/<6 min/km]',
				'      [goal::distance 5/10 km]',
				'      [clock::2026-08-01T07:00:00--2026-08-01T07:30:00]',
				'- [ ] Bike',
				'- [ ] Swim',
				'      [goal::distance 1/2 km]',
			].join('\n')
		)
		expect(result.changedGoalLines).toBe(3)
	})

	it('changes the unit of the chosen units only, never the values', () => {
		const result = editMetricsInNote(NOTE, {
			kind: 'changeUnit',
			metric: 'km',
			fromUnits: ['mi'],
			toUnit: 'km',
			ruleOf: defaultAggregationRuleOf,
		})
		expect(result.content.split('\n')[8]).toBe('      [goal::km 1/2 km]')
		expect(result.changedGoalLines).toBe(1)
	})

	it('combines the lines a unit change leaves in the same unit', () => {
		const note = [
			'- [ ] Swim',
			'      [goal::laps 10/20 lengths]',
			'      [goal::laps 4/10 laps]',
		].join('\n')
		const result = editMetricsInNote(note, {
			kind: 'changeUnit',
			metric: 'laps',
			fromUnits: ['lengths'],
			toUnit: 'laps',
			ruleOf: defaultAggregationRuleOf,
		})
		// The line already in laps survives: 10 + 4, 20 + 10.
		expect(result.content).toBe(
			['- [ ] Swim', '      [goal::laps 14/30 laps]'].join('\n')
		)
		expect(result.combinedGoalLines).toBe(2)
	})
})

describe('metric operations across the vault', () => {
	async function setup() {
		const fake = fakeVault({
			'2026-08-01.md': NOTE,
			'2026-08-02.md': ['- [ ] Run', '      [goal::km /5 km]'].join('\n'),
			'2026-08-03.md': ['- [ ] Run', '      [goal::distance /10 km]'].join(
				'\n'
			),
		})
		const index = new VaultTaskIndex(fake.source)
		await index.ensureBuilt()
		return { ...fake, index }
	}

	it('previews from the index and runs over the notes holding a source', async () => {
		const { index, vault, read } = await setup()
		expect(previewMetricEdit(index, mergeKm)).toEqual({
			notes: 2,
			goalLines: 5,
			combinedGoalLines: 2,
			notesCombiningGoals: 1,
		})
		const report = await editMetricsInVault(vault, index, mergeKm)
		expect(report.changedPaths).toEqual(['2026-08-01.md', '2026-08-02.md'])
		expect(read('2026-08-02.md')).toBe(
			['- [ ] Run', '      [goal::distance /5 km]'].join('\n')
		)
	})
})

describe('yes/no metrics', () => {
	const notes = {
		'2026-08-01.md': [
			'- [ ] Evening',
			'      [goal::snacks yes/no]',
			'      [goal::sweets no/no]',
			'      [goal::cookies 2/<0]',
		].join('\n'),
		'2026-08-02.md': [
			'- [ ] Evening',
			'      [goal::sweets /no]',
			'- [ ] Late',
			'      [goal::snacks /no]',
		].join('\n'),
	}

	it('merges yes/no goals as yes if either says yes', () => {
		const merge: MetricOperation = {
			kind: 'consolidate',
			sources: ['sweets'],
			target: 'snacks',
			ruleOf: defaultAggregationRuleOf,
		}
		expect(editMetricsInNote(notes['2026-08-01.md'], merge).content).toBe(
			[
				'- [ ] Evening',
				// A slip on either line is a slip.
				'      [goal::snacks yes/no]',
				'      [goal::cookies 2/<0]',
			].join('\n')
		)
	})

	it('deletes yes/no goal lines', () => {
		expect(
			editMetricsInNote(notes['2026-08-02.md'], {
				kind: 'delete',
				metrics: ['sweets'],
			}).content
		).toBe(
			['- [ ] Evening', '- [ ] Late', '      [goal::snacks /no]'].join('\n')
		)
	})

	it('refuses to merge a yes/no metric with a number metric', async () => {
		const index = new VaultTaskIndex(fakeVault(notes).source)
		await index.ensureBuilt()
		expect(mergeKindsProblem(index, ['sweets'], 'snacks')).toBeNull()
		expect(
			plainNoticeText(mergeKindsProblem(index, ['cookies'], 'snacks')!)
		).toBe(
			'⚠️ "snacks" is a yes/no goal and "cookies" a number goal: they cannot be merged.'
		)
	})
})

describe('metricNameProblem', () => {
	it('accepts the names a goal line reads back, digits included', () => {
		expect(metricNameProblem('distance')).toBeNull()
		expect(metricNameProblem('5k pace')).toBeNull()
	})

	it('refuses an empty name, the time goals’ name and what a line cannot hold', () => {
		for (const name of [' ', 'time', 'a:b', 'km/h', 'a]', 'b<', 'say no']) {
			expect(metricNameProblem(name)).not.toBeNull()
		}
	})
})

describe('unitProblem', () => {
	it('accepts the units a goal line reads back, none included', () => {
		for (const unit of ['km', 'min/km', 'pages read', '']) {
			expect(unitProblem(unit)).toBeNull()
		}
	})

	it('refuses units the parser would read as values', () => {
		for (const unit of ['5k', '/h', '<kg', 'a]']) {
			expect(unitProblem(unit)).not.toBeNull()
		}
	})
})
