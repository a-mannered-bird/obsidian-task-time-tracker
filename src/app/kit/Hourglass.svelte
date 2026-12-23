<script lang="ts">
	import { cubicInOut } from 'svelte/easing'
	import { Tween } from 'svelte/motion'
	import {
		FACETS,
		facetPoints,
		HOURGLASS_OUTLINE,
		HOURGLASS_VIEW_BOX,
	} from 'core/manage/hourglass'

	/** How many facets are in place, from the top down. */
	let { placed }: { placed: number } = $props()

	const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
	const ways = FACETS.map((_, index) =>
		Tween.of(() => (index < placed ? 1 : 0), {
			duration: still ? 0 : 500,
			easing: cubicInOut,
		})
	)
</script>

<svg viewBox={HOURGLASS_VIEW_BOX} aria-hidden="true">
	{#each FACETS as facet, index (index)}
		<polygon class="slot" points={facetPoints(facet, 1)} />
	{/each}
	<polygon class="outline" points={HOURGLASS_OUTLINE} />
	{#each FACETS as facet, index (index)}
		{@const way = ways[index]!.current}
		<polygon
			class="facet"
			points={facetPoints(facet, way)}
			style:fill-opacity={facet.opacity * (0.5 + 0.5 * way)}
			style:--drift="{3 * (1 - way)}px"
			style:animation-delay="{index * -0.7}s"
		/>
	{/each}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		max-width: 320px;
		margin: 0 auto;
		/* Blocks drift a little past the edge. */
		overflow: visible;
	}

	.slot,
	.outline {
		fill: none;
		stroke: var(--text-faint);
		stroke-linejoin: round;
	}

	.slot {
		stroke-width: 0.5;
		opacity: 0.35;
	}

	.outline {
		stroke-width: 1.5;
		opacity: 0.6;
	}

	.facet {
		fill: var(--interactive-accent);
		stroke: var(--facet-gap, var(--modal-background));
		stroke-width: 1;
		stroke-linejoin: round;
		animation: drift 3.8s ease-in-out infinite alternate;
	}

	@keyframes drift {
		from {
			transform: translateY(calc(-1 * var(--drift)));
		}
		to {
			transform: translateY(var(--drift));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.facet {
			animation: none;
		}
	}
</style>
