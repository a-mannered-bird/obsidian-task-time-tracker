import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { goalCrossings, goalStates, noteGoalCards } from './goalCrossings'
import {
	alertSound,
	DEFAULT_TYPE_SOUNDS,
	readGoalSounds,
	readTypeSounds,
	soundSections,
} from './goalSounds'

const date = new Date(2026, 7, 16)
const noon = new Date(2026, 7, 16, 12)

function crossings(before: string[], after: string[]) {
	const cards = (lines: string[]) =>
		noteGoalCards(
			{ date, dayEnd: null, tasks: parseTasks(lines), tagGoals: [] },
			noon
		)
	return goalCrossings(goalStates(cards(before)), cards(after))
}

// Reading reaches its target while snacks go over their limit.
const both = crossings(
	[
		'- [ ] Read',
		'      [goal::pages 20/30]',
		'- [ ] Snacks',
		'      [goal::cookies 2/<2]',
	],
	[
		'- [ ] Read',
		'      [goal::pages 30/30]',
		'- [ ] Snacks',
		'      [goal::cookies 3/<2]',
	]
)

describe('alertSound', () => {
	it('plays the sound chosen for the type crossed', () => {
		const reached = crossings(
			['- [ ] Read', '      [goal::pages 20/30]'],
			['- [ ] Read', '      [goal::pages 30/30]']
		)
		expect(
			alertSound(
				reached,
				false,
				{ ...DEFAULT_TYPE_SOUNDS, reached: 'harp' },
				[]
			)
		).toBe('harp')
	})

	it('lets the warning win over a success', () => {
		expect(alertSound(both, false, DEFAULT_TYPE_SOUNDS, [])).toBe(
			'falling-notes'
		)
	})

	it('plays the success when the warning is muted', () => {
		const sounds = { ...DEFAULT_TYPE_SOUNDS, over: 'none' as const }
		expect(alertSound(both, false, sounds, [])).toBe('chime')
	})

	it('plays nothing when every crossed type is muted', () => {
		const sounds = {
			...DEFAULT_TYPE_SOUNDS,
			over: 'none' as const,
			reached: 'none' as const,
		}
		expect(alertSound(both, false, sounds, [])).toBe(null)
	})

	it('leaves the sound to the celebration, or to the goals when it has none', () => {
		expect(alertSound(both, true, DEFAULT_TYPE_SOUNDS, [])).toBe(null)
		expect(
			alertSound(
				both,
				true,
				{ ...DEFAULT_TYPE_SOUNDS, celebration: 'none' },
				[]
			)
		).toBe('falling-notes')
	})
})

describe("alertSound with goals' own sounds", () => {
	const snacks = both[0]!.card.key
	const read = both[1]!.card.key

	it("plays a goal's own sound, even when its type is muted", () => {
		const reached = crossings(
			['- [ ] Read', '      [goal::pages 20/30]'],
			['- [ ] Read', '      [goal::pages 30/30]']
		)
		const own = [{ key: read, sound: 'harp' as const }]
		expect(alertSound(reached, false, DEFAULT_TYPE_SOUNDS, own)).toBe('harp')
		const muted = { ...DEFAULT_TYPE_SOUNDS, reached: 'none' as const }
		expect(alertSound(reached, false, muted, own)).toBe('harp')
	})

	it('never lets a muted goal silence another', () => {
		const own = [{ key: snacks, sound: 'none' as const }]
		expect(alertSound(both, false, DEFAULT_TYPE_SOUNDS, own)).toBe('chime')
	})

	it('prefers a goal with its own sound over one following its type', () => {
		const two = crossings(
			[
				'- [ ] Read',
				'      [goal::pages 20/30]',
				'- [ ] Write',
				'      [goal::words 100/500]',
			],
			[
				'- [ ] Read',
				'      [goal::pages 30/30]',
				'- [ ] Write',
				'      [goal::words 500/500]',
			]
		)
		const write = two[1]!.card.key
		const own = [{ key: write, sound: 'coin' as const }]
		expect(alertSound(two, false, DEFAULT_TYPE_SOUNDS, own)).toBe('coin')
	})

	it("leaves the sound to the celebration, a goal's own included", () => {
		const own = [{ key: read, sound: 'harp' as const }]
		const sounds = { ...DEFAULT_TYPE_SOUNDS, over: 'none' as const }
		expect(alertSound(both, true, sounds, own)).toBe(null)
	})
})

describe('readGoalSounds', () => {
	it('keeps the valid entries and drops unknown sounds', () => {
		const key = { taskName: 'Read', metric: 'pages', unit: '' }
		expect(
			readGoalSounds([
				{ key, sound: 'gong' },
				{ key, sound: 'kazoo' },
				{ key: { taskName: 'Read' }, sound: 'gong' },
			])
		).toEqual([{ key, sound: 'gong' }])
		expect(readGoalSounds(undefined)).toEqual([])
	})
})

describe('readTypeSounds', () => {
	it('keeps the sounds saved and resets unknown or missing ones', () => {
		expect(readTypeSounds({ reached: 'gong', over: 'kazoo' })).toEqual({
			reached: 'gong',
			over: 'falling-notes',
			celebration: 'fanfare',
		})
		expect(readTypeSounds(undefined)).toEqual(DEFAULT_TYPE_SOUNDS)
	})
})

describe('soundSections', () => {
	it("lists the type's own group first, with its default marked", () => {
		const sections = soundSections('over')
		expect(sections.map((section) => section.title)).toEqual([
			'Warning',
			'Success',
			'Celebration',
		])
		const marked = sections
			.flatMap((section) => section.sounds)
			.filter((sound) => sound.isDefault)
		expect(marked.map((sound) => sound.sound)).toEqual(['falling-notes'])
	})
})
