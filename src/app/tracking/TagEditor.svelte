<script lang="ts">
	import type { TFile } from 'obsidian'
	import { onMount } from 'svelte'
	import { applyTags, chooseTagScope } from './tagScopeActions'
	import { tagSuggestions } from 'core/tracking/rowTags'
	import type { Task } from 'core/model/types/tasks'
	import { placeInScroller } from 'app/kit/scroller'
	import TagChips from 'app/kit/TagChips.svelte'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		file: TFile
		task: Task
		/** The note's tasks, whose tags are suggested first. */
		noteTasks: Task[]
		onclose: () => void
	}

	const { plugin, file, task, noteTasks, onclose }: Props = $props()

	// Edited from the tags shown when it opened, not followed live.
	// svelte-ignore state_referenced_locally
	const initial = [...new Set(task.tags)]
	let tags = initial
	let chips: TagChips | null = null
	let saving = false

	async function save() {
		if (saving || !chips?.commitTyped()) return
		saving = true
		try {
			const scope = await chooseTagScope(plugin, file, task.name, initial, tags)
			if (!scope) {
				chips?.focus()
				return
			}
			onclose()
			await applyTags(plugin, file, task.name, tags, scope)
		} finally {
			saving = false
		}
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return
		event.preventDefault()
		// A half-typed tag goes first, so Escape never loses the chips edited.
		if (!chips?.clearTyped()) onclose()
	}

	onMount(() => {
		void plugin.vaultTasks.ensureBuilt()
	})
</script>

<div
	class="tag-editor"
	role="dialog"
	aria-label={`Tags of ${task.name}`}
	tabindex="-1"
	onkeydown={onKeyDown}
	use:placeInScroller
>
	<p class="tag-editor-title">Tags of {task.name}</p>
	<TagChips
		bind:this={chips}
		app={plugin.app}
		{initial}
		mappings={plugin.settings.tagMappings}
		suggestions={(shown) =>
			tagSuggestions(noteTasks, plugin.vaultTasks.allTags(), shown)}
		onchange={(next) => (tags = next)}
		onsubmit={() => void save()}
	/>
	<div class="tag-editor-buttons">
		<button onclick={onclose}>Cancel</button>
		<button class="mod-cta" onclick={() => void save()}>Save</button>
	</div>
</div>

<style>
	.tag-editor {
		position: absolute;
		top: calc(100% + 2px);
		left: 0;
		right: 0;
		z-index: var(--layer-popover);
		max-height: var(--fit-height);
		overflow-y: auto;
		padding: 0.6em 0.75em;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
		background: var(--background-primary);
		box-shadow: var(--shadow-s);
		cursor: default;
	}

	.tag-editor:global([data-side='above']) {
		top: auto;
		bottom: calc(100% + 2px);
	}

	.tag-editor-title {
		margin: 0;
		font-weight: var(--font-semibold);
	}

	.tag-editor :global(.task-time-tracker-chips) {
		margin: 0.5em 0;
	}

	.tag-editor-buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5em;
	}
</style>
