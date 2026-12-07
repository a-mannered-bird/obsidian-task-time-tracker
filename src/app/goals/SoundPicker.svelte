<script lang="ts">
	import type {
		BuiltInSound,
		SoundChoice,
		SoundSection,
	} from 'core/goals/goalSounds'
	import { icon } from 'app/kit/icon'
	import type { Preview } from './goalSounds'

	let {
		sections,
		initial,
		fallback,
		listen,
		onselect,
	}: {
		sections: SoundSection[]
		/** null: following the fallback. */
		initial: SoundChoice | null
		/** A first row choosing to follow another setting, and what it plays now. */
		fallback?: { label: string; sound: SoundChoice }
		listen: (sound: BuiltInSound, ended: () => void) => Preview
		onselect: (choice: SoundChoice | null) => void
	} = $props()

	const FALLBACK_ROW = 'fallback'

	// svelte-ignore state_referenced_locally
	let selected = $state(initial)
	/** The row playing: a sound, or the fallback row. */
	let playing = $state<string | null>(null)
	let preview: Preview | null = null
	const group = `task-time-tracker-sound-${Math.random().toString(36).slice(2)}`

	function play(row: string, sound: SoundChoice) {
		if (sound === 'none') {
			stop()
			return
		}
		playing = row
		preview = listen(sound, () => {
			if (playing === row) playing = null
		})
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
			if (fallback) play(FALLBACK_ROW, fallback.sound)
		} else play(choice, choice)
	}

	function toggle(row: string, sound: SoundChoice) {
		if (playing === row) stop()
		else play(row, sound)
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

<div
	class="task-time-tracker-sound-picker"
	role="radiogroup"
	aria-label="Sounds"
>
	{#if fallback}
		<div class="task-time-tracker-sound-row">
			<label>
				<input
					type="radio"
					name={group}
					checked={selected === null}
					onclick={() => choose(null)}
				/>
				<span class="task-time-tracker-sound-name">{fallback.label}</span>
			</label>
			{#if fallback.sound !== 'none'}
				{@render playButton(FALLBACK_ROW, fallback.sound, fallback.label)}
			{/if}
		</div>
	{/if}
	<label class="task-time-tracker-sound-row">
		<input
			type="radio"
			name={group}
			checked={selected === 'none'}
			onclick={() => choose('none')}
		/>
		<span class="task-time-tracker-sound-name">No sound</span>
	</label>
	{#each sections as section (section.title)}
		<div role="group" aria-label={section.title}>
			<div class="task-time-tracker-sound-section" aria-hidden="true">
				{section.title}
			</div>
			{#each section.sounds as { sound, name, isDefault } (sound)}
				<div class="task-time-tracker-sound-row">
					<label>
						<input
							type="radio"
							name={group}
							checked={selected === sound}
							onclick={() => choose(sound)}
						/>
						<span class="task-time-tracker-sound-name">{name}</span>
						{#if isDefault}
							<span class="task-time-tracker-option-note">Default</span>
						{/if}
					</label>
					{@render playButton(sound, sound, name)}
				</div>
			{/each}
		</div>
	{/each}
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

	.task-time-tracker-sound-row label {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--size-4-2);
		min-height: var(--input-height);
		cursor: pointer;
	}
</style>
