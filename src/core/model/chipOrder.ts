type Box = { left: number; right: number; top: number; bottom: number }

/**
 * Where a chip dragged over a field of chips lands: the number of chips read
 * before the pointer, those of the lines above included, as chips wrap.
 */
export function chipDropSlot(
	chips: Box[],
	pointer: { x: number; y: number }
): number {
	return chips.filter(
		(chip) =>
			chip.bottom < pointer.y ||
			(chip.top <= pointer.y && (chip.left + chip.right) / 2 < pointer.x)
	).length
}

/** The items with `item` dropped into `slot`, as given by `chipDropSlot`. */
export function moveToSlot(
	items: string[],
	item: string,
	slot: number
): string[] {
	return [
		...items.slice(0, slot).filter((other) => other !== item),
		item,
		...items.slice(slot).filter((other) => other !== item),
	]
}
