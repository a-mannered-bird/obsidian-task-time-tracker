/** An object whose fields can be read, as private Obsidian APIs are checked. */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}
