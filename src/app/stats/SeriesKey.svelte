<script lang="ts">
	import type { SeriesLook } from 'core/stats/seriesLooks'

	type Props = { look: SeriesLook; kind: 'column' | 'line' }

	const { look, kind }: Props = $props()
</script>

<!-- A series' mark as the chart draws it, beside its name. -->
<span
	class="key is-{kind} is-{look.pattern}"
	style:--series-color={look.color}
	aria-hidden="true"
></span>

<style>
	.key {
		display: inline-block;
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 2px;
		background: var(--series-color);
	}

	.is-column.is-expected {
		background: transparent;
		border: 1.5px solid var(--series-color);
	}

	.is-column.is-variant {
		background: repeating-linear-gradient(
			135deg,
			var(--series-color) 0 2px,
			color-mix(in srgb, var(--series-color) 25%, transparent) 2px 4px
		);
	}

	.is-line {
		width: 16px;
		height: 0;
		border-radius: 0;
		background: none;
		border-top: 2px solid var(--series-color);
	}

	.is-line.is-expected {
		border-top-style: dashed;
	}

	.is-line.is-variant {
		border-top-style: dotted;
	}
</style>
