import type { Goal } from 'core/model/types/goals'
import { isLimit } from 'core/model/goals'
import {
	crossingSound,
	type GoalCrossing,
	type GoalSound,
} from './goalCrossings'
import { goalKeyId, isGoalKey, type GoalKey } from './goalEdits'

/** A time goal coming close: to its limit, or to its target. */
export type WarningSound = 'limit-near' | 'almost-there'

/** The plan running short: a task's estimate, or the day for all of them. */
export type PlanSound = 'estimate-near' | 'day-short'

/**
 * What a sound is played for: a goal reached, a limit gone over, all goals
 * reached, a goal coming close to either, the plan running short.
 */
export type GoalSoundType = GoalSound | 'celebration' | WarningSound | PlanSound

export const GOAL_SOUND_TYPES: GoalSoundType[] = [
	'reached',
	'over',
	'celebration',
	'almost-there',
	'limit-near',
	'estimate-near',
	'day-short',
]

export const GOAL_SOUND_TYPE_NAMES: Record<GoalSoundType, string> = {
	reached: 'Goal reached',
	over: 'Over the limit',
	celebration: 'All goals reached',
	'almost-there': 'Almost there',
	'limit-near': 'Limit near',
	'estimate-near': 'Estimate running out',
	'day-short': 'Day too short',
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
	'rising-pip',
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
	'double-tick',
	'pinch-of-sand',
	'falling-sand',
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
	'rising-pip': 'Rising pip',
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
	'double-tick': 'Double tick',
	'pinch-of-sand': 'Pinch of sand',
	'falling-sand': 'Falling sand',
}

/** An audio file of the vault, offered with the built-in sounds. */
export type CustomSound = { id: CustomSoundId; path: string }

/** Kept when the file moves or is replaced, so the choices using it stay. */
export type CustomSoundId = `custom:${string}`

export function isCustomSoundId(value: unknown): value is CustomSoundId {
	return typeof value === 'string' && value.startsWith('custom:')
}

/** The file name without its folder and extension. */
export function customSoundName(sound: Pick<CustomSound, 'path'>): string {
	const file = sound.path.slice(sound.path.lastIndexOf('/') + 1)
	const dot = file.lastIndexOf('.')
	return dot > 0 ? file.slice(0, dot) : file
}

export type PlayableSound = BuiltInSound | CustomSoundId

/** A type's or a goal's sound: a built-in one, a custom one, or none. */
export type SoundChoice = PlayableSound | 'none'

/**
 * A sound to play, then those to play instead if it cannot be: a custom
 * file missing or unplayable. Empty: silence.
 */
export type SoundChain = PlayableSound[]

export type TypeSounds = Record<GoalSoundType, SoundChoice>

export const DEFAULT_TYPE_SOUNDS: TypeSounds = {
	reached: 'chime',
	over: 'falling-notes',
	celebration: 'fanfare',
	'almost-there': 'rising-pip',
	'limit-near': 'double-tick',
	'estimate-near': 'pinch-of-sand',
	'day-short': 'falling-sand',
}

/** The type a goal plays: an "at most" goal only ever goes over. */
export function goalSoundType(goal: Goal): GoalSound {
	return isLimit(goal) ? 'over' : 'reached'
}

export function isBuiltInSound(value: unknown): value is BuiltInSound {
	return BUILT_IN_SOUNDS.some((sound) => sound === value)
}

/** A sound known now: a custom one must still be in the list. */
type KnownSound = (value: unknown) => value is SoundChoice

/** Whether a choice can still be made: a custom sound may have been removed since. */
export function isKnownSound(
	choice: SoundChoice,
	customSounds: CustomSound[]
): boolean {
	return knownSound(customSounds)(choice)
}

/** Whether the type is a warning's: chosen with it, not under Play sounds. */
export function isWarningSound(
	type: GoalSoundType
): type is WarningSound | PlanSound {
	return (
		type === 'limit-near' ||
		type === 'almost-there' ||
		type === 'estimate-near' ||
		type === 'day-short'
	)
}

function knownSound(customSounds: CustomSound[]): KnownSound {
	return (value): value is SoundChoice =>
		value === 'none' ||
		isBuiltInSound(value) ||
		customSounds.some(({ id }) => id === value)
}

/**
 * The type sounds as saved, each unknown or missing one at its default: a
 * sound removed by an update, a custom sound removed on another device, or
 * data from before the setting existed.
 */
export function readTypeSounds(
	saved: unknown,
	customSounds: CustomSound[]
): TypeSounds {
	if (typeof saved !== 'object' || saved === null) return DEFAULT_TYPE_SOUNDS
	const isKnown = knownSound(customSounds)
	const valid = (type: GoalSoundType): SoundChoice => {
		const value: unknown = type in saved ? Reflect.get(saved, type) : null
		return isKnown(value) ? value : DEFAULT_TYPE_SOUNDS[type]
	}
	return {
		reached: valid('reached'),
		over: valid('over'),
		celebration: valid('celebration'),
		'almost-there': valid('almost-there'),
		'limit-near': valid('limit-near'),
		'estimate-near': valid('estimate-near'),
		'day-short': valid('day-short'),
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
			'rising-pip',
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
			'double-tick',
			'pinch-of-sand',
			'falling-sand',
		],
	},
]

const TYPE_GROUPS: Record<GoalSoundType, SoundGroup> = {
	reached: 'success',
	over: 'warning',
	celebration: 'celebration',
	'almost-there': 'success',
	'limit-near': 'warning',
	'estimate-near': 'warning',
	'day-short': 'warning',
}

export type SoundSection = {
	title: string
	sounds: { sound: BuiltInSound; name: string; isDefault: boolean }[]
}

/**
 * The built-in sounds as a type's picker lists them: every sound, in its
 * group, the group made for the type first. The type's own default sound is
 * marked, unless `markDefault` is off: a goal's picker offers following its
 * type instead.
 */
export function soundSections(
	type: GoalSoundType,
	markDefault = true
): SoundSection[] {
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
			isDefault: markDefault && DEFAULT_TYPE_SOUNDS[type] === sound,
		})),
	}))
}

export function soundChoiceName(
	choice: SoundChoice,
	customSounds: CustomSound[]
): string {
	if (choice === 'none') return 'No sound'
	if (isBuiltInSound(choice)) return BUILT_IN_SOUND_NAMES[choice]
	const custom = customSounds.find(({ id }) => id === choice)
	return custom ? customSoundName(custom) : 'Unknown sound'
}

function isCustomSound(value: unknown): value is CustomSound {
	return (
		typeof value === 'object' &&
		value !== null &&
		'id' in value &&
		isCustomSoundId(value.id) &&
		'path' in value &&
		typeof value.path === 'string' &&
		value.path !== ''
	)
}

export function readCustomSounds(saved: unknown): CustomSound[] {
	return Array.isArray(saved) ? saved.filter(isCustomSound) : []
}

/** A goal's own sound, overriding its type's. */
export type GoalOwnSound = { key: GoalKey; sound: SoundChoice }

/** The goal's own sound; null when it follows its type. */
export function ownGoalSound(
	goalSounds: GoalOwnSound[],
	key: GoalKey
): SoundChoice | null {
	const id = goalKeyId(key)
	return goalSounds.find((entry) => goalKeyId(entry.key) === id)?.sound ?? null
}

/**
 * The goals' own sounds as saved, without those whose sound is unknown (a
 * sound removed by an update, a custom sound removed on another device):
 * they follow their type again.
 */
export function readGoalSounds(
	saved: unknown,
	customSounds: CustomSound[]
): GoalOwnSound[] {
	if (!Array.isArray(saved)) return []
	const isKnown = knownSound(customSounds)
	return saved.filter(
		(value: unknown): value is GoalOwnSound =>
			typeof value === 'object' &&
			value !== null &&
			'key' in value &&
			isGoalKey(value.key) &&
			'sound' in value &&
			isKnown(value.sound)
	)
}

/** A task's own sound for its estimate running out, overriding the general one. */
export type TaskOwnSound = { name: string; sound: SoundChoice }

/** The task's own sound; null when it follows the general one. */
export function ownTaskSound(
	taskSounds: readonly TaskOwnSound[],
	name: string
): SoundChoice | null {
	return taskSounds.find((entry) => entry.name === name)?.sound ?? null
}

/** The tasks' own sounds as saved, without the unknown ones (see readGoalSounds). */
export function readTaskSounds(
	saved: unknown,
	customSounds: CustomSound[]
): TaskOwnSound[] {
	if (!Array.isArray(saved)) return []
	const isKnown = knownSound(customSounds)
	return saved.filter(
		(value: unknown): value is TaskOwnSound =>
			typeof value === 'object' &&
			value !== null &&
			'name' in value &&
			typeof value.name === 'string' &&
			'sound' in value &&
			isKnown(value.sound)
	)
}

/**
 * A choice and what plays if it is a custom file that cannot: its type's
 * sound for a goal's own one (`typeSound` given), then the type's built-in
 * default. A built-in sound always plays, so the chain ends there.
 */
export function soundChain(
	choice: PlayableSound,
	type: GoalSoundType,
	typeSound: SoundChoice | null
): SoundChain {
	const chain: SoundChain = []
	for (const sound of [choice, typeSound, DEFAULT_TYPE_SOUNDS[type]]) {
		if (sound === null || sound === 'none' || chain.includes(sound)) continue
		chain.push(sound)
		if (isBuiltInSound(sound)) break
	}
	return chain
}

/** A type's sound and its fallback; empty when the type has no sound. */
export function typeSoundChain(
	type: GoalSoundType,
	sounds: TypeSounds
): SoundChain {
	const choice = sounds[type]
	return choice === 'none' ? [] : soundChain(choice, type, null)
}

/**
 * The one sound a change of the note's goals plays, if any. Each goal plays
 * its own sound, else its type's; the muted ones are left out first, so a
 * success is heard when the limit gone over at the same time has no sound.
 * Among the goals of the type that wins, one with a sound of its own plays
 * it, else the first in card order. A celebration plays its own sound
 * instead, unless it has none: then the goals keep theirs, so the last
 * success of the day is not the only silent one. The sound comes with its
 * fallbacks (see `soundChain`).
 */
export function alertSound(
	crossings: GoalCrossing[],
	celebrates: boolean,
	sounds: TypeSounds,
	goalSounds: GoalOwnSound[]
): SoundChain {
	if (celebrates && sounds.celebration !== 'none') return []
	const audible = crossings.flatMap((crossing) => {
		const own = ownGoalSound(goalSounds, crossing.card.key)
		const choice = own ?? sounds[crossing.sound]
		return choice === 'none' ? [] : [{ crossing, own, choice }]
	})
	const type = crossingSound(audible.map(({ crossing }) => crossing))
	const ofType = audible.filter(({ crossing }) => crossing.sound === type)
	const played = ofType.find(({ own }) => own !== null) ?? ofType[0]
	if (!played) return []
	const { crossing, own, choice } = played
	const typeSound = own === null ? null : sounds[crossing.sound]
	return soundChain(choice, crossing.sound, typeSound)
}

/**
 * The one sound a change plays among all its alerts: the goals crossed or
 * the celebration, whose own sound may be playing already, else the first
 * warning heard, those of the plan before a goal's.
 */
export function changeSound(
	crossed: { sound: SoundChain; celebrates: boolean },
	plan: SoundChain,
	goalWarning: SoundChain
): SoundChain {
	if (crossed.celebrates || crossed.sound.length) return crossed.sound
	return plan.length ? plan : goalWarning
}
