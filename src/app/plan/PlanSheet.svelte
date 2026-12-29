<script lang="ts">
	import type { Snippet } from 'svelte'
	import { icon } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'
	import AlwaysIgnored from './AlwaysIgnored.svelte'

	type Props = {
		title: string
		/** What the sheet is for, in the tooltip beside its title. */
		help: string
		/** The buttons opening and closing the sheets, not outside of them. */
		toggles: HTMLElement | null
		onclose: () => void
		/** The sheet itself, for what it covers. */
		element?: HTMLElement | null
		/** Brings back what was ignored for the day; null when nothing is. */
		reset: { label: string; onclick: () => void } | null
		/** What is ignored on every day, to bring back one by one. */
		always: { label: string; onrestore: () => void }[]
		actions?: Snippet
		children: Snippet
	}

	let {
		title,
		help,
		toggles,
		onclose,
		element = $bindable(null),
		reset,
		always,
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
		<div class="title">
			<h3>{title}</h3>
			<span
				class="help"
				role="img"
				aria-label={help}
				use:icon={'help-circle'}
				use:instantTooltip
			></span>
		</div>
		{#if reset}
			<button
				type="button"
				class="reset"
				aria-label={reset.label}
				onclick={reset.onclick}
			>
				<span aria-hidden="true" use:icon={'rotate-ccw'}></span>Reset
			</button>
		{/if}
		{@render actions?.()}
	</div>
	{@render children()}
	{#if always.length > 0}
		<AlwaysIgnored items={always} />
	{/if}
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

	.title {
		display: flex;
		align-items: baseline;
		gap: var(--size-4-2);
		margin-right: auto;
	}

	.title h3 {
		margin: 0;
		font-size: var(--font-ui-medium);
	}

	.help {
		display: inline-flex;
		color: var(--text-muted);
		cursor: help;
	}

	.help :global(svg) {
		width: 14px;
		height: 14px;
		/* Lucide leaves a unit of its 24 empty under the circle: without this,
		   the circle floats above the title's baseline. */
		transform: translateY(calc(100% / 24));
	}

	.reset {
		gap: var(--size-4-1);
	}

	.reset span {
		display: inline-flex;
	}

	.reset :global(svg) {
		width: 14px;
		height: 14px;
	}

	/* Small enough for one row in a sidebar of the default width. */
	.plan-sheet-head :global(button) {
		padding: var(--size-4-1) var(--size-4-2);
		font-size: var(--font-ui-smaller);
	}
</style>
