// Which of Obsidian's icons the icon picker leaves out: the controls of an
// editor or an app (alignment, tables, cursors, window controls, arrows),
// code syntax, and the variants that only add a badge to a base icon
// (bell-off, book-plus), the base icon staying. An icon of a tag or a
// metric names an activity, a subject or an object. Read by
// lucide-metadata.mjs; edit here, then run `npm run icons:metadata`.

/** Kept though a rule below catches them: they name a subject or a result. */
const KEEP = new Set([
	// Writing and reading: subjects, not editor controls.
	'eraser',
	'feather',
	'pen',
	'pencil',
	'pen-line',
	'pencil-line',
	'highlighter',
	'brush',
	'paintbrush',
	'paintbrush-vertical',
	'signature',
	'sticky-note',
	'quote',
	'languages',
	'keyboard',
	'search',
	'sigma',
	'omega',
	'infinity',
	'library',
	'notebook',
	'notebook-pen',
	'notebook-text',
	'notepad-text',
	'scroll',
	'scroll-text',
	'book',
	'book-open',
	'book-open-text',
	'book-open-check',
	'book-marked',
	'book-heart',
	'book-audio',
	'book-headphones',
	'book-image',
	'book-user',
	'book-a',
	'book-check',
	'book-key',
	'book-lock',
	// Arrows that read as progress or habits.
	'trending-up',
	'trending-down',
	'trending-up-down',
	'history',
	'repeat',
	'signpost',
	'signpost-big',
	'milestone',
	'undo-dot',
	// Cursors and layout icons that are objects.
	'hand',
	'wand',
	'wand-2',
	'wand-sparkles',
	'lasso',
	'blocks',
	'layers',
	'ruler',
	'pencil-ruler',
	'drafting-compass',
	// Files and folders worth a tag.
	'file',
	'files',
	'file-text',
	'file-spreadsheet',
	'file-music',
	'file-heart',
	'folder',
	'folder-open',
	'folder-heart',
	'folders',
	// Development as a subject.
	'code',
	'code-xml',
	'bug',
	'terminal',
	'git-branch',
	'database',
	'server',
	'cpu',
	// Done marks and counts, for yes/no and count goals.
	'check',
	'check-check',
	'circle-check',
	'circle-check-big',
	'square-check',
	'square-check-big',
	'list-todo',
	'list-checks',
	'list-check',
	'tally-1',
	'tally-2',
	'tally-3',
	'tally-4',
	'tally-5',
	'percent',
	'thumbs-up',
	'thumbs-down',
	// Abstinence habits: "no smoking", "no sugar" yes/no goals.
	'cigarette-off',
	'beer-off',
	'wine-off',
	'candy-off',
	'cannabis-off',
	'milk-off',
	'egg-off',
	'beef-off',
	'fish-off',
	'nut-off',
	'bean-off',
	'wheat-off',
	'hop-off',
	'droplet-off',
	'vegan',
	// Objects a rule would mistake for a variant or a control.
	'list-music',
	'list-video',
	'clipboard',
	'clipboard-list',
	'clipboard-check',
	'scissors',
	'paperclip',
	'bell-electric',
	'monitor-smartphone',
	'lamp-wall-up',
	'lamp-wall-down',
	'settings',
	'cog',
])

/** Each rule's name says what it catches, for the list it prints. */
const RULES = [
	[
		'Text alignment, lists, indentation',
		/^(text-)?align-|^(list-|indent|outdent|wrap-text|text-wrap|separator-|space$|section$|pilcrow|baseline$)/,
	],
	[
		'Character formatting and editor tools',
		/^(bold|italic|underline|strikethrough|subscript|superscript|heading|case-|a-arrow-|a-large-small|ligature|remove-formatting|spell-check|type$|type-outline|text$|text-initial|text-quote|text-search|text-cursor|text-select|letter-text|regex|replace|undo|redo|delete$|edit(-\d)?$|decimals-|sort-|arrow-(up|down)-(01|10|az|za|narrow-wide|wide-narrow)|whole-word|scan-text|square-dashed-text|table-of-contents|copy|clipboard-|link|unlink|external-link|pen-box|pen-square|square-pen|pen-off|pencil-off|file-pen|file-edit|folder-pen|folder-edit)/,
	],
	[
		'Tables, grids, columns, panels',
		/^(table|grid-|columns|rows|panel|layout|sidebar|app-window|picture-in-picture|square-split|split-square|between-|gallery-|kanban-square-dashed|square-dashed-kanban|square-centerline)/,
	],
	[
		'Window and view controls',
		/^(maximize|minimize|fullscreen|expand$|shrink$|fold-|unfold-|chevron|chevrons|corner-|move|grip|ellipsis|more-|menu$|dock$|scaling$|scan$|view$|filter|funnel|list-filter|zoom-|locate|crosshair$)/,
	],
	[
		'Arrows and directions',
		/^(arrow|arrows-|circle-arrow|square-arrow|iteration-|refresh-|rotate-|flip-|log-in|log-out|import$|download|upload|cloud-(up|down)load|forward$|reply|redo|undo|step-|skip-|rewind$|fast-forward$|shuffle$|merge$|split$|combine$|diff$|repeat-)/,
	],
	[
		'Cursors and selection',
		/^(mouse-pointer|pointer|square-mouse-pointer|square-dashed|box-select|lasso-select|inspect$|spline|loader|grab$|hand-grab$)/,
	],
	[
		'Design tool operations',
		/^(squares-|vector-square|line-style|axis-3d|move-3d|rotate-3d|scale-3d|crop$|slice$|component$|group$|ungroup$|squircle-dashed|circle-dashed|triangle-dashed|circle-dot-dashed|diamond-(plus|minus))/,
	],
	[
		'Code syntax and dev tooling',
		/^(braces|brackets|curly-braces|parentheses|code-(2|square)$|square-code|file-code|folder-code|file-json|file-braces|file-terminal|terminal-square|square-terminal|variable$|webhook|binary$|git-(commit|merge|pull|compare|fork|graph|branch-)|folder-git|file-diff|message-square-(code|diff)|message-circle-code|search-code|bug-(off|play)|package-|square-dashed-bottom|file-digit|file-type|folder-root|folder-tree|folder-symlink|file-symlink|file-input|file-output|folder-input|folder-output|folder-dot|folder-open-dot)/,
	],
	['File and folder variants', /^(file|folder)-/],
	[
		'Symbols and letters',
		/^(alert-|octagon-pause$|check-line$|square-round-corner$|rectangle-circle$|line-dot-right-horizontal$|form$|slash$|asterisk|ampersand|equal|x-line-top|square-m$|m-square$|x$|plus$|minus$|dot$|option$|command$|hash$|at-sign$)/,
	],
	[
		'Status variants of devices and accounts',
		/^(monitor|server|shield|user|user-round|bell|printer|laptop-minimal|signal|wifi|bluetooth|hard-drive|mouse|sliders|bookmark)-|^cloud-(check|cog|backup|download|upload|sync|alert|off)$|^phone-(forwarded|incoming|missed|outgoing|off)$|^battery-(low|medium|full)$|^settings-2$|^scan-line$|^save-all$/,
	],
	[
		'Variants that only add a state badge',
		/-(off|x|x2|xcorner|plus|plus-2|plus-corner|minus|minus-2|minus-corner|question|question-mark|dashed|search|search-2|search-corner|ban|slash|exclamation-point|warning|alert|pen|cog-2|sync|down|up|up-2|check-2|check-corner)$/,
	],
]

/**
 * The icons left out, by rule. `renamed` pairs an old name Obsidian still
 * ships with Lucide's new one: when Obsidian has both, the old one is a
 * duplicate.
 */
export function excludedIcons(icons, renamed) {
	const has = new Set(icons)
	const duplicates = new Set(
		renamed.filter(([, name]) => has.has(name)).map(([icon]) => icon)
	)
	const byRule = new Map([['Duplicates under old names', [...duplicates]]])
	for (const icon of icons) {
		if (duplicates.has(icon) || KEEP.has(icon)) continue
		const rule = RULES.find(([, pattern]) => pattern.test(icon))
		if (!rule) continue
		const list = byRule.get(rule[0])
		if (list) list.push(icon)
		else byRule.set(rule[0], [icon])
	}
	return byRule
}
