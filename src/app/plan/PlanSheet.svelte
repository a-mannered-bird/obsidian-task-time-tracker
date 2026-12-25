<script lang="ts">
	import type { Snippet } from 'svelte'

	type Props = {
		title: string
		/** The buttons opening and closing the sheets, not outside of them. */
		toggles: HTMLElement | null
		onclose: () => void
		/** The sheet itself, for what it covers. */
		element?: HTMLElement | null
		actions?: Snippet
		children: Snippet
	}

	let {
		title,
		toggles,
		onclose,
		element = $bindable(null),
		actions,
		children,
	}: Props = $props()

	function closeOnOutsidePress(sheet: HTMLElement) {
		const doc = sheet.ownerDocument
		const onPress = (event: PointerEvent) => {
			const path = event.composedPath()
			if (path.includes(sheet) || (toggles && path.includes(toggles))) return
			// A notice lies over the view: its Undo takes back what was just added.
			const { target } = event
			if (target instanceof Element && target.closest('.notice')) return
			onclose()
		}
		doc.addEventListener('pointerdown', onPress, { capture: true })
		return {
			destroy() {
				doc.removeEventListener('pointerdown', onPress, { capture: true })
			},
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape') return
		event.preventDefault()
		onclose()
	}
</script>

<div
	class="plan-sheet"
	bind:this={element}
	role="dialog"
	aria-label={title}
	tabindex="-1"
	onkeydown={onKey}
	use:closeOnOutsidePress
>
	<div class="plan-sheet-head">
		<h3>{title}</h3>
		{@render actions?.()}
	</div>
	{@render children()}
</div>

<style>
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
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-1);
	}

	.plan-sheet-head h3 {
		flex: 1;
		margin: 0;
		font-size: var(--font-ui-medium);
	}

	/* Small enough for one row in a sidebar of the default width. */
	.plan-sheet-head :global(button) {
		padding: var(--size-4-1) var(--size-4-2);
		font-size: var(--font-ui-smaller);
	}
</style>
