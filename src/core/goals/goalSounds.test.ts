import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
import { parseTasks } from 'core/model/parser'
import { goalCrossings, goalStates, noteGoalCards } from './goalCrossings'
import {
	isKnownSound,
	alertSound,
	changeSound,
	customSoundName,
	DEFAULT_TYPE_SOUNDS,
	readCustomSounds,
	readGoalSounds,
	readTypeSounds,
	soundChoiceName,
	soundSections,
	typeSoundChain,
} from './goalSounds'

const NOTE_DAY = new Date(2026, 7, 16)

const date = new Date(2026, 7, 16)
const noon = new Date(2026, 7, 16, 12)

function crossings(before: string[], after: string[]) {
	const cards = (lines: string[]) =>
		noteGoalCards(
			{ date, dayEnd: null, tasks: parseTasks(lines, NOTE_DAY), tagGoals: [] },
			noon,
			NO_OTHER_NOTES
		)
	return goalCrossings(goalStates(cards(before)), cards(after))
}

// Reading reaches its target while snacks go over their limit.
const both = crossings(
	[
		'- [ ] Read',
		'      goal: pages 20/30',
		'- [ ] Snacks',
		'      goal: cookies 2/<2',
	],
	[
		'- [ ] Read',
		'      goal: pages 30/30',
		'- [ ] Snacks',
		'      goal: cookies 3/<2',
	]
)

describe('alertSound', () => {
	it('plays the sound chosen for the type crossed', () => {
		const reached = crossings(
			['- [ ] Read', '      goal: pages 20/30'],
			['- [ ] Read', '      goal: pages 30/30']
		)
		expect(
			alertSound(
				reached,
				false,
				{ ...DEFAULT_TYPE_SOUNDS, reached: 'harp' },
				[]
			)
		).toEqual(['harp'])
	})

	it('lets the warning win over a success', () => {
		expect(alertSound(both, false, DEFAULT_TYPE_SOUNDS, [])).toEqual([
			'falling-notes',
		])
	})

	it('plays the success when the warning is muted', () => {
		const sounds = { ...DEFAULT_TYPE_SOUNDS, over: 'none' as const }
		expect(alertSound(both, false, sounds, [])).toEqual(['chime'])
	})

	it('plays nothing when every crossed type is muted', () => {
		const sounds = {
			...DEFAULT_TYPE_SOUNDS,
			over: 'none' as const,
			reached: 'none' as const,
		}
		expect(alertSound(both, false, sounds, [])).toEqual([])
	})

	it('leaves the sound to the celebration, or to the goals when it has none', () => {
		expect(alertSound(both, true, DEFAULT_TYPE_SOUNDS, [])).toEqual([])
		expect(
			alertSound(
				both,
				true,
				{ ...DEFAULT_TYPE_SOUNDS, celebration: 'none' },
				[]
			)
		).toEqual(['falling-notes'])
	})
})

describe("alertSound with goals' own sounds", () => {
	const snacks = both[0]!.card.key
	const read = both[1]!.card.key

	it("plays a goal's own sound, even when its type is muted", () => {
		const reached = crossings(
			['- [ ] Read', '      goal: pages 20/30'],
			['- [ ] Read', '      goal: pages 30/30']
		)
		const own = [{ key: read, sound: 'harp' as const }]
		expect(alertSound(reached, false, DEFAULT_TYPE_SOUNDS, own)).toEqual([
			'harp',
		])
		const muted = { ...DEFAULT_TYPE_SOUNDS, reached: 'none' as const }
		expect(alertSound(reached, false, muted, own)).toEqual(['harp'])
	})

	it('never lets a muted goal silence another', () => {
		const own = [{ key: snacks, sound: 'none' as const }]
		expect(alertSound(both, false, DEFAULT_TYPE_SOUNDS, own)).toEqual(['chime'])
	})

	it('prefers a goal with its own sound over one following its type', () => {
		const two = crossings(
			[
				'- [ ] Read',
				'      goal: pages 20/30',
				'- [ ] Write',
				'      goal: words 100/500',
			],
			[
				'- [ ] Read',
				'      goal: pages 30/30',
				'- [ ] Write',
				'      goal: words 500/500',
			]
		)
		const write = two[1]!.card.key
		const own = [{ key: write, sound: 'coin' as const }]
		expect(alertSound(two, false, DEFAULT_TYPE_SOUNDS, own)).toEqual(['coin'])
	})

	it("leaves the sound to the celebration, a goal's own included", () => {
		const own = [{ key: read, sound: 'harp' as const }]
		const sounds = { ...DEFAULT_TYPE_SOUNDS, over: 'none' as const }
		expect(alertSound(both, true, sounds, own)).toEqual([])
	})
})

describe('readGoalSounds', () => {
	it('keeps the valid entries and drops unknown sounds', () => {
		const key = { taskName: 'Read', metric: 'pages', unit: '' }
		expect(
			readGoalSounds(
				[
					{ key, sound: 'gong' },
					{ key, sound: 'kazoo' },
					{ key: { taskName: 'Read' }, sound: 'gong' },
				],
				[]
			)
		).toEqual([{ key, sound: 'gong' }])
		expect(readGoalSounds(undefined, [])).toEqual([])
	})
})

describe('readTypeSounds', () => {
	it('keeps the sounds saved and resets unknown or missing ones', () => {
		expect(
			readTypeSounds(
				{ reached: 'gong', over: 'kazoo', 'limit-near': 'coin' },
				[]
			)
		).toEqual({
			reached: 'gong',
			over: 'falling-notes',
			celebration: 'fanfare',
			'almost-there': 'rising-pip',
			'limit-near': 'coin',
			'estimate-near': 'pinch-of-sand',
			'day-short': 'falling-sand',
		})
		expect(readTypeSounds(undefined, [])).toEqual(DEFAULT_TYPE_SOUNDS)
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

describe('custom sounds in the choices', () => {
	const ding = { id: 'custom:ding' as const, path: 'Sounds/Ding.mp3' }
	const reached = crossings(
		['- [ ] Read', '      goal: pages 20/30'],
		['- [ ] Read', '      goal: pages 30/30']
	)
	const read = reached[0]!.card.key

	it("falls back from a type's custom sound to its built-in default", () => {
		const sounds = { ...DEFAULT_TYPE_SOUNDS, reached: ding.id }
		expect(alertSound(reached, false, sounds, [])).toEqual([ding.id, 'chime'])
		expect(typeSoundChain('reached', sounds)).toEqual([ding.id, 'chime'])
	})

	it("falls back from a goal's custom sound to its type's, then the default", () => {
		const own = [{ key: read, sound: ding.id }]
		const harp = { ...DEFAULT_TYPE_SOUNDS, reached: 'harp' as const }
		expect(alertSound(reached, false, harp, own)).toEqual([ding.id, 'harp'])
		// A muted type has nothing to fall back to: the default plays.
		const muted = { ...DEFAULT_TYPE_SOUNDS, reached: 'none' as const }
		expect(alertSound(reached, false, muted, own)).toEqual([ding.id, 'chime'])
	})

	it('keeps the custom sounds still listed, and drops the others', () => {
		const saved = { reached: ding.id, over: 'custom:gone' }
		expect(readTypeSounds(saved, [ding])).toEqual({
			...DEFAULT_TYPE_SOUNDS,
			reached: ding.id,
		})
		const goals = [
			{ key: read, sound: ding.id },
			{ key: read, sound: 'custom:gone' },
		]
		expect(readGoalSounds(goals, [ding])).toEqual([
			{ key: read, sound: ding.id },
		])
		expect(
			readCustomSounds([
				ding,
				{ id: 'chime', path: 'a.mp3' },
				{ id: 'custom:x' },
			])
		).toEqual([ding])
	})

	it('names a custom sound after its file', () => {
		expect(soundChoiceName(ding.id, [ding])).toBe('Ding')
		expect(customSoundName({ path: 'a.b/Tada.final.wav' })).toBe('Tada.final')
	})
})

describe('isKnownSound', () => {
	it('knows the built-in sounds and the custom ones still listed', () => {
		const ding = { id: 'custom:ding' as const, path: 'Ding.mp3' }
		expect(isKnownSound('gong', [])).toBe(true)
		expect(isKnownSound('none', [])).toBe(true)
		expect(isKnownSound(ding.id, [ding])).toBe(true)
		expect(isKnownSound(ding.id, [])).toBe(false)
	})
})

describe('changeSound', () => {
	const silent = { sound: [], celebrates: false }

	it("plays the plan's warning before a goal's", () => {
		expect(changeSound(silent, ['pinch-of-sand'], ['double-tick'])).toEqual([
			'pinch-of-sand',
		])
		expect(changeSound(silent, [], ['double-tick'])).toEqual(['double-tick'])
	})

	it('plays a goal crossed before any warning', () => {
		expect(
			changeSound(
				{ sound: ['chime'], celebrates: false },
				['pinch-of-sand'],
				['double-tick']
			)
		).toEqual(['chime'])
		// The celebration plays its own sound, over which nothing may play.
		expect(
			changeSound({ sound: [], celebrates: true }, ['pinch-of-sand'], [])
		).toEqual([])
	})
})
