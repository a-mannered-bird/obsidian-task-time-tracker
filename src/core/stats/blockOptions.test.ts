import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import {
	compareMode,
	defaultBlock,
	defaultSeries,
	formatBlock,
	hasComments,
	readBlock,
	seriesLimit,
	type BlockOptions,
} from './blockOptions'

const read = (...lines: string[]) => readBlock(parse(lines.join('\n')))

function options(...lines: string[]): BlockOptions {
	const block = read(...lines)
	if (block.status !== 'ok') throw new Error(JSON.stringify(block))
	return block.options
}

function errors(...lines: string[]): string[] {
	const block = read(...lines)
	return block.status === 'errors' ? block.errors : []
}

describe('readBlock', () => {
	it('reads the short form as a block of one series', () => {
		expect(
			options(
				'chart: line',
				'range: last-8-weeks',
				'by: 2 weeks',
				'measure: speed',
				'of: Study / cards',
				'when: with Walk dog'
			)
		).toEqual({
			...defaultBlock('line'),
			range: 'last-8-weeks',
			by: { count: 2, unit: 'week' },
			series: [
				{
					...defaultSeries('speed'),
					of: ['Study / cards'],
					when: { kind: 'with', name: 'Walk dog' },
				},
			],
		})
	})

	it('gives each series what is written above them, unless it says otherwise', () => {
		const { series } = options(
			'chart: line',
			"of: '#work'",
			'measure: time',
			'series:',
			'  - show: average',
			'  - measure: estimate',
			"  - of: ['#sport', Email]"
		)
		expect(series).toEqual([
			{ ...defaultSeries('time'), of: ['#work'], show: 'average' },
			{ ...defaultSeries('estimate'), of: ['#work'] },
			{ ...defaultSeries('time'), of: ['#sport', 'Email'] },
		])
	})

	it('shares nothing a measure has no use for', () => {
		const { series } = options(
			'chart: column',
			"of: '#work'",
			'when: alone',
			'series:',
			'  - measure: time',
			'  - measure: unlogged'
		)
		expect(series[1]).toEqual(defaultSeries('unlogged'))
	})

	it('tells an old block and an empty one from a wrong one', () => {
		expect(read('range: this-month', 'groupBy: tag').status).toBe('old')
		expect(read('range: last-7-days').status).toBe('old')
		expect(readBlock(null).status).toBe('empty')
		expect(errors('just text')).toEqual(['Expected `key: value` lines.'])
	})

	it('drops a figure that is already the usual one', () => {
		expect(options('measure: time', 'show: total').series[0]!.show).toBeNull()
	})

	it('says what each wrong value should be', () => {
		expect(errors('chart: gauge')).toEqual([
			'chart: expected column, line, number or table, got "gauge".',
		])
		expect(errors('chart: line', 'by: 2 hours')).toEqual([
			'by: "2 hours" is not a step. Write day, week, month or year, or a number of them, like 2 days.',
		])
		expect(errors('chart: line', 'measure: result', 'of: Run')).toEqual([
			'of: "Run" is not a goal. Write the task, a slash and the goal, like Run / distance.',
		])
		expect(errors('chart: line', 'colour: red')).toEqual([
			'Unknown option "colour".',
		])
	})

	it('names the series at fault', () => {
		expect(
			errors(
				'chart: line',
				'series:',
				'  - measure: time',
				'  - measure: tme'
			)[0]
		).toMatch(/^series 2, measure: expected time, estimate/)
	})

	it('explains a tag written without quotes, which YAML reads as a comment', () => {
		expect(errors('chart: line', 'measure: time', 'of: #work')).toEqual([
			'of: empty; put a tag or a color starting with # in quotes.',
		])
	})

	it('says what is wrong with each other option', () => {
		const line = (option: string) => errors('chart: line', option)[0]
		expect(line('range: last-week-end')).toMatch(
			/^range: "last-week-end" is not/
		)
		expect(line('panels: 2')).toBe('panels: expected true or false.')
		expect(line('lines: [mean]')).toBe(
			'lines: expected target, average, median or highest, got "mean".'
		)
		expect(line('top: none')).toBe('top: expected a whole number, or all.')
		expect(line('of: { a: 1 }')).toBe('of: expected a name or a list of names.')
		expect(line('title: [a]')).toBe('title: expected a single value.')
		expect(line('style: grouped')).toBe(
			'style: expected straight or smooth on a line chart.'
		)
		expect(errors('chart: number', 'style: smooth')).toEqual([
			'style: a number has none.',
		])
		expect(line('when: sometimes')).toBe(
			'when: expected alone, shared, or with and a task or tag, got "sometimes".'
		)
		expect(errors('chart: line', 'series: none')).toEqual([
			'series: expected a list of `- measure: …` entries.',
		])
		expect(
			errors('chart: line', 'series:', '  - measure: time', '    by: day')
		).toEqual(['series 1, unknown option "by".'])
	})

	it('says what a measure cannot follow', () => {
		expect(errors('measure: result', 'of: each task')).toEqual([
			'of: result is of goals: write each goal.',
		])
		expect(errors('measure: time', 'of: each goal')).toEqual([
			'of: time is of tasks or tags, not goals.',
		])
		expect(errors('measure: result')).toEqual([
			'of: name a goal for result, like Run / distance.',
		])
		expect(errors('measure: unlogged', 'of: Email')).toEqual([
			'of: unlogged is about the whole day, not a task or a tag.',
		])
		expect(errors('measure: active days', 'show: average')).toEqual([
			'show: active days has a single figure.',
		])
	})

	it('keeps what it could read, for the editor to start from', () => {
		const read = readBlock(parse('chart: line\nmeasure: tme\ntop: 3'))
		expect(read).toMatchObject({
			status: 'errors',
			options: { chart: 'line', top: 3, series: [{ measure: 'time' }] },
		})
	})

	it('refuses what cannot work', () => {
		expect(errors('chart: number', 'by: week')).toEqual([
			'by: a number shows the whole range, so it has no steps.',
		])
		expect(errors('chart: line', 'measure: share')).toEqual([
			'measure: share is only a column of a table without steps.',
		])
		expect(
			errors('chart: column', 'style: stacked', 'measure: day start')
		).toEqual(['style: day start cannot be stacked, as it does not add up.'])
		expect(errors('chart: line', 'measure: estimate', 'when: alone')).toEqual([
			'when: estimate cannot be limited.',
		])
		expect(errors('chart: line', 'measure: accuracy', 'show: average')).toEqual(
			['show: expected median, highest or lowest for accuracy, got "average".']
		)
		expect(errors('measure: speed', 'of: perfect days')).toEqual([
			'of: perfect days are only met or a streak.',
		])
	})
})

describe('formatBlock', () => {
	const roundTrip = (block: BlockOptions) =>
		readBlock(parse(formatBlock(block)))

	it('writes a single series in the short form, without defaults', () => {
		expect(formatBlock(defaultBlock('column'))).toBe(
			[
				'chart: column',
				'range: this-week',
				'measure: time',
				'of: each task',
			].join('\n')
		)
	})

	it('writes what the series share once, above them', () => {
		const block: BlockOptions = {
			...defaultBlock('line'),
			by: { count: 1, unit: 'week' },
			series: [
				{ ...defaultSeries('time'), of: ['#work'] },
				{ ...defaultSeries('estimate'), of: ['#work'], color: '#ff8800' },
			],
			levels: ['average'],
		}
		expect(formatBlock(block)).toBe(
			[
				'chart: line',
				'range: this-week',
				'by: week',
				"of: '#work'",
				'series:',
				'  - measure: time',
				'  - measure: estimate',
				"    color: '#ff8800'",
				'lines: average',
			].join('\n')
		)
		expect(roundTrip(block)).toEqual({ status: 'ok', options: block })
	})

	it('keeps on its series what the others lack', () => {
		const block: BlockOptions = {
			...defaultBlock('line'),
			series: [
				{
					...defaultSeries('speed'),
					of: ['Study / cards'],
					when: { kind: 'alone' },
				},
				{ ...defaultSeries('speed'), of: ['Study / cards'] },
			],
		}
		expect(roundTrip(block)).toEqual({ status: 'ok', options: block })
	})

	it('reads back names YAML would take for something else', () => {
		const names = [
			'yes',
			'2026',
			"Bob's: plan",
			'a, b [c]',
			'- dash',
			'#tag',
			'Write #1 draft',
			'null',
			'Run / 5k',
			'1.5',
			' ',
		].map((name) => name.trim() || 'x')
		const block: BlockOptions = {
			...defaultBlock('table'),
			title: 'Yes: "really" #1',
			series: [{ ...defaultSeries('time'), of: names }],
			compare: 'none',
			top: 'all',
			skipEmptyDays: true,
			sort: { column: 'time', descending: false },
		}
		expect(roundTrip(block)).toEqual({ status: 'ok', options: block })
	})

	it('keeps a table of steps, automatic or not', () => {
		const block = { ...defaultBlock('table'), timeSheet: true }
		expect(formatBlock(block)).toContain('by: auto')
		expect(roundTrip(block)).toEqual({ status: 'ok', options: block })
	})
})

describe('defaults that follow the chart', () => {
	it('compares numbers and tables with usual, charts with nothing', () => {
		expect(compareMode(defaultBlock('number'))).toBe('usual')
		expect(compareMode(defaultBlock('table'))).toBe('usual')
		expect(compareMode(defaultBlock('line'))).toBe('none')
		expect(compareMode({ ...defaultBlock('table'), timeSheet: true })).toBe(
			'none'
		)
	})

	it('draws seven series, and every row of a table', () => {
		expect(seriesLimit(defaultBlock('column'))).toBe(7)
		expect(seriesLimit(defaultBlock('table'))).toBeNull()
		expect(seriesLimit({ chart: 'column', top: 'all' })).toBeNull()
		expect(seriesLimit({ chart: 'table', top: 3 })).toBe(3)
	})
})

describe('hasComments', () => {
	it('finds a comment, not a tag in quotes', () => {
		expect(hasComments("of: '#work' # my job")).toBe(true)
		expect(hasComments('# weekly')).toBe(true)
		expect(hasComments('of: [\'#work\', "#sport"]')).toBe(false)
	})
})
