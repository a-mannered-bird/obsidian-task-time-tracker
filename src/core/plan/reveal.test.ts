import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { buildDayPlan } from './dayPlan'
import { hourglassLayout } from './hourglass'
import { revealStretch, stretchOf, type Stretch } from './reveal'

const DAY = new Date(2026, 11, 17)

const layout = hourglassLayout(
	buildDayPlan({
		day: DAY,
		now: new Date(2026, 11, 17, 12),
		tasks: parseTasks(
			[
				'- [ ] Read papers',
				'      estimate: 2h',
				'- [ ] Groceries',
				'      estimate: 30m',
				'- [ ] Email',
				'      estimate: 1h',
				'- [ ] Podcast',
				'      estimate: 30m',
				'      clock: 10:00 - 11:00',
			],
			DAY
		),
		tagGoals: [],
		dayStart: new Date(2026, 11, 17, 9),
		dayEnd: new Date(2026, 11, 17, 18),
		notes: [],
		rules: { weekStart: 'monday', ruleOf: defaultAggregationRuleOf },
		startOverride: null,
		endOverride: null,
		extendedEnd: null,
		ignored: new Map(),
		ignoredWarnings: [],
		review: false,
	})
)

describe('stretchOf', () => {
	it('finds a layer among those left to do', () => {
		expect(stretchOf(layout, ['Groceries'])).toEqual({
			bulb: 'top',
			from: 120,
			to: 150,
			thinnest: 30,
		})
	})

	it('spans several layers, and those between them', () => {
		expect(stretchOf(layout, ['Email', 'Read papers'])).toEqual({
			bulb: 'top',
			from: 0,
			to: 210,
			thinnest: 60,
		})
	})

	it('goes to the time spent when nothing is left of the estimate', () => {
		// Under the untracked time, which flows.
		expect(stretchOf(layout, ['Podcast'])).toEqual({
			bulb: 'bottom',
			from: 0,
			to: 60,
			thinnest: 60,
		})
	})

	it('finds nothing for a task without a layer', () => {
		expect(stretchOf(layout, ['Stretch'])).toBeNull()
	})
})

describe('revealStretch', () => {
	// At zoom 1, a minute is a pixel; the top bulb's floor is at 16 + 480.
	const room = {
		bulb: 480,
		amounts: { gone: 180, left: 300, need: 210, ended: false, ahead: false },
		compressed: false,
		maxZoom: 20,
		visible: 200,
	}
	const stretch = (from: number, to: number): Stretch => ({
		bulb: 'top',
		from,
		to,
		thinnest: to - from,
	})

	it('leaves the view alone when the layer is in sight and readable', () => {
		const view = { zoom: 1, scrollTop: 350 }
		expect(revealStretch(stretch(0, 60), view, room)).toBe(view)
	})

	it('scrolls a layer to the middle of what is in sight', () => {
		// From 436 to 496, so its middle at 466.
		expect(
			revealStretch(stretch(0, 60), { zoom: 1, scrollTop: 0 }, room)
		).toEqual({ zoom: 1, scrollTop: 366 })
	})

	it('zooms in on a layer too thin for its name and controls', () => {
		const { zoom } = revealStretch(
			stretch(0, 10),
			{ zoom: 1, scrollTop: 0 },
			room
		)
		expect(zoom).toBeCloseTo(3.1)
	})

	it('zooms out until the layer fits, margins included', () => {
		const { zoom, scrollTop } = revealStretch(
			stretch(0, 120),
			{ zoom: 3, scrollTop: 0 },
			room
		)
		expect(120 * zoom).toBeCloseTo(200 - 2 * 12)
		expect(scrollTop).toBeCloseTo(16 + 480 * zoom - 120 * zoom - 12)
	})

	it('shows the top of a layer too tall at the smallest zoom', () => {
		// 400 minutes at 0.6: 240 pixels, from 64 down.
		expect(
			revealStretch(stretch(0, 400), { zoom: 1, scrollTop: 0 }, room)
		).toEqual({ zoom: 0.6, scrollTop: 52 })
	})

	it('reaches the layers of the bottom bulb', () => {
		// Its floor is at 16 + 2 × 480 + 2 × 52: 1080.
		expect(
			revealStretch(
				{ ...stretch(0, 60), bulb: 'bottom' },
				{ zoom: 1, scrollTop: 0 },
				room
			)
		).toEqual({ zoom: 1, scrollTop: 950 })
	})

	it('finds the layers of a compressed hourglass', () => {
		// The 180 minutes gone and 210 to do share the 960 pixels of the bulbs
		// less the rows: 48 and 26 in the top one, 32 in the bottom one.
		const scale = (960 - 106) / 390
		const { zoom, scrollTop } = revealStretch(
			stretch(0, 60),
			{ zoom: 1, scrollTop: 0 },
			{ ...room, compressed: true }
		)
		expect(zoom).toBe(1)
		const middle = 16 + 48 + 26 + 210 * scale - 30 * scale
		expect(scrollTop).toBeCloseTo(middle - 100)
	})
})
