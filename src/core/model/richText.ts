/**
 * A run of text; strong runs show bold (task names in tooltips), accent
 * ones in the accent color, italic ones in italics (quoted text),
 * underlined ones head the lines after them. A line holding a clamped run
 * is cut with an ellipsis after a few rows, and no wider than a column.
 */
export type TextRun = {
	text: string
	strong?: boolean
	accent?: boolean
	italic?: boolean
	underline?: boolean
	clamp?: boolean
}

/** One line of a tooltip, as runs. */
export type RichLine = TextRun[]

export const strong = (text: string): TextRun => ({ text, strong: true })

export const underlined = (text: string): TextRun => ({
	text,
	underline: true,
})

/** The line as it reads without formatting. */
export function plainLine(line: RichLine): string {
	return line.map((run) => run.text).join('')
}
