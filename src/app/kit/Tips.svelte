<script lang="ts">
	import { fly } from 'svelte/transition'
	import { tipText, type TipDevice } from 'core/manage/tips'
	import { icon } from './icon'
	import type { TipCarousel } from './tipCarousel.svelte'

	let { carousel, device }: { carousel: TipCarousel; device: TipDevice } =
		$props()

	/** On screen long enough to have been read; cut shorter, it comes back. */
	const READ_MS = 5000
	const SHOWN_MS = 8000

	const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		? 0
		: 300

	const texts = $derived(carousel.tips.map((tip) => tipText(tip, device)))
	const longest = $derived(
		texts.reduce((a, b) => (b.length > a.length ? b : a), '')
	)

	$effect(() => {
		if (!carousel.current) return
		const read = window.setTimeout(() => carousel.markSeen(), READ_MS)
		const change = carousel.browsing
			? undefined
			: window.setTimeout(() => carousel.advance(), SHOWN_MS)
		return () => {
			window.clearTimeout(read)
			window.clearTimeout(change)
		}
	})
</script>

{#if carousel.current}
	<div class="tips" role="group" aria-label="Tip">
		<button
			type="button"
			class="clickable-icon"
			aria-label="Previous tip"
			use:icon={'chevron-left'}
			onclick={() => carousel.browse(-1)}
		></button>
		<div class="window">
			<!-- Keeps the height of the longest tip as they change. -->
			<div class="slide sizer" aria-hidden="true">
				<strong>Tip</strong>
				<p>{longest}</p>
			</div>
			<!-- The label slides with its tip: kept still, it would jump once the
			     tip leaving is gone, as the slide centers on the one left. -->
			{#key carousel.current.id}
				<div
					class="slide"
					in:fly={{ x: `${carousel.direction * 100}%`, duration }}
					out:fly={{ x: `${carousel.direction * -100}%`, duration }}
				>
					<strong>Tip</strong>
					<p>{tipText(carousel.current, device)}</p>
				</div>
			{/key}
		</div>
		<button
			type="button"
			class="clickable-icon"
			aria-label="Next tip"
			use:icon={'chevron-right'}
			onclick={() => carousel.browse(1)}
		></button>
	</div>
{/if}

<style>
	.tips {
		display: flex;
		align-items: center;
		gap: var(--size-4-1);
		margin-top: var(--size-4-5);
		padding: var(--size-4-3) var(--size-4-1);
		border-radius: var(--radius-m);
		background: var(--background-secondary);
		font-size: var(--font-ui-small);
		line-height: var(--line-height-normal);
		text-align: center;
	}

	.clickable-icon {
		flex: none;
	}

	.window {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		display: grid;
	}

	/* One cell: the tip leaving and the one coming in slide side by side. */
	.slide {
		grid-area: 1 / 1;
		align-self: center;
	}

	.slide > p {
		margin: 0;
	}

	.sizer {
		visibility: hidden;
	}
</style>
