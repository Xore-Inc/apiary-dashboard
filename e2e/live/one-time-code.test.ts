import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  enterStateDir,
  readAccount,
  setAccountLines,
  takeCode,
} from './accounts.ts'
import { codeAt, fromBase32, toBase32 } from './one-time-code.ts'

const dir = mkdtempSync(join(tmpdir(), 'live-accounts-'))
vi.stubEnv('STATE_DIR', dir)
const home = process.cwd()
beforeAll(() => void enterStateDir())
afterAll(() => process.chdir(home))

const path = join(dir, 'uitest-account')
const write = (text: string, mode = 0o600) => {
  writeFileSync(path, text)
  chmodSync(path, mode)
}
afterEach(() => vi.useRealTimers())

describe('one-time codes', () => {
  // RFC 6238, appendix B: the SHA-256 rows.
  const secret = toBase32(Buffer.from('12345678901234567890123456789012'))
  it.each([
    [59, '46119246'],
    [1111111109, '68084774'],
    [1234567890, '91819424'],
    [2000000000, '90698825'],
    [20000000000, '77737706'],
  ])('is the code of RFC 6238 at %i s', (time, code) => {
    expect(codeAt(secret, Math.floor(time / 30), 8)).toBe(code)
  })

  it('reads what it writes in base32, and refuses anything else', () => {
    for (const text of ['a', 'ab', 'abcde', 'A1b2C3d4E5f6G7h8I9j0'])
      expect(fromBase32(toBase32(Buffer.from(text))).toString()).toBe(text)
    expect(() => fromBase32('not base32!')).toThrow('not base32')
  })

  it('waits for the next code instead of using one twice', async () => {
    write('username=u\npassword=p\n')
    vi.useFakeTimers({
      now: 30_000 * 1000 + 1000,
      toFake: ['Date', 'setTimeout'],
    })
    expect(await takeCode('viewer', secret)).toBe(codeAt(secret, 1000))
    const second = takeCode('viewer', secret)
    while (vi.getTimerCount() === 0)
      await new Promise((done) => setImmediate(done))
    await vi.advanceTimersByTimeAsync(31_000)
    expect(await second).toBe(codeAt(secret, 1001))
    expect(readFileSync(path, 'utf8')).toBe(
      'username=u\npassword=p\nlast_code_step=1001\n',
    )
  })
})

describe('account files', () => {
  it('reads an account with and without a one-time code', async () => {
    write('username=u\npassword=a=b\n')
    expect(await readAccount('viewer')).toMatchObject({
      username: 'u',
      password: 'a=b',
      otpSecret: undefined,
    })
    await setAccountLines('viewer', { otp_secret_pending: 'ABC' })
    expect((await readAccount('viewer')).otpSecret).toBeUndefined()
    await setAccountLines('viewer', {
      otp_secret_pending: undefined,
      otp_secret: 'ABC',
    })
    expect(readFileSync(path, 'utf8')).toBe(
      'username=u\npassword=a=b\notp_secret=ABC\n',
    )
    expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('refuses a file others can read', async () => {
    write('username=u\npassword=p\n', 0o644)
    await expect(readAccount('viewer')).rejects.toThrow('0600')
  })

  it('refuses a symbolic link and says when there is no file', async () => {
    write('username=u\npassword=p\n')
    await expect(readAccount('admin')).rejects.toThrow('missing')
    symlinkSync(path, join(dir, 'uitest-admin-account'))
    await expect(readAccount('admin')).rejects.toThrow('symbolic link')
  })
  it('keeps every line when several runs change a file at once', async () => {
    write('username=u\npassword=p\n')
    await Promise.all(
      ['a', 'b', 'c', 'd'].map((name) =>
        setAccountLines('viewer', { [name]: '1' }),
      ),
    )
    const lines = readFileSync(path, 'utf8').trim().split('\n').sort()
    expect(lines).toEqual([
      'a=1',
      'b=1',
      'c=1',
      'd=1',
      'password=p',
      'username=u',
    ])
    expect(existsSync(`${path}.new`)).toBe(false)
  })

  it('changes nothing in a file it refuses', async () => {
    write('username=u\npassword=p\n', 0o644)
    await expect(setAccountLines('viewer', { a: '1' })).rejects.toThrow('0600')
    expect(readFileSync(path, 'utf8')).toBe('username=u\npassword=p\n')
    expect(existsSync(`${path}.new`)).toBe(false)
  })
})
