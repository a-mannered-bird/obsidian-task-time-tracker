<script lang="ts">
	import type { NumberTile } from 'core/stats/figures'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = { tiles: NumberTile[] }

	const { tiles }: Props = $props()
</script>

<div class="tiles">
	{#each tiles as { id, label, value, change, color } (id)}
		<div class="tile">
			{#if tiles.length > 1}
				<span class="label">
					<span class="swatch" style:background={color} aria-hidden="true"
					></span>{label}
				</span>
			{/if}
			<span class="value">{value}</span>
			{#if change}
				<span
					class="change task-time-tracker-has-tooltip"
					class:is-good={change.tone === 'good'}
					use:instantTooltip={() => change.tooltip}>{change.text}</span
				>
			{/if}
		</div>
	{/each}
</div>

<style>
	.tiles {
		display: flex;
		flex-wrap: wrap;
		gap: var(--size-4-3) var(--size-4-8);
	}

	.tile {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}

	.label {
		display: inline-flex;
		align-items: center;
		gap: 0.4em;
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	.swatch {
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}

	.value {
		font-size: 2em;
		font-weight: var(--font-semibold);
		line-height: 1.25;
	}

	.change {
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	.change.is-good {
		color: var(--color-green);
	}
</style>
