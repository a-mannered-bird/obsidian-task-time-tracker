import {
	CUSTOM_SOUND_LIMIT_SECONDS,
	levelingGain,
	type SoundProblem,
} from 'core/goals/customSounds'
import {
	isBuiltInSound,
	type BuiltInSound,
	type CustomSound,
	type CustomSoundId,
	type PlayableSound,
	type SoundChain,
} from 'core/goals/goalSounds'
import applause from './sounds/applause.mp3'
import boxingBell from './sounds/boxing-bell.mp3'
import boxingBell2 from './sounds/boxing-bell-2.mp3'
import boxingBell3 from './sounds/boxing-bell-3.mp3'
import partyHorn from './sounds/party-horn.mp3'
import sadTrombone from './sounds/sad-trombone.mp3'
import stamp from './sounds/stamp.mp3'

type Tone = {
	/** Hz; for noise, the center of its filter. */
	frequency: number
	/** Seconds after the sound starts. */
	at: number
	duration: number
	wave: OscillatorType | 'noise'
	gain: number
	/** Seconds to full gain; 10 ms unless set. */
	attack?: number
	/** Stays at full gain until its end, like a held note, instead of fading out. */
	hold?: boolean
	/** The frequency the tone slides to by its end. */
	glideTo?: number
	vibrato?: { rate: number; depth: number }
	filter?: { type: BiquadFilterType; frequency: number; q?: number }
}

const C4 = 261.6
const G4 = 392
const B4 = 493.9
const C5 = 523.3
const D5 = 587.3
const E5 = 659.3
const G5 = 784
const C6 = 1046.5
const E6 = 1318.5
const G6 = 1568
const C7 = 2093

/** The frequency of a MIDI note: 60 is middle C, 69 the A at 440 Hz. */
function pitch(midi: number): number {
	return 440 * 2 ** ((midi - 69) / 12)
}

function notes(
	frequencies: number[],
	step: number,
	tone: Omit<Tone, 'frequency' | 'at'>
): Tone[] {
	return frequencies.map((frequency, index) => ({
		...tone,
		frequency,
		at: index * step,
	}))
}

function delayed(tones: Tone[], by: number): Tone[] {
	return tones.map((tone) => ({ ...tone, at: tone.at + by }))
}

/**
 * What synthesis cannot fake: CC0 clips embedded in main.js, a release
 * shipping no other file. Sources in sounds/SOURCES.md.
 */
const RECORDINGS = {
	applause,
	'boxing-bell': boxingBell,
	'boxing-bell-2': boxingBell2,
	'boxing-bell-3': boxingBell3,
	'party-horn': partyHorn,
	'sad-trombone': sadTrombone,
	stamp,
} satisfies Partial<Record<BuiltInSound, Uint8Array>>

type RecordedSound = keyof typeof RECORDINGS
type SynthesizedSound = Exclude<BuiltInSound, RecordedSound>

function isRecorded(sound: BuiltInSound): sound is RecordedSound {
	return sound in RECORDINGS
}

/**
 * Synthesized rather than shipped as files: nothing to bundle or load. The
 * melodies are original, none quoting a known tune. Square and sawtooth
 * waves sound louder than sines at the same gain, hence their lower gains.
 */
const SOUNDS: Record<SynthesizedSound, Tone[]> = {
	// A rising major arpeggio with a bell-like octave on top.
	chime: [
		{ frequency: C6, at: 0, duration: 0.5, wave: 'sine', gain: 0.14 },
		{ frequency: E6, at: 0.08, duration: 0.5, wave: 'sine', gain: 0.13 },
		{ frequency: G6, at: 0.16, duration: 0.6, wave: 'sine', gain: 0.12 },
		{ frequency: C7, at: 0.24, duration: 0.9, wave: 'sine', gain: 0.1 },
		{ frequency: 4186, at: 0.24, duration: 0.5, wave: 'sine', gain: 0.02 },
	],
	// Wooden bars: a short fundamental and a faint fourth harmonic.
	marimba: [E5, G5, C6].flatMap((frequency, index) => [
		{
			frequency,
			at: index * 0.11,
			duration: index === 2 ? 0.8 : 0.4,
			wave: 'sine' as const,
			gain: 0.22,
		},
		{
			frequency: frequency * 4,
			at: index * 0.11,
			duration: 0.06,
			wave: 'sine' as const,
			gain: 0.04,
		},
	]),
	// A glissando up the F Lydian scale, whose raised fourth (B) gives it a
	// dreamy color, unlike the plain major arpeggios of the other sounds.
	harp: [65, 67, 69, 71, 72, 76, 77, 79, 81, 84].map((midi, index) => ({
		frequency: pitch(midi),
		at: index * 0.05,
		duration: 1.6 - index * 0.08,
		wave: 'triangle',
		gain: 0.1 - index * 0.005,
	})),
	// A whole-tone run up, all steps equal so it never settles, then a half
	// step up onto a B major fifth.
	'level-up': [
		...notes([70, 72, 74, 76, 78, 80, 82].map(pitch), 0.05, {
			duration: 0.05,
			wave: 'square',
			gain: 0.04,
			hold: true,
		}),
		{
			frequency: pitch(83),
			at: 0.36,
			duration: 0.5,
			wave: 'square',
			gain: 0.04,
		},
		{
			frequency: pitch(90),
			at: 0.36,
			duration: 0.5,
			wave: 'square',
			gain: 0.025,
		},
	],
	coin: [
		{
			frequency: C6,
			at: 0,
			duration: 0.07,
			wave: 'square',
			gain: 0.05,
			hold: true,
		},
		{ frequency: G6, at: 0.07, duration: 0.5, wave: 'square', gain: 0.05 },
	],
	// Three quick notes up to a held chord.
	fanfare: [
		{ frequency: C5, at: 0, duration: 0.2, wave: 'triangle', gain: 0.18 },
		{ frequency: E5, at: 0.13, duration: 0.2, wave: 'triangle', gain: 0.18 },
		{ frequency: G5, at: 0.26, duration: 0.2, wave: 'triangle', gain: 0.18 },
		{ frequency: C5, at: 0.42, duration: 1.4, wave: 'triangle', gain: 0.1 },
		{ frequency: G5, at: 0.42, duration: 1.4, wave: 'triangle', gain: 0.1 },
		{ frequency: C6, at: 0.42, duration: 1.6, wave: 'triangle', gain: 0.14 },
		{ frequency: E6, at: 0.42, duration: 1.5, wave: 'sine', gain: 0.07 },
		{ frequency: C7, at: 0.55, duration: 1.2, wave: 'sine', gain: 0.05 },
	],
	// A short pickup chord, then the big one: brass from filtered sawtooths.
	'ta-da': [
		...[G4, B4, D5].flatMap((frequency) =>
			brass(frequency, 0, 0.14, 0.07, true)
		),
		...[C5, E5, G5, C6].flatMap((frequency) =>
			brass(frequency, 0.2, 1.4, 0.07)
		),
	],
	// A snare roll, then a bugle call on one note, in G rather than C: the
	// rhythm carries it, where the fanfare climbs an arpeggio.
	'victory-march': [
		...snareRoll(0, 0.6),
		...brass(pitch(74), 0.62, 0.12, 0.12, true),
		...brass(pitch(74), 0.78, 0.12, 0.12, true),
		...brass(pitch(74), 0.94, 0.3, 0.12, true),
		...[67, 71, 74, 79].flatMap((midi) =>
			brass(pitch(midi), 1.28, 1.1, midi === 79 ? 0.11 : 0.07)
		),
		...snareHit(1.28, 0.06),
	],
	'arcade-win': [
		...notes([C5, G5, E5, C6, G5, E6, C6, G6], 0.055, {
			duration: 0.06,
			wave: 'square',
			gain: 0.04,
			hold: true,
		}),
		...delayed(
			notes([C7, G6, C7, G6, C7, G6], 0.06, {
				duration: 0.06,
				wave: 'square',
				gain: 0.035,
				hold: true,
			}),
			0.44
		),
		{ frequency: C7, at: 0.8, duration: 0.4, wave: 'square', gain: 0.035 },
	],
	// A slow chord swelling note by note, from low to high.
	sunrise: [C4, G4, C5, E5, G5, C6].map((frequency, index) => ({
		frequency,
		at: index * 0.3,
		duration: 3.2 - index * 0.3,
		wave: 'sine',
		gain: 0.08,
		attack: 0.5,
	})),
	// A short pip gliding up a fifth: the target is close, not reached yet,
	// so it stays smaller and quieter than any success.
	'rising-pip': [
		{
			frequency: G5,
			glideTo: D5 * 2,
			at: 0,
			duration: 0.16,
			wave: 'sine',
			gain: 0.12,
		},
		{ frequency: D5 * 2, at: 0.14, duration: 0.22, wave: 'sine', gain: 0.07 },
	],
	// Two soft clock ticks, a woodblock-like tap each: a limit coming close,
	// gentler than the falling notes of going over.
	'double-tick': [0, 0.18].flatMap((at) => [
		{
			frequency: 1800,
			at,
			duration: 0.05,
			wave: 'triangle' as const,
			gain: 0.14,
		},
		{
			frequency: 2600,
			at,
			duration: 0.04,
			wave: 'noise' as const,
			gain: 0.03,
			filter: { type: 'bandpass' as const, frequency: 2600, q: 4 },
		},
	]),
	// A few grains dropped on the heap: an estimate running out.
	'pinch-of-sand': grains(0, 0.55, 26, 0.36),
	// Sand running through the neck of the hourglass, thinning out to its
	// last grains: a hiss that dies away under them.
	'falling-sand': [
		{
			frequency: 5200,
			at: 0,
			duration: 1.7,
			wave: 'noise',
			gain: 0.17,
			attack: 0.25,
			filter: { type: 'bandpass', frequency: 5200, q: 0.8 },
		},
		...grains(0.1, 2.1, 90, 0.32),
	],
	// Two falling notes, lower and duller than the successes.
	'falling-notes': [
		{ frequency: 440, at: 0, duration: 0.22, wave: 'triangle', gain: 0.22 },
		{ frequency: 349.2, at: 0.2, duration: 0.38, wave: 'triangle', gain: 0.22 },
	],
	// Two close low notes beating against each other.
	buzzer: [
		{
			frequency: 98,
			at: 0,
			duration: 0.7,
			wave: 'sawtooth',
			gain: 0.08,
			hold: true,
			filter: { type: 'lowpass', frequency: 1800 },
		},
		{
			frequency: 104,
			at: 0,
			duration: 0.7,
			wave: 'square',
			gain: 0.05,
			hold: true,
			filter: { type: 'lowpass', frequency: 1800 },
		},
	],
	// Inharmonic partials with a long decay, and the thud of the strike.
	gong: [
		...[
			{ frequency: 98, gain: 0.16, duration: 3.5 },
			{ frequency: 147.5, gain: 0.09, duration: 3 },
			{ frequency: 196.7, gain: 0.06, duration: 2.6 },
			{ frequency: 265, gain: 0.05, duration: 2.2 },
			{ frequency: 334, gain: 0.035, duration: 1.8 },
			{ frequency: 431, gain: 0.02, duration: 1.4 },
		].map(
			(partial): Tone => ({
				...partial,
				at: 0,
				wave: 'sine',
				attack: 0.015,
				glideTo: partial.frequency * 0.985,
			})
		),
		{
			frequency: 400,
			at: 0,
			duration: 0.25,
			wave: 'noise',
			gain: 0.06,
			filter: { type: 'lowpass', frequency: 900 },
		},
	],
	// A pea whistle: a high trilling tone over breath, a short blast then a long one.
	'referee-whistle': [...whistle(0, 0.18), ...whistle(0.28, 0.7)],
	// A dive klaxon: a buzzing tone sliding up an octave, twice.
	'submarine-alarm': [...klaxon(0), ...klaxon(0.8)],
}

/**
 * Sand: ticks of filtered noise a few milliseconds long, thinning out and
 * fading as the pour ends. The scatter comes from the golden ratio rather
 * than chance, so the sound is the same each time. The filter lets little of
 * the noise through, hence gains well over the tones'.
 */
function grains(
	at: number,
	duration: number,
	count: number,
	gain: number
): Tone[] {
	const scatter = (index: number, seed: number) =>
		(index * 0.618034 + seed * index * index * 0.137) % 1
	return Array.from({ length: count }, (_, index) => {
		// Denser at first: the square spreads the last ones apart.
		const progress = ((index + scatter(index, 1)) / count) ** 1.6
		const frequency = 3000 + 5000 * scatter(index, 2)
		return {
			frequency,
			at: at + progress * duration,
			duration: 0.02 + 0.02 * scatter(index, 3),
			wave: 'noise',
			gain: gain * (0.4 + 0.6 * scatter(index, 4)) * (1 - 0.6 * progress),
			attack: 0.002,
			filter: { type: 'bandpass', frequency, q: 2.5 },
		}
	})
}

function brass(
	frequency: number,
	at: number,
	duration: number,
	gain: number,
	hold = false
): Tone[] {
	return [
		{ frequency, at, duration, wave: 'triangle', gain, hold, attack: 0.02 },
		{
			frequency,
			at,
			duration,
			wave: 'sawtooth',
			gain: gain * 0.35,
			hold,
			attack: 0.03,
			filter: { type: 'lowpass', frequency: 2400 },
		},
	]
}

function snareHit(at: number, gain: number): Tone[] {
	return [
		{
			frequency: 1800,
			at,
			duration: 0.09,
			wave: 'noise',
			gain,
			attack: 0.002,
			filter: { type: 'highpass', frequency: 1800 },
		},
		{
			frequency: 190,
			at,
			duration: 0.06,
			wave: 'triangle',
			gain: gain * 0.8,
			attack: 0.002,
		},
	]
}

/** Hits closer and closer, and louder, like a drummer rolling into a call. */
function snareRoll(at: number, duration: number): Tone[] {
	const hits: Tone[] = []
	for (
		let t = 0, gap = 0.09;
		t < duration;
		t += gap, gap = Math.max(0.035, gap * 0.85)
	)
		hits.push(...snareHit(at + t, 0.02 + (0.04 * t) / duration))
	return hits
}

function whistle(at: number, duration: number): Tone[] {
	return [
		{
			frequency: 2900,
			at,
			duration,
			wave: 'sine',
			gain: 0.07,
			hold: true,
			vibrato: { rate: 28, depth: 180 },
		},
		{
			frequency: 2900,
			at,
			duration,
			wave: 'noise',
			gain: 0.05,
			hold: true,
			filter: { type: 'bandpass', frequency: 2900, q: 4 },
		},
	]
}

function klaxon(at: number): Tone[] {
	const slide = { at, duration: 0.6, hold: true, attack: 0.03 }
	return [
		{
			...slide,
			frequency: 220,
			glideTo: 440,
			wave: 'sawtooth',
			gain: 0.07,
			filter: { type: 'lowpass', frequency: 1600 },
		},
		{
			...slide,
			frequency: 221,
			glideTo: 442,
			wave: 'square',
			gain: 0.03,
			filter: { type: 'lowpass', frequency: 1600 },
		},
	]
}

/** Seconds for a held tone to fade out once over, and for a stopped sound. */
const RELEASE = 0.04

/** Seconds a custom sound fades out over when cut at its limit. */
const LIMIT_FADE = 0.5

function length(tones: Tone[]): number {
	return Math.max(...tones.map((tone) => tone.at + tone.duration)) + RELEASE
}

/**
 * A suspended context resumes only after a tap on mobile web views: a sound
 * that waited for one would come long after what it was about.
 */
const STALE_AFTER_MS = 1000

export type SoundSettings = { enabled: boolean; volume: number }

/** Where the custom sounds come from, and who hears of those that fail. */
export type CustomSoundSource = {
	find(id: CustomSoundId): CustomSound | undefined
	/** The file's bytes; null when the vault has no file there. */
	read(path: string): Promise<ArrayBuffer | null>
	/** A goal alert's custom sound could not play; `instead` played. */
	failed(
		sound: CustomSound,
		problem: SoundProblem,
		instead: PlayableSound | null
	): void
}

/** What a preview tells its picker. */
export type ListenEvents = {
	/** Over or stopped, failed included. */
	ended: () => void
	/** Started; `cut` when the file is longer than what plays of it. */
	started?: (cut: boolean) => void
	failed?: (problem: SoundProblem) => void
}

/** A sound being previewed. */
export type Preview = { stop(): void }

class SoundLoadError extends Error {
	constructor(readonly problem: SoundProblem) {
		super(problem)
	}
}

/** Anything else going wrong with a file it read is the file's fault too. */
function problemOf(error: unknown): SoundProblem {
	return error instanceof SoundLoadError ? error.problem : 'unplayable'
}

type Playing = { seconds: number; cut: boolean }

/** A decoded recording, and the gain leveling it. */
type Decoded = { buffer: AudioBuffer; gain: number }

export class SoundPlayer {
	private context: AudioContext | null = null
	private preview: {
		output: GainNode
		timer: number | null
		ended: () => void
	} | null = null
	/** The sound heard last, alert or preview: the next one cuts it off. */
	private sounding: GainNode | null = null
	/**
	 * Decoded once, by built-in name or file path: an AudioBuffer plays in
	 * any context, a new one included.
	 */
	private decoded = new Map<string, Promise<Decoded>>()

	constructor(
		private readonly settings: () => SoundSettings,
		private readonly custom: CustomSoundSource
	) {}

	/**
	 * A goal alert's sound, unless sounds are off: the first of the chain
	 * that plays, each custom sound failing reported.
	 */
	play(chain: SoundChain) {
		if (!this.settings().enabled || chain.length === 0) return
		const context = this.audio()
		if (context.state === 'running') {
			void this.playChain(context, chain)
			return
		}
		const requested = performance.now()
		context
			.resume()
			.then(() => {
				if (performance.now() - requested < STALE_AFTER_MS)
					void this.playChain(context, chain)
			})
			.catch(() => {})
	}

	/**
	 * Plays the sound even with sounds off, as asked for, cutting off the
	 * sound playing.
	 */
	listen(sound: PlayableSound, events: ListenEvents): Preview {
		const context = this.audio()
		// Asked by a click, so the context may resume however long it takes.
		void context.resume().catch(() => {})
		const { output, playing } = this.schedule(context, sound)
		const finish = () => {
			if (this.preview?.output === output) this.stopPreview()
		}
		this.preview = { output, timer: null, ended: events.ended }
		playing
			.then(({ seconds, cut }) => {
				if (this.preview?.output !== output) return
				events.started?.(cut)
				this.preview.timer = window.setTimeout(finish, seconds * 1000)
			})
			.catch((error: unknown) => {
				if (this.preview?.output !== output) return
				events.failed?.(problemOf(error))
				finish()
			})
		return { stop: finish }
	}

	/** Stops the sound previewed, telling its picker. */
	stopPreview() {
		if (!this.preview) return
		const { output, timer, ended } = this.preview
		this.preview = null
		if (timer !== null) window.clearTimeout(timer)
		fadeOut(output)
		ended()
	}

	/** A file replaced or changed plays anew. */
	forget(path: string) {
		this.decoded.delete(path)
	}

	close() {
		this.stopPreview()
		void this.context?.close()
		this.context = null
	}

	private async playChain(context: AudioContext, chain: SoundChain) {
		for (const [index, sound] of chain.entries()) {
			try {
				await this.schedule(context, sound).playing
				return
			} catch (error) {
				const custom = isBuiltInSound(sound)
					? undefined
					: this.custom.find(sound)
				if (custom)
					this.custom.failed(custom, problemOf(error), chain[index + 1] ?? null)
			}
		}
	}

	private audio(): AudioContext {
		if (!this.context || this.context.state === 'closed')
			this.context = new AudioContext()
		return this.context
	}

	/**
	 * Starts the sound behind one gain node, the volume. A recording starts
	 * once decoded, the first time a few milliseconds late (a custom file
	 * once read too); `playing` resolves once it has started, and rejects
	 * with a SoundLoadError when it cannot.
	 */
	private schedule(
		context: AudioContext,
		sound: PlayableSound
	): { output: GainNode; playing: Promise<Playing> } {
		this.stopPreview()
		if (this.sounding) fadeOut(this.sounding)
		const output = context.createGain()
		output.gain.value = this.settings().volume
		output.connect(context.destination)
		this.sounding = output
		if (isBuiltInSound(sound) && !isRecorded(sound)) {
			const start = context.currentTime
			const tones = SOUNDS[sound]
			for (const tone of tones) scheduleTone(context, output, start, tone)
			return {
				output,
				playing: Promise.resolve({ seconds: length(tones), cut: false }),
			}
		}
		const playing = this.load(context, sound).then(
			({ buffer, gain }) => startRecording(context, output, buffer, gain),
			(error: unknown) => {
				output.disconnect()
				throw error
			}
		)
		return { output, playing }
	}

	private load(
		context: AudioContext,
		sound: RecordedSound | CustomSoundId
	): Promise<Decoded> {
		if (isBuiltInSound(sound)) {
			return this.decode(sound, () =>
				// decodeAudioData takes the buffer over, so it gets a copy.
				context
					.decodeAudioData(RECORDINGS[sound].slice().buffer)
					.then((buffer) => ({ buffer, gain: 1 }))
			)
		}
		const custom = this.custom.find(sound)
		if (!custom) return Promise.reject(new SoundLoadError('missing'))
		return this.decode(custom.path, async () => {
			const bytes = await this.custom.read(custom.path)
			if (!bytes) throw new SoundLoadError('missing')
			const buffer = await context
				.decodeAudioData(bytes)
				.catch(() => Promise.reject(new SoundLoadError('unplayable')))
			const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
				buffer.getChannelData(i)
			)
			return { buffer, gain: levelingGain(channels, buffer.sampleRate) }
		})
	}

	/** A failure is not kept: the file may be synced or fixed meanwhile. */
	private decode(key: string, load: () => Promise<Decoded>): Promise<Decoded> {
		const known = this.decoded.get(key)
		if (known) return known
		const loading = load()
		loading.catch(() => this.decoded.delete(key))
		this.decoded.set(key, loading)
		return loading
	}
}

/** Custom files stop at their limit, fading out just before it. */
function startRecording(
	context: AudioContext,
	output: AudioNode,
	buffer: AudioBuffer,
	gain: number
): Playing {
	const source = context.createBufferSource()
	source.buffer = buffer
	const envelope = context.createGain()
	envelope.gain.value = gain
	source.connect(envelope).connect(output)
	const start = context.currentTime
	// A source cannot be told when to stop before it is started.
	source.start(start)
	const cut = buffer.duration > CUSTOM_SOUND_LIMIT_SECONDS
	if (cut) {
		const end = start + CUSTOM_SOUND_LIMIT_SECONDS
		envelope.gain.setValueAtTime(gain, end - LIMIT_FADE)
		envelope.gain.linearRampToValueAtTime(0, end)
		source.stop(end)
	}
	return {
		seconds: Math.min(buffer.duration, CUSTOM_SOUND_LIMIT_SECONDS),
		cut,
	}
}

function fadeOut(output: GainNode) {
	const now = output.context.currentTime
	output.gain.cancelScheduledValues(now)
	output.gain.setValueAtTime(output.gain.value, now)
	output.gain.linearRampToValueAtTime(0, now + RELEASE)
	window.setTimeout(() => output.disconnect(), RELEASE * 2000)
}

function scheduleTone(
	context: AudioContext,
	output: AudioNode,
	start: number,
	tone: Tone
) {
	const at = start + tone.at
	const end = at + tone.duration
	const source =
		tone.wave === 'noise'
			? noiseSource(context, tone.duration)
			: oscillator(context, tone, at, end)
	const envelope = context.createGain()
	// Exponential ramps cannot start from 0; a short attack avoids a click.
	envelope.gain.setValueAtTime(0.0001, at)
	envelope.gain.exponentialRampToValueAtTime(
		tone.gain,
		at + (tone.attack ?? 0.01)
	)
	if (tone.hold) envelope.gain.setValueAtTime(tone.gain, end - RELEASE)
	envelope.gain.exponentialRampToValueAtTime(0.0001, end)
	let chain: AudioNode = source
	if (tone.filter) {
		const filter = context.createBiquadFilter()
		filter.type = tone.filter.type
		filter.frequency.value = tone.filter.frequency
		if (tone.filter.q !== undefined) filter.Q.value = tone.filter.q
		chain = chain.connect(filter)
	}
	chain.connect(envelope).connect(output)
	source.start(at)
	source.stop(end + 0.05)
}

function oscillator(
	context: AudioContext,
	tone: Tone,
	at: number,
	end: number
): OscillatorNode {
	const node = context.createOscillator()
	if (tone.wave !== 'noise') node.type = tone.wave
	node.frequency.setValueAtTime(tone.frequency, at)
	if (tone.glideTo)
		node.frequency.exponentialRampToValueAtTime(tone.glideTo, end)
	if (tone.vibrato) {
		const lfo = context.createOscillator()
		lfo.frequency.value = tone.vibrato.rate
		const depth = context.createGain()
		depth.gain.value = tone.vibrato.depth
		lfo.connect(depth).connect(node.frequency)
		lfo.start(at)
		lfo.stop(end + 0.05)
	}
	return node
}

function noiseSource(
	context: AudioContext,
	duration: number
): AudioBufferSourceNode {
	const frames = Math.ceil((duration + 0.05) * context.sampleRate)
	const buffer = context.createBuffer(1, frames, context.sampleRate)
	const data = buffer.getChannelData(0)
	for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1
	const node = context.createBufferSource()
	node.buffer = buffer
	return node
}
