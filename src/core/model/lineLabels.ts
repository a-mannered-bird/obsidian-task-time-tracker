import { CLOCK_KEY } from './clockLine'
import { ESTIMATE_KEY } from './estimate'
import { GOAL_KEY } from './goals'
import { NOTE_KEY } from './noteField'
import { parseTasks } from './parser'

export type LineKey =
	| typeof CLOCK_KEY
	| typeof GOAL_KEY
	| typeof ESTIMATE_KEY
	| typeof NOTE_KEY

/** The word opening one of the plugin's lines, as a view draws it. */
export type LineLabel = {
	lineIndex: number
	key: LineKey
	/** A further line of one note, whose word was already said above. */
	repeated: boolean
}

const KEYS = [CLOCK_KEY, GOAL_KEY, ESTIMATE_KEY, NOTE_KEY].join('|')
const LABEL = new RegExp(String.raw`^\s*(?:${KEYS}):\s?`, 'i')
/** The same after the list marker and checkbox a line may start with. */
const ANY_LABELLED_LINE = new RegExp(
	String.raw`^\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?(?:${KEYS}):`,
	'i'
)

/**
 * The lines of a note whose word a view may draw as an icon, in order: those
 * the plugin reads. One it cannot read keeps its word, as an icon would say
 * it was understood.
 */
export function lineLabels(
	lines: readonly string[],
	noteDay: Date
): LineLabel[] {
	return parseTasks(lines, noteDay)
		.flatMap((task) => [
			...task.clocks.map(
				({ lineIndex }): LineLabel => ({
					lineIndex,
					key: CLOCK_KEY,
					repeated: false,
				})
			),
			...task.goals.map(
				({ lineIndex }): LineLabel => ({
					lineIndex,
					key: GOAL_KEY,
					repeated: false,
				})
			),
			...task.estimates
				.filter(({ minutes }) => minutes !== null)
				.map(
					({ lineIndex }): LineLabel => ({
						lineIndex,
						key: ESTIMATE_KEY,
						repeated: false,
					})
				),
			...task.noteFields.map(
				({ lineIndex }, index): LineLabel => ({
					lineIndex,
					key: NOTE_KEY,
					repeated: task.noteFields[index - 1]?.lineIndex === lineIndex - 1,
				})
			),
		])
		.sort((a, b) => a.lineIndex - b.lineIndex)
}

/** Where the word of a line ends, the space after it included; 0 without one. */
export function labelEnd(line: string): number {
	return LABEL.exec(line)?.[0].length ?? 0
}

/**
 * The label of each rendered line opening with one of the words, in order,
 * null for those that are not the plugin's. A rendered line does not say
 * which line of the note it comes from, so they are matched by their order:
 * null when the note does not hold as many.
 */
export function matchLabels(
	lines: readonly string[],
	renderedCount: number,
	noteDay: Date
): (LineLabel | null)[] | null {
	const labels = new Map(
		lineLabels(lines, noteDay).map((label) => [label.lineIndex, label])
	)
	const matched = lines.flatMap((line, index) =>
		ANY_LABELLED_LINE.test(line) ? [labels.get(index) ?? null] : []
	)
	return matched.length === renderedCount ? matched : null
}
