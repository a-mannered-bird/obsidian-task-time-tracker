import { describe, expect, it } from 'vitest'
import {
	bulbHeight,
	glassShape,
	maxZoom,
	nowLine,
	resizedOffset,
	restoredOffset,
	savedOffset,
	type GlassAmounts,
} from './glassShape'
import { sliceContent } from './hourglass'

/** Five hours into a day of eight, with two hours to do. */
const amounts: GlassAmounts = {
	gone: 300,
	left: 180,
	need: 120,
	ended: false,
	ahead: false,
}

describe('glassShape', () => {
	it('gives both bulbs the whole day, to scale', () => {
		const shape = glassShape(amounts, 480, false)
		expect(shape).toMatchObject({ top: 480, bottom: 480, scale: 1 })
	})

	it('leaves the sand more room once compressed, in the same height', () => {
		const shape = glassShape(amounts, 480, true)
		expect(shape.top + shape.bottom).toBeCloseTo(2 * 480)
		expect(shape.scale).toBeGreaterThan(1.8)
		// Rows for the time gone and the hour free over the 2h to do, one for
		// the time left over the 5h spent.
		expect(shape.top - 120 * shape.scale).toBeCloseTo(48 + 26)
		expect(shape.bottom - 300 * shape.scale).toBeCloseTo(32)
	})

	it('holds the estimates that do not fit in the day', () => {
		const shape = glassShape({ ...amounts, need: 240 }, 480, true)
		expect(shape.top - 240 * shape.scale).toBeCloseTo(48)
	})

	it('does not fill the glass with the first minutes of a day', () => {
		const early = { gone: 5, left: 475, need: 10, ended: false, ahead: false }
		const shape = glassShape(early, 480, true)
		expect(shape.top + shape.bottom).toBeCloseTo(2 * 480)
		expect(15 * shape.scale).toBeLessThan(480 / 2)
	})

	it('keeps no row for the time gone of a day still to come', () => {
		const ahead = { gone: 0, left: 480, need: 240, ended: false, ahead: true }
		const shape = glassShape(ahead, 480, true)
		expect(shape.now).toBe(0)
		expect(shape.top - 240 * shape.scale).toBeCloseTo(26)
		// Unless some of it does not fit, which is told above the sand.
		const tight = glassShape({ ...ahead, need: 600 }, 480, true)
		expect(tight.top - 600 * tight.scale).toBeCloseTo(30)
	})

	it('keeps no row for the time left of a day that is over', () => {
		const over = { gone: 480, left: 0, need: 0, ended: true, ahead: false }
		const shape = glassShape(over, 480, true)
		expect(shape.bottom).toBeCloseTo(480 * shape.scale)
	})
})

describe('nowLine', () => {
	const shape = glassShape(amounts, 480, true)

	it('is pushed up by the sand of a longer estimate while it fits', () => {
		expect(nowLine(shape, amounts)).toBeCloseTo(48)
		const y = nowLine(shape, { left: 180, need: 175 })
		expect(y).toBeCloseTo(Math.max(0, shape.top - 175 * shape.scale))
	})

	it('stays at the time left once the sand goes past it', () => {
		const tight = glassShape({ ...amounts, need: 240 }, 480, true)
		expect(nowLine(tight, { left: 180, need: 240 })).toBeCloseTo(
			tight.top - 180 * tight.scale
		)
	})
})

describe('resizedOffset', () => {
	it('grows the bulbs only, the caps and the neck keeping their size', () => {
		const from = glassShape(amounts, 100, false)
		const to = glassShape(amounts, 200, false)
		// Bulbs of 100 doubled: cap 16, bulb to 116, neck to 220, bulb to 320.
		expect(resizedOffset(66, from, to)).toBeCloseTo(116)
		expect(resizedOffset(168, from, to)).toBeCloseTo(268)
		expect(resizedOffset(320, from, to)).toBeCloseTo(520)
	})

	it('finds the same sand once compressed', () => {
		const from = glassShape(amounts, 480, false)
		const to = glassShape(amounts, 480, true)
		// An hour over the floor of each bulb.
		expect(resizedOffset(16 + from.top - 60, from, to)).toBeCloseTo(
			16 + to.top - 60 * to.scale
		)
		const foot = 16 + 2 * 480 + 2 * 52
		expect(resizedOffset(foot - 60, from, to)).toBeCloseTo(foot - 60 * to.scale)
	})
})

describe('savedOffset', () => {
	const small = glassShape(amounts, 100, false)
	const tall = glassShape(amounts, 300, false)

	it('comes back to the same point of the hourglass at another size', () => {
		// Halfway down a top bulb of 100, under its cap of 16.
		const saved = savedOffset(66, amounts, small)
		expect(restoredOffset(saved, amounts, small)).toBeCloseTo(66)
		expect(restoredOffset(saved, amounts, tall)).toBeCloseTo(166)
	})

	it('comes back to the same point of a compressed one', () => {
		const shape = glassShape(amounts, 300, true)
		const saved = savedOffset(400, amounts, shape)
		expect(restoredOffset(saved, amounts, shape)).toBeCloseTo(400)
	})

	it('keeps the top of the hourglass at the top', () => {
		const saved = savedOffset(0, amounts, small)
		expect(restoredOffset(saved, amounts, tall)).toBe(0)
	})
})

describe('maxZoom', () => {
	it.each([false, true])(
		'lets a slice of a minute show its name on an 18-hour day (compressed: %s)',
		(compressed) => {
			const day = {
				gone: 480,
				left: 600,
				need: 300,
				ended: false,
				ahead: false,
			}
			const bulb = bulbHeight(500)
			const zoom = maxZoom(day, bulb, compressed)
			const { scale } = glassShape(day, bulb * zoom, compressed)
			expect(sliceContent(scale).kind).toBe('small')
		}
	)

	it('zooms at least 4 times on a short day', () => {
		const short = { gone: 10, left: 20, need: 0, ended: false, ahead: false }
		expect(maxZoom(short, bulbHeight(900), false)).toBe(4)
	})
})
