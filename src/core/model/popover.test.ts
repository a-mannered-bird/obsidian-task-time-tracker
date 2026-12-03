import { describe, expect, it } from 'vitest'
import { popoverPlace } from './popover'

const bounds = { top: 100, bottom: 500 }

describe('popoverPlace', () => {
	it('opens below when it fits there, even with more room above', () => {
		expect(popoverPlace({ top: 320, bottom: 350 }, 150, bounds)).toEqual({
			side: 'below',
			room: 150,
		})
	})

	it('opens above a row at the bottom of the list', () => {
		expect(popoverPlace({ top: 460, bottom: 490 }, 150, bounds)).toEqual({
			side: 'above',
			room: 360,
		})
	})

	it('takes the side with more room when it fits on neither', () => {
		expect(popoverPlace({ top: 180, bottom: 210 }, 400, bounds)).toEqual({
			side: 'below',
			room: 290,
		})
		expect(popoverPlace({ top: 350, bottom: 380 }, 400, bounds)).toEqual({
			side: 'above',
			room: 250,
		})
	})
})
