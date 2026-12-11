import { describe, expect, it } from 'vitest'
import { applyEvents, emptyWorkspace } from '#/lib/liveWorkspace'
import { observedTags } from './WorkspaceHeader'

describe('observed tags (APIARY#4370)', () => {
  const base = {
    k: 'hello',
    run: 'run_ab',
    route: 'windows-sandbox',
    sources: { processes: { live: true }, registry: { live: true } },
  }
  it('leave out the sandbox instrumentation and Windows doing its own work', () => {
    const s = applyEvents(emptyWorkspace(), [
      base,
      {
        k: 'file',
        source: 'guest',
        op: 'create',
        path: 'C:\\ProgramData\\Microsoft\\DeviceSync\\devsyncsvc.exe',
        process: 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
        tooling: true,
        t: 1,
      },
      {
        k: 'file',
        source: 'guest',
        op: 'create',
        path: 'C:\\Windows\\SystemTemp\\x\\UpdatePlatform.exe',
        process: 'C:\\Program Files\\Windows Defender\\MsMpEng.exe',
        t: 1,
      },
      {
        k: 'gsys',
        source: 'guest',
        eid: 8,
        what: 'remote thread created',
        process: 'C:\\Windows\\System32\\dwm.exe',
        target: 'C:\\Windows\\System32\\csrss.exe',
        t: 1,
      },
    ])
    expect(observedTags(s).map((t) => t.label)).toEqual([])
  })
  it('count what the sample did', () => {
    const exe = 'C:\\Users\\s\\Downloads\\a.exe'
    const s = applyEvents(emptyWorkspace(), [
      base,
      {
        k: 'file',
        source: 'guest',
        op: 'create',
        path: 'C:\\Users\\s\\AppData\\Roaming\\x\\b.exe',
        process: exe,
        t: 1,
      },
      {
        k: 'reg',
        source: 'guest',
        op: 'set',
        key: 'HKU\\S-1\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\b',
        details: 'b.exe',
        process: exe,
        t: 1,
      },
      {
        k: 'gsys',
        source: 'guest',
        eid: 8,
        what: 'remote thread created',
        process: exe,
        target: 'C:\\Windows\\explorer.exe',
        t: 1,
      },
    ])
    expect(observedTags(s).map((t) => t.label)).toEqual([
      'drops an executable',
      'persistence',
      'process injection or tampering',
    ])
  })
})
