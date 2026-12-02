<script lang="ts">
	import {
		BLOCKED_MESSAGE,
		BLOCKED_TITLE,
		CHOICE_TITLE,
		CHOOSE_DAILY,
		CHOOSE_TRACKER,
		choiceMessage,
		OPEN_CORE_PLUGINS,
		USE_TRACKER_INSTEAD,
		type NoteLocation,
	} from 'core/notes/noteLocation'
	import { icon } from 'app/kit/icon'
	import { confirmLocationSwitch } from 'app/vault/noteLocationPrompts'
	import { openCorePluginsSettings } from 'app/kit/settingsTabs'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		status: 'unchosen' | 'blocked'
	}

	const { plugin, status }: Props = $props()

	function choose(location: NoteLocation) {
		void plugin.setNoteLocation(location)
	}

	async function useTrackerInstead() {
		if (await confirmLocationSwitch(plugin.app, 'daily', 'tracker'))
			choose('tracker')
	}
</script>

<section
	class="note-location-card"
	class:is-blocked={status === 'blocked'}
	aria-labelledby="note-location-title"
>
	{#if status === 'unchosen'}
		<span class="card-icon" use:icon={'folder-tree'}></span>
		<h3 id="note-location-title">{CHOICE_TITLE}</h3>
		<p>{choiceMessage(plugin.settings.trackingNotes)}</p>
		<div class="card-buttons">
			<button class="mod-cta" onclick={() => choose('daily')}>
				{CHOOSE_DAILY}
			</button>
			<button onclick={() => choose('tracker')}>{CHOOSE_TRACKER}</button>
		</div>
	{:else}
		<span class="card-icon" use:icon={'calendar-off'}></span>
		<h3 id="note-location-title">{BLOCKED_TITLE}</h3>
		<p>{BLOCKED_MESSAGE}</p>
		<div class="card-buttons">
			<button
				class="mod-cta"
				onclick={() => openCorePluginsSettings(plugin.app)}
			>
				{OPEN_CORE_PLUGINS}
			</button>
			<button onclick={() => void useTrackerInstead()}>
				{USE_TRACKER_INSTEAD}
			</button>
		</div>
	{/if}
</section>

<style>
	.note-location-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--size-4-2);
		margin-top: var(--size-4-4);
		padding: var(--size-4-4);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
		text-align: center;
	}

	.note-location-card.is-blocked {
		border-color: rgba(var(--color-orange-rgb), 0.5);
		background: rgba(var(--color-orange-rgb), 0.08);
	}

	.card-icon {
		display: inline-flex;
		color: var(--text-accent);
	}

	.is-blocked .card-icon {
		color: var(--color-orange);
	}

	.card-icon :global(svg) {
		width: var(--icon-l);
		height: var(--icon-l);
	}

	h3 {
		margin: 0;
		font-size: var(--font-ui-medium);
	}

	p {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	.card-buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--size-4-2);
		margin-top: var(--size-4-2);
	}
</style>
