import {
	crossingSound,
	type GoalCrossing,
	type GoalSound,
} from './goalCrossings'

/** What a sound is played for: a goal reached, a limit gone over, all goals reached. */
export type GoalSoundType = GoalSound | 'celebration'

export const GOAL_SOUND_TYPES: GoalSoundType[] = [
	'reached',
	'over',
	'celebration',
]

export const GOAL_SOUND_TYPE_NAMES: Record<GoalSoundType, string> = {
	reached: 'Goal reached',
	over: 'Over the limit',
	celebration: 'All goals reached',
}

export const BUILT_IN_SOUNDS = [
	'chime',
	'marimba',
	'harp',
	'level-up',
	'coin',
	'boxing-bell',
	'boxing-bell-2',
	'boxing-bell-3',
	'stamp',
	'fanfare',
	'ta-da',
	'victory-march',
	'arcade-win',
	'sunrise',
	'applause',
	'party-horn',
	'falling-notes',
	'buzzer',
	'gong',
	'referee-whistle',
	'submarine-alarm',
	'sad-trombone',
] as const

export type BuiltInSound = (typeof BUILT_IN_SOUNDS)[number]

export const BUILT_IN_SOUND_NAMES: Record<BuiltInSound, string> = {
	chime: 'Chime',
	marimba: 'Marimba',
	harp: 'Harp',
	'level-up': 'Level up',
	coin: 'Coin',
	'boxing-bell': 'Boxing bell',
	'boxing-bell-2': 'Boxing bell, 2 rings',
	'boxing-bell-3': 'Boxing bell, 3 rings',
	stamp: 'Stamp',
	fanfare: 'Fanfare',
	'ta-da': 'Ta-da',
	'victory-march': 'Victory march',
	'arcade-win': 'Arcade win',
	sunrise: 'Sunrise',
	applause: 'Applause',
	'party-horn': 'Party horn',
	'falling-notes': 'Falling notes',
	buzzer: 'Buzzer',
	gong: 'Gong',
	'referee-whistle': 'Referee whistle',
	'submarine-alarm': 'Submarine alarm',
	'sad-trombone': 'Sad trombone',
}

/** A type's sound: one of the built-in sounds, or none. */
export type SoundChoice = BuiltInSound | 'none'

export type TypeSounds = Record<GoalSoundType, SoundChoice>

export const DEFAULT_TYPE_SOUNDS: TypeSounds = {
	reached: 'chime',
	over: 'falling-notes',
	celebration: 'fanfare',
}

export function isBuiltInSound(value: unknown): value is BuiltInSound {
	return BUILT_IN_SOUNDS.some((sound) => sound === value)
}

function isSoundChoice(value: unknown): value is SoundChoice {
	return value === 'none' || isBuiltInSound(value)
}

/**
 * The type sounds as saved, each unknown or missing one at its default: a
 * sound removed by an update, or data from before the setting existed.
 */
export function readTypeSounds(saved: unknown): TypeSounds {
	if (typeof saved !== 'object' || saved === null) return DEFAULT_TYPE_SOUNDS
	const valid = (value: unknown, type: GoalSoundType) =>
		isSoundChoice(value) ? value : DEFAULT_TYPE_SOUNDS[type]
	return {
		reached: valid('reached' in saved ? saved.reached : null, 'reached'),
		over: valid('over' in saved ? saved.over : null, 'over'),
		celebration: valid(
			'celebration' in saved ? saved.celebration : null,
			'celebration'
		),
	}
}

export type SoundGroup = 'success' | 'celebration' | 'warning'

const SOUND_GROUPS: {
	group: SoundGroup
	title: string
	sounds: BuiltInSound[]
}[] = [
	{
		group: 'success',
		title: 'Success',
		sounds: [
			'chime',
			'marimba',
			'harp',
			'level-up',
			'coin',
			'boxing-bell',
			'boxing-bell-2',
			'boxing-bell-3',
			'stamp',
		],
	},
	{
		group: 'celebration',
		title: 'Celebration',
		sounds: [
			'fanfare',
			'ta-da',
			'victory-march',
			'arcade-win',
			'sunrise',
			'applause',
			'party-horn',
		],
	},
	{
		group: 'warning',
		title: 'Warning',
		sounds: [
			'falling-notes',
			'buzzer',
			'gong',
			'referee-whistle',
			'submarine-alarm',
			'sad-trombone',
		],
	},
]

const TYPE_GROUPS: Record<GoalSoundType, SoundGroup> = {
	reached: 'success',
	over: 'warning',
	celebration: 'celebration',
}

export type SoundSection = {
	title: string
	sounds: { sound: BuiltInSound; name: string; isDefault: boolean }[]
}

/**
 * The built-in sounds as a type's picker lists them: every sound, in its
 * group, the group made for the type first; its default sound marked.
 */
export function soundSections(type: GoalSoundType): SoundSection[] {
	const first = TYPE_GROUPS[type]
	const groups = [
		...SOUND_GROUPS.filter(({ group }) => group === first),
		...SOUND_GROUPS.filter(({ group }) => group !== first),
	]
	return groups.map(({ title, sounds }) => ({
		title,
		sounds: sounds.map((sound) => ({
			sound,
			name: BUILT_IN_SOUND_NAMES[sound],
			isDefault: DEFAULT_TYPE_SOUNDS[type] === sound,
		})),
	}))
}

export function soundChoiceName(choice: SoundChoice): string {
	return choice === 'none' ? 'No sound' : BUILT_IN_SOUND_NAMES[choice]
}

/**
 * The one sound a change of the note's goals plays, if any. The muted types
 * are left out first, so a success is heard when the limit gone over at the
 * same time has no sound. A celebration plays its own sound instead, unless
 * it has none: then the goals keep theirs, so the last success of the day
 * is not the only silent one.
 */
export function alertSound(
	crossings: GoalCrossing[],
	celebrates: boolean,
	sounds: TypeSounds
): BuiltInSound | null {
	if (celebrates && sounds.celebration !== 'none') return null
	const audible = crossings.filter(({ sound }) => sounds[sound] !== 'none')
	const type = crossingSound(audible)
	if (!type) return null
	const choice = sounds[type]
	return choice === 'none' ? null : choice
}
