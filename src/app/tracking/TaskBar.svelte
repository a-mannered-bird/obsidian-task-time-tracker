<script lang="ts">
	import { Platform, prepareFuzzySearch, type SearchResult } from 'obsidian'
	import { untrack } from 'svelte'
	import { loadVaultEntries } from 'app/vault/notePicker'
	import { addToPlan } from './plan'
	import { controlHint } from 'app/kit/shortcuts'
	import { startTask } from './trackerActions'
	import { isRunning } from 'core/model/note'
	import { strong } from 'core/model/richText'
	import {
		groupBreaks,
		selectionAfter,
		suggestionChoice,
		suggestionGroup,
		suggestionLabel,
		suggestionMeta,
		suggestionRunning,
		suggestionTags,
		taskSuggestions,
		type TaskSuggestion,
		type VaultPickerEntries,
	} from 'core/tracking/taskPicker'
	import { prepareWordSearch } from 'core/model/wordSearch'
	import { formatTimeOfDay } from 'core/tracking/timeline'
	import {
		barAction,
		holdAlt,
		INITIAL_BAR_MODE,
		keepFlip,
		lastTaskEnd,
		pressBarButton,
		releaseFlip,
		startActions,
		startIcon,
		type BarAction,
		type BarButton,
		type BarChoice,
		type BarMode,
	} from 'core/tracking/tracker'
	import type { TaskChoice } from 'core/tracking/toggle'
	import type { Task } from 'core/model/types/tasks'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { fitInScroller } from 'app/kit/scroller'
	import { instantTooltip } from 'app/kit/tooltip'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		tasks: Task[]
		/** Placeholder of the field for what picking a task does. */
		placeholders: Record<BarAction, string>
		/** Heading over the note's tasks: `Today`, or the note's day. */
		noteHeading: string
		/** Set by the last pressed button; the tab's rows follow it too. */
		mode?: BarMode
		/** A button was pressed, not Alt held: the mode to remember. */
		onchoose?: (choice: BarChoice) => void
		/** A day over or to come: picking only plans, nothing starts there. */
		planOnly?: boolean
		/** What planning a picked task does, instead of adding it to the plan. */
		onplan?: (choice: TaskChoice) => void
		/** The note's tasks offered when planning; none by default. */
		plannable?: Task[]
		/** What a row says on its right, instead of its clock or note count. */
		metaOf?: (name: string) => string | null
	}

	let {
		plugin,
		tasks,
		placeholders,
		noteHeading,
		mode = $bindable(INITIAL_BAR_MODE),
		onchoose,
		planOnly = false,
		onplan,
		plannable = [],
		metaOf,
	}: Props = $props()

	/** Other notes' tasks listed before anything is typed, or once typed. */
	const OTHER_LIMIT = 8

	const LISTBOX_ID = 'task-time-tracker-bar-options'

	const SWITCH_MODE = 'Switch mode'
	const START_MODE = 'Start mode'
	const TOGGLE_MODE = 'Toggle mode'
	const LAST_END_MODE = 'From last end mode'
	const PLAN_MODE = 'Plan mode'
	const SWITCH_MODE_HINT = 'Start the task you pick and stop the running ones'
	const START_MODE_HINT = 'Start the task you pick now'
	const TOGGLE_MODE_HINT =
		'Start the task you pick alongside the running ones, which keep running'
	const PLAN_MODE_HINT =
		'Add a task to your day without starting or stopping any timer.'

	let query = $state('')
	let open = $state(false)
	let selected = $state(0)
	let vault = $state<VaultPickerEntries | null>(null)
	let input = $state<HTMLInputElement | null>(null)

	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	const lastEnd = $derived(lastTaskEnd(tasks))
	const actions = $derived(startActions(tasks.filter(isRunning), lastEnd))
	const action = $derived<BarAction>(
		planOnly ? 'plan' : barAction(mode, actions)
	)
	const starting = $derived(action === 'start' || action === 'switch')

	const options = $derived(
		taskSuggestions({
			query,
			// The note's tasks are already planned: unless told which can be,
			// planning offers the other notes' tasks and new ones.
			tasks: action === 'plan' ? plannable : tasks,
			noteNames: tasks.map((task) => task.name),
			vault: vault ?? 'loading',
			prepareMatch: (words) => prepareWordSearch(words, prepareFuzzySearch),
			otherLimit: OTHER_LIMIT,
			offersCreate: true,
		})
	)
	const breaks = $derived(
		groupBreaks(options.map(suggestionGroup), noteHeading)
	)
	const current = $derived(open ? (options[selected] ?? null) : null)

	/*
	 * Typing starts from the best match; rows changing under an unchanged
	 * query (the vault scan ends, the note changes) keep the highlighted one.
	 */
	let shown = { query: '', rows: [] as Option[] }
	$effect.pre(() => {
		const rows = options
		const previous = shown
		shown = { query, rows }
		untrack(() => {
			selected =
				query === previous.query
					? (selectionAfter(previous.rows, selected, rows) ?? 0)
					: 0
		})
	})

	function optionId(index: number) {
		return `${LISTBOX_ID}-${index}`
	}

	type Option = TaskSuggestion<SearchResult>

	function optionMeta(option: Option): string | null {
		if (!metaOf) return suggestionMeta(option)
		const name = suggestionChoice(option)?.name
		return name === undefined ? null : metaOf(name)
	}

	function reset() {
		query = ''
		selected = 0
		open = false
		input?.blur()
	}

	/** Open the list on a query, as if typed. */
	export function searchFor(text: string) {
		query = text
		open = true
		input?.focus()
	}

	function run(option: Option | null, as: BarAction) {
		const choice = option ? suggestionChoice(option) : null
		if (!choice) {
			input?.focus()
			return
		}
		reset()
		if (as === 'plan') {
			if (onplan) onplan(choice)
			else void addToPlan(plugin, choice)
		} else void startTask(plugin, choice, as)
	}

	/**
	 * A button sets the mode; it also acts on the highlighted task when
	 * something is typed. Otherwise only Plan opens the list to pick from:
	 * the start buttons set the way of starting for the rows too.
	 */
	function press(button: BarButton) {
		mode = pressBarButton(mode, button, actions)
		onchoose?.({ start: mode.start, planning: mode.planning })
		if (query.trim() !== '') run(options[selected] ?? null, action)
		else if (button === 'plan') {
			input?.focus()
			open = true
		}
	}

	// On the field's own window: Obsidian can show the view in a popout.
	$effect(() => {
		const win = input?.ownerDocument.defaultView
		if (!win) return
		const onAlt = (event: KeyboardEvent) => {
			if (event.key !== 'Alt') return
			mode = holdAlt(mode, event.type === 'keydown', actions)
		}
		// The keyup is lost when the window loses the focus with Alt down.
		const onWindowBlur = () => (mode = holdAlt(mode, false, actions))
		win.addEventListener('keydown', onAlt)
		win.addEventListener('keyup', onAlt)
		win.addEventListener('blur', onWindowBlur)
		return () => {
			win.removeEventListener('keydown', onAlt)
			win.removeEventListener('keyup', onAlt)
			win.removeEventListener('blur', onWindowBlur)
		}
	})

	/** Read again on each focus: other notes' tasks change while the view stays open. */
	function onFocus() {
		open = true
		void loadVaultEntries(plugin).then((entries) => (vault = entries))
	}

	function onInput() {
		open = true
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault()
			open = true
			const step = event.key === 'ArrowDown' ? 1 : -1
			const count = options.length
			if (count > 0) selected = (selected + step + count) % count
		} else if (event.key === 'Enter') {
			event.preventDefault()
			const modifier = Platform.isMacOS ? event.metaKey : event.ctrlKey
			if (modifier && actions.secondary && !planOnly)
				run(current, actions.secondary)
			else run(current, action)
		} else if (event.key === 'Escape') {
			if (open) {
				event.preventDefault()
				open = false
			}
		}
	}

	// Mouse presses inside the list must not blur the input first, which
	// would close the list before the click lands.
	function keepFocus(event: MouseEvent) {
		event.preventDefault()
	}

	function onSelect(index: number) {
		selected = index
	}
</script>

<div class="bar">
	<div class="field-wrap">
		<div class="field">
			<span class="field-icon" use:icon={'search'}></span>
			<input
				bind:this={input}
				bind:value={query}
				type="text"
				role="combobox"
				aria-label={planOnly ? 'Task to plan' : 'Task to start'}
				aria-expanded={open && options.length > 0}
				aria-controls={LISTBOX_ID}
				aria-autocomplete="list"
				aria-activedescendant={current ? optionId(selected) : undefined}
				placeholder={placeholders[action]}
				onfocus={onFocus}
				onmousedown={() => (mode = keepFlip(mode))}
				onblur={() => {
					open = false
					mode = releaseFlip(mode)
				}}
				oninput={onInput}
				onkeydown={onKeydown}
			/>
		</div>

		{#if open && options.length > 0}
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -- keeps focus on the combobox -->
			<ul
				id={LISTBOX_ID}
				class="options"
				role="listbox"
				aria-label="Suggestions"
				onmousedown={keepFocus}
				use:fitInScroller
			>
				{#each options as option, index (index)}
					{@const groupBreak = breaks.get(index)}
					{@const label = suggestionLabel(option, tagMappings, iconAvailable)}
					{#if groupBreak && 'heading' in groupBreak}
						<li class="group" role="presentation">{groupBreak.heading}</li>
					{:else if groupBreak}
						<li class="separator" role="presentation"></li>
					{/if}
					<li
						id={optionId(index)}
						class="option"
						class:is-selected={index === selected}
						class:create={option.kind === 'create'}
						class:loading={option.kind === 'loading'}
						class:running={suggestionRunning(option)}
						role="option"
						aria-selected={index === selected}
						aria-disabled={option.kind === 'loading' || undefined}
						onmousemove={() => onSelect(index)}
						onclick={() => run(option, action)}
						onkeydown={() => {}}
					>
						<span class="option-label"
							>{#if label.icon}<span
									class="task-time-tracker-label-icon"
									aria-hidden="true"
									style:--icon-color={label.icon.color}
									use:icon={label.icon.id}
								></span>{/if}{label.text}</span
						>
						{#if suggestionTags(option)}
							<span class="option-tags">{suggestionTags(option)}</span>
						{/if}
						{#if optionMeta(option)}
							<span class="option-meta">{optionMeta(option)}</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if !planOnly}
		{#if actions.secondary === 'fromLastEnd' && lastEnd}
			{@const since = formatTimeOfDay(lastEnd)}
			<button
				class="secondary-button"
				class:mod-cta={action === 'fromLastEnd'}
				aria-label={LAST_END_MODE}
				aria-pressed={action === 'fromLastEnd'}
				use:instantTooltip={() => [
					[strong(LAST_END_MODE)],
					`Start the task you pick at ${since}, when the last task ended`,
					controlHint(plugin, 'fromLastEnd'),
				]}
				use:icon={startIcon('fromLastEnd')}
				onmousedown={keepFocus}
				onclick={() => press('fromLastEnd')}
			></button>
		{/if}
		<button
			class="start-button"
			class:mod-cta={starting}
			aria-label={actions.primary === 'switch'
				? SWITCH_MODE
				: actions.secondary
					? START_MODE
					: 'Start'}
			aria-pressed={starting}
			use:instantTooltip={() => [
				...(actions.primary === 'switch'
					? [[strong(SWITCH_MODE)], SWITCH_MODE_HINT]
					: actions.secondary
						? [[strong(START_MODE)], START_MODE_HINT]
						: []),
				controlHint(plugin, actions.primary),
			]}
			use:icon={startIcon(actions.primary)}
			onmousedown={keepFocus}
			onclick={() => press('primary')}
		></button>
		{#if actions.secondary === 'alongside'}
			<button
				class="secondary-button"
				class:mod-cta={action === 'alongside'}
				aria-label={TOGGLE_MODE}
				aria-pressed={action === 'alongside'}
				use:instantTooltip={() => [
					[strong(TOGGLE_MODE)],
					TOGGLE_MODE_HINT,
					controlHint(plugin, 'alongside'),
				]}
				use:icon={startIcon('alongside')}
				onmousedown={keepFocus}
				onclick={() => press('alongside')}
			></button>
		{/if}
		<button
			class="plan-button"
			class:mod-cta={action === 'plan'}
			aria-label={PLAN_MODE}
			aria-pressed={action === 'plan'}
			use:instantTooltip={() => [
				[strong(PLAN_MODE)],
				PLAN_MODE_HINT,
				controlHint(plugin, 'plan'),
			]}
			use:icon={'list-plus'}
			onmousedown={keepFocus}
			onclick={() => press('plan')}
		></button>
	{/if}
</div>

<style>
	/* The list opens under the whole bar, buttons included: the field
	   alone is too narrow for task names in a sidebar. */
	.bar {
		position: relative;
		display: flex;
		gap: 0.5em;
		align-items: stretch;
	}

	.field-wrap {
		flex: 1;
		min-width: 0;
	}

	.field {
		display: flex;
		align-items: baseline;
		gap: 0.4em;
		height: 100%;
		padding: 0 0.6em;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--input-radius);
		background: var(--background-modifier-form-field);
		color: var(--text-muted);
	}

	.field:focus-within {
		border-color: var(--interactive-accent);
		box-shadow: 0 0 0 2px var(--background-modifier-border-focus);
	}

	/* Centering the boxes leaves the icon off by a font-dependent amount:
	   the icon's bottom sits on the text baseline instead, then moves so
	   the magnifier's circle (centered 11/24 down the Lucide glyph) meets
	   the middle of the capitals, whatever the font size. */
	.field-icon {
		display: inline-flex;
		translate: 0 calc(100% * 13 / 24 - 0.5cap);
	}

	.field input {
		all: unset;
		flex: 1;
		min-width: 0;
		padding: 0.5em 0;
		color: var(--text-normal);
	}

	.field input::placeholder {
		color: var(--text-faint);
	}

	/* Auto height lets the bar stretch them to the field's height, which
	   Obsidian's fixed button height would otherwise override. */
	.start-button,
	.secondary-button,
	.plan-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: auto;
		padding: 0 var(--size-4-3);
		cursor: pointer;
	}

	.options {
		position: absolute;
		z-index: var(--layer-popover);
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		margin: 0;
		padding: 0.3em;
		list-style: none;
		max-height: min(22em, var(--fit-height, 22em));
		overflow-y: auto;
		background: var(--background-primary);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
		box-shadow: var(--shadow-s);
	}

	.group {
		padding: 0.8em 0.6em 0.5em;
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
	}

	.separator {
		height: 1px;
		margin: 0.3em 0.4em;
		background: var(--background-modifier-border);
	}

	.option {
		display: flex;
		align-items: center;
		gap: 0.6em;
		min-height: 2.2em;
		padding: 0 0.6em;
		border-radius: var(--radius-s);
		cursor: pointer;
	}

	.option.is-selected {
		background: var(--background-modifier-hover);
	}

	.option-label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.option.loading .option-label {
		color: var(--text-faint);
		font-style: italic;
	}

	.option.create .option-label {
		color: var(--text-accent);
	}

	.option.running .option-label {
		font-weight: var(--font-semibold);
		color: var(--text-accent);
	}

	.option.running .option-meta {
		color: var(--text-accent);
	}

	.option-tags {
		flex-shrink: 0;
		font-size: var(--font-ui-smaller);
		color: var(--tag-color);
	}

	.option-meta {
		flex-shrink: 0;
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
	}
</style>
