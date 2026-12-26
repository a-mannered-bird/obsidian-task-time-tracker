<script lang="ts">
	import { icon } from './icon'

	type Props = {
		canZoomOut: boolean
		canZoomIn: boolean
		canFit?: boolean
		onzoomout: () => void
		onzoomin: () => void
		onfit: () => void
	}

	const {
		canZoomOut,
		canZoomIn,
		canFit = true,
		onzoomout,
		onzoomin,
		onfit,
	}: Props = $props()
</script>

<div class="zoom-buttons">
	<button
		class="clickable-icon"
		aria-label="Zoom out"
		use:icon={'zoom-out'}
		disabled={!canZoomOut}
		onclick={onzoomout}
	></button>
	<button
		class="clickable-icon"
		aria-label="Zoom in"
		use:icon={'zoom-in'}
		disabled={!canZoomIn}
		onclick={onzoomin}
	></button>
	<button
		class="clickable-icon"
		aria-label="Fit the day"
		use:icon={'fold-vertical'}
		disabled={!canFit}
		onclick={onfit}
	></button>
</div>

<style>
	/* At the end of its header row. */
	.zoom-buttons {
		margin-left: auto;
		display: flex;
		flex: none;
		align-items: center;
	}

	.clickable-icon {
		padding: var(--size-2-2);
	}
</style>
