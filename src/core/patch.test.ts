import { describe, expect, it } from 'vitest'
import { applyPatch, makePatch } from './patch'

const lines = (...text: string[]) => text.join('\n')

const before = lines(
	'---',
	'day_start: 2026-11-30T08:00:00',
	'---',
	'- [ ] Email #work',
	'  - [clock::2026-11-30T09:00:00--]',
	'- [ ] Deep work #work',
	'',
	'Notes of the day'
)
const after = lines(
	'---',
	'day_start: 2026-11-30T08:00:00',
	'---',
	'- [ ] Email #work',
	'  - [clock::2026-11-30T09:00:00--2026-11-30T10:42:00]',
	'- [ ] Deep work #work',
	'  - [clock::2026-11-30T10:42:00--]',
	'',
	'Notes of the day'
)

describe('applyPatch', () => {
	it('undoes and redoes a write on the note it left', () => {
		const patch = makePatch(before, after)
		expect(applyPatch(after, patch, 'reverse')).toBe(before)
		expect(applyPatch(before, patch, 'forward')).toBe(after)
	})

	it('keeps edits made elsewhere in the note since', () => {
		const patch = makePatch(before, after)
		const edited = after
			.replace('Notes of the day', 'Notes of the day, longer')
			.replace('---\n- [ ] Email', '---\n# Morning\n- [ ] Email')
		expect(applyPatch(edited, patch, 'reverse')).toBe(
			before
				.replace('Notes of the day', 'Notes of the day, longer')
				.replace('---\n- [ ] Email', '---\n# Morning\n- [ ] Email')
		)
	})

	it('still finds lines whose neighbours were edited', () => {
		const patch = makePatch(before, after)
		const edited = after.replace(
			'- [ ] Deep work #work',
			'- [x] Deep work #work'
		)
		expect(applyPatch(edited, patch, 'reverse')).toBe(
			lines(
				'---',
				'day_start: 2026-11-30T08:00:00',
				'---',
				'- [ ] Email #work',
				'  - [clock::2026-11-30T09:00:00--]',
				'- [x] Deep work #work',
				'',
				'Notes of the day'
			)
		)
	})

	it('refuses once a line it changed was edited since', () => {
		const patch = makePatch(before, after)
		const edited = after.replace('T10:42:00--]', 'T10:45:00--]')
		expect(applyPatch(edited, patch, 'reverse')).toBeNull()
	})

	it('picks the copy of a repeated line nearest to where it was written', () => {
		const original = lines('- [ ] A', '- [ ] B', '- [ ] A', '- [ ] C')
		const written = lines(
			'- [ ] A',
			'- [ ] B',
			'- [ ] A',
			'  - [clock::x--y]',
			'- [ ] C'
		)
		const patch = makePatch(original, written)
		const edited = lines(
			'- [ ] A',
			'  - [clock::x--y]',
			'- [ ] B',
			'- [ ] A',
			'  - [clock::x--y]',
			'- [ ] C'
		)
		expect(applyPatch(edited, patch, 'reverse')).toBe(
			lines('- [ ] A', '  - [clock::x--y]', '- [ ] B', '- [ ] A', '- [ ] C')
		)
	})

	it('puts back a removed line between its neighbours', () => {
		const original = lines(
			'- [ ] A',
			'  - [clock::1--2]',
			'  - [clock::3--4]',
			'- [ ] B'
		)
		const written = lines('- [ ] A', '  - [clock::3--4]', '- [ ] B')
		const patch = makePatch(original, written)
		const edited = lines('Intro', '', '- [ ] A', '  - [clock::3--4]', '- [ ] B')
		expect(applyPatch(edited, patch, 'reverse')).toBe(
			lines(
				'Intro',
				'',
				'- [ ] A',
				'  - [clock::1--2]',
				'  - [clock::3--4]',
				'- [ ] B'
			)
		)
	})

	it('refuses to put back a line once nothing around it is left', () => {
		const original = lines('- [ ] A', '  - [clock::1--2]', '- [ ] B')
		const written = lines('- [ ] A', '- [ ] B')
		const patch = makePatch(original, written)
		expect(applyPatch(lines('- [ ] C'), patch, 'reverse')).toBeNull()
	})

	it('undoes several changes of one write, even far apart', () => {
		const original = lines('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h')
		const written = lines('a', 'B', 'c', 'd', 'e', 'f', 'g', 'H', 'i')
		const patch = makePatch(original, written)
		expect(patch).toHaveLength(2)
		const edited = lines('a', 'B', 'c', 'new', 'd', 'e', 'f', 'g', 'H', 'i')
		expect(applyPatch(edited, patch, 'reverse')).toBe(
			lines('a', 'b', 'c', 'new', 'd', 'e', 'f', 'g', 'h')
		)
	})

	it('empties a note back to the template it was created with', () => {
		const patch = makePatch('', lines('- [ ] Email', '  - [clock::1--]'))
		expect(
			applyPatch(lines('- [ ] Email', '  - [clock::1--]'), patch, 'reverse')
		).toBe('')
	})
})
