<script lang="ts">
	import { SvelteMap, SvelteSet } from 'svelte/reactivity'
	import {
		soundProblemText,
		type CustomSoundRow,
		type SoundProblem,
	} from 'core/goals/customSounds'
	import type {
		CustomSoundId,
		PlayableSound,
		SoundChoice,
		SoundSection,
	} from 'core/goals/goalSounds'
	import { icon } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'
	import type { ListenEvents, Preview } from './goalSounds'

	let {
		sections,
		customs,
		initial,
		afterRemoval,
		fallback,
		listen,
		onselect,
		onadd,
		onremove,
		onreplace,
	}: {
		sections: SoundSection[]
		/** Read again whenever the list of custom sounds changes. */
		customs: () => CustomSoundRow[]
		/** null: following the fallback. */
		initial: SoundChoice | null
		/** The choice once the sound selected is removed from the list. */
		afterRemoval: SoundChoice | null
		/** A first row choosing to follow another setting, and what it plays now. */
		fallback?: () => { label: string; sound: SoundChoice }
		listen: (sound: PlayableSound, events: ListenEvents) => Preview
		onselect: (choice: SoundChoice | null) => void
		onadd: () => Promise<CustomSoundId | null>
		/** Resolves true once removed. */
		onremove: (id: CustomSoundId) => Promise<boolean>
		/** Resolves true once pointed at another file. */
		onreplace: (id: CustomSoundId) => Promise<boolean>
	} = $props()

	const FALLBACK_ROW = 'fallback'

	// svelte-ignore state_referenced_locally
	let selected = $state(initial)
	/** The row playing: a sound, or the fallback row. */
	let playing = $state<string | null>(null)
	let preview: Preview | null = null
	const group = `task-time-tracker-sound-${Math.random().toString(36).slice(2)}`
	const customRows = $derived(customs())
	const following = $derived(fallback?.())
	/** Found when previewed: a file there but not decodable, or gone since. */
	const failures = new SvelteMap<CustomSoundId, SoundProblem>()
	/** Longer than what plays of them, found when previewed. */
	const cut = new SvelteSet<CustomSoundId>()

	function problem(row: CustomSoundRow): SoundProblem | null {
		return failures.get(row.sound.id) ?? (row.missing ? 'missing' : null)
	}

	function play(row: string, sound: SoundChoice) {
		if (sound === 'none') {
			stop()
			return
		}
		// Listening ends the sound before, telling its row: mark this one after.
		preview = listen(sound, {
			ended: () => {
				if (playing === row) playing = null
			},
			started: (isCut) => {
				if (isCustom(sound) && isCut) cut.add(sound)
				if (isCustom(sound)) failures.delete(sound)
			},
			failed: (found) => {
				if (isCustom(sound)) failures.set(sound, found)
			},
		})
		playing = row
	}

	function isCustom(sound: SoundChoice): sound is CustomSoundId {
		return customRows.some((row) => row.sound.id === sound)
	}

	function stop() {
		preview?.stop()
		preview = null
		playing = null
	}

	// A click on a row selects it and plays it, the row already selected
	// included: radios report arrow keys and Space as clicks too.
	function choose(choice: SoundChoice | null) {
		selected = choice
		onselect(choice)
		if (choice === null) {
			if (following) play(FALLBACK_ROW, following.sound)
		} else play(choice, choice)
	}

	function toggle(row: string, sound: SoundChoice) {
		if (playing === row) stop()
		else play(row, sound)
	}

	/** A sound that cannot play is not chosen: its click picks another file. */
	async function chooseCustom(event: MouseEvent, row: CustomSoundRow) {
		if (!problem(row)) {
			choose(row.sound.id)
			return
		}
		event.preventDefault()
		await replace(row.sound.id)
	}

	async function replace(id: CustomSoundId) {
		if (!(await onreplace(id))) return
		failures.delete(id)
		cut.delete(id)
		choose(id)
	}

	async function add() {
		const id = await onadd()
		if (id) choose(id)
	}

	async function remove(id: CustomSoundId) {
		if (playing === id) stop()
		if (!(await onremove(id))) return
		if (selected !== id) return
		selected = afterRemoval
		onselect(afterRemoval)
	}
</script>

{#snippet playButton(row: string, sound: SoundChoice, name: string)}
	<button
		class="clickable-icon"
		aria-label={playing === row ? `Stop ${name}` : `Play ${name}`}
		use:icon={playing === row ? 'square' : 'play'}
		onclick={() => toggle(row, sound)}
	></button>
{/snippet}

<!-- A check mark rather than the radio itself, which looks like an eye
     when zoomed out; the radio stays for the keyboard and screen readers. -->
{#snippet radio(
	choice: SoundChoice | null,
	name: string,
	onclick: (event: MouseEvent) => void = () => choose(choice)
)}
	<input type="radio" name={group} checked={selected === choice} {onclick} />
	<span
		class="task-time-tracker-sound-check"
		style:visibility={selected === choice ? 'visible' : 'hidden'}
		use:icon={'check'}
	></span>
	<span class="task-time-tracker-sound-name">{name}</span>
{/snippet}

<div
	class="task-time-tracker-sound-picker"
	role="radiogroup"
	aria-label="Sounds"
>
	{#if following}
		<div class="task-time-tracker-sound-row">
			<label>
				{@render radio(null, following.label)}
			</label>
			{#if following.sound !== 'none'}
				{@render playButton(FALLBACK_ROW, following.sound, following.label)}
			{/if}
		</div>
	{/if}
	<label class="task-time-tracker-sound-row">
		{@render radio('none', 'No sound')}
	</label>
	{#each sections as section (section.title)}
		<div role="group" aria-label={section.title}>
			<div class="task-time-tracker-sound-section" aria-hidden="true">
				{section.title}
			</div>
			{#each section.sounds as { sound, name, isDefault } (sound)}
				<div class="task-time-tracker-sound-row">
					<label>
						{@render radio(sound, name)}
						{#if isDefault}
							<span class="task-time-tracker-option-note">Default</span>
						{/if}
					</label>
					{@render playButton(sound, sound, name)}
				</div>
			{/each}
		</div>
	{/each}
	<div role="group" aria-label="Custom">
		<div class="task-time-tracker-sound-section" aria-hidden="true">Custom</div>
		{#each customRows as row (row.sound.id)}
			{@const found = problem(row)}
			<div class="task-time-tracker-sound-row">
				<label>
					{@render radio(
						row.sound.id,
						row.name,
						(event) => void chooseCustom(event, row)
					)}
				</label>
				{#if found}
					<span
						class="task-time-tracker-sound-warning"
						aria-label={found === 'missing'
							? 'File not found'
							: "Can't be played"}
						use:icon={'alert-triangle'}
						use:instantTooltip={() => [
							{ warning: soundProblemText(row.sound, found) },
							'Click its name to choose another file.',
						]}
					></span>
				{:else if cut.has(row.sound.id)}
					<span class="task-time-tracker-option-note">Plays the first 10 s</span
					>
				{/if}
				{#if !found}
					{@render playButton(row.sound.id, row.sound.id, row.name)}
				{/if}
				<button
					class="clickable-icon"
					aria-label="Remove {row.name}"
					use:icon={'trash-2'}
					onclick={() => void remove(row.sound.id)}
				></button>
			</div>
		{/each}
		<div class="task-time-tracker-sound-add">
			<button onclick={() => void add()}>Add custom sound…</button>
		</div>
	</div>
</div>

<style>
	.task-time-tracker-sound-picker {
		display: flex;
		flex-direction: column;
		max-height: 60vh;
		overflow-y: auto;
	}

	.task-time-tracker-sound-section {
		padding: var(--size-4-3) var(--size-4-2) var(--size-4-1);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
	}

	.task-time-tracker-sound-row {
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
		padding: var(--size-2-1) var(--size-4-2);
		border-radius: var(--radius-s);
	}

	.task-time-tracker-sound-row:hover {
		background: var(--background-modifier-hover);
	}

	/* Kept inside its row: positioned against the modal, the hidden radios
	   grew the modal a scrollbar of its own, and focusing one on a click
	   scrolled to where it sat instead of the row. */
	.task-time-tracker-sound-row {
		position: relative;
	}

	.task-time-tracker-sound-row input {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: 0;
		opacity: 0;
		overflow: hidden;
		pointer-events: none;
	}

	.task-time-tracker-sound-row:has(input:focus-visible) {
		box-shadow: 0 0 0 2px var(--background-modifier-border-focus);
	}

	.task-time-tracker-sound-check {
		display: flex;
		flex-shrink: 0;
		width: var(--icon-s);
		color: var(--interactive-accent);
	}

	.task-time-tracker-sound-warning {
		display: flex;
		color: var(--text-warning);
	}

	.task-time-tracker-sound-add {
		padding: var(--size-4-2);
	}

	.task-time-tracker-sound-row label {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--size-4-2);
		min-height: var(--input-height);
		cursor: pointer;
	}
</style>
