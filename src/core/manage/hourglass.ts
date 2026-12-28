/*
 * The picture of a vault-wide run: clock blocks lying around turn one by one
 * into the facets of an hourglass cut in obsidian, complete with the last
 * note. Obsidian's own logo stays out of it: its guidelines ask not to alter
 * it (docs/decisions/2026-12-03-vault-run-screen.md).
 */

type Point = readonly [x: number, y: number]
type Quad = readonly [Point, Point, Point, Point]

export type Facet = {
	/** The clock block it starts as. */
	block: Quad
	/** Its place in the hourglass: a triangle, the last corner doubled. */
	cut: Quad
	/** How dark the glass is there. */
	opacity: number
}

export const HOURGLASS_VIEW_BOX = '0 0 240 150'
const HEIGHT = 150

const A: Point = [75, 15]
const P: Point = [120, 15]
const B: Point = [165, 15]
const L: Point = [86, 45]
const Q: Point = [120, 45]
const R: Point = [154, 45]
const N: Point = [114, 75]
const M: Point = [126, 75]

const UPPER_HALF: {
	corners: readonly [Point, Point, Point]
	opacity: number
}[] = [
	{ corners: [A, P, Q], opacity: 0.85 },
	{ corners: [P, B, Q], opacity: 0.6 },
	{ corners: [A, Q, L], opacity: 1 },
	{ corners: [B, R, Q], opacity: 0.4 },
	{ corners: [L, Q, N], opacity: 0.7 },
	{ corners: [Q, M, N], opacity: 0.9 },
	{ corners: [Q, R, M], opacity: 0.5 },
]

const mirrored = ([x, y]: Point): Point => [x, HEIGHT - y]

/** Two loose columns of blocks, left and right of the hourglass. */
function scatteredBlock(index: number): Quad {
	const left = index % 2 === 0
	const width = 22 + ((index * 13) % 20)
	const x = left ? 8 + ((index * 11) % 24) : 178 + ((index * 17) % 18)
	const y = 8 + Math.floor(index / 2) * 20
	return [
		[x, y],
		[x + width, y],
		[x + width, y + 11],
		[x, y + 11],
	]
}

/** From the top down, the order they are placed in. */
export const FACETS: readonly Facet[] = [
	...UPPER_HALF,
	...UPPER_HALF.map(({ corners: [a, b, c], opacity }) => ({
		corners: [mirrored(a), mirrored(b), mirrored(c)] as const,
		opacity,
	})).reverse(),
].map(({ corners: [a, b, c], opacity }, index) => ({
	block: scatteredBlock(index),
	cut: [a, b, c, c],
	opacity,
}))

const toPoints = (points: readonly Point[]) =>
	points.map(([x, y]) => `${x},${y}`).join(' ')

export const HOURGLASS_OUTLINE = toPoints([
	A,
	B,
	R,
	M,
	...[M, R, B, A, L, N].map(mirrored),
	N,
	L,
])

/** The facet's corners on its way from block (0) to cut glass (1). */
export function facetPoints({ block, cut }: Facet, way: number): string {
	return toPoints(
		block.map(([x, y], corner): Point => {
			const [toX, toY] = cut[corner]!
			return [x + (toX - x) * way, y + (toY - y) * way]
		})
	)
}

/** How many facets are in place: all of them only with the last note. */
export function placedFacets(done: number, total: number): number {
	return total === 0 ? 0 : Math.floor((done / total) * FACETS.length)
}

/** Steps the whole hourglass stays before a wait of unknown length starts over. */
const WHOLE_STEPS = 6

/** The facets in place while waiting without knowing for how long: over and over. */
export function waitingFacets(step: number): number {
	return Math.min(step % (FACETS.length + WHOLE_STEPS), FACETS.length)
}
