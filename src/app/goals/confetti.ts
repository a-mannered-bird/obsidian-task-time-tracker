import { TEST_IDS } from 'app/kit/testIds'

const PIECES = 160
const DURATION_S = 2.4
const FADE_S = 0.6
/** Air drag per second, and the fall it settles to in window heights. */
const DRAG = 2.5
const FALL = 0.5

type Piece = {
	color: string
	fromLeft: boolean
	/** Speeds at the start, in window widths and heights per second. */
	across: number
	up: number
	width: number
	height: number
	angle: number
	spin: number
	/** How fast the piece tumbles, showing its edge. */
	tumble: number
}

const between = (min: number, max: number) => min + Math.random() * (max - min)

function createPieces(colors: string[]): Piece[] {
	return Array.from({ length: PIECES }, (_, i) => ({
		color: colors[Math.floor(i / 2) % colors.length]!,
		fromLeft: i % 2 === 0,
		across: between(0.05, 1.7),
		up: between(1, 3),
		width: between(6, 11),
		height: between(8, 16),
		angle: between(0, Math.PI * 2),
		spin: between(-6, 6),
		tumble: between(4, 12),
	}))
}

/**
 * Confetti over the whole window, shot from its bottom corners, in CSS
 * colors. Clicks go through it. None with reduced motion. Returns what takes
 * it away before its end.
 */
export function throwConfetti(win: Window, cssColors: string[]): () => void {
	if (win.matchMedia('(prefers-reduced-motion: reduce)').matches)
		return () => {}
	const doc = win.document
	const canvas = doc.createElement('canvas')
	canvas.className = 'task-time-tracker-confetti'
	canvas.setAttribute('aria-hidden', 'true')
	canvas.dataset.testid = TEST_IDS.confetti
	doc.body.appendChild(canvas)
	const context = canvas.getContext('2d')
	if (!context) {
		canvas.remove()
		return () => {}
	}

	// A canvas cannot read theme variables: the element resolves them for it.
	const colors = cssColors.map((color) => {
		canvas.style.setProperty('color', color)
		return win.getComputedStyle(canvas).color
	})
	const pieces = createPieces(colors)
	const { innerWidth: width, innerHeight: height, devicePixelRatio } = win
	canvas.width = width * devicePixelRatio
	canvas.height = height * devicePixelRatio
	context.scale(devicePixelRatio, devicePixelRatio)

	let frame = 0
	let start: number | null = null
	const draw = (time: number) => {
		start ??= time
		const t = (time - start) / 1000
		if (t >= DURATION_S) {
			canvas.remove()
			return
		}
		context.clearRect(0, 0, width, height)
		context.globalAlpha = Math.min(1, (DURATION_S - t) / FADE_S)
		const travelled = (1 - Math.exp(-DRAG * t)) / DRAG
		for (const piece of pieces) {
			const x = piece.across * travelled * width
			const y = (1 + FALL * t - (piece.up + FALL) * travelled) * height
			context.save()
			context.translate(piece.fromLeft ? x : width - x, y)
			context.rotate(piece.angle + piece.spin * t)
			context.scale(1, Math.cos(piece.angle + piece.tumble * t))
			context.fillStyle = piece.color
			context.fillRect(
				-piece.width / 2,
				-piece.height / 2,
				piece.width,
				piece.height
			)
			context.restore()
		}
		frame = win.requestAnimationFrame(draw)
	}
	frame = win.requestAnimationFrame(draw)
	return () => {
		win.cancelAnimationFrame(frame)
		canvas.remove()
	}
}
