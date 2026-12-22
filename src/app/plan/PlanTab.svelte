<script lang="ts">
	import { Menu, moment } from 'obsidian'
	import { onMount } from 'svelte'
	import { seriesColor, taskColor } from 'core/model/chartColors'
	import {
		formatClockMinutes,
		formatHoursMinutes,
		getMinutesBetween,
	} from 'core/model/time'
	import type { DailyLog } from 'core/notes/dailyLogs'
	import {
		ESTIMATE_STEP,
		clampZoom,
		estimateForRemaining,
		hourglassLayout,
		snapEstimate,
		ZOOM_LIMITS,
	} from 'core/plan/hourglass'
	import { describeEndSource, describeSuggestion } from 'core/plan/planText'
	import type { Suggestion } from 'core/plan/suggestions'
	import { describePlanWarning, type PlanWarning } from 'core/plan/warnings'
	import { icon } from 'app/kit/icon'
	import type TaskTimeTracker from 'main'
	import Hourglass from './Hourglass.svelte'
	import {
		addSuggestions,
		ignoreSuggestionsOn,
		resetIgnoredOn,
		setEstimate,
	} from './planActions'
	import { dayPlanOf, endOverrideOf, setEndOverride } from './planData'

	type Props = {
		plugin: TaskTimeTracker
		log: DailyLog | null
		loading: boolean
		now: Date
		/** The day is over: the tab reviews it. */
		past: boolean
		/** The vault index this tab waited for is built. */
		onready: () => void
	}

	const { plugin, log, loading, now, past, onready }: Props = $props()

	// svelte-ignore state_referenced_locally -- the plugin never changes
	let indexReady = $state(plugin.vaultTasks.isReady)
	/** Bumped when any note changes: the plan reads the other notes. */
	let notesVersion = $state(0)
	/** Bumped when the end of day is set in the tab. */
	let overrideVersion = $state(0)
	let zoom = $state(1)
	let sheet = $state<'warnings' | 'suggestions' | null>(null)
	let room = $state(0)
	let width = $state(0)
	let scroller = $state<HTMLElement | null>(null)
	/** A slice being dragged, its minutes left shown before it is written. */
	let preview = $state<{ name: string; minutes: number } | null>(null)

	const taskColors = $derived(plugin.liveSettings.current.taskColors)
	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	const ignored = $derived(plugin.liveSettings.current.ignoredPlanSuggestions)

	const plan = $derived.by(() => {
		void notesVersion
		void overrideVersion
		void ignored
		if (!log || !indexReady) return null
		return dayPlanOf(plugin, log, now, past)
	})

	const layout = $derived.by(() => {
		if (!plan) return null
		const shown = hourglassLayout(plan)
		if (!preview) return shown
		const { name, minutes } = preview
		return {
			...shown,
			top: shown.top.map((slice) =>
				slice.task.name === name ? { ...slice, minutes } : slice
			),
		}
	})

	const fit = $derived.by(() => {
		if (!plan || !layout) return null
		const need = layout.top.reduce((sum, slice) => sum + slice.minutes, 0)
		return { need, over: need - plan.capacity.left }
	})

	const shownSuggestions = $derived(
		plan?.suggestions.filter((suggestion) => !suggestion.ignored) ?? []
	)
	const ignoredCount = $derived(
		plan?.suggestions.filter((suggestion) => suggestion.ignored).length ?? 0
	)

	function colorOf(name: string): string {
		const index = log?.tasks.findIndex((task) => task.name === name) ?? -1
		const tags = log?.tasks[index]?.tags ?? []
		return (
			taskColor(name, tags, taskColors, tagMappings) ??
			seriesColor(Math.max(0, index))
		)
	}

	function taskOf(name: string) {
		return plan?.tasks.find((task) => task.name === name) ?? null
	}

	function write(name: string, minutes: number | null) {
		if (log?.file) void setEstimate(plugin, log.file, name, minutes)
	}

	function step(name: string, minutes: number) {
		const task = taskOf(name)
		if (!task || task.estimate === null) return
		write(name, snapEstimate(task.estimate + minutes))
	}

	function commit(name: string, minutes: number) {
		const task = taskOf(name)
		preview = null
		if (task) write(name, estimateForRemaining(task, minutes))
	}

	function openMenu(name: string, event: MouseEvent) {
		const task = taskOf(name)
		if (!task || task.estimate === null || past) return
		event.preventDefault()
		const menu = new Menu()
		menu.addItem((item) =>
			item
				.setTitle(`Raise by ${formatHoursMinutes(ESTIMATE_STEP)}`)
				.setIcon('plus')
				.onClick(() => step(name, ESTIMATE_STEP))
		)
		menu.addItem((item) =>
			item
				.setTitle(`Lower by ${formatHoursMinutes(ESTIMATE_STEP)}`)
				.setIcon('minus')
				.onClick(() => step(name, -ESTIMATE_STEP))
		)
		menu.addItem((item) =>
			item
				.setTitle('Remove estimate')
				.setIcon('trash-2')
				.onClick(() => write(name, null))
		)
		menu.showAtMouseEvent(event)
	}

	function moveEnd(minutes: number) {
		if (!log || !plan) return
		const earliest = plan.capacity.start.minutes + plan.capacity.gone + 15
		setEndOverride(
			log.date,
			Math.max(earliest, plan.capacity.end.minutes + minutes)
		)
		overrideVersion++
	}

	function resetEnd() {
		if (!log) return
		setEndOverride(log.date, null)
		overrideVersion++
	}

	function act(warning: PlanWarning) {
		if (!log?.file) return
		if (warning.kind === 'no-estimate') {
			const suggestion = plan?.suggestions.find((s) => s.name === warning.name)
			if (suggestion) {
				void addSuggestions(plugin, log.file, [suggestion], () => warning.fix)
			}
		} else if ('fix' in warning) {
			write(warning.name, warning.fix)
		}
	}

	function add(suggestions: Suggestion[]) {
		if (log?.file) void addSuggestions(plugin, log.file, suggestions)
	}

	function ignore(names: string[]) {
		if (log) void ignoreSuggestionsOn(plugin, log.date, names)
	}

	function setZoom(next: number, anchor?: number) {
		const old = zoom
		const clamped = clampZoom(next)
		if (clamped === old) return
		const element = scroller
		const at = anchor ?? (element ? element.clientHeight / 2 : 0)
		const top = element?.scrollTop ?? 0
		zoom = clamped
		if (element) {
			window.requestAnimationFrame(() => {
				element.scrollTop = ((top + at) * clamped) / old - at
			})
		}
	}

	function onWheel(event: WheelEvent) {
		// Trackpad pinches arrive as wheel events with ctrlKey set.
		if (!event.ctrlKey && !event.metaKey) return
		event.preventDefault()
		const rect = scroller?.getBoundingClientRect()
		setZoom(
			zoom * Math.exp(-event.deltaY * 0.01),
			event.clientY - (rect?.top ?? 0)
		)
	}

	$effect(() => {
		const element = scroller
		if (!element) return
		// Not through a Svelte attribute, which would make it passive.
		element.addEventListener('wheel', onWheel, { passive: false })
		return () => element.removeEventListener('wheel', onWheel)
	})

	onMount(() => {
		const stopNotes = plugin.dailyLogs.viewUpdates.onChange(
			() => notesVersion++
		)
		if (!indexReady) {
			void plugin.vaultTasks.ensureBuilt().then(() => {
				indexReady = true
				onready()
			})
		}
		return stopNotes
	})

	const weekday = $derived(log ? moment(log.date).format('dddd') : '')
	const overridden = $derived(log ? endOverrideOf(log.date) !== null : false)
</script>

<div class="plan-tab" aria-busy={loading || !plan}>
	{#if !log}
		<p class="plan-empty">No note for this day.</p>
	{:else if !plan || !layout || !fit}
		<p class="plan-empty">Reading your notes…</p>
	{:else}
		<header class="plan-header">
			<div class="plan-bounds">
				<span>{formatClockMinutes(plan.capacity.start.minutes)} to</span>
				{#if !past}
					<button
						type="button"
						class="plan-step"
						aria-label="End the day 15 minutes earlier"
						onclick={() => moveEnd(-15)}>−</button
					>
				{/if}
				<span class="plan-end"
					>{formatClockMinutes(plan.capacity.end.minutes)}</span
				>
				{#if !past}
					<button
						type="button"
						class="plan-step"
						aria-label="End the day 15 minutes later"
						onclick={() => moveEnd(15)}>+</button
					>
				{/if}
				<span class="plan-source">
					{describeEndSource(plan.capacity.end.source, weekday)}
				</span>
				{#if overridden}
					<button type="button" class="plan-link" onclick={resetEnd}
						>Reset</button
					>
				{/if}
			</div>
			<div class="plan-left">
				{#if past}
					<span>
						<strong>{formatHoursMinutes(plan.spent.covered)}</strong> tracked
					</span>
				{:else}
					<span>
						<strong>{formatHoursMinutes(plan.capacity.left)}</strong> left
					</span>
				{/if}
				<div class="plan-zoom">
					<button
						type="button"
						aria-label="Zoom out"
						disabled={zoom <= ZOOM_LIMITS.min}
						onclick={() => setZoom(zoom / ZOOM_LIMITS.step)}
						use:icon={'zoom-out'}
					></button>
					<span>{Math.round(zoom * 100)}%</span>
					<button
						type="button"
						aria-label="Zoom in"
						disabled={zoom >= ZOOM_LIMITS.max}
						onclick={() => setZoom(zoom * ZOOM_LIMITS.step)}
						use:icon={'zoom-in'}
					></button>
				</div>
			</div>
		</header>

		<div class="plan-room" bind:clientHeight={room} bind:clientWidth={width}>
			<div class="plan-scroller" bind:this={scroller}>
				{#if room > 0}
					<Hourglass
						{layout}
						capacity={plan.capacity}
						{fit}
						{room}
						{width}
						{zoom}
						{colorOf}
						review={past}
						onpreview={(name, minutes) => (preview = { name, minutes })}
						oncommit={commit}
						onstep={step}
						onmenu={openMenu}
						nowMinutes={getMinutesBetween(log.date, now)}
					/>
				{/if}
			</div>

			{#if sheet}
				<div
					class="plan-sheet"
					role="dialog"
					aria-label={sheet === 'warnings' ? 'Warnings' : 'Suggestions'}
				>
					<div class="plan-sheet-head">
						<h3>{sheet === 'warnings' ? 'Warnings' : 'Suggestions'}</h3>
						{#if sheet === 'suggestions'}
							{#if ignoredCount > 0}
								<button
									type="button"
									onclick={() => log && void resetIgnoredOn(plugin, log.date)}
								>
									Reset ignored ({ignoredCount})
								</button>
							{/if}
							{#if shownSuggestions.length > 0}
								<button type="button" onclick={() => add(shownSuggestions)}
									>Accept all</button
								>
								<button
									type="button"
									onclick={() => ignore(shownSuggestions.map((s) => s.name))}
								>
									Ignore all
								</button>
							{/if}
						{/if}
						<button
							type="button"
							aria-label="Close"
							onclick={() => (sheet = null)}
							use:icon={'x'}
						></button>
					</div>
					{#if sheet === 'warnings'}
						{#each plan.warnings as warning, index (index)}
							{@const text = describePlanWarning(warning, log.date)}
							<div class="plan-warning">
								<span class="plan-warning-icon" use:icon={'alert-triangle'}
								></span>
								<div class="plan-text">
									<div>{text.text}</div>
									<div class="plan-detail">{text.detail}</div>
									{#if text.action}
										<button
											type="button"
											class="plan-fix"
											onclick={() => act(warning)}>{text.action}</button
										>
									{/if}
								</div>
							</div>
						{:else}
							<p class="plan-detail">The plan fits your day and your goals.</p>
						{/each}
					{:else}
						{#each shownSuggestions as suggestion (suggestion.name)}
							<div class="plan-suggestion">
								<span
									class="plan-dot"
									style:background={colorOf(suggestion.name)}
								></span>
								<div class="plan-text">
									<div>{suggestion.name}</div>
									<div class="plan-detail">
										{describeSuggestion(suggestion, weekday)}
									</div>
								</div>
								<button
									type="button"
									class="mod-cta"
									aria-label="Plan {suggestion.name} for {formatHoursMinutes(
										suggestion.estimate.minutes
									)}"
									onclick={() => add([suggestion])}
								>
									+ {formatHoursMinutes(suggestion.estimate.minutes)}
								</button>
								<button
									type="button"
									aria-label="Ignore {suggestion.name}"
									onclick={() => ignore([suggestion.name])}
									use:icon={'x'}
								></button>
							</div>
						{:else}
							<p class="plan-detail">Nothing left to suggest.</p>
						{/each}
					{/if}
				</div>
			{/if}
		</div>

		{#if !past}
			<div class="plan-bar">
				<button
					type="button"
					class:has-warnings={plan.warnings.length > 0}
					aria-pressed={sheet === 'warnings'}
					onclick={() => (sheet = sheet === 'warnings' ? null : 'warnings')}
				>
					<span use:icon={'alert-triangle'}></span>
					{plan.warnings.length === 0
						? 'No warnings'
						: `${plan.warnings.length} warning${plan.warnings.length > 1 ? 's' : ''}`}
				</button>
				<button
					type="button"
					aria-pressed={sheet === 'suggestions'}
					onclick={() =>
						(sheet = sheet === 'suggestions' ? null : 'suggestions')}
				>
					<span use:icon={'lightbulb'}></span>
					{shownSuggestions.length === 0
						? 'No suggestions'
						: `${shownSuggestions.length} suggestion${shownSuggestions.length > 1 ? 's' : ''}`}
				</button>
			</div>
		{/if}
	{/if}
</div>

<style>
	.plan-tab {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 360px;
	}

	.plan-empty {
		color: var(--text-muted);
	}

	.plan-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--size-4-2);
		flex-wrap: wrap;
		padding-bottom: var(--size-4-2);
		font-size: var(--font-ui-small);
		color: var(--text-muted);
	}

	.plan-bounds {
		display: flex;
		align-items: center;
		gap: var(--size-4-1);
		flex-wrap: wrap;
	}

	.plan-end,
	.plan-left strong {
		color: var(--text-normal);
		font-weight: var(--font-semibold);
		font-variant-numeric: tabular-nums;
	}

	.plan-step {
		height: 22px;
		min-width: 22px;
		padding: 0 6px;
	}

	.plan-link {
		background: none;
		box-shadow: none;
		color: var(--text-accent);
		padding: 0 4px;
	}

	.plan-room {
		position: relative;
		flex: 1;
		min-height: 0;
	}

	.plan-scroller {
		position: absolute;
		inset: 0;
		overflow-y: auto;
		overflow-x: hidden;
	}

	.plan-left {
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
		margin-left: auto;
	}

	.plan-zoom {
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 2px;
		border-radius: var(--radius-m);
		background: var(--background-primary);
		border: 1px solid var(--background-modifier-border);
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.plan-zoom button {
		height: 24px;
		padding: 0 4px;
		background: none;
		box-shadow: none;
	}

	.plan-sheet {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		max-height: 78%;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: var(--size-4-2);
		padding: var(--size-4-3);
		background: var(--background-primary);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-l) var(--radius-l) 0 0;
		box-shadow: var(--shadow-l);
		z-index: 10;
	}

	.plan-sheet-head {
		display: flex;
		align-items: center;
		gap: var(--size-4-1);
	}

	.plan-sheet-head h3 {
		flex: 1;
		margin: 0;
		font-size: var(--font-ui-medium);
	}

	.plan-warning,
	.plan-suggestion {
		display: flex;
		align-items: flex-start;
		gap: var(--size-4-2);
		padding: var(--size-4-2);
		border-radius: var(--radius-m);
		font-size: var(--font-ui-small);
	}

	.plan-warning {
		background: color-mix(in srgb, var(--text-error) 8%, transparent);
		border: 1px solid color-mix(in srgb, var(--text-error) 35%, transparent);
	}

	.plan-warning-icon {
		color: var(--text-error);
		flex: none;
	}

	.plan-suggestion {
		border: 1px dashed var(--background-modifier-border);
	}

	.plan-dot {
		width: 10px;
		height: 10px;
		margin-top: 4px;
		border-radius: 50%;
		flex: none;
	}

	.plan-text {
		flex: 1;
		min-width: 0;
	}

	.plan-detail {
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	.plan-fix {
		margin-top: var(--size-4-1);
	}

	.plan-warning button,
	.plan-suggestion button {
		flex: none;
		white-space: nowrap;
	}

	.plan-bar {
		display: flex;
		gap: var(--size-4-2);
		padding-top: var(--size-4-2);
	}

	.plan-bar button {
		flex: 1;
		gap: var(--size-4-1);
	}

	.plan-bar button.has-warnings {
		color: var(--text-error);
		border: 1px solid color-mix(in srgb, var(--text-error) 50%, transparent);
	}
</style>
