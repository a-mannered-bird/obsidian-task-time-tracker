import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import {
	august,
	dayNote,
	noteOn,
	noteSource,
	statsContext,
} from 'test/statsNotes'
import type { DailyLog } from 'core/notes/dailyLogs'
import { plainLine } from 'core/model/richText'
import { readBlock, type BlockOptions } from './blockOptions'
import { nextSort, type TableModel } from './figures'
import {
	loadComparison,
	loadPeriod,
	statsView,
	type StatsContext,
	type StatsView,
} from './loadStats'

function block(...lines: string[]): BlockOptions {
	const read = readBlock(parse(lines.join('\n')))
	if (read.status !== 'ok') throw new Error(JSON.stringify(read))
	return read.options
}

/** What a block shows, its comparison loaded. */
async function show(
	logs: DailyLog[],
	options: BlockOptions,
	{
		now = august(20, 20, 0),
		offset = 0,
		...rest
	}: Partial<StatsContext> & { offset?: number } = {}
): Promise<StatsView> {
	const context = { ...statsContext(now), ...rest }
	const source = noteSource(logs)
	const period = await loadPeriod(source, options, offset, context)
	if (!period) throw new Error('no note')
	const comparison = await loadComparison(
		source,
		options,
		offset,
		period.range,
		context
	)
	return statsView(
		options,
		period,
		comparison?.status === 'ready' ? comparison.baseline : null,
		context
	)
}

async function chart(...args: Parameters<typeof show>) {
	const { content, ...view } = await show(...args)
	if (content.kind !== 'chart') throw new Error(content.kind)
	return { ...view, ...content.chart }
}

const texts = (table: TableModel) =>
	table.rows.map(({ cells }) => cells.map(({ text }) => text))

async function table(...args: Parameters<typeof show>) {
	const { content } = await show(...args)
	if (content.kind !== 'table') throw new Error(content.kind)
	return content.table
}

const work = [
	dayNote(3, [
		'- [ ] Deep work #work',
		'      clock: 09:00 - 11:00',
		'- [ ] Email #work',
		'      clock: 10:30 - 11:30',
	]),
	dayNote(4, [
		'- [ ] Deep work #work',
		'      clock: 09:00 - 10:00',
		'- [ ] Run #sport',
		'      clock: 18:00 - 18:30',
	]),
]
const RANGE = 'range: 2026-08-03..2026-08-05'

describe('columns', () => {
	it('stacks the tasks, the biggest first, with the time shared and covered', async () => {
		const view = await chart(
			work,
			block('chart: column', RANGE, 'measure: time', 'of: each task')
		)
		expect(view.stacked).toBe(true)
		expect(
			view.series.map(({ label, values, shared }) => [label, values, shared])
		).toEqual([
			['Deep work', [120, 60, 0], [30, 0, 0]],
			['Email', [60, 0, 0], [30, 0, 0]],
			['Run', [0, 30, 0], [0, 0, 0]],
		])
		// 09:00 to 11:30 on the 3rd: 2h 30m covered of 3h counted.
		expect(view.covered).toEqual([150, 90, 0])
	})

	it('has no covered mark when nothing ran together', async () => {
		const view = await chart(
			work,
			block('chart: column', RANGE, "of: ['#work', '#sport']")
		)
		expect(view.covered).toBeNull()
	})

	it('sets different measures side by side unless asked to stack them', async () => {
		const lines = [
			'chart: column',
			RANGE,
			"of: '#work'",
			'series:',
			'  - measure: time',
			'  - measure: estimate',
		]
		expect((await chart(work, block(...lines))).stacked).toBe(false)
		expect((await chart(work, block(...lines, 'style: stacked'))).stacked).toBe(
			true
		)
	})

	it('folds the tasks past the limit into Other', async () => {
		const view = await chart(
			work,
			block('chart: column', RANGE, 'of: each task', 'top: 1')
		)
		expect(view.series.map(({ label, values }) => [label, values])).toEqual([
			['Deep work', [120, 60, 0]],
			['Other', [60, 30, 0]],
		])
	})

	it('keeps to the tasks of a tag, or the tags of a task', async () => {
		const labels = async (of: string) =>
			(
				await chart(work, block('chart: column', RANGE, `of: '${of}'`))
			).series.map(({ label }) => label)
		expect(await labels('each task in #work')).toEqual(['Deep work', 'Email'])
		expect(await labels('each tag in Run')).toEqual(['#sport'])
	})
})

describe('lines', () => {
	it('gives each unit its own scale, or the one written', async () => {
		const logs = [
			dayNote(3, [
				'- [x] Run',
				'      goal: distance 8 km',
				'      clock: 09:00 - 10:00',
			]),
		]
		const view = await chart(
			logs,
			block(
				'chart: line',
				RANGE,
				'series:',
				'  - measure: time',
				'    of: Run',
				'    scale: 0..3h',
				'  - measure: result',
				'    of: Run / distance'
			)
		)
		expect(view.series.map(({ label }) => label)).toEqual([
			'Run · time',
			'Run · distance · result',
		])
		expect(view.scales.get('duration')?.to).toBe(180)
		expect(view.scales.get('number km')?.to).toBe(8)
		// No result is a gap, no time a zero.
		expect(view.series.map(({ values }) => values)).toEqual([
			[60, 0, 0],
			[8, null, null],
		])
	})

	it('says when a scale does not fit its unit', async () => {
		const view = await chart(
			work,
			block('chart: line', RANGE, "of: '#work'", 'scale: 0..10')
		)
		expect(view.problems).toEqual([
			'scale: "0..10" does not fit. Write its two ends, like 0..3h.',
		])
	})

	it('draws the levels, a day still running left out of the average', async () => {
		const logs = [
			dayNote(3, [
				'- [ ] Read',
				'      goal: 1h',
				'      clock: 09:00 - 11:00',
			]),
			dayNote(4, [
				'- [ ] Read',
				'      goal: 1h',
				'      clock: 09:00 - 10:00',
			]),
			dayNote(5, [
				'- [ ] Read',
				'      goal: 2h',
				'      clock: 09:00 - 09:10',
			]),
		]
		const view = await chart(
			logs,
			block(
				'chart: line',
				RANGE,
				'of: Read',
				'lines: [average, target, highest]'
			),
			{ now: august(5, 12, 0) }
		)
		expect(view.levels.map(({ level, value }) => [level, value])).toEqual([
			['average', 90],
			['target', 60],
			['highest', 120],
		])
		expect(view.levels[0]!.label).toBe('Average · 1h 30m')
	})

	it('names what has no data in the period', async () => {
		const view = await show(
			work,
			block('chart: line', RANGE, 'measure: result', 'of: Run / distance')
		)
		expect(view.empty).toBe(true)
		expect(view.drawn.missing).toEqual(['Run / distance'])
	})
})

describe('comparisons', () => {
	const week = (monday: number, minutes: number) =>
		dayNote(monday, [
			'- [ ] Read',
			`      clock: 09:00 - ${String(9 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
		])

	it('draws the steps of the period before behind the shown ones', async () => {
		const view = await chart(
			[week(3, 60), week(10, 90)],
			block('chart: line', 'range: this-week', 'of: Read', 'compare: previous'),
			{ now: august(12, 12, 0) }
		)
		expect(view.series[0]).toMatchObject({
			values: [90, 0, 0],
			before: [60, 0, 0],
		})
	})

	it('averages the last weeks with time logged into usual', async () => {
		// The week of the 10th has no clock, so usual is the 27 July and 3
		// August ones: 1h 30m and 30m.
		const logs = [
			noteOn(new Date(2026, 6, 27), [
				'- [ ] Read',
				'      clock: 09:00 - 10:30',
			]),
			week(3, 30),
			dayNote(10, ['- [ ] Read']),
			week(17, 120),
		]
		const { content } = await show(
			logs,
			block('chart: number', 'range: this-week', 'of: Read'),
			{ now: august(18, 12, 0) }
		)
		if (content.kind !== 'number') throw new Error()
		const [tile] = content.tiles
		expect(tile).toMatchObject({
			value: '2h 00m',
			change: { text: '▲ 1h 00m · +100% vs usual', tone: 'neutral' },
		})
		expect(tile!.change!.tooltip.map(plainLine)).toEqual([
			'1h 00m, the average of 2 weeks',
		])
	})

	it('compares with the same dates a year earlier', async () => {
		const logs = [
			noteOn(new Date(2025, 7, 4), [
				'- [ ] Read',
				'      clock: 09:00 - 10:00',
			]),
			week(4, 30),
		]
		const { content } = await show(
			logs,
			block(
				'chart: number',
				'range: 2026-08-01..2026-08-09',
				'of: Read',
				'compare: last-year'
			)
		)
		expect(content).toMatchObject({
			tiles: [{ change: { text: '▼ 30m · −50% vs last year' } }],
		})
	})

	it('has nothing to compare the first period or all with', async () => {
		const context = statsContext(august(5, 12, 0))
		const reason = async (range: string) => {
			const comparison = await loadComparison(
				noteSource(work),
				block('chart: number', `range: ${range}`),
				0,
				{ start: august(3), end: august(5) },
				context
			)
			return comparison?.status === 'unavailable' ? comparison.reason : null
		}
		expect(await reason('this-week')).toBe('No earlier data')
		expect(await reason('all')).toBe('Nothing to compare all with')
	})

	it('calls a change good only when a goal says which way is better', async () => {
		const read = (day: number, end: string, goal: string) =>
			dayNote(day, ['- [ ] Phone', goal, `      clock: 09:00 - ${end}`])
		const tone = async (goal: string) => {
			const { content } = await show(
				[read(3, '11:00', goal), read(10, '10:00', goal)],
				block('chart: number', 'range: this-week', 'of: Phone'),
				{ now: august(16, 12, 0) }
			)
			return content.kind === 'number' ? content.tiles[0]!.change!.tone : null
		}
		expect(await tone('      goal: <1h')).toBe('good')
		expect(await tone('      goal: 1h')).toBe('neutral')
	})
})

describe('tables', () => {
	const columns = [
		'of: each task',
		'series:',
		'  - measure: time',
		'  - measure: share',
		'  - measure: overlap',
	]

	it('has a row per task and a column per measure, time at once counted once in the total', async () => {
		const model = await table(
			work,
			block('chart: table', RANGE, ...columns, 'compare: none')
		)
		expect(model.columns.map(({ label }) => label)).toEqual([
			'Task',
			'Time',
			'Share',
			'Overlap',
		])
		expect(texts(model)).toEqual([
			['Deep work', '3h 00m', '75%', '17%'],
			['Email', '1h 00m', '25%', '50%'],
			['Run', '30m', '13%', '0%'],
		])
		expect(model.footer?.map(({ text }) => text)).toEqual([
			'Total',
			'4h 00m',
			'',
			'',
		])
		expect(model.footer?.[1]?.tooltip?.map(plainLine)).toEqual([
			'Time at once counts once: the rows add up to 4h 30m, 30m of it shared.',
		])
		expect(model.rows[0]!.cells[3]!.tooltip?.map(plainLine)).toEqual([
			'with Email · 30m',
		])
	})

	it('splits a speed by how the days were spent', async () => {
		const study = (day: number, cards: number, walked: boolean) =>
			dayNote(day, [
				'- [x] Study',
				`      goal: cards ${cards}`,
				'      clock: 09:00 - 10:00',
				...(walked ? ['- [x] Walk dog', '      clock: 09:00 - 10:00'] : []),
			])
		const model = await table(
			[study(3, 100, false), study(4, 50, true)],
			block(
				'chart: table',
				RANGE,
				'measure: speed',
				'of: Study / cards',
				'compare: none'
			)
		)
		expect(model.rows[0]!.cells[1]!).toMatchObject({ text: '75 cards/h' })
		expect(model.rows[0]!.cells[1]!.tooltip?.map(plainLine)).toEqual([
			'100 cards/h on days you focused on this task alone (1 day)',
			'50 cards/h on days you mainly did it alongside "Walk dog" (1 day)',
		])
	})

	it('sorts by the column kept in the block', async () => {
		const model = await table(
			work,
			block(
				'chart: table',
				RANGE,
				...columns,
				'compare: none',
				'sort: overlap, highest first'
			)
		)
		expect(model.rows.map(({ id }) => id)).toEqual([
			'Email',
			'Deep work',
			'Run',
		])
	})

	it('shows the goals of the period, a weekly one judged whole', async () => {
		const logs = [
			dayNote(3, ['- [ ] Run #sport', '      goal: distance 10/20 km @week']),
			dayNote(5, [
				'- [ ] Run #sport',
				'      goal: distance 12/20 km @week',
				'- [ ] Read',
				'      goal: pages 5/10',
			]),
		]
		const goals = [
			'series:',
			'  - measure: result',
			'  - measure: target',
			'  - measure: progress',
			'  - measure: met',
		]
		const model = await table(
			logs,
			block(
				'chart: table',
				'range: 2026-08-05..2026-08-05',
				'of: each goal',
				...goals,
				'compare: none'
			)
		)
		expect(texts(model).sort()).toEqual([
			['Read · pages', '5', '10', '50%', '0 of 1 day'],
			// The 5th alone recorded 12 km; the week made 22 of 20.
			['Run · distance per week', '12 km', '20 km', '110%', '1 of 1 week'],
		])
		const sport = await table(
			logs,
			block(
				'chart: table',
				RANGE,
				"of: 'each goal in #sport'",
				...goals,
				'compare: none'
			)
		)
		expect(sport.rows.map(({ id }) => id)).toEqual(['Run · distance per week'])
	})

	it('becomes a time sheet with steps as rows', async () => {
		const model = await table(
			work,
			block('chart: table', RANGE, 'by: day', "of: ['#work', '#sport']")
		)
		expect(model.columns.map(({ label }) => label)).toEqual([
			'Date',
			'#work',
			'#sport',
		])
		expect(texts(model).map((row) => row.slice(1))).toEqual([
			['2h 30m', '0m'],
			['1h 00m', '30m'],
			['0m', '0m'],
		])
		expect(model.footer?.map(({ text }) => text)).toEqual([
			'Whole period',
			'3h 30m',
			'30m',
		])
	})

	it('sorts numbers from the highest, names from the start, then turns', () => {
		const time = { id: 'time', label: 'Time', numeric: true }
		const name = { id: 'name', label: 'Task', numeric: false }
		const first = nextSort(null, time)
		expect(first).toEqual({ column: 'time', descending: true })
		expect(nextSort(first, time)).toEqual({ column: 'time', descending: false })
		expect(nextSort(first, name)).toEqual({ column: 'name', descending: false })
	})
})

describe('loadPeriod', () => {
	it('steps to other periods, and has nothing without a note', async () => {
		const context = statsContext(august(12, 12, 0))
		const options = block('chart: number', 'range: this-week')
		const before = await loadPeriod(noteSource(work), options, -1, context)
		expect(before?.range).toEqual({ start: august(3), end: august(9) })
		expect(before?.loggedDays).toBe(2)
		expect(
			await loadPeriod(
				noteSource([]),
				block('chart: number', 'range: all'),
				0,
				context
			)
		).toBeNull()
	})

	it('reads every note before for a streak', async () => {
		const logs = [3, 4, 5, 10].map((day) =>
			dayNote(day, ['- [ ] Read', '      goal: pages 9/9'])
		)
		const { content } = await show(
			logs,
			block(
				'chart: number',
				'range: this-week',
				'measure: streak',
				'of: Read / pages',
				'compare: none'
			),
			{ now: august(12, 12, 0) }
		)
		expect(content).toMatchObject({ tiles: [{ value: '4 days' }] })
	})
})
