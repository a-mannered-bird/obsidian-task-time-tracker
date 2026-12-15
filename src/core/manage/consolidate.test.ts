import { describe, expect, it } from 'vitest'
import {
	consolidateTasks,
	extractLinesLeft,
	extractTaskBlocks,
	unionClocks,
} from './consolidate'

const NOTE_DAY = new Date(2026, 7, 3)

const at = (day: number, h: number, m = 0) => new Date(2026, 7, day, h, m, 0)

describe('consolidateTasks: rename (single source)', () => {
	it('rewrites the line in place, keeping tags, checkbox, goals and clocks', () => {
		const content = [
			'# Monday',
			'- [ ] Deep wok #project #focus',
			'  goal: 1.5h',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'      goal: <30m',
		].join('\n')
		const result = consolidateTasks(
			content,
			NOTE_DAY,
			['Deep wok'],
			'Deep work'
		)
		expect(result.changed).toBe(true)
		// The goal line moves over as written.
		expect(result.content.split('\n')).toEqual([
			'# Monday',
			'- [ ] Deep work #project #focus',
			'  goal: 1.5h',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'      goal: <30m',
		])
		expect(result.removedTaskLines).toBe(0)
		expect(result.removedClockLines).toBe(0)
		expect(result.combinedGoalLines).toBe(0)
	})

	it('leaves notes without the task untouched', () => {
		const content = '- [ ] Email\n      goal: <30m\n'
		const result = consolidateTasks(
			content,
			NOTE_DAY,
			['Deep wok'],
			'Deep work'
		)
		expect(result.changed).toBe(false)
		expect(result.content).toBe(content)
	})

	it('merges into an existing line of the target name (collision)', () => {
		const content = [
			'- [ ] Deep work #focus',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'- [x] Deep wok #project',
			'      goal: 2h',
			'      clock: 11:00 - 11:30',
		].join('\n')
		const result = consolidateTasks(
			content,
			NOTE_DAY,
			['Deep wok'],
			'Deep work'
		)
		// Survivor keeps its position and tags; ticked because a source was;
		// goals and clocks joined below it; the source block is gone.
		expect(result.content.split('\n')).toEqual([
			'- [x] Deep work #focus',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			'      clock: 11:00 - 11:30',
			'- [ ] Email',
		])
		expect(result.removedTaskLines).toBe(1)
		expect(result.removedClockLines).toBe(0)
	})
})

describe('consolidateTasks: merge (several sources)', () => {
	it('collects all sources under the first affected line when the target is absent', () => {
		const content = [
			'- [ ] Task A #project',
			'      goal: pages 4/10',
			'      clock: 09:00 - 09:30',
			'- [ ] Notes in between',
			'- [ ] Task B',
			'      clock: 10:00 - 10:15',
			'      goal: pages 2/10',
		].join('\n')
		const result = consolidateTasks(
			content,
			NOTE_DAY,
			['Task A', 'Task B'],
			'Task AB'
		)
		expect(result.content.split('\n')).toEqual([
			'- [ ] Task AB #project',
			'      goal: pages 6/20',
			'      clock: 09:00 - 09:30',
			'      clock: 10:00 - 10:15',
			'- [ ] Notes in between',
		])
		expect(result.combinedGoalLines).toBe(2)
		expect(result.removedTaskLines).toBe(1)
	})

	it('consolidates duplicate lines already sharing the target name', () => {
		const content = [
			'- [ ] Deep work',
			'      clock: 09:00 - 09:30',
			'- [ ] Deep work #dup',
			'      clock: 10:00 - 10:30',
		].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, [], 'Deep work')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Deep work',
			'      clock: 09:00 - 09:30',
			'      clock: 10:00 - 10:30',
		])
		expect(result.removedTaskLines).toBe(1)
	})
})

describe('consolidateTasks: goals', () => {
	const content = [
		'- [ ] Run #sport',
		'      clock: 07:00 - 07:30',
		'      goal: speed 10/12 km/h',
		'      goal: 1h',
		'- [ ] Jog',
		'      goal: <45m',
		'      goal: speed 12/12 km/h',
		'      goal: distance 3 mi',
		'      goal: 90',
		'      goal: weight 81.4/<80 kg',
		'      clock: 18:00 - 18:30',
		'- [ ] Run #sport',
		'      goal: distance 5/10 km',
	].join('\n')

	it("follows each metric's rule, keeps other units and malformed lines", () => {
		const result = consolidateTasks(
			content,
			NOTE_DAY,
			['Jog'],
			'Run',
			(metric) => (metric === 'speed' ? 'average' : 'sum')
		)
		// Speed averages (10 + 12) / 2; the limit on Jog's time keeps the
		// survivor's 1h; distance in mi stays apart from km. The survivor's
		// goals come first, then the other lines' in note order.
		expect(result.content.split('\n')).toEqual([
			'- [ ] Run #sport',
			'      goal: speed 11/12 km/h',
			'      goal: 1h',
			'      goal: distance 3 mi',
			'      goal: 90',
			'      goal: weight 81.4/<80 kg',
			'      goal: distance 5/10 km',
			'      clock: 07:00 - 07:30',
			'      clock: 18:00 - 18:30',
		])
		expect(result.combinedGoalLines).toBe(4)
	})

	it('lists every goal line of the task in its blocks', () => {
		expect(extractTaskBlocks(content, 'Jog')).toEqual(
			content.split('\n').slice(4, 11)
		)
	})
})

describe('consolidateTasks: clock union', () => {
	it('merges touching and overlapping clocks and counts the removals', () => {
		const content = [
			'- [ ] Task A',
			'      clock: 09:00 - 09:30',
			'- [ ] Task B',
			'      clock: 09:30 - 10:00',
			'      clock: 09:45 - 10:30',
		].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, ['Task B'], 'Task A')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Task A',
			'      clock: 09:00 - 10:30',
		])
		expect(result.removedClockLines).toBe(2)
	})

	it('drops zero-length clocks and counts them', () => {
		const content = [
			'- [ ] Task A',
			'      clock: 09:00 - 09:00',
			'      clock: 10:00 - 10:30',
		].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, [], 'Task A')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Task A',
			'      clock: 10:00 - 10:30',
		])
		expect(result.removedClockLines).toBe(1)
	})

	it('sorts merged clocks chronologically whatever the note order', () => {
		const content = [
			'- [ ] Task A',
			'      clock: 14:00 - 15:00',
			'- [ ] Task B',
			'      clock: 09:00 - 09:30',
		].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, ['Task B'], 'Task A')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Task A',
			'      clock: 09:00 - 09:30',
			'      clock: 14:00 - 15:00',
		])
	})

	it('keeps a running clock running from the earliest overlapping start', () => {
		const content = [
			'- [ ] Task A',
			'      clock: 09:00 - 10:00',
			'- [ ] Task B',
			'      clock: 09:30 - now',
		].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, ['Task B'], 'Task A')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Task A',
			'      clock: 09:00 - now',
		])
	})

	it('keeps closed clocks that end before the running one starts', () => {
		const content = [
			'- [ ] Task A',
			'      clock: 09:00 - 09:30',
			'- [ ] Task B',
			'      clock: 11:00 - now',
		].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, ['Task B'], 'Task A')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Task A',
			'      clock: 09:00 - 09:30',
			'      clock: 11:00 - now',
		])
	})
})

describe('unionClocks', () => {
	it('collapses two running clocks into one at the earliest start', () => {
		expect(
			unionClocks([
				{ start: at(3, 10), end: null },
				{ start: at(3, 9), end: null },
			])
		).toEqual([{ start: at(3, 9), end: null }])
	})

	it('absorbs a chain of intervals reached by the extending running clock', () => {
		// [8:00-9:00] touches [9:00-10:00], which overlaps the 9:30 running
		// clock: absorbing right to left pulls the start back to 8:00.
		expect(
			unionClocks([
				{ start: at(3, 8), end: at(3, 9) },
				{ start: at(3, 9), end: at(3, 10) },
				{ start: at(3, 9, 30), end: null },
			])
		).toEqual([{ start: at(3, 8), end: null }])
	})

	it('returns an empty union for no clocks', () => {
		expect(unionClocks([])).toEqual([])
	})
})

describe('consolidateTasks: formatting details', () => {
	it('reuses the survivor clock indent', () => {
		const content = [
			'- [ ] Task A',
			'  clock: 09:00 - 09:30',
			'- [ ] Task B',
			'      clock: 10:00 - 10:30',
		].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, ['Task B'], 'Task A')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Task A',
			'  clock: 09:00 - 09:30',
			'  clock: 10:00 - 10:30',
		])
	})

	it('reports no change when the target is already consolidated', () => {
		const content = ['- [ ] Task A', '      clock: 09:00 - 09:30'].join('\n')
		const result = consolidateTasks(content, NOTE_DAY, [], 'Task A')
		expect(result.changed).toBe(false)
		expect(result.content).toBe(content)
	})
})

describe('extractTaskBlocks', () => {
	it('returns the task lines with their clocks, before and after a join', () => {
		const content = [
			'# Monday',
			'- [ ] Deep work #focus',
			'      clock: 09:00 - 10:00',
			'      clock: 09:30 - 10:30',
			'- [ ] Email',
			'- [ ] Deep work',
			'      clock: 14:00 - 14:30',
		].join('\n')
		expect(extractTaskBlocks(content, 'Deep work')).toEqual([
			'- [ ] Deep work #focus',
			'      clock: 09:00 - 10:00',
			'      clock: 09:30 - 10:30',
			'- [ ] Deep work',
			'      clock: 14:00 - 14:30',
		])
		const joined = consolidateTasks(content, NOTE_DAY, [], 'Deep work').content
		expect(extractTaskBlocks(joined, 'Deep work')).toEqual([
			'- [ ] Deep work #focus',
			'      clock: 09:00 - 10:30',
			'      clock: 14:00 - 14:30',
		])
	})
})

describe('consolidateTasks: notes', () => {
	it('joins the notes of merged lines, the target first, each distinct one once', () => {
		const content = [
			'- [ ] Run #sport',
			'  note: Knee hurt',
			'  clock: 08:00 - 08:30',
			'- [ ] Jog',
			'      note: Rainy',
			'      note: slow',
			'- [ ] Running',
			'      note: Knee hurt',
		].join('\n')
		const result = consolidateTasks(
			content,
			NOTE_DAY,
			['Jog', 'Running'],
			'Run'
		)
		expect(result.content.split('\n')).toEqual([
			'- [ ] Run #sport',
			'  note: Knee hurt',
			'  note: Rainy',
			'  note: slow',
			'  clock: 08:00 - 08:30',
		])
		// Re-running finds one note line and nothing to join.
		expect(
			consolidateTasks(result.content, NOTE_DAY, ['Jog', 'Running'], 'Run')
				.changed
		).toBe(false)
	})

	it('carries a single note over as written', () => {
		const content = [
			'- [ ] Run',
			'- [ ] Jog',
			'   note: Good<br/>see [[Race plan]]',
			'   clock: 08:00 - 08:30',
		].join('\n')
		expect(
			consolidateTasks(content, NOTE_DAY, ['Jog'], 'Run').content.split('\n')
		).toEqual([
			'- [ ] Run',
			'   note: Good<br/>see [[Race plan]]',
			'      clock: 08:00 - 08:30',
		])
	})
})

describe('consolidateTasks: the user’s lines', () => {
	const content = [
		'- [ ] Jog',
		'      clock: 07:00 - 07:30',
		'    - rainy',
		'',
		'      bring a jacket',
		'- [ ] Run #sport',
		'    - new shoes',
		'      clock: 08:00 - 08:30',
		'      clock: 9h00',
		'- [ ] Email',
	].join('\n')

	it('leaves them where they are in a rename', () => {
		const renamed = consolidateTasks(content, NOTE_DAY, ['Run'], 'Running')
		expect(renamed.content).toBe(
			content.replace('- [ ] Run #sport', '- [ ] Running #sport')
		)
	})

	it('moves those of a task merged away under the survivor', () => {
		const merged = consolidateTasks(content, NOTE_DAY, ['Jog'], 'Run')
		expect(merged.content.split('\n')).toEqual([
			'- [ ] Run #sport',
			'    - new shoes',
			'      clock: 07:00 - 07:30',
			'      clock: 08:00 - 08:30',
			'      clock: 9h00',
			'    - rainy',
			'',
			'      bring a jacket',
			'- [ ] Email',
		])
		expect(
			consolidateTasks(merged.content, NOTE_DAY, ['Jog'], 'Run').changed
		).toBe(false)
	})

	it('indents them as the survivor’s when the task was nested', () => {
		const nested = [
			'- [ ] Run',
			'- Plans',
			'    - [ ] Jog',
			'        - rainy',
		].join('\n')
		expect(
			consolidateTasks(nested, NOTE_DAY, ['Jog'], 'Run').content.split('\n')
		).toEqual(['- [ ] Run', '    - rainy', '- Plans'])
	})

	it('tells merged clocks started in the same minute apart', () => {
		const started = [
			'- [ ] Run',
			'      clock: 09:00 - 09:00:20',
			'- [ ] Jog',
			'      clock: 09:00:45 - 09:30',
		].join('\n')
		expect(
			consolidateTasks(started, NOTE_DAY, ['Jog'], 'Run').content.split('\n')
		).toEqual([
			'- [ ] Run',
			'      clock: 09:00 - 09:00:20',
			'      clock: 09:00:45 - 09:30',
		])
	})
})

describe('extractLinesLeft', () => {
	it('shows what deleting the task leaves of its lines', () => {
		const content = [
			'- [ ] Run',
			'      clock: 08:00 - 08:30',
			'    - new shoes',
			'- [ ] Email',
		].join('\n')
		expect(extractLinesLeft(content, 'Run')).toEqual([
			'- Run',
			'    - new shoes',
		])
		expect(extractLinesLeft(content, 'Email')).toEqual([])
	})
})

describe('consolidateTasks: planned slots', () => {
	const content = [
		'- [ ] Report',
		'      plan: 09:00 - 10:00',
		'      plan: 2h',
		'      clock: 09:20 - 11:15',
		'- [ ] Reprot',
		'      plan: 14:00 - 15:00',
		'      plan: 09:30 - 11:00',
		'      plan: soon',
		'      plan: 15:00 - 15:30',
	].join('\n')

	it('joins those that overlap or touch in a merge, above the clocks', () => {
		const result = consolidateTasks(content, NOTE_DAY, ['Reprot'], 'Report')
		expect(result.content.split('\n')).toEqual([
			'- [ ] Report',
			'      plan: 09:00 - 11:00',
			'      plan: 2h',
			'      plan: 14:00 - 15:30',
			'      clock: 09:20 - 11:15',
			'      plan: soon',
		])
		expect(result.removedPlanLines).toBe(2)
	})

	it('moves them with a renamed task', () => {
		const result = consolidateTasks(
			'- [ ] Reprot\n  plan: 09:00 - 10:00\n  plan: 10:00 - 11:00',
			NOTE_DAY,
			['Reprot'],
			'Report'
		)
		expect(result.content).toBe('- [ ] Report\n  plan: 09:00 - 11:00')
	})

	it('keeps the plan as written when only clocks are joined', () => {
		const result = consolidateTasks(
			[
				'- [ ] Report',
				'      plan: 09:00 - 10:00',
				'      plan: 10:00 - 11:00',
				'      clock: 09:00 - 10:00',
				'      clock: 09:30 - 11:00',
			].join('\n'),
			NOTE_DAY,
			[],
			'Report'
		)
		expect(result.content.split('\n')).toEqual([
			'- [ ] Report',
			'      plan: 09:00 - 10:00',
			'      plan: 10:00 - 11:00',
			'      clock: 09:00 - 11:00',
		])
	})
})
