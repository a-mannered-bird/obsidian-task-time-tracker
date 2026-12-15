<script lang="ts">
	import BlockText from './BlockText.svelte'

	type Props = {
		/** Left out of a block whose task is still to be picked. */
		name?: string
		iconIds?: string[]
		times: string
		color: string
		/** Position in the lane: px down it, CSS lengths across it. */
		top: number
		height: number
		left?: string
		width?: string
	}

	const {
		name,
		iconIds = [],
		times,
		color,
		top,
		height,
		left = '0',
		width = '100%',
	}: Props = $props()
</script>

<!-- Where a block being dragged, copied or drawn would land. -->
<div
	class="ghost"
	aria-hidden="true"
	style:--block-color={color}
	style:top="{top}px"
	style:height="{height}px"
	style:left
	style:width
>
	<BlockText {name} {iconIds} {times} />
</div>

<style>
	.ghost {
		position: absolute;
		z-index: 5;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		padding: 0 6px 0 7px;
		border-left: 3px solid var(--block-color);
		border-radius: var(--radius-s);
		box-shadow: var(--shadow-s);
		background: color-mix(
			in srgb,
			var(--block-color) 45%,
			var(--timeline-background)
		);
		color: var(--text-normal);
		pointer-events: none;
		user-select: none;
		-webkit-user-select: none;
	}
</style>
