import { Menu } from 'obsidian'
import { CHART_COLOR_PRESETS } from 'core/model/chartColors'
import { clickPoint } from './clickPoint'

/**
 * Menu behind a color swatch: the theme palette presets, a native picker for
 * a custom hex, and a remove entry when a color is set (or `removable`).
 * `onPick` receives the chosen CSS color, or null to clear it.
 */
export function openColorMenu(
	/** The click opening it, or where to open it without one. */
	anchor: MouseEvent | Point,
	current: string | undefined,
	onPick: (color: string | null) => void,
	/** Offer removal even without a single current color (bulk edits). */
	removable = current !== undefined
): Menu {
	// Created ahead of the click so the browser has laid the input out by the
	// time the native picker anchors to it (a first-use race misplaced it).
	ensureColorInput(anchor)

	const point = isClick(anchor) ? clickPoint(anchor) : anchor
	const menu = new Menu()
	for (const preset of CHART_COLOR_PRESETS) {
		menu.addItem((item) =>
			item
				.setTitle(preset.name)
				.setChecked(preset.value === current)
				.onClick(() => onPick(preset.value))
		)
	}
	menu.addSeparator()
	menu.addItem((item) =>
		item
			.setTitle('Custom color…')
			.setIcon('palette')
			.onClick(() => pickCustomColor(anchor, point, current, onPick))
	)
	if (removable) {
		menu.addItem((item) =>
			item
				.setTitle('Remove color')
				.setIcon('trash')
				.onClick(() => onPick(null))
		)
	}
	menu.showAtPosition(
		point,
		isClick(anchor) ? anchor.view?.document : undefined
	)
	return menu
}

type Point = { x: number; y: number }

function isClick(anchor: MouseEvent | Point): anchor is MouseEvent {
	return 'clientX' in anchor
}

/** One hidden reused input; `change` only fires when the picker is closed. */
let colorInput: HTMLInputElement | null = null

/**
 * The input must live inside the modal the swatch was clicked in: parked on
 * the body it sits below the modal stack, and the focus pull of a stacked
 * modal (settings under the manager) closes the native picker right away.
 */
function ensureColorInput(anchor: MouseEvent | Point): HTMLInputElement {
	if (!colorInput) {
		colorInput = document.createElement('input')
		colorInput.type = 'color'
		colorInput.addClass('task-time-tracker-color-input')
	}
	const target = isClick(anchor) ? anchor.target : null
	const host =
		target instanceof HTMLElement
			? (target.closest('.modal') ?? document.body)
			: document.body
	if (colorInput.parentElement !== host) host.appendChild(colorInput)
	return colorInput
}

function pickCustomColor(
	anchor: MouseEvent | Point,
	point: Point,
	current: string | undefined,
	onPick: (color: string) => void
): void {
	const input = ensureColorInput(anchor)
	// The native picker pops up anchored to the input, so put the invisible
	// input where the user clicked.
	input.style.left = `${point.x}px`
	input.style.top = `${point.y}px`
	// Force the layout flush; clicking with a dirty layout anchors the picker
	// to a stale position.
	input.getBoundingClientRect()
	if (current && /^#[0-9a-fA-F]{6}$/.test(current)) input.value = current
	input.onchange = () => onPick(input.value)
	input.click()
}
