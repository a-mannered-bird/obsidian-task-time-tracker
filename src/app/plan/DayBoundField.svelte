<script lang="ts">
	import { Platform } from 'obsidian'
	import { formatClockMinutes } from 'core/model/time'
	import { boundName, type BoundMark } from 'core/plan/plannedBounds'
	import type { DayBound } from 'core/plan/capacity'
	import { icon } from 'app/kit/icon'

	type Props = {
		mark: BoundMark
		bound: DayBound
		/** A time typed in the field; false when it cannot be used. */
		onset: (text: string) => boolean
		onreset: () => void
	}

	const { mark, bound, onset, onreset }: Props = $props()

	const shown = $derived(formatClockMinutes(bound.minutes))

	type FieldEvent<E> = E & { currentTarget: HTMLInputElement }

	function set(field: HTMLInputElement) {
		// Left as it was: an end before the start (a start of day moved since)
		// would be read again as the next day's.
		if (field.value === shown) return
		if (!onset(field.value)) field.value = shown
	}

	/**
	 * A phone's picker gives whole times, and may leave the field focused.
	 * Typed on a keyboard, a time changes with every digit: it counts once
	 * the field is left, or on Enter.
	 */
	function onChange(event: FieldEvent<Event>) {
		if (Platform.isMobile && event.currentTarget.value) set(event.currentTarget)
	}

	function onKey(event: FieldEvent<KeyboardEvent>) {
		const field = event.currentTarget
		if (event.key === 'Escape') field.value = shown
		if (event.key === 'Enter' || event.key === 'Escape') field.blur()
	}
</script>

<span class="bound">
	<input
		type="time"
		aria-label={mark === 'start' ? 'Start of day' : 'End of day'}
		value={shown}
		onblur={(event) => set(event.currentTarget)}
		onchange={onChange}
		onkeydown={onKey}
	/>
	{#if bound.source === 'override'}
		<button
			class="clickable-icon"
			aria-label="Reset the {boundName(mark)}"
			use:icon={'rotate-ccw'}
			onclick={onreset}
		></button>
	{/if}
</span>

<style>
	.bound {
		display: flex;
		align-items: center;
		gap: 2px;
	}

	.bound input {
		width: auto;
		height: 22px;
		min-height: 0;
		padding: 0 var(--size-2-2);
		border: var(--input-border-width) solid var(--background-modifier-border);
		border-radius: var(--radius-s);
		background: var(--background-modifier-form-field);
		color: var(--text-normal);
		font-family: inherit;
		font-size: inherit;
		font-weight: var(--font-semibold);
		font-variant-numeric: inherit;
	}

	/* The header has no room for it in a narrow sidebar; a phone opens its
	   picker from the field itself. */
	.bound input::-webkit-calendar-picker-indicator {
		display: none;
	}

	.bound .clickable-icon {
		padding: var(--size-2-1);
	}
</style>
