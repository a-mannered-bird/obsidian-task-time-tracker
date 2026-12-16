import type { ShownIcon } from './icons'

/**
 * Each kind of notice: the icon it starts with in Obsidian, in the color of
 * the kind (muted without one), and the emoji standing for it where only
 * text goes, the system's notifications.
 */
const NOTICE_KINDS = {
	start: { icon: 'lucide-play', emoji: '▶️', color: 'var(--color-green)' },
	stop: { icon: 'lucide-square', emoji: '⏹️' },
	done: {
		icon: 'lucide-circle-check',
		emoji: '✅',
		color: 'var(--color-green)',
	},
	edit: { icon: 'lucide-pencil', emoji: '✏️' },
	add: { icon: 'lucide-plus', emoji: '➕' },
	remove: { icon: 'lucide-trash-2', emoji: '🗑️' },
	move: { icon: 'lucide-corner-up-right', emoji: '⤴️' },
	join: { icon: 'lucide-link', emoji: '🔗' },
	dayStart: { icon: 'lucide-sunrise', emoji: '🌅' },
	dayEnd: { icon: 'lucide-sunset', emoji: '🌇' },
	dayEnded: { icon: 'lucide-moon', emoji: '🌙' },
	undone: { icon: 'lucide-undo-2', emoji: '↩️' },
	redone: { icon: 'lucide-redo-2', emoji: '↪️' },
	updated: { icon: 'lucide-file-pen-line', emoji: '📝' },
	goal: { icon: 'lucide-target', emoji: '🎯', color: 'var(--color-accent)' },
	celebration: {
		icon: 'lucide-party-popper',
		emoji: '🎉',
		color: 'var(--color-yellow)',
	},
	info: { icon: 'lucide-info', emoji: 'ℹ️' },
	location: { icon: 'lucide-folder', emoji: '📁' },
	warning: {
		icon: 'lucide-triangle-alert',
		emoji: '⚠️',
		color: 'var(--text-warning)',
	},
	timeLeft: {
		icon: 'lucide-hourglass',
		emoji: '⏳',
		color: 'var(--text-warning)',
	},
} satisfies Record<string, { icon: string; emoji: string; color?: string }>

export type NoticeKind = keyof typeof NOTICE_KINDS

/*
 * A kind's icon is written into the text between private-use characters,
 * as task names are: a notice may hold several lines, each with its own.
 */
const ICON_OPEN = '\uE002'
const ICON_CLOSE = '\uE003'

function isNoticeKind(value: string): value is NoticeKind {
	return value in NOTICE_KINDS
}

const ICON_SEPARATOR = '|'

/**
 * The mark of a kind drawn with another icon, such as a goal's own: the
 * kind's emoji still stands for it where only text goes.
 */
export function noticeIconOf(kind: NoticeKind, icon: ShownIcon | null): string {
	if (!icon) return NOTICE_ICON[kind]
	return `${ICON_OPEN}${[kind, icon.id, icon.color ?? ''].join(ICON_SEPARATOR)}${ICON_CLOSE}`
}

function mark(kind: NoticeKind): string {
	return `${ICON_OPEN}${kind}${ICON_CLOSE}`
}

/** The mark each kind of notice starts with, followed by a space. */
export const NOTICE_ICON: Record<NoticeKind, string> = {
	start: mark('start'),
	stop: mark('stop'),
	done: mark('done'),
	edit: mark('edit'),
	add: mark('add'),
	remove: mark('remove'),
	move: mark('move'),
	join: mark('join'),
	dayStart: mark('dayStart'),
	dayEnd: mark('dayEnd'),
	dayEnded: mark('dayEnded'),
	undone: mark('undone'),
	redone: mark('redone'),
	updated: mark('updated'),
	goal: mark('goal'),
	celebration: mark('celebration'),
	info: mark('info'),
	location: mark('location'),
	warning: mark('warning'),
	timeLeft: mark('timeLeft'),
}

/*
 * Notice texts stay plain strings, so they can be joined, reused in a
 * prompt and compared in tests. A task name is wrapped in private-use
 * characters, which no typed name holds, for the notice to show it bold;
 * an icon is too.
 */
const TASK_OPEN = '\uE000'
const TASK_CLOSE = '\uE001'
const MARKED = new RegExp(
	`${TASK_OPEN}([^${TASK_CLOSE}]*)${TASK_CLOSE}|${ICON_OPEN}([^${ICON_CLOSE}]*)${ICON_CLOSE} ?`,
	'g'
)

/** A notice warning of something to check: it stays longer to be read. */
export function isWarningNotice(text: string): boolean {
	return (
		text.includes(NOTICE_ICON.warning) || text.includes(NOTICE_ICON.timeLeft)
	)
}

/** A task name inside a notice text. */
export function noticeTask(name: string): string {
	return `${TASK_OPEN}${name}${TASK_CLOSE}`
}

export type NoticeSegment =
	| { kind: 'text'; text: string }
	| { kind: 'task'; text: string }
	| { kind: 'icon'; icon: string; emoji: string; color?: string }

/**
 * The text cut into plain runs, quoted task names and icons, in order; an
 * icon takes the space after it, the gap being the icon's own.
 */
export function noticeSegments(text: string): NoticeSegment[] {
	const segments: NoticeSegment[] = []
	let last = 0
	for (const match of text.matchAll(MARKED)) {
		if (match.index > last) {
			segments.push({ kind: 'text', text: text.slice(last, match.index) })
		}
		const [, task, kind] = match
		if (task !== undefined) {
			segments.push({ kind: 'task', text: `"${task}"` })
		} else if (kind !== undefined) {
			const [name = '', id, color] = kind.split(ICON_SEPARATOR)
			if (isNoticeKind(name)) {
				const base: { icon: string; emoji: string; color?: string } =
					NOTICE_KINDS[name]
				segments.push({
					kind: 'icon',
					...base,
					...(id ? { icon: id, color: color || undefined } : {}),
				})
			}
		}
		last = match.index + match[0].length
	}
	if (last < text.length)
		segments.push({ kind: 'text', text: text.slice(last) })
	return segments
}

/**
 * The text as it reads without formatting, task names in quotes and each
 * icon as its emoji: for the system's notifications, which take text only.
 */
export function plainNoticeText(text: string): string {
	return noticeSegments(text)
		.map((segment) =>
			segment.kind === 'icon' ? `${segment.emoji} ` : segment.text
		)
		.join('')
}

/** The text without its icons, task names still marked. */
export function withoutNoticeIcons(text: string): string {
	return noticeSegments(text)
		.map((segment) =>
			segment.kind === 'task'
				? noticeTask(segment.text.slice(1, -1))
				: segment.kind === 'text'
					? segment.text
					: ''
		)
		.join('')
}
