import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import {
	addCustomSound,
	customSoundUses,
	isAudioPath,
	levelingGain,
	moveCustomSoundPaths,
	offeredSoundFiles,
	removalConfirmation,
	removeCustomSound,
	replaceCustomSound,
	soundProblemNotice,
} from './customSounds'
import { DEFAULT_TYPE_SOUNDS, type CustomSound } from './goalSounds'

const ding: CustomSound = { id: 'custom:ding', path: 'Sounds/Ding.mp3' }
const horn: CustomSound = { id: 'custom:horn', path: 'Sounds/Horn.wav' }
const read = { taskName: 'Read', metric: 'pages', unit: '' }
const work = { taskName: '#work', metric: null, unit: '' }
const deepWork = { taskName: 'Deep work', metric: null, unit: '' }

describe('addCustomSound', () => {
	it('adds a file once, keeping its sound when added again', () => {
		const added = addCustomSound([ding], 'Sounds/Horn.wav', () => horn.id)
		expect(added).toEqual({ customSounds: [ding, horn], id: horn.id })
		const again = addCustomSound(added.customSounds, ding.path, () => {
			throw new Error('no new sound for a known file')
		})
		expect(again).toEqual({ customSounds: [ding, horn], id: ding.id })
	})
})

describe('offeredSoundFiles', () => {
	it('offers the audio files matching, without those already listed', () => {
		const paths = ['Sounds/Horn.wav', 'Sounds/Ding.mp3', 'Sounds/Notes.md']
		expect(offeredSoundFiles(paths, [ding], '')).toEqual(['Sounds/Horn.wav'])
		expect(offeredSoundFiles(paths, [], 'DING')).toEqual(['Sounds/Ding.mp3'])
	})
})

describe('isAudioPath', () => {
	it('tells audio files by their extension', () => {
		expect(isAudioPath('Sounds/Ding.MP3')).toBe(true)
		expect(isAudioPath('Notes/mp3')).toBe(false)
		expect(isAudioPath('Notes/Ding.md')).toBe(false)
	})
})

describe('moving and replacing files', () => {
	it('follows a file renamed, or the folder holding it', () => {
		expect(
			moveCustomSoundPaths([ding, horn], 'Sounds/Ding.mp3', 'Audio/Bell.mp3')
		).toEqual([{ ...ding, path: 'Audio/Bell.mp3' }, horn])
		expect(moveCustomSoundPaths([ding, horn], 'Sounds', 'Audio')).toEqual([
			{ ...ding, path: 'Audio/Ding.mp3' },
			{ ...horn, path: 'Audio/Horn.wav' },
		])
		// A folder whose name only starts the same is another folder.
		expect(moveCustomSoundPaths([ding], 'Sound', 'Audio')).toBe(null)
	})

	it('points a sound at another file, keeping it', () => {
		expect(replaceCustomSound([ding, horn], ding.id, 'New.ogg')).toEqual([
			{ ...ding, path: 'New.ogg' },
			horn,
		])
	})
})

describe('removing a custom sound', () => {
	const settings = {
		customSounds: [ding, horn],
		typeSounds: { ...DEFAULT_TYPE_SOUNDS, over: ding.id },
		goalSounds: [
			{ key: read, sound: ding.id },
			{ key: work, sound: horn.id },
		],
		goalWarningSounds: [{ key: work, sound: ding.id }],
		taskEstimateSounds: [
			{ name: 'Write', sound: ding.id },
			{ name: 'Email', sound: horn.id },
		],
	}

	it('sends its type back to the default and its goals to their type', () => {
		expect(removeCustomSound(settings, ding.id)).toEqual({
			customSounds: [horn],
			typeSounds: DEFAULT_TYPE_SOUNDS,
			goalSounds: [{ key: work, sound: horn.id }],
			goalWarningSounds: [],
			taskEstimateSounds: [{ name: 'Email', sound: horn.id }],
		})
	})

	it('names where it is used in its confirmation', () => {
		const uses = customSoundUses(settings, ding.id)
		expect(uses).toEqual({
			types: ['over'],
			goals: [read, work],
			tasks: ['Write'],
		})
		expect(removalConfirmation(ding, uses).items).toEqual([
			'Over the limit: back to Falling notes',
			'Read · pages: back to the default sound',
			'#work: back to the default sound',
			'Write · estimate: back to the default sound',
		])
	})

	it('counts the goals past ten', () => {
		const goals = [work, deepWork, ...Array.from({ length: 10 }, () => read)]
		const { items } = removalConfirmation(ding, { types: [], goals, tasks: [] })
		expect(items.slice(0, 2)).toEqual([
			'#work: back to the default sound',
			'Deep work · time: back to the default sound',
		])
		expect(items).toHaveLength(11)
		expect(items[10]).toBe('and 2 more')
	})
})

describe('soundProblemNotice', () => {
	it('says what played instead', () => {
		expect(plainNoticeText(soundProblemNotice(ding, 'missing', 'Chime'))).toBe(
			`⚠️ The sound "Ding" wasn't found at Sounds/Ding.mp3; Chime played instead.`
		)
	})
})

describe('levelingGain', () => {
	const rate = 1000
	const tone = (amplitude: number, seconds: number) =>
		Float32Array.from({ length: rate * seconds }, (_, i) =>
			i % 2 === 0 ? amplitude : -amplitude
		)
	const db = (gain: number) => 20 * Math.log10(gain)

	it('brings a quiet file up and a loud one down to the same loudness', () => {
		// A square wave of amplitude a has a power of a²: 0.01 is -40 dB, 0.5 about -6 dB.
		expect(db(levelingGain([tone(0.01, 2)], rate))).toBeCloseTo(12)
		expect(db(levelingGain([tone(0.5, 2)], rate))).toBeCloseTo(-14, 1)
	})

	it('leaves silence out of the loudness', () => {
		const withSilence = Float32Array.from([
			...tone(0.5, 2),
			...new Float32Array(rate * 6),
		])
		expect(db(levelingGain([withSilence], rate))).toBeCloseTo(-14, 1)
	})

	it('never lifts a peak over the ceiling', () => {
		const quietWithClick = tone(0.01, 2)
		quietWithClick[0] = 0.5
		expect(levelingGain([quietWithClick], rate)).toBeCloseTo(0.89 / 0.5)
	})
})
