import { LUCIDE_DATA } from './lucideData'

/** What Lucide says of an icon: words to find it by, and its categories. */
export type IconMetadata = { tags: string[]; categories: string[] }

/** The encoded tables of `lucideData.ts`, as its generator writes them. */
export type EncodedIconData = {
	/** Every tag, one per line. */
	tags: string
	/** Every category id, one per line. */
	categories: string
	/** `name:categories:tags;…`, both lists of base-36 indexes, comma-separated. */
	icons: string
	/** `old-name=name;…`: names Lucide renamed, still in Obsidian. */
	renamed: string
	/** `name;…`: the icons the picker leaves out (scripts/icon-exclusions.mjs). */
	hidden: string
}

/** The metadata by Lucide id (`lucide-heart`), renamed icons included. */
export function parseIconMetadata(
	data: Omit<EncodedIconData, 'hidden'>
): Map<string, IconMetadata> {
	const tags = data.tags.split('\n')
	const categories = data.categories.split('\n')
	const pick = (list: string[], indexes: string) =>
		indexes
			? indexes.split(',').flatMap((index) => {
					const value = list[parseInt(index, 36)]
					return value === undefined ? [] : [value]
				})
			: []
	const byName = new Map<string, IconMetadata>()
	for (const entry of data.icons.split(';')) {
		const [name, inCategories = '', tagged = ''] = entry.split(':')
		if (!name) continue
		byName.set(`lucide-${name}`, {
			categories: pick(categories, inCategories),
			tags: pick(tags, tagged),
		})
	}
	for (const entry of data.renamed.split(';')) {
		const [old, name] = entry.split('=')
		const metadata = name && byName.get(`lucide-${name}`)
		if (old && metadata) byName.set(`lucide-${old}`, metadata)
	}
	return byName
}

/** The Lucide ids of the icons the picker leaves out. */
export function parseHiddenIcons(
	data: Pick<EncodedIconData, 'hidden'>
): Set<string> {
	return new Set(
		data.hidden
			.split(';')
			.filter(Boolean)
			.map((name) => `lucide-${name}`)
	)
}

let lucide: Map<string, IconMetadata> | null = null
let hidden: Set<string> | null = null

/** Lucide's metadata, decoded on first use: only the icon picker needs it. */
export function lucideMetadata(): Map<string, IconMetadata> {
	return (lucide ??= parseIconMetadata(LUCIDE_DATA))
}

/** The icons left out of the picker, decoded on first use. */
export function hiddenIcons(): Set<string> {
	return (hidden ??= parseHiddenIcons(LUCIDE_DATA))
}

/** Labels of Lucide's category ids, in sentence case. */
const CATEGORY_LABELS: Record<string, string> = {
	accessibility: 'Accessibility',
	account: 'Account and access',
	ai: 'AI',
	animals: 'Animals',
	arrows: 'Arrows',
	buildings: 'Buildings',
	charts: 'Charts',
	communication: 'Communication',
	connectivity: 'Connectivity',
	cursors: 'Cursors',
	design: 'Design',
	development: 'Coding and development',
	devices: 'Devices',
	education: 'Education',
	emoji: 'Emoji',
	files: 'Files',
	finance: 'Finance',
	'food-beverage': 'Food and beverage',
	gaming: 'Gaming',
	home: 'Home',
	layout: 'Layout',
	'letters-digits': 'Letters and digits',
	logistics: 'Logistics',
	mail: 'Mail',
	math: 'Math',
	medical: 'Medical',
	multimedia: 'Multimedia',
	nature: 'Nature',
	navigation: 'Navigation',
	notifications: 'Notifications',
	people: 'People',
	photography: 'Photography',
	science: 'Science',
	security: 'Security',
	shapes: 'Shapes',
	shopping: 'Shopping',
	social: 'Social',
	sports: 'Sports',
	sustainability: 'Sustainability',
	text: 'Text formatting',
	time: 'Time and calendar',
	tools: 'Tools',
	transportation: 'Transportation',
	travel: 'Travel',
	weather: 'Weather',
}

/** A category's label; one Lucide adds later reads from its id. */
export function categoryLabel(id: string): string {
	const known = CATEGORY_LABELS[id]
	if (known) return known
	const words = id.replace(/-/g, ' ')
	return words.charAt(0).toUpperCase() + words.slice(1)
}
