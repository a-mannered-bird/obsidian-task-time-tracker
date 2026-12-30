import { describe, expect, it } from 'vitest'
import { dayNote } from 'test/statsNotes'
import { defaultAggregationRuleOf } from 'core/model/goals'
import {
	defaultBlock,
	defaultSeries,
	readBlock,
	formatBlock,
} from './blockOptions'
import { defaultTitle } from './drawnSeries'
import {
	editorFields,
	lastRange,
	measureChoices,
	ofChoices,
	rangeKind,
	styleChoices,
	withAddedSeries,
	withChart,
	withCompare,
	withMeasure,
	withSeries,
	withTimeSheet,
} from './editor'
import { knownData, startingPoints } from './gallery'
import { rangeLabel } from './ranges'
import { parse } from 'yaml'

const notes = [
	dayNote(
		3,
		[
			'- [x] Study #learning',
			'      goal: cards 60/50',
			'      estimate: 1h',
			'      clock: 09:00 - 10:00',
			'- [x] Walk dog #home',
			'      clock: 09:30 - 10:30',
			'- [x] Run #sport',
			'      goal: distance /30 km @week',
			'      goal: pace 5.4/5.5 min/km',
			'      clock: 18:00 - 19:00',
		],
		{ tagGoals: ['#sport 2h @week'] }
	),
	dayNote(4, ['- [ ] Study #learning', '      goal: cards 10/50']),
]
const known = knownData(notes, defaultAggregationRuleOf)
const nothing = knownData([], defaultAggregationRuleOf)

describe('knownData', () => {
	it('lists what the notes hold, the most used first', () => {
		expect(known).toEqual({
			tasks: ['Study', 'Run', 'Walk dog'],
			tags: ['#learning', '#home', '#sport'],
			goals: [
				'Study / cards',
				'#sport / time @week',
				'Run / distance @week',
				'Run / pace',
			],
			numberGoals: ['Study / cards', 'Run / distance @week', 'Run / pace'],
			// A pace is averaged: it has no speed.
			speedGoals: ['Study / cards', 'Run / distance @week'],
			// The run had nothing else going on.
			sharedSpeedGoals: ['Study / cards'],
			hasEstimates: true,
			hasDayBounds: false,
		})
	})
})

describe('startingPoints', () => {
	it('leaves out what the notes have nothing for', () => {
		expect(startingPoints(nothing).map(({ id }) => id)).toEqual([
			'time-per-task',
			'total-time',
			'tasks-table',
		])
		expect(startingPoints(known).map(({ id }) => id)).not.toContain(
			'day-bounds'
		)
	})

	it('offers blocks that read back as they are', () => {
		for (const { block } of startingPoints({ ...known, hasDayBounds: true }))
			expect(readBlock(parse(formatBlock(block)))).toEqual({
				status: 'ok',
				options: block,
			})
	})
})

describe('changing the chart', () => {
	const table = startingPoints(known).find(({ id }) => id === 'tasks-table')!

	it('keeps the data, less the columns only a table has', () => {
		const line = withChart(table.block, 'line')
		expect(line.series).toEqual([
			{ ...defaultSeries('time'), of: ['each task'] },
		])
		const share = {
			...defaultBlock('table'),
			series: [defaultSeries('share')],
		}
		expect(withChart(share, 'line').series).toEqual([defaultSeries('time')])
	})

	it('drops the options the new chart has no use for', () => {
		const column = {
			...defaultBlock('column'),
			by: { count: 2, unit: 'week' as const },
			style: 'grouped' as const,
			levels: ['average' as const],
			panels: true,
		}
		expect(withChart(column, 'line')).toMatchObject({
			by: { count: 2, unit: 'week' },
			style: null,
			levels: ['average'],
			panels: true,
		})
		expect(withChart(column, 'number')).toMatchObject({
			by: null,
			levels: [],
			panels: false,
		})
		expect(withChart(column, 'column')).toBe(column)
	})

	it('turns a table into a time sheet and back', () => {
		const sheet = withTimeSheet(table.block, true)
		expect(sheet).toMatchObject({ timeSheet: true })
		expect(sheet.series.map(({ measure }) => measure)).toEqual(['time'])
		expect(
			withTimeSheet({ ...sheet, by: { count: 1, unit: 'week' } }, false).by
		).toBe(null)
	})
})

describe('changing a measure', () => {
	const work = { ...defaultSeries('time'), of: ['#work'], scale: '0..3h' }

	it('keeps what is followed while the measure fits it', () => {
		expect(
			withMeasure({ ...work, when: { kind: 'alone' } }, 'estimate', known)
		).toEqual({ ...defaultSeries('estimate'), of: ['#work'] })
	})

	it('starts on a goal, or on nothing, when it does not', () => {
		expect(withMeasure(work, 'result', known).of).toEqual(['Study / cards'])
		expect(withMeasure(work, 'result', nothing).of).toEqual(['each goal'])
		expect(withMeasure(work, 'unlogged', known).of).toEqual([])
	})

	it('moves a speed to a goal that has one', () => {
		const pace = { ...defaultSeries('result'), of: ['Run / pace'] }
		expect(withMeasure(pace, 'speed', known).of).toEqual(['Study / cards'])
		expect(withMeasure(pace, 'target', known).of).toEqual(['Run / pace'])
	})

	it('keeps a figure the new measure also has', () => {
		const highest = { ...work, show: 'highest' as const }
		expect(withMeasure(highest, 'estimate', known).show).toBe('highest')
		expect(withMeasure(highest, 'target', known).show).toBeNull()
	})

	it('adds the next measure of the same thing', () => {
		const one = withSeries(defaultBlock('column'), [work])
		const two = withAddedSeries(one, known)
		expect(two.series[1]).toEqual({
			...defaultSeries('estimate'),
			of: ['#work'],
		})
		expect(withAddedSeries({ ...one, series: [] }, known).series).toHaveLength(
			1
		)
	})
})

describe('what the editor offers', () => {
	it('says why a style or a measure is off', () => {
		const block = withSeries(defaultBlock('column'), [
			defaultSeries('accuracy'),
		])
		expect(styleChoices(block)).toEqual([
			{ value: 'stacked', label: 'Stacked', off: 'Accuracy does not add up' },
			{ value: 'grouped', label: 'Side by side', off: null },
		])
		expect(
			measureChoices(block).find(({ value }) => value === 'share')?.off
		).toBe('Only as a column of a table')
	})

	it('leaves a style its series no longer allow', () => {
		const stacked = { ...defaultBlock('column'), style: 'stacked' as const }
		expect(withSeries(stacked, [defaultSeries('day start')]).style).toBeNull()
	})

	it('writes a comparison only when it is not the usual one of the chart', () => {
		const table = defaultBlock('table')
		expect(withCompare(table, 'usual').compare).toBeNull()
		expect(withCompare(table, 'none').compare).toBe('none')
		expect(withCompare(defaultBlock('line'), 'none').compare).toBeNull()
	})

	it('shows the fields each chart has', () => {
		expect(editorFields(defaultBlock('number'))).toMatchObject({
			by: false,
			levels: false,
			scale: false,
			compare: true,
		})
		expect(editorFields(defaultBlock('line'))).toMatchObject({
			by: true,
			levels: true,
			panels: false,
			top: true,
		})
		expect(
			editorFields({ ...defaultBlock('table'), timeSheet: true }).compare
		).toBe(false)
	})

	it('offers names that fit the measure', () => {
		expect(ofChoices('time', known).slice(0, 4)).toEqual([
			'each task',
			'each tag',
			'#learning',
			'#home',
		])
		expect(ofChoices('streak', known)).toContain('perfect days')
		expect(ofChoices('result', known)).not.toContain('perfect days')
		expect(ofChoices('speed', known)).not.toContain('Run / pace')
		expect(ofChoices('unlogged', known)).toEqual([])
	})
})

describe('ranges in the editor', () => {
	it('tells and names each kind', () => {
		expect(
			['this-week', 'last-8-weeks', '2026-08-01..2026-08-16'].map((range) => [
				rangeKind(range),
				rangeLabel(range),
			])
		).toEqual([
			['preset', 'This week'],
			['last', 'Last 8 weeks'],
			['dates', '2026-08-01 to 2026-08-16'],
		])
		expect(lastRange(1, 'month')).toBe('last-1-month')
	})
})

describe('defaultTitle', () => {
	const title = (...series: Parameters<typeof withSeries>[1]) =>
		defaultTitle(withSeries(defaultBlock('line'), series))
	const of = (
		measure: Parameters<typeof defaultSeries>[0],
		...names: string[]
	) => ({
		...defaultSeries(measure),
		of: names,
	})

	it('says what the series have in common', () => {
		expect(title(of('time', 'each task'))).toBe('Time per task')
		expect(title(of('time', 'each task in #work'))).toBe(
			'Time per task in #work'
		)
		expect(title(of('time', '#work'), of('estimate', '#work'))).toBe(
			'Time and estimate · #work'
		)
		expect(title({ ...of('time', '#work'), when: { kind: 'alone' } })).toBe(
			'Time · #work, alone'
		)
		expect(title(of('time', '#work'), of('time', '#sport'))).toBe('Time')
	})

	it('names a table of many measures, and figures with nothing in common', () => {
		const goals = startingPoints(known).find(({ id }) => id === 'goals-table')!
		expect(defaultTitle(goals.block)).toBe('Goals')
		expect(
			defaultTitle(
				withSeries(defaultBlock('number'), [
					of('time', '#work'),
					of('streak', 'perfect days'),
				])
			)
		).toBe('This week')
	})
})
