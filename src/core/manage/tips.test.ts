import { describe, expect, it } from 'vitest'
import { markTipSeen, orderTips, tipText, type Tip } from './tips'

const DESKTOP = { isMobile: false, isMacOS: true }
const PHONE = { isMobile: true, isMacOS: false }

const tips: Tip[] = [
	{ id: 'keys', text: 'Press Mod+Z.', desktopOnly: true },
	{ id: 'click', text: 'Click it.' },
	{ id: 'type', text: 'Type it.' },
]

const order = (seen: string[], device = DESKTOP) =>
	orderTips(seen, device, tips).map((tip) => tip.id)

describe('orderTips', () => {
	it('starts with the tips never seen, then the one seen the longest ago', () => {
		expect(order([])).toEqual(['keys', 'click', 'type'])
		expect(order(['click', 'keys'])).toEqual(['type', 'click', 'keys'])
		expect(order(['type', 'keys', 'click'])).toEqual(['type', 'keys', 'click'])
	})

	it('ignores ids it does not know', () => {
		expect(order(['dropped', 'keys'])).toEqual(['click', 'type', 'keys'])
	})

	it('skips the desktop tips on a phone', () => {
		expect(order(['click'], PHONE)).toEqual(['type', 'click'])
	})
})

describe('markTipSeen', () => {
	it('puts the tip last, once', () => {
		expect(markTipSeen(['keys', 'click'], 'keys')).toEqual(['click', 'keys'])
		expect(markTipSeen([], 'type')).toEqual(['type'])
	})
})

describe('tipText', () => {
	it("names the platform's key", () => {
		expect(tipText(tips[0]!, DESKTOP)).toBe('Press ⌘Z.')
		expect(tipText(tips[0]!, { ...DESKTOP, isMacOS: false })).toBe(
			'Press Ctrl+Z.'
		)
	})
})
