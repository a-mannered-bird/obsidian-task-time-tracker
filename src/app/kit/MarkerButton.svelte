<script lang="ts">
	import { icon } from './icon'
	import { instantTooltip, type TooltipHint } from './tooltip'

	type Props = {
		/** A Lucide icon. */
		iconId: string
		label: string
		/** A CSS color for the icon. */
		color: string
		hint: TooltipHint
		onclick: () => void
	}

	const { iconId, label, color, hint, onclick }: Props = $props()
</script>

<!-- A small icon after a row's name that says something about it, a click away from the detail. -->
<button
	class="marker-button"
	style:--marker-color={color}
	aria-label={label}
	use:instantTooltip={hint}
	use:icon={iconId}
	{onclick}
></button>

<style>
	.marker-button {
		all: unset;
		position: relative;
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: var(--radius-s);
		color: var(--marker-color);
		cursor: pointer;
		touch-action: manipulation;
	}

	.marker-button :global(svg) {
		width: 14px;
		height: 14px;
	}

	.marker-button:hover {
		background: var(--background-modifier-hover);
	}

	.marker-button:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 1px;
	}

	/* A finger-sized target around the small icon. */
	:global(body.is-mobile) .marker-button::before {
		content: '';
		position: absolute;
		inset: -6px;
	}
</style>
