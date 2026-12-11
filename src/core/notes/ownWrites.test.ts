import { describe, expect, it } from 'vitest'
import { OwnWrites } from './ownWrites'

const NOTE = '2026-12-11.md'

describe('OwnWrites', () => {
	it('knows a content the plugin wrote, once', () => {
		const writes = new OwnWrites()
		writes.expect(NOTE, '- [ ] Run\n')
		expect(writes.take(NOTE, '- [ ] Run\n')).toBe(true)
		expect(writes.take(NOTE, '- [ ] Run\n')).toBe(false)
	})

	it('takes a content written elsewhere for a change from outside', () => {
		const writes = new OwnWrites()
		writes.expect(NOTE, '- [ ] Run\n')
		expect(writes.take(NOTE, '- [ ] Read\n')).toBe(false)
		expect(writes.take('2026-12-10.md', '- [ ] Run\n')).toBe(false)
	})

	it('knows the first of two writes reported after the second was made', () => {
		const writes = new OwnWrites()
		const ended =
			'---\nday_end: 2026-12-11T00:01:00\n---\n' +
			'- [ ] Games\n' +
			'      [clock::2026-12-11T00:00:00--2026-12-11T00:01:00]\n'
		const ticked =
			'---\nday_end: 2026-12-11T00:01:00\n---\n' +
			'- [x] Games\n' +
			'      [clock::2026-12-11T00:00:00--2026-12-11T00:01:00]\n'
		writes.expect(NOTE, ended)
		writes.expect(NOTE, ticked)
		expect(writes.take(NOTE, ended)).toBe(true)
		expect(writes.take(NOTE, ticked)).toBe(true)
	})

	it('forgets the earlier writes once a later one is reported', () => {
		const writes = new OwnWrites()
		writes.expect(NOTE, '- [ ] Run\n')
		writes.expect(NOTE, '- [ ] Read\n')
		expect(writes.take(NOTE, '- [ ] Read\n')).toBe(true)
		expect(writes.take(NOTE, '- [ ] Run\n')).toBe(false)
	})

	it('keeps only the last writes of a note never reported', () => {
		const writes = new OwnWrites()
		for (let i = 1; i <= 9; i++) writes.expect(NOTE, `- [ ] Task ${i}\n`)
		expect(writes.take(NOTE, '- [ ] Task 1\n')).toBe(false)
		expect(writes.take(NOTE, '- [ ] Task 2\n')).toBe(true)
	})

	it('forgets the writes of a note', () => {
		const writes = new OwnWrites()
		writes.expect(NOTE, '- [ ] Run\n')
		writes.forget(NOTE)
		expect(writes.take(NOTE, '- [ ] Run\n')).toBe(false)
	})
})
