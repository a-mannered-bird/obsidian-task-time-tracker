import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { TIME_GOAL_LABEL } from './goalCards'
import type { GoalKey } from './goalEdits'
import {
	customSoundName,
	DEFAULT_TYPE_SOUNDS,
	GOAL_SOUND_TYPE_NAMES,
	GOAL_SOUND_TYPES,
	soundChoiceName,
	type CustomSound,
	type CustomSoundId,
	type GoalOwnSound,
	type GoalSoundType,
	type TaskOwnSound,
	type TypeSounds,
} from './goalSounds'

/** The extensions Obsidian opens as audio. */
export const AUDIO_EXTENSIONS = [
	'mp3',
	'wav',
	'm4a',
	'3gp',
	'flac',
	'ogg',
	'oga',
	'opus',
	'webm',
]

export function isAudioPath(path: string): boolean {
	const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
	return path.includes('.') && AUDIO_EXTENSIONS.includes(extension)
}

/**
 * The vault files offered for a custom sound, matching the typed text:
 * audio files not in the list already, by path.
 */
export function offeredSoundFiles(
	paths: string[],
	customSounds: CustomSound[],
	query: string
): string[] {
	const needle = query.trim().toLowerCase()
	const listed = new Set(customSounds.map(({ path }) => path))
	return paths
		.filter(
			(path) =>
				isAudioPath(path) &&
				!listed.has(path) &&
				path.toLowerCase().includes(needle)
		)
		.sort((a, b) => a.localeCompare(b))
}

/** Playing decodes the whole file in memory, so larger files are refused. */
export const MAX_CUSTOM_SOUND_BYTES = 10 * 1024 * 1024

/** A custom sound stops after this, with a short fade. */
export const CUSTOM_SOUND_LIMIT_SECONDS = 10

/** Why a file over the limit cannot be added. */
export function tooLargeText(name: string): string {
	return `${NOTICE_ICON.warning} ${noticeTask(name)} is over 10 MB, too large for a goal sound.`
}

/**
 * The list with the file added, and its sound; a file already in the list
 * keeps its sound rather than appearing twice.
 */
export function addCustomSound(
	customSounds: CustomSound[],
	path: string,
	newId: () => CustomSoundId
): { customSounds: CustomSound[]; id: CustomSoundId } {
	const known = customSounds.find((sound) => sound.path === path)
	if (known) return { customSounds, id: known.id }
	const id = newId()
	return { customSounds: [...customSounds, { id, path }], id }
}

/** The sound pointed at another file: every choice using it follows. */
export function replaceCustomSound(
	customSounds: CustomSound[],
	id: CustomSoundId,
	path: string
): CustomSound[] {
	return customSounds.map((sound) =>
		sound.id === id ? { ...sound, path } : sound
	)
}

/**
 * The paths after a file or folder of the vault moved from `oldPath` to
 * `newPath`; null when no sound was concerned.
 */
export function moveCustomSoundPaths(
	customSounds: CustomSound[],
	oldPath: string,
	newPath: string
): CustomSound[] | null {
	let moved = false
	const result = customSounds.map((sound) => {
		let path: string | null = null
		if (sound.path === oldPath) path = newPath
		else if (sound.path.startsWith(`${oldPath}/`))
			path = newPath + sound.path.slice(oldPath.length)
		if (path === null) return sound
		moved = true
		return { ...sound, path }
	})
	return moved ? result : null
}

export type SoundSettings = {
	customSounds: CustomSound[]
	typeSounds: TypeSounds
	goalSounds: GoalOwnSound[]
	goalWarningSounds: GoalOwnSound[]
	taskEstimateSounds: TaskOwnSound[]
}

export type CustomSoundUses = {
	types: GoalSoundType[]
	goals: GoalKey[]
	/** Tasks whose estimate has it as its warning sound. */
	tasks: string[]
}

export function customSoundUses(
	settings: SoundSettings,
	id: CustomSoundId
): CustomSoundUses {
	return {
		types: GOAL_SOUND_TYPES.filter((type) => settings.typeSounds[type] === id),
		goals: [...settings.goalSounds, ...settings.goalWarningSounds]
			.filter(({ sound }) => sound === id)
			.map(({ key }) => key),
		tasks: settings.taskEstimateSounds
			.filter(({ sound }) => sound === id)
			.map(({ name }) => name),
	}
}

export function isUsed(uses: CustomSoundUses): boolean {
	return uses.types.length > 0 || uses.goals.length > 0 || uses.tasks.length > 0
}

/**
 * The settings without the sound: a type using it goes back to its built-in
 * default, a goal or a task to following its type. The file stays in the vault.
 */
export function removeCustomSound(
	settings: SoundSettings,
	id: CustomSoundId
): SoundSettings {
	const typeSounds = { ...settings.typeSounds }
	for (const type of GOAL_SOUND_TYPES)
		if (typeSounds[type] === id) typeSounds[type] = DEFAULT_TYPE_SOUNDS[type]
	return {
		customSounds: settings.customSounds.filter((sound) => sound.id !== id),
		typeSounds,
		goalSounds: settings.goalSounds.filter(({ sound }) => sound !== id),
		goalWarningSounds: settings.goalWarningSounds.filter(
			({ sound }) => sound !== id
		),
		taskEstimateSounds: settings.taskEstimateSounds.filter(
			({ sound }) => sound !== id
		),
	}
}

/** A goal as its card names it: `Read · pages`, `Deep work · time`, `#work`. */
export function goalKeyTitle(key: GoalKey): string {
	if (key.metric !== null) return `${key.taskName} · ${key.metric}`
	return key.taskName.startsWith('#')
		? key.taskName
		: `${key.taskName} · ${TIME_GOAL_LABEL}`
}

/** Beyond this, the goals and tasks using a sound are counted rather than named. */
const LISTED_USES = 10

export type RemovalConfirmation = { message: string[]; items: string[] }

/** What removing a sound in use changes, for its confirmation. */
export function removalConfirmation(
	sound: CustomSound,
	uses: CustomSoundUses
): RemovalConfirmation {
	const items = [
		...uses.types.map(
			(type) =>
				`${GOAL_SOUND_TYPE_NAMES[type]}: back to ${soundChoiceName(DEFAULT_TYPE_SOUNDS[type], [])}`
		),
		...uses.goals.map(
			(key) => `${goalKeyTitle(key)}: back to the default sound`
		),
		...uses.tasks.map(
			(name) => `${name} · estimate: back to the default sound`
		),
	]
	const listed = items.slice(0, LISTED_USES)
	const more = items.length - listed.length
	if (more > 0) listed.push(`and ${more} more`)
	return {
		message: [
			`"${customSoundName(sound)}" is used here. Removing it from the list changes these sounds; the file stays in your vault.`,
		],
		items: listed,
	}
}

export type SoundProblem = 'missing' | 'unplayable'

/** A custom sound as the picker lists it. */
export type CustomSoundRow = {
	sound: CustomSound
	name: string
	/** No file at its path on this device. */
	missing: boolean
}

export function customSoundRows(
	customSounds: CustomSound[],
	exists: (path: string) => boolean
): CustomSoundRow[] {
	return customSounds.map((sound) => ({
		sound,
		name: customSoundName(sound),
		missing: !exists(sound.path),
	}))
}

/** Why a custom sound cannot play, as its row's tooltip says it. */
export function soundProblemText(
	sound: CustomSound,
	problem: SoundProblem
): string {
	return problem === 'missing'
		? `Not found at ${sound.path}. It may have been deleted, or not synced to this device yet.`
		: `${sound.path} can't be played on this device.`
}

/** The notice of a custom sound that could not play, and what played instead. */
export function soundProblemNotice(
	sound: CustomSound,
	problem: SoundProblem,
	playedInstead: string | null
): string {
	const name = noticeTask(customSoundName(sound))
	const what =
		problem === 'missing'
			? `The sound ${name} wasn't found at ${sound.path}`
			: `The sound ${name} can't be played on this device`
	const instead = playedInstead ? `; ${playedInstead} played instead` : ''
	return `${NOTICE_ICON.warning} ${what}${instead}.`
}

/** The loudness the custom files are brought to, as the recorded clips. */
const TARGET_LOUDNESS_DB = -20
const MAX_GAIN_DB = 12
/** A limiter's ceiling, as the clips have: the leveled peak stays under it. */
const PEAK_CEILING = 0.89
const BLOCK_SECONDS = 0.4
/** Quieter blocks are silence, left out of the loudness, as EBU R 128 does. */
const ABSOLUTE_GATE_DB = -70
const RELATIVE_GATE_DB = -10

function toDb(power: number): number {
	return 10 * Math.log10(power)
}

/**
 * The gain bringing a file's loudness close to the built-in sounds', from
 * the part that plays: the mean power of its 400 ms blocks, silent ones left
 * out (EBU R 128 without its frequency weighting: close enough to tell a
 * quiet file from a loud one). Never so loud that the peak clips.
 */
export function levelingGain(
	channels: Float32Array[],
	sampleRate: number
): number {
	const frames = Math.min(
		channels[0]?.length ?? 0,
		Math.round(CUSTOM_SOUND_LIMIT_SECONDS * sampleRate)
	)
	const blockFrames = Math.max(1, Math.round(BLOCK_SECONDS * sampleRate))
	const blocks: number[] = []
	let peak = 0
	for (let start = 0; start < frames; start += blockFrames) {
		const end = Math.min(frames, start + blockFrames)
		let sum = 0
		for (const channel of channels) {
			for (let i = start; i < end; i++) {
				const sample = channel[i] ?? 0
				sum += sample * sample
				peak = Math.max(peak, Math.abs(sample))
			}
		}
		blocks.push(sum / ((end - start) * channels.length))
	}
	const audible = blocks.filter((power) => toDb(power) > ABSOLUTE_GATE_DB)
	if (audible.length === 0 || peak === 0) return 1
	const mean = (powers: number[]) =>
		powers.reduce((total, power) => total + power, 0) / powers.length
	const gate = toDb(mean(audible)) + RELATIVE_GATE_DB
	const gated = audible.filter((power) => toDb(power) > gate)
	const loudness = toDb(mean(gated))
	const gainDb = Math.min(MAX_GAIN_DB, TARGET_LOUDNESS_DB - loudness)
	return Math.min(10 ** (gainDb / 20), PEAK_CEILING / peak)
}
