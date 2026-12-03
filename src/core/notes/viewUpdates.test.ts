import { describe, expect, it, vi } from 'vitest'
import { ViewUpdates } from './viewUpdates'

describe('ViewUpdates', () => {
	it('tells each change until unsubscribed', () => {
		const updates = new ViewUpdates()
		const listener = vi.fn()
		const unsubscribe = updates.onChange(listener)
		updates.notify()
		updates.notify()
		expect(listener).toHaveBeenCalledTimes(2)
		unsubscribe()
		updates.notify()
		expect(listener).toHaveBeenCalledTimes(2)
	})

	it('makes one call of the changes held back', () => {
		const updates = new ViewUpdates()
		const listener = vi.fn()
		updates.onChange(listener)
		const release = updates.hold()
		updates.notify()
		updates.notify()
		expect(listener).not.toHaveBeenCalled()
		release()
		expect(listener).toHaveBeenCalledTimes(1)
		updates.notify()
		expect(listener).toHaveBeenCalledTimes(2)
	})

	it('stays quiet when nothing changed meanwhile', () => {
		const updates = new ViewUpdates()
		const listener = vi.fn()
		updates.onChange(listener)
		updates.hold()()
		expect(listener).not.toHaveBeenCalled()
	})

	it('waits for every hold, each released once', () => {
		const updates = new ViewUpdates()
		const listener = vi.fn()
		updates.onChange(listener)
		const releaseFirst = updates.hold()
		const releaseSecond = updates.hold()
		updates.notify()
		releaseFirst()
		releaseFirst()
		expect(listener).not.toHaveBeenCalled()
		releaseSecond()
		expect(listener).toHaveBeenCalledTimes(1)
	})
})
