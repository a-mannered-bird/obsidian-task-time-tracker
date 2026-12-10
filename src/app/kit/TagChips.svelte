<script lang="ts">
	import type { App } from 'obsidian'
	import { onMount } from 'svelte'
	import { tagColor } from 'core/model/chartColors'
	import { chipDropSlot, moveToSlot } from 'core/model/chipOrder'
	import type { TagMapping } from 'core/model/types/tags'
	import { tagIcon } from 'core/model/icons'
	import { icon, iconAvailable } from './icon'
	import { TAG_FORMAT_HELP, typedTag } from 'core/manage/taskEdits'
	import { focusInput } from './focusInput'
	import { TagSuggest } from './TagSuggest'

	type Props = {
		app: App
		/** The tags to start from; the field then keeps its own. */
		initial: string[]
		/** Where the chips get their icons and colors. */
		mappings: TagMapping[]
		/** Tags offered while typing, given the chips shown. */
		suggestions: (tags: string[]) => string[]
		/** A note beside a chip, such as how many lines carry the tag. */
		coverage?: (tag: string) => string | null
		onchange: (tags: string[]) => void
		/** A chip was clicked rather than dragged; without it, chips only drag. */
		onpick?: (tag: string, event: MouseEvent) => void
		/** Enter pressed with nothing typed. */
		onsubmit?: () => void
	}

	const {
		app,
		initial,
		mappings,
		suggestions,
		coverage,
		onchange,
		onpick,
		onsubmit,
	}: Props = $props()

	// svelte-ignore state_referenced_locally
	let tags = $state.raw([...new Set(initial)])
	let error = $state('')
	let field: HTMLElement
	let input: HTMLInputElement

	export function focus() {
		input.focus()
	}

	/** Show other chips, when what they stand for changed elsewhere. */
	export function setTags(next: string[]) {
		endDrag()
		change(next)
	}

	/** Make a chip of what is typed; false when it is not a tag. */
	export function commitTyped(): boolean {
		if (!input.value.trim()) return true
		const tag = typedTag(input.value)
		error = tag ? '' : TAG_FORMAT_HELP
		if (!tag) return false
		if (!tags.includes(tag)) change([...tags, tag])
		input.value = ''
		return true
	}

	/** Drop what is typed; false when nothing was. */
	export function clearTyped(): boolean {
		if (!input.value) return false
		input.value = ''
		error = ''
		return true
	}

	function change(next: string[]) {
		tags = next
		onchange([...next])
	}

	function remove(tag: string) {
		change(tags.filter((other) => other !== tag))
		input.focus()
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault()
			if (input.value.trim()) commitTyped()
			else onsubmit?.()
		} else if (event.key === ',') {
			event.preventDefault()
			commitTyped()
		} else if (event.key === 'Backspace' && !input.value) {
			const last = tags[tags.length - 1]
			if (last) remove(last)
		}
	}

	// ----- reordering by dragging a chip -----

	/** Movement before a press becomes a drag, so a click stays a click. */
	const DRAG_THRESHOLD_PX = 4

	type ChipPress = {
		tag: string
		pointerId: number
		x0: number
		y0: number
		/** The chips' places as the press began, before any moved. */
		boxes: DOMRect[]
	}
	let press: ChipPress | null = null
	/** The last press dragged its chip: the click ending it picks nothing. */
	let dragged = false
	/** The chip following the pointer and where it would land. */
	let drag = $state.raw<{
		tag: string
		dx: number
		dy: number
		slot: number
	} | null>(null)
	const reordered = $derived(
		drag ? moveToSlot(tags, drag.tag, drag.slot) : tags
	)
	const moves = $derived(reordered.some((tag, index) => tag !== tags[index]))

	function onChipPointerDown(
		event: PointerEvent & { currentTarget: HTMLElement },
		tag: string
	) {
		if (event.button !== 0 || press) return
		event.currentTarget.setPointerCapture(event.pointerId)
		dragged = false
		press = {
			tag,
			pointerId: event.pointerId,
			x0: event.clientX,
			y0: event.clientY,
			// The input comes last, after the chips.
			boxes: Array.from(field.children)
				.slice(0, tags.length)
				.map((chip) => chip.getBoundingClientRect()),
		}
	}

	function onChipPointerMove(event: PointerEvent) {
		if (!press || event.pointerId !== press.pointerId) return
		const dx = event.clientX - press.x0
		const dy = event.clientY - press.y0
		if (!drag && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
		dragged = true
		const pointer = { x: event.clientX, y: event.clientY }
		drag = { tag: press.tag, dx, dy, slot: chipDropSlot(press.boxes, pointer) }
	}

	function onChipPointerUp(event: PointerEvent) {
		if (!press || event.pointerId !== press.pointerId) return
		const next = moves ? reordered : null
		endDrag()
		if (next) change(next)
	}

	// On the chip, not its button: the pointer it captured clicks there.
	function onChipClick(event: MouseEvent, tag: string) {
		if (!onpick) return
		event.stopPropagation()
		if (!dragged) onpick(tag, event)
		dragged = false
	}

	function endDrag() {
		press = null
		drag = null
	}

	onMount(() => {
		const suggest = new TagSuggest(
			app,
			input,
			() => suggestions(tags),
			commitTyped
		)
		focusInput(input, { select: false })
		// Not through a Svelte attribute: those make touchmove passive.
		const keepDragging = (event: TouchEvent) => {
			if (drag && event.cancelable) event.preventDefault()
		}
		field.addEventListener('touchmove', keepDragging, { passive: false })
		return () => {
			field.removeEventListener('touchmove', keepDragging)
			suggest.close()
		}
	})
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -- the input takes the keyboard by itself -->
<div
	bind:this={field}
	class="task-time-tracker-chips"
	role="group"
	aria-label="Tags"
	tabindex="-1"
	onclick={() => input.focus()}
>
	{#each tags as tag, index (tag)}
		{@const color = tagColor(tag, mappings)}
		{@const shown = tagIcon([tag], mappings, iconAvailable)}
		{@const covered = coverage?.(tag)}
		{@const moved = drag?.tag === tag ? drag : null}
		<!-- svelte-ignore a11y_no_static_element_interactions -- dragging is a pointer gesture -->
		<span
			class="task-time-tracker-chip"
			class:has-color={color !== undefined}
			class:is-dragged={moved !== null}
			class:drop-before={moves && drag?.slot === index}
			class:drop-after={moves &&
				drag?.slot === tags.length &&
				index === tags.length - 1}
			style:--chip-color={color}
			style:translate={moved ? `${moved.dx}px ${moved.dy}px` : undefined}
			onmousedown={(event) => event.preventDefault()}
			onpointerdown={(event) => onChipPointerDown(event, tag)}
			onpointermove={onChipPointerMove}
			onpointerup={onChipPointerUp}
			onpointercancel={endDrag}
			onclick={(event) => onChipClick(event, tag)}
		>
			{#if shown}
				<span
					class="task-time-tracker-chip-icon"
					aria-hidden="true"
					style:--icon-color={shown.color ?? 'var(--text-muted)'}
					use:icon={shown.id}
				></span>
			{/if}
			{#if onpick}
				<button class="task-time-tracker-chip-name" aria-haspopup="menu"
					>{tag}</button
				>
			{:else}
				<span>{tag}</span>
			{/if}
			{#if covered}
				<span
					class="task-time-tracker-chip-coverage"
					aria-label={`on ${covered} lines`}>{covered}</span
				>
			{/if}
			<button
				class="task-time-tracker-chip-remove"
				aria-label={`Remove ${tag}`}
				onpointerdown={(event) => event.stopPropagation()}
				onclick={(event) => {
					event.stopPropagation()
					remove(tag)
				}}>×</button
			>
		</span>
	{/each}
	<input
		bind:this={input}
		type="text"
		class="task-time-tracker-chips-input"
		aria-label="Add a tag"
		placeholder="Add a tag…"
		onkeydown={onKeyDown}
	/>
</div>
{#if error}
	<p class="task-time-tracker-prompt-error">{error}</p>
{/if}
