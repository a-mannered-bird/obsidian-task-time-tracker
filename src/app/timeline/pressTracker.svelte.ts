import type { TimelineSurface } from './timelineSurface'

const HOUR = 60 * 60 * 1000
/** Movement before a press becomes a drag, so a click stays a click. */
const DRAG_THRESHOLD_PX = 4
/** Finger movement before the long press that means "scroll" instead. */
const SCROLL_SLOP_PX = 8
const LONG_PRESS_MS = 400

/** What a press on the timeline does as it goes. */
export type PressGesture = {
	/** Dragged `deltaMs` away from where it was pressed. */
	ondrag: (deltaMs: number, event: PointerEvent) => void
	/** `held`: a finger stayed down long enough to count as a long press. */
	onrelease: (release: {
		dragged: boolean
		held: boolean
		event: PointerEvent
	}) => void
	/** Given up before its release: whatever the drag showed has to go. */
	oncancel: () => void
	onhold?: () => void
}

type Press = {
	gesture: PressGesture
	pointerId: number
	x0: number
	y0: number
	/** The time under the pointer when pressed: drags are measured from it. */
	t0: Date
	/** The latest pointer state, replayed when the canvas scrolls under it. */
	last: PointerEvent
	touch: boolean
	/** Movement now drags: a mouse, or a finger after the long press. */
	armed: boolean
	held: boolean
	dragged: boolean
	timer: number
}

/** The one press under way on the timeline, whatever it landed on. */
export class PressTracker {
	/** Block chosen by a long press on touch screens; its edges grow. */
	// `declare` and the constructor rather than a field: see RowSelection.
	declare selectedId: string | null
	/** Two fingers are zooming: no press starts until they lift. */
	pinching = false
	private press: Press | null = null

	constructor(
		private readonly surface: Pick<TimelineSurface, 'timeAt' | 'zoom'>
	) {
		this.selectedId = $state(null)
	}

	get pressed(): boolean {
		return this.press !== null
	}

	/** A finger holds something: its moves drag instead of scrolling. */
	get holdsFinger(): boolean {
		return Boolean(this.press?.touch && this.press.armed)
	}

	start(gesture: PressGesture, event: PointerEvent, armed: boolean) {
		if (this.pinching) return
		this.end()
		const press: Press = {
			gesture,
			pointerId: event.pointerId,
			x0: event.clientX,
			y0: event.clientY,
			t0: this.surface.timeAt(event.clientY),
			last: event,
			touch: event.pointerType === 'touch',
			armed,
			held: false,
			dragged: false,
			timer: 0,
		}
		if (!armed) {
			press.timer = window.setTimeout(() => {
				press.armed = true
				press.held = true
				gesture.onhold?.()
				navigator.vibrate?.(15)
			}, LONG_PRESS_MS)
		}
		this.press = press
	}

	/** The canvas scrolled under a still pointer; the drag follows it. */
	replay() {
		if (this.press?.armed) this.drag(this.press)
	}

	cancel() {
		const press = this.press
		this.end()
		press?.gesture.oncancel()
	}

	/** Follow the pointer wherever it goes, until the returned call. */
	listen(): () => void {
		const move = (event: PointerEvent) => this.move(event)
		const release = (event: PointerEvent) => this.release(event)
		const cancel = () => this.cancel()
		const keyUp = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && this.press?.dragged) this.cancel()
		}
		window.addEventListener('pointermove', move)
		window.addEventListener('pointerup', release)
		window.addEventListener('pointercancel', cancel)
		window.addEventListener('keyup', keyUp)
		return () => {
			window.removeEventListener('pointermove', move)
			window.removeEventListener('pointerup', release)
			window.removeEventListener('pointercancel', cancel)
			window.removeEventListener('keyup', keyUp)
			this.end()
		}
	}

	private move(event: PointerEvent) {
		const press = this.press
		if (!press || event.pointerId !== press.pointerId) return
		press.last = event
		if (!press.armed) {
			const moved = Math.hypot(
				event.clientX - press.x0,
				event.clientY - press.y0
			)
			if (moved > SCROLL_SLOP_PX) this.end()
			return
		}
		this.drag(press)
	}

	private drag(press: Press) {
		// In time, not screen pixels, so scrolling or zooming mid-drag keeps
		// the dragged object under the pointer.
		const deltaMs =
			this.surface.timeAt(press.last.clientY).valueOf() - press.t0.valueOf()
		if (!press.dragged) {
			const moved = Math.abs((deltaMs / HOUR) * this.surface.zoom)
			if (moved < DRAG_THRESHOLD_PX) return
			press.dragged = true
		}
		press.gesture.ondrag(deltaMs, press.last)
	}

	private release(event: PointerEvent) {
		const press = this.press
		if (!press || event.pointerId !== press.pointerId) return
		this.end()
		const { dragged, held } = press
		press.gesture.onrelease({ dragged, held, event })
	}

	private end() {
		if (this.press) window.clearTimeout(this.press.timer)
		this.press = null
	}
}
