import { describe, expect, it } from 'vitest'
import { TaskNote } from 'core/model/note'
import {
	askingTime,
	getLastEndedTasks,
	isToggleNotice,
	taskChoice,
	toggleTasks,
	type Prompts,
} from './toggle'
import { NOTICE_ICON, noticeTask, plainNoticeText } from 'core/model/noticeText'

const NOTE_DAY = new Date(2026, 7, 16)

const now = new Date(2026, 7, 16, 12, 0, 0)
const at = (h: number, m = 0) =>
	`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`

const content = [
	'- [ ] Write plugin #project',
	'      goal: 2h',
	'      clock: 09:00 - 10:00',
	'- [ ] Walk the dog #routine',
	'      goal: distance /3 km',
	'- [ ] Emails',
	'      clock: 11:00 - now',
	'- [ ] Interruption',
].join('\n')

type Script = {
	pick?: (string | null)[]
	minutes?: (number | null)[]
	/** Text typed in time prompts, read by the request's parser. */
	times?: (string | null)[]
}

/** Prompts answering from a script; records every notice. */
function scripted(script: Script = {}) {
	const picks = [...(script.pick ?? [])]
	const minutes = [...(script.minutes ?? [])]
	const times = [...(script.times ?? [])]
	const notices: string[] = []
	const timeTitles: string[] = []
	const minutesDescriptions: (string | undefined)[] = []
	const offered: string[][] = []
	const vaultFlags: boolean[] = []
	const prompts: Prompts = {
		pickTask: (note, request) => {
			const tasks = request.choices(note)
			offered.push(tasks.map((t) => t.name))
			vaultFlags.push(request.includeVault)
			const name = picks.shift() ?? null
			const task = tasks.find((t) => t.name === name)
			return Promise.resolve(task ? taskChoice(task) : null)
		},
		promptMinutes: (request) => {
			minutesDescriptions.push(request.description)
			return Promise.resolve(minutes.shift() ?? null)
		},
		promptTime: (request) => {
			timeTitles.push(request.title)
			const text = times.shift() ?? null
			const parsed =
				text === null ? null : request.parse(text, request.reference ?? now)
			return Promise.resolve(parsed && 'at' in parsed ? parsed.at : null)
		},
		notify: (message) => notices.push(plainNoticeText(message)),
	}
	return {
		prompts,
		notices,
		offered,
		vaultFlags,
		timeTitles,
		minutesDescriptions,
	}
}

async function run(
	options: Parameters<typeof toggleTasks>[1],
	script?: Script
) {
	const note = new TaskNote(content, NOTE_DAY)
	const {
		prompts,
		notices,
		offered,
		vaultFlags,
		timeTitles,
		minutesDescriptions,
	} = scripted(script)
	const changed = await toggleTasks(note, options, {
		prompts,
		now: () => now,
	})
	return {
		changed,
		lines: note.toString().split('\n'),
		notices,
		offered,
		vaultFlags,
		timeTitles,
		minutesDescriptions,
		note,
	}
}

describe('toggleTasks', () => {
	it('starts a picked task that is off, and stops a picked task that is on', async () => {
		const on = await run({}, { pick: ['Walk the dog'] })
		expect(on.changed).toBe(true)
		expect(on.lines.slice(3, 6)).toEqual([
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			`      clock: ${at(12)} - now`,
		])

		const off = await run({}, { pick: ['Emails'] })
		expect(off.lines[6]).toBe(`      clock: ${at(11)} - ${at(12)}`)
		// The clock ran 11:00–12:00, the only time on Emails today.
		expect(off.notices).toEqual([
			'⏹️ Stopped "Emails" (1h 00m / 1h 00m) at 12:00.',
		])
	})

	it('removes a running clock stopped before its start, saying so', async () => {
		const note = new TaskNote(
			['- [ ] Meeting', '      clock: 12:30 - now'].join('\n'),
			NOTE_DAY
		)
		const { prompts, notices } = scripted()
		await toggleTasks(
			note,
			{ taskNames: ['Meeting'], targetState: 'off' },
			{ prompts, now: () => now }
		)
		expect(note.toString()).toBe('- [ ] Meeting')
		expect(notices).toEqual([
			'🗑️ Removed the clock of "Meeting", which would have started at 12:30.',
		])
	})

	it('ticks a task done before its clock started, removing the clock', async () => {
		const note = new TaskNote(
			['- [ ] Meeting', '      clock: 12:30 - now'].join('\n'),
			NOTE_DAY
		)
		const { prompts, notices } = scripted()
		await toggleTasks(
			note,
			{ taskNames: ['Meeting'], targetState: 'off', tick: true },
			{ prompts, now: () => now }
		)
		expect(note.toString()).toBe('- [x] Meeting')
		expect(notices).toEqual([
			'✅ Ticked "Meeting" and removed its clock, which would have started at 12:30.',
		])
	})

	it("starts another note's task on a line given its tags and goal targets", async () => {
		const note = new TaskNote(content, NOTE_DAY)
		const [earlier] = new TaskNote(
			['- [ ] Run #sport', '  goal: distance 8/10 km'].join('\n'),
			NOTE_DAY
		).tasks
		const { prompts } = scripted()
		prompts.pickTask = () =>
			Promise.resolve({ ...taskChoice(earlier!), running: false })
		expect(await toggleTasks(note, {}, { prompts, now: () => now })).toBe(true)
		expect(note.toString().split('\n').slice(8)).toEqual([
			'- [ ] Run #sport',
			'      goal: distance /10 km',
			`      clock: ${at(12)} - now`,
		])
	})

	it('does nothing when the picker is dismissed', async () => {
		const result = await run({}, { pick: [null] })
		expect(result.changed).toBe(false)
		expect(result.lines.join('\n')).toBe(content)
	})

	it('ticks the toggled task', async () => {
		const result = await run({ tick: true }, { pick: ['Walk the dog'] })
		expect(result.lines[3]).toBe('- [x] Walk the dog #routine')
	})

	it('asks the time by what the toggle does when that is fixed', async () => {
		const asked = async (options: Parameters<typeof run>[0], pick: string) =>
			(await run({ ...options, timeTravel: true }, { pick: [pick] })).timeTitles
		expect(await asked({ switch: true }, 'Walk the dog')).toEqual([
			'When to switch to "Walk the dog"?',
		])
		expect(await asked({ targetState: 'on' }, 'Walk the dog')).toEqual([
			'When does "Walk the dog" start?',
		])
		expect(await asked({ targetState: 'off' }, 'Emails')).toEqual([
			'When does "Emails" stop?',
		])
		expect(await asked({}, 'Emails')).toEqual(['When did it happen?'])
	})

	it('time travel toggles in the past, from last task toggles at the last end', async () => {
		const past = await run(
			{ timeTravel: true },
			{ pick: ['Walk the dog'], times: ['15'] }
		)
		expect(past.lines[5]).toBe(`      clock: ${at(11, 45)} - now`)

		const atTime = await run(
			{ timeTravel: true },
			{ pick: ['Walk the dog'], times: ['11:20'] }
		)
		expect(atTime.lines[5]).toBe(`      clock: ${at(11, 20)} - now`)

		const ahead = await run(
			{ timeTravel: true },
			{ pick: ['Walk the dog'], times: ['-10'] }
		)
		expect(ahead.lines[5]).toBe(`      clock: ${at(12, 10)} - now`)

		const fromLast = await run(
			{ fromLastTask: true },
			{ pick: ['Walk the dog'] }
		)
		expect(fromLast.lines[5]).toBe(`      clock: ${at(10)} - now`)
	})

	it('switch closes running tasks, offers only off tasks, and ticks only the closed ones', async () => {
		const result = await run(
			{ switch: true, tick: true },
			{ pick: ['Walk the dog'] }
		)
		expect(result.offered[0]).toEqual([
			'Write plugin',
			'Walk the dog',
			'Interruption',
		])
		expect(result.lines).toEqual([
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			`      clock: ${at(12)} - now`,
			'- [x] Emails',
			`      clock: ${at(11)} - ${at(12)}`,
			'- [ ] Interruption',
		])
	})

	it('switches to a preset task and keeps it running if it already is', async () => {
		const result = await run({ switch: true, taskName: 'Emails' })
		expect(result.changed).toBe(false)
		expect(result.notices).toEqual(['ℹ️ "Emails" is already running.'])
	})

	it('switch to previous restarts the last ended task(s) and closes the running ones', async () => {
		const result = await run({ switch: true, previous: true })
		expect(result.lines[3]).toBe(`      clock: ${at(12)} - now`)
		expect(result.lines[7]).toBe(`      clock: ${at(11)} - ${at(12)}`)
	})

	it('targetState only acts when the state differs', async () => {
		const noop = await run({ taskName: 'Emails', targetState: 'on' })
		expect(noop.changed).toBe(false)
		expect(noop.notices).toEqual(['ℹ️ "Emails" is already on.'])

		const act = await run({ taskName: 'Emails', targetState: 'off' })
		expect(act.changed).toBe(true)
	})

	it('reports a missing preset task', async () => {
		const result = await run({ taskName: 'Nope' })
		expect(result.changed).toBe(false)
		expect(result.notices).toEqual(['⚠️ Couldn\'t find "Nope".'])
	})

	it('sets the duration of a running task from its start', async () => {
		const result = await run(
			{ setDuration: true },
			{ pick: ['Emails'], minutes: [25] }
		)
		expect(result.offered[0]).toEqual(['Emails'])
		expect(result.minutesDescriptions).toEqual([
			'Stops "Emails" this many minutes after its clock started at 11:00.',
		])
		expect(result.lines[6]).toBe(`      clock: ${at(11)} - ${at(11, 25)}`)
	})

	it('migrates the running clock to another task', async () => {
		const result = await run({ migrate: true }, { pick: ['Write plugin'] })
		expect(result.offered[0]).toEqual([
			'Write plugin',
			'Walk the dog',
			'Interruption',
		])
		expect(result.lines.slice(0, 7)).toEqual([
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			`      clock: ${at(11)} - now`,
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			'- [ ] Emails',
		])
	})

	it('asks which running clock to migrate when several run', async () => {
		const note = new TaskNote(
			[
				'- [ ] Write plugin #project',
				'      clock: 09:00 - now',
				'- [ ] Walk the dog #routine',
				'- [ ] Emails',
				'      clock: 11:00 - now',
			].join('\n'),
			NOTE_DAY
		)
		const { prompts, offered, vaultFlags } = scripted({
			pick: ['Write plugin', 'Walk the dog'],
		})
		expect(
			await toggleTasks(note, { migrate: true }, { prompts, now: () => now })
		).toBe(true)
		// First the running tasks only, then where to move the picked clock.
		expect(offered).toEqual([['Write plugin', 'Emails'], ['Walk the dog']])
		expect(vaultFlags[0]).toBe(false)
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Write plugin #project',
			'- [ ] Walk the dog #routine',
			'      clock: 09:00 - now',
			'- [ ] Emails',
			'      clock: 11:00 - now',
		])
	})

	it('migrates nothing when the running clock to migrate is not picked', async () => {
		const note = new TaskNote(
			[
				'- [ ] Write plugin',
				'      clock: 09:00 - now',
				'- [ ] Emails',
				'      clock: 11:00 - now',
			].join('\n'),
			NOTE_DAY
		)
		const { prompts, offered } = scripted({ pick: [null] })
		expect(
			await toggleTasks(note, { migrate: true }, { prompts, now: () => now })
		).toBe(false)
		expect(offered).toHaveLength(1)
	})

	it("migrates a named task's last finished clock", async () => {
		const result = await run(
			{ migrate: true, taskName: 'Write plugin' },
			{ pick: ['Walk the dog'] }
		)
		// Running tasks are not offered, the named one neither.
		expect(result.offered[0]).toEqual(['Walk the dog', 'Interruption'])
		expect(result.lines.slice(0, 5)).toEqual([
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			'      clock: 09:00 - 10:00',
		])
	})

	it('migrates nothing from a named task without clocks', async () => {
		const result = await run({ migrate: true, taskName: 'Walk the dog' })
		expect(result.changed).toBe(false)
		expect(result.offered).toEqual([])
		expect(result.notices).toEqual([
			'ℹ️ "Walk the dog" has no clock to migrate.',
		])
	})

	it('quick interruption starts Interruption, then ends it, returns to previous and reassigns', async () => {
		// Start: Interruption is off, Emails is running → switch to Interruption.
		const start = await run({ interruption: true, switch: true })
		expect(start.lines[6]).toBe(`      clock: ${at(11)} - ${at(12)}`)
		expect(start.lines[8]).toBe(`      clock: ${at(12)} - now`)

		// End: Interruption is running → back to Emails, interruption was the dog walk.
		const note = new TaskNote(start.lines.join('\n'), NOTE_DAY)
		const later = new Date(2026, 7, 16, 12, 10, 0)
		const { prompts, offered } = scripted({ pick: ['Walk the dog'] })
		await toggleTasks(
			note,
			{ interruption: true, switch: true },
			{ prompts, now: () => later }
		)
		expect(offered[0]).toEqual(['Write plugin', 'Walk the dog'])
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			`      clock: ${at(12)} - ${at(12, 10)}`,
			'- [ ] Emails',
			`      clock: ${at(11)} - ${at(12)}`,
			`      clock: ${at(12, 10)} - now`,
			'- [ ] Interruption',
		])
	})
	it('ends an interruption after the duration typed, from its own clock', async () => {
		const note = new TaskNote(
			[
				'- [ ] Emails',
				`      clock: ${at(11)} - ${at(11, 30)}`,
				'- [ ] Walk the dog',
				'- [ ] Interruption',
				`      clock: ${at(11, 30)} - now`,
			].join('\n'),
			NOTE_DAY
		)
		const { prompts } = scripted({ minutes: [15], pick: ['Walk the dog'] })
		await toggleTasks(
			note,
			{ interruption: true, switch: true, setDuration: true },
			{ prompts, now: () => now }
		)
		// 11:30 + 15 minutes: Emails resumes at 11:45, not at now (12:00).
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Emails',
			`      clock: ${at(11)} - ${at(11, 30)}`,
			`      clock: ${at(11, 45)} - now`,
			'- [ ] Walk the dog',
			`      clock: ${at(11, 30)} - ${at(11, 45)}`,
			'- [ ] Interruption',
		])
	})

	it('ends an interruption at the time typed, asking about the interruption', async () => {
		const note = new TaskNote(
			[
				'- [ ] Emails',
				`      clock: ${at(11)} - ${at(11, 30)}`,
				'- [ ] Walk the dog',
				'- [ ] Interruption',
				`      clock: ${at(11, 30)} - now`,
			].join('\n'),
			NOTE_DAY
		)
		const { prompts, timeTitles } = scripted({
			times: ['11:50'],
			pick: ['Walk the dog'],
		})
		await toggleTasks(
			note,
			{ interruption: true, switch: true, timeTravel: true },
			{ prompts, now: () => now }
		)
		expect(timeTitles).toEqual(['When did the interruption end?'])
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Emails',
			`      clock: ${at(11)} - ${at(11, 30)}`,
			`      clock: ${at(11, 50)} - now`,
			'- [ ] Walk the dog',
			`      clock: ${at(11, 30)} - ${at(11, 50)}`,
			'- [ ] Interruption',
		])
	})
})

describe('quick interruption on a note without the interruption task', () => {
	it('starts it at the time typed, stopping the running tasks there', async () => {
		const note = new TaskNote(
			['- [ ] Emails', `      clock: ${at(11)} - now`].join('\n'),
			NOTE_DAY
		)
		const { prompts, timeTitles } = scripted({ times: ['11:50'] })
		await toggleTasks(
			note,
			{ interruption: true, switch: true, timeTravel: true },
			{ prompts, now: () => now }
		)
		expect(timeTitles).toEqual(['When did the interruption start?'])
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Emails',
			`      clock: ${at(11)} - ${at(11, 50)}`,
			'- [ ] Interruption',
			`      clock: ${at(11, 50)} - now`,
		])
	})

	it('adds the interruption task, then starts it', async () => {
		const note = new TaskNote(
			['- [ ] Emails', '      clock: 11:00 - now'].join('\n'),
			NOTE_DAY
		)
		const { prompts } = scripted()
		const changed = await toggleTasks(
			note,
			{ interruption: true, switch: true },
			{ prompts, now: () => now }
		)
		expect(changed).toBe(true)
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Emails',
			`      clock: ${at(11)} - ${at(12)}`,
			'- [ ] Interruption',
			`      clock: ${at(12)} - now`,
		])
	})
})

describe('getLastEndedTasks', () => {
	it('returns the stopped tasks sharing the latest end, ignoring running ones', () => {
		const note = new TaskNote(
			[
				'- [ ] A',
				'      clock: 09:00 - 10:00',
				'- [ ] B',
				'      clock: 08:00 - 10:00',
				'- [ ] C',
				'      clock: 10:30 - now',
			].join('\n'),
			NOTE_DAY
		)
		expect(getLastEndedTasks(note.tasks).map((t) => t.name)).toEqual(['A', 'B'])
	})
})

describe('vault-wide picking', () => {
	it('asks for vault tasks in pickers, except over running tasks', async () => {
		const toggle = await run({}, { pick: [null] })
		expect(toggle.vaultFlags).toEqual([true])
		const migrate = await run({ migrate: true }, { pick: [null] })
		expect(migrate.vaultFlags).toEqual([true])
		const duration = await run({ setDuration: true }, { pick: [null] })
		expect(duration.vaultFlags).toEqual([false])
	})

	it('switches at the time the pick is made, not when the picker opened', async () => {
		const note = new TaskNote(content, NOTE_DAY)
		const script = scripted({ pick: ['Walk the dog'] }).prompts
		let clock = now
		const prompts: Prompts = {
			...script,
			pickTask: (picked, request) => {
				clock = new Date(2026, 7, 16, 12, 7, 0)
				return script.pickTask(picked, request)
			},
		}
		await toggleTasks(note, { switch: true }, { prompts, now: () => clock })
		expect(note.toString().split('\n').slice(3, 7)).toEqual([
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			'      clock: 12:07 - now',
			'- [ ] Emails',
		])
		expect(note.toString().split('\n')[7]).toBe('      clock: 11:00 - 12:07')
	})

	it("still opens the picker on an empty note, for other notes' tasks or a new one", async () => {
		const note = new TaskNote('', NOTE_DAY)
		const { prompts, notices, offered } = scripted({ pick: [null] })
		const changed = await toggleTasks(
			note,
			{},
			{
				prompts,
				now: () => now,
			}
		)
		expect(changed).toBe(false)
		expect(offered).toEqual([[]])
		expect(notices).toEqual([])
	})
})

describe('isToggleNotice', () => {
	it('tells the notices of started and stopped clocks from the others', async () => {
		const notices: string[] = []
		await toggleTasks(
			new TaskNote(content, NOTE_DAY),
			{ taskName: 'Emails' },
			{
				prompts: { ...scripted().prompts, notify: (n) => notices.push(n) },
				now: () => now,
			}
		)
		expect(notices.map(isToggleNotice)).toEqual([true])
		expect(
			isToggleNotice(
				`${NOTICE_ICON.info} ${noticeTask('Emails')} is already running.`
			)
		).toBe(false)
	})
})

describe('tracking on a past note', () => {
	const pastNote = [
		'- [ ] Write plugin',
		'      clock: 21:00 - now',
		'- [ ] Emails',
		'      clock: 22:00 - now',
		'- [ ] Walk the dog',
	].join('\n')
	const day = new Date(2026, 7, 14)

	it("starts at a time of day typed on the note's day", async () => {
		const note = new TaskNote(pastNote, day)
		const { prompts } = scripted({ times: ['14:30'] })
		await toggleTasks(
			note,
			askingTime({ taskName: 'Walk the dog', targetState: 'on' }),
			{ prompts, now: () => now, day }
		)
		expect(note.toString().split('\n')[5]).toBe('      clock: 14:30 - now')
	})

	it('stops several tasks at one typed time, past midnight when before their starts', async () => {
		const note = new TaskNote(pastNote, day)
		const { prompts } = scripted({ times: ['0:30'] })
		await toggleTasks(
			note,
			askingTime({ taskNames: ['Write plugin', 'Emails'], targetState: 'off' }),
			{ prompts, now: () => now, day }
		)
		expect(note.toString()).toBe(
			[
				'- [ ] Write plugin',
				'      clock: 21:00 - 00:30',
				'- [ ] Emails',
				'      clock: 22:00 - 00:30',
				'- [ ] Walk the dog',
			].join('\n')
		)
	})

	it('keeps the time of steps that already set one', () => {
		expect(askingTime({ fromLastTask: true })).toEqual({ fromLastTask: true })
		expect(askingTime({ setDuration: true })).toEqual({ setDuration: true })
	})
})
