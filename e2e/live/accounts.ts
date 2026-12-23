// The two test accounts of the live checks. This is the only place that opens
// their files, and it names both here: `uitest-account` (viewer) and
// `uitest-admin-account` (administrator) in the state directory. The code that
// signs in (sign-in.ts, one-time-code.ts) is handed the data and opens nothing.
//
// Lines: username=, password=, otp_secret= once the account has a one-time
// code, and last_code_step=, the 30-second step of the last code used.
//
// A file is read only as a regular file of this user with mode 0600; the checks
// are made on the opened file, and a symbolic link is refused. It is replaced
// in one step. The new file beside it is also the lock: whoever creates it may
// read, change and replace, so two runs never lose each other's lines.
import { constants } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'
import { open, rename, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { codeAt, nextStep } from './one-time-code.ts'
import type { Account } from './sign-in.ts'

export type Label = 'viewer' | 'admin'
type Lines = Record<string, string | undefined>

const READ = constants.O_RDONLY | constants.O_NOFOLLOW
const files = {
  viewer: {
    open: () => open('uitest-account', READ),
    create: () => open('uitest-account.new', 'wx', 0o600),
    replace: () => rename('uitest-account.new', 'uitest-account'),
    discard: () => unlink('uitest-account.new'),
  },
  admin: {
    open: () => open('uitest-admin-account', READ),
    create: () => open('uitest-admin-account.new', 'wx', 0o600),
    replace: () => rename('uitest-admin-account.new', 'uitest-admin-account'),
    discard: () => unlink('uitest-admin-account.new'),
  },
}

/** Makes the state directory (STATE_DIR, default ~/.config/apiary) the working
 * directory, where the two files are. Called once, before anything else here. */
export function enterStateDir(): string {
  const dir = resolve(
    process.env.STATE_DIR?.trim() || join(homedir(), '.config', 'apiary'),
  )
  process.chdir(dir)
  return dir
}

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code

async function read(label: Label): Promise<string> {
  let handle: FileHandle
  try {
    handle = await files[label].open()
  } catch (error) {
    if (codeOf(error) === 'ENOENT') throw new Error('account file missing')
    if (codeOf(error) === 'ELOOP')
      throw new Error('account file is a symbolic link')
    throw error
  }
  try {
    const facts = await handle.stat()
    if (!facts.isFile() || facts.uid !== process.getuid?.())
      throw new Error('account file is not a file of this user')
    if (facts.mode & 0o077)
      throw new Error('account file is readable by others (needs mode 0600)')
    return await handle.readFile('utf8')
  } finally {
    await handle.close()
  }
}

const parse = (text: string): Lines =>
  Object.fromEntries(
    text
      .split('\n')
      .filter((line) => line.includes('='))
      .map((line) => [
        line.slice(0, line.indexOf('=')).trim(),
        line.slice(line.indexOf('=') + 1).trim(),
      ]),
  )

async function lock(label: Label): Promise<FileHandle> {
  for (let tries = 0; ; tries++) {
    try {
      return await files[label].create()
    } catch (error) {
      if (codeOf(error) !== 'EEXIST') throw error
      if (tries === 20)
        throw new Error(
          'account file is being changed by another run (none running: delete the .new file beside it)',
        )
      await new Promise((done) => setTimeout(done, 100))
    }
  }
}

/** Changes lines of an account file; `undefined` removes one, others stay. */
async function change(
  label: Label,
  lines: (now: Lines) => Lines,
): Promise<void> {
  const fresh = await lock(label)
  try {
    try {
      const text = await read(label)
      const wanted = lines(parse(text))
      const kept = text
        .split('\n')
        .filter((line) => line && !(line.split('=')[0].trim() in wanted))
      const added = Object.entries(wanted)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => `${name}=${value}`)
      await fresh.appendFile(`${[...kept, ...added].join('\n')}\n`)
      await fresh.sync()
    } finally {
      await fresh.close()
    }
    await files[label].replace()
  } catch (error) {
    await files[label].discard()
    throw error
  }
}

export const setAccountLines = (label: Label, lines: Lines): Promise<void> =>
  change(label, () => lines)

/** Notes a step as used, unless another run noted one since `last` was read. */
async function noteStep(
  label: Label,
  last: number,
  step: number,
): Promise<boolean> {
  const seen: number[] = []
  await change(label, (now) => {
    seen.push(Number(now.last_code_step ?? 0))
    return seen[0] === last ? { last_code_step: String(step) } : {}
  })
  return seen[0] === last
}

/** A code nobody used yet; its step is noted before the code is handed out. */
export async function takeCode(label: Label, secret: string): Promise<string> {
  for (;;) {
    const last = Number(parse(await read(label)).last_code_step ?? 0)
    const step = await nextStep(last)
    if (await noteStep(label, last, step)) return codeAt(secret, step)
  }
}

export async function readAccount(label: Label): Promise<Account> {
  const { username, password, otp_secret } = parse(await read(label))
  if (!username || !password)
    throw new Error('account file needs username= and password= lines')
  return {
    username,
    password,
    otpSecret: otp_secret || undefined,
    takeCode: (secret) => takeCode(label, secret),
  }
}
