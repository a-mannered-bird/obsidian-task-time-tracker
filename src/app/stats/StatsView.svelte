<script lang="ts">
	import { onMount, untrack } from 'svelte'
	import { defaultTitle, type DrawnSeries } from 'core/stats/drawnSeries'
	import type { BlockOptions, SortOrder } from 'core/stats/blockOptions'
	import {
		loadComparison,
		loadPeriod,
		statsView,
		type Comparison,
		type LoadedPeriod,
		type StatsContext,
	} from 'core/stats/loadStats'
	import { shiftRange } from 'core/stats/ranges'
	import type { SeriesLook } from 'core/stats/seriesLooks'
	import { metricRuleOf } from 'core/goals/goalStyle'
	import { icon } from 'app/kit/icon'
	import NotesLoading from 'app/kit/NotesLoading.svelte'
	import NumberTiles from './NumberTiles.svelte'
	import StatsChart from './StatsChart.svelte'
	import StatsTable from './StatsTable.svelte'
	import type TaskTimeTracker from 'main'
	import type { Snippet } from 'svelte'

	type Props = {
		plugin: TaskTimeTracker
		options: BlockOptions
		/** Kept by whoever draws it; without it, the order lasts as the view. */
		onsort?: (sort: SortOrder) => void
		/** The buttons of the block, at the end of its header. */
		actions?: Snippet
		/** In the gallery: smaller, without its header. */
		compact?: boolean
		/** Told of the series drawn, each time they change. */
		ondrawn?: (series: DrawnSeries[]) => void
	}

	const {
		plugin,
		options,
		onsort,
		actions,
		compact = false,
		ondrawn,
	}: Props = $props()

	type Shown = {
		options: BlockOptions
		offset: number
		context: StatsContext
		period: LoadedPeriod | null
		comparison: Comparison | null
	}

	/** Kept while a newer one loads, so that nothing blinks. */
	let shown = $state.raw<Shown | null>(null)
	/**
	 * Periods stepped away from the written range. Not kept in the block: a
	 * redraw starts back at its range.
	 */
	let offset = $state(0)
	let ownSort = $state.raw<SortOrder | null>(null)
	let element = $state<HTMLElement>()
	let inView = $state(false)
	/** Bumped by every load, so that a slower earlier one cannot win. */
	let generation = 0
	/** The colors of the written range, kept while stepping to others. */
	let writtenLooks: ReadonlyMap<string, SeriesLook> | undefined

	// One per field: the settings object stays the same when one changes.
	const taskColors = $derived(plugin.liveSettings.current.taskColors)
	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	const metricSettings = $derived(plugin.liveSettings.current.metricSettings)
	const weekStart = $derived(plugin.liveSettings.current.firstDayOfWeek)
	const leftOut = $derived(plugin.liveSettings.current.allGoalsLeftOut)
	const skipMissing = $derived(
		plugin.liveSettings.current.skipMissingDaysInStreaks
	)
	const colors = $derived({ taskColors, tagMappings, metricSettings })
	const rules = $derived({
		weekStart,
		ruleOf: metricRuleOf(metricSettings),
		leftOut,
		skipMissing,
	})

	const view = $derived.by(() => {
		if (!shown?.period) return null
		const { period, comparison, context } = shown
		const block = ownSort ? { ...shown.options, sort: ownSort } : shown.options
		return statsView(
			block,
			period,
			comparison?.status === 'ready' ? comparison.baseline : null,
			{ ...context, colors },
			shown.offset === 0 ? undefined : writtenLooks
		)
	})

	$effect(() => {
		if (view && shown?.offset === 0)
			writtenLooks = new Map(
				view.drawn.series.map(({ id, look }) => [id, look])
			)
	})

	$effect(() => {
		if (view) ondrawn?.(view.drawn.series)
	})

	const title = $derived(options.title ?? defaultTitle(options))
	const canStep = (step: number) =>
		shiftRange(options.range, offset + step, new Date(), rules.weekStart) !==
		null
	const steppable = $derived(canStep(-1) || canStep(1))

	async function load(block: BlockOptions, at: number) {
		const run = ++generation
		const context: StatsContext = { ...rules, now: new Date(), colors }
		const period = await loadPeriod(plugin.dailyLogs, block, at, context)
		if (run !== generation) return
		// Drawn first, compared after: earlier periods can span years. A redraw
		// of the same period keeps its comparison meanwhile.
		const same = shown?.options === block && shown.offset === at
		shown = {
			options: block,
			offset: at,
			context,
			period,
			comparison: same ? (shown?.comparison ?? null) : null,
		}
		if (!period) return
		const comparison = await loadComparison(
			plugin.dailyLogs,
			block,
			at,
			period.range,
			context
		)
		if (run === generation) shown = { ...shown, comparison }
	}

	$effect(() => {
		// Read here, not in load: it reruns for these alone.
		void rules
		if (!inView) return
		const block = options
		const at = offset
		untrack(() => void load(block, at))
	})

	onMount(() => {
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					inView = true
					observer.disconnect()
				}
			},
			{ rootMargin: '200px' }
		)
		if (element) observer.observe(element)
		const unsubscribe = plugin.dailyLogs.viewUpdates.onChange(() => {
			if (inView) void load(options, offset)
		})
		return () => {
			observer.disconnect()
			unsubscribe()
			generation++
		}
	})

	function sortBy(sort: SortOrder) {
		if (onsort) onsort(sort)
		else ownSort = sort
	}

	const day = (date: Date, withYear = true) =>
		date.toLocaleDateString(undefined, {
			month: 'short',
			day: 'numeric',
			...(withYear ? { year: 'numeric' } : {}),
		})
	const rangeText = $derived.by(() => {
		if (!view) return ''
		const { start, end } = view.range
		return start.valueOf() === end.valueOf()
			? day(start)
			: `${day(start, start.getFullYear() !== end.getFullYear())} – ${day(end)}`
	})
</script>

<div class="stats" class:compact bind:this={element}>
	{#if !compact}
		<div class="header">
			<span class="title">{title}</span>
			{#if view}
				<span class="range">
					{#if steppable}
						<button
							class="step"
							aria-label="Previous period"
							use:icon={'lucide-chevron-left'}
							disabled={!canStep(-1)}
							onclick={() => offset--}
						></button>
					{/if}
					<span>{rangeText}</span>
					{#if steppable}
						<button
							class="step"
							aria-label="Next period"
							use:icon={'lucide-chevron-right'}
							disabled={!canStep(1)}
							onclick={() => offset++}
						></button>
					{/if}
				</span>
			{/if}
			{@render actions?.()}
		</div>
	{/if}

	{#if !shown}
		<div class="loading"><NotesLoading {plugin} withTips={false} /></div>
	{:else if !view}
		<p class="message">No note in this period.</p>
	{:else}
		{#if view.empty}
			<p class="message">
				{view.missing.length
					? `No data for ${view.missing.join(', ')} in this period.`
					: 'Nothing tracked in this period.'}
			</p>
		{:else if view.content.kind === 'number'}
			<NumberTiles tiles={view.content.tiles} />
		{:else if view.content.kind === 'table'}
			<StatsTable table={view.content.table} onsort={sortBy} />
		{:else}
			<StatsChart
				model={view.content.chart}
				kind={shown.options.chart === 'line' ? 'line' : 'column'}
				smooth={shown.options.style === 'smooth'}
				panels={shown.options.panels}
				{title}
				hidden={view.drawn.hidden}
				{compact}
			/>
			{#each view.content.chart.problems as problem (problem)}
				<p class="message is-problem">{problem}</p>
			{/each}
		{/if}
		{#if !view.empty && view.missing.length}
			<p class="message">
				No data for {view.missing.join(', ')} in this period.
			</p>
		{/if}
		{#if !compact && shown.comparison?.status === 'unavailable'}
			<p class="message">{shown.comparison.reason}</p>
		{/if}
	{/if}
</div>

<style>
	.stats {
		/* What it shows while loading, so that the note below moves less. */
		min-height: 60px;
		margin: var(--size-4-2) 0;
	}

	.stats.compact {
		margin: 0;
	}

	.header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--size-4-3);
		margin-bottom: var(--size-4-2);
	}

	.title {
		font-weight: var(--font-semibold);
	}

	.range {
		display: inline-flex;
		align-items: center;
		gap: var(--size-2-1);
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	.step {
		all: unset;
		cursor: pointer;
		display: inline-flex;
		padding: var(--size-2-1);
	}

	.step :global(svg) {
		width: 16px;
		height: 16px;
	}

	.step:hover:enabled {
		color: var(--text-normal);
	}

	.step:disabled {
		color: var(--text-faint);
		cursor: default;
	}

	.step:focus-visible {
		outline: 2px solid var(--interactive-accent);
	}

	.stats .message {
		margin: var(--size-4-1) 0 0;
		padding: 0;
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	.stats .is-problem {
		color: var(--text-error);
	}
</style>
