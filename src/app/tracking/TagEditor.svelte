<script lang="ts">
	import type { Menu, TFile } from 'obsidian'
	import { onMount } from 'svelte'
	import { applyTags, chooseTagScope } from './tagScopeActions'
	import { openTagMenu } from './tagMenu'
	import { replaceTags } from 'core/manage/tagOperations'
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

	// Edited from the tags shown when it opened: of later changes, only those
	// of the tags themselves are followed (see onTagsReplaced).
	// svelte-ignore state_referenced_locally
	const opened = [...new Set(task.tags)]
	let initial = opened
	let tags = opened
	let chips: TagChips | null = null
	let saving = false
	const mappings = $derived(plugin.liveSettings.current.tagMappings)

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

	/**
	 * The Escape closing a chip's menu reaches the editor too, as the focus
	 * stays in it: the menu counts as open until that key is done.
	 */
	let openMenus = 0
	function trackMenu(menu: Menu) {
		openMenus++
		menu.onHide(() => window.setTimeout(() => openMenus--))
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || openMenus > 0) return
		event.preventDefault()
		// A half-typed tag goes first, so Escape never loses the chips edited.
		if (!chips?.clearTyped()) onclose()
	}

	onMount(() => {
		void plugin.vaultTasks.ensureBuilt()
		// Else saving would bring back a tag renamed or deleted meanwhile.
		return plugin.onTagsReplaced((replacement) => {
			initial = replaceTags(initial, replacement)
			chips?.setTags(replaceTags(tags, replacement))
		})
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
		initial={opened}
		{mappings}
		suggestions={(shown) =>
			tagSuggestions(noteTasks, plugin.vaultTasks.allTags(), shown)}
		onchange={(next) => (tags = next)}
		onpick={(tag, event) => void openTagMenu(plugin, event, tag, trackMenu)}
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
