<script lang="ts">
	import { startingPoints, type KnownData } from 'core/stats/gallery'
	import type { BlockOptions } from 'core/stats/blockOptions'
	import StatsView from './StatsView.svelte'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		known: KnownData
		onpick: (block: BlockOptions) => void
	}

	const { plugin, known, onpick }: Props = $props()
	const uid = $props.id()
</script>

<div class="scroll">
	<p class="intro">
		Pick what comes closest: you can change everything in the next step. The
		charts show your own notes.
	</p>
	<div class="gallery">
		{#each startingPoints(known) as point (point.id)}
			<div class="card">
				<!-- Over the whole card, whose chart is only there to be seen. -->
				<button
					aria-labelledby="{uid}-{point.id}"
					aria-describedby="{uid}-{point.id}-more"
					onclick={() => onpick(point.block)}
				></button>
				<strong id="{uid}-{point.id}">{point.title}</strong>
				<p id="{uid}-{point.id}-more">{point.description}</p>
				<div class="chart" inert>
					<StatsView {plugin} options={point.block} compact />
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding-right: var(--size-4-1);
	}

	.intro {
		margin-top: 0;
		color: var(--text-muted);
	}

	.gallery {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: var(--size-4-3);
	}

	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		padding: var(--size-4-3);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
	}

	.card:hover {
		border-color: var(--interactive-accent);
	}

	.card button {
		position: absolute;
		inset: 0;
		z-index: 1;
		width: 100%;
		height: 100%;
		background: none;
		box-shadow: none;
		cursor: pointer;
	}

	.card button:focus-visible {
		box-shadow: 0 0 0 2px var(--interactive-accent);
	}

	.card p {
		margin: 0 0 var(--size-4-2);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	.chart {
		max-height: 190px;
		overflow: hidden;
	}
</style>
