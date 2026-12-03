/** The filter showing only the row of that name: the name in quotes. */
export function exactQuery(name: string): string {
	return `"${name}"`
}

/** The name a filter in double quotes asks for, or null without them. */
export function exactQueryName(query: string): string | null {
	return /^"(.+)"$/.exec(query.trim())?.[1] ?? null
}
