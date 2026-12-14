/** A typed search split into the words aimed at a task's name and at its tags. */
export type TaskQuery = {
	/** The words without `#`, in the order typed. */
	nameWords: string[]
	/** The words typed with `#`, without it; a lone `#` is dropped. */
	tagWords: string[]
}

export function splitTaskQuery(query: string): TaskQuery {
	const nameWords: string[] = []
	const tagWords: string[] = []
	for (const word of query.split(/\s+/)) {
		if (word.startsWith('#')) {
			if (word.length > 1) tagWords.push(word.slice(1))
		} else if (word) nameWords.push(word)
	}
	return { nameWords, tagWords }
}

/**
 * The tags matched by the words, one per word in the order typed and
 * without repeats, or null when a word begins none of `tags`. A word
 * matches the tag it names, else the first one it begins, case-insensitively
 * (tags are, in Obsidian): `sp` matches `#sport`, and `sport` matches
 * `#sport/run`.
 */
export function matchTags(words: string[], tags: string[]): string[] | null {
	const matched: string[] = []
	for (const word of words) {
		const start = word.toLowerCase()
		const bare = (tag: string) => tag.slice(1).toLowerCase()
		const tag =
			tags.find((tag) => bare(tag) === start) ??
			tags.find((tag) => bare(tag).startsWith(start))
		if (tag === undefined) return null
		if (!matched.includes(tag)) matched.push(tag)
	}
	return matched
}
