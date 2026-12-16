export type Tip = {
	/** Remembered in the settings once seen: never change it. */
	id: string
	text: string
	/** About a key or a modifier, useless on a phone or a tablet. */
	desktopOnly?: boolean
	/** The command it quotes, checked against the plugin's in docs.e2e.ts. */
	command?: string
}

const commandTip = (
	id: string,
	command: string,
	text: (quoted: string) => string
): Tip => ({ id, command, text: text(`The command "${command}"`) })

/**
 * Shown while a vault-wide run keeps the user waiting, in this order: what is
 * worth knowing and not found by clicking around. `Mod` reads as the
 * platform's key (see tipText).
 */
export const TIPS: readonly Tip[] = [
	commandTip(
		'toggle-from-last',
		'Toggle task from last',
		(command) =>
			`Forgot to start a task? ${command} starts it at the moment the previous one ended, leaving no gap.`
	),
	{
		id: 'undo-keys',
		text: 'In the daily view, Mod+Z undoes your last tracking change, even one made in another note.',
		desktopOnly: true,
	},
	commandTip(
		'migrate-task',
		'Migrate current task',
		(command) =>
			`Clocked the wrong task? ${command} moves the running clock to the right one.`
	),
	commandTip(
		'switch-to-previous',
		'Switch to previous task(s)',
		(command) =>
			`Back from a break? ${command} restarts what you were doing before it.`
	),
	{
		id: 'hold-alt-to-start',
		text: 'Hold Alt in the Tracker tab: Start buttons flip between replacing the running task and running alongside it, or, while nothing runs, between starting now and starting when the last task ended. Let go, and they flip back.',
		desktopOnly: true,
	},
	{
		id: 'task-notes',
		text: 'Add a note to a task from its row menu in the Tracker tab, or from the notice of a task you just finished. Type [[ in it to link another note; lines you wrote on other days are offered as you type.',
	},
	{
		id: 'session-time',
		text: "In the Tracker tab, click a running task's session time to set how long it lasted.",
	},
	{
		id: 'timeline-alt',
		text: 'In the Timeline tab, hold Alt while dragging the edge of a clock to set it minute by minute, without snapping.',
		desktopOnly: true,
	},
	{
		id: 'plan-slots',
		text: 'Plan when each task will happen: in the Timeline tab, draw slots under "Plan" and see them fill up as you track. The layout button shows the plan beside your clocks, one at a time, or not at all.',
	},
	{
		id: 'plan-my-day',
		text: 'Let the plugin lay out your day: in the Timeline tab, "Plan my day" proposes a slot for each task not scheduled, as long as it usually takes. Running late? "Replan" finds new times for the slots you missed.',
	},
	{
		id: 'duplicate-as',
		text: 'Two tasks at the same time? In the Timeline tab, click a clock and choose "Duplicate as…" to copy its times to another task.',
	},
	{
		id: 'add-to-result',
		text: "In the Goals tab, type +2 in a goal's result to add to it instead of replacing it.",
	},
	{
		id: 'total-shows',
		text: 'Tracking a pace or your weight? In Manage goals, set "Total shows" to the average or the latest result instead of the sum.',
	},
	{
		id: 'period-goals',
		text: 'A goal can count over a week, a month or a year: "30 km a week", "stretch 3 times a week". Pick it under "Per" when you add a goal.',
	},
	{
		id: 'shift-select',
		text: 'In the manager, Shift-click a checkbox to select every row in between.',
		desktopOnly: true,
	},
]

export type TipDevice = { isMobile: boolean; isMacOS: boolean }

export function tipText(tip: Tip, device: TipDevice): string {
	return tip.text.replace('Mod+', device.isMacOS ? '⌘' : 'Ctrl+')
}

/**
 * The tips this device can use, in the order to show them: the ones never
 * seen first, then from the one seen the longest ago. `seen` holds tip ids,
 * the latest last.
 */
export function orderTips(
	seen: readonly string[],
	device: TipDevice,
	tips: readonly Tip[] = TIPS
): Tip[] {
	// Never seen is -1, before every seen one; the sort keeps the tips' order.
	return tips
		.filter((tip) => !(tip.desktopOnly && device.isMobile))
		.sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id))
}

export function markTipSeen(seen: readonly string[], id: string): string[] {
	return [...seen.filter((other) => other !== id), id]
}
