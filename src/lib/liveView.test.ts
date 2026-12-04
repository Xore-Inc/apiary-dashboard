import { describe, expect, it } from 'vitest'
import { isLiveWatchable, liveHref, liveSocketUrl, LIVE_MAX_RECONNECTS, reconnectDelayMs } from './liveView'
import type { WorkbenchRunChild } from '#/data/types'

const child = (over: Partial<WorkbenchRunChild>): WorkbenchRunChild =>
  ({ analyzerId: 'sandbox', analyzerWire: 'windows-sandbox', label: 'Windows sandbox', state: 'running', createdAt: '', updatedAt: '', attempts: 1, retryable: false, cancelable: true, runOptions: { liveVideo: true } as WorkbenchRunChild['runOptions'], ...over })

describe('live view (APIARY#4220)', () => {
  it('offers a running child that was started with live video', () => {
    expect(isLiveWatchable(child({}))).toBe(true)
    expect(isLiveWatchable(child({ state: 'queued' }))).toBe(true)
  })
  it('does not offer a finished child, one without live video, or a static analyzer', () => {
    expect(isLiveWatchable(child({ state: 'completed' }))).toBe(false)
    expect(isLiveWatchable(child({ runOptions: { liveVideo: false } as WorkbenchRunChild['runOptions'] }))).toBe(false)
    expect(isLiveWatchable(child({ analyzerWire: 'ghidra' }))).toBe(false)
  })
  it('builds the page link and the same-origin socket', () => {
    expect(liveHref('run_ab', 'cape')).toBe('/live/run_ab/cape')
    expect(liveSocketUrl({ protocol: 'https:', host: 'dash.example.test' })).toBe('wss://dash.example.test/api/live-view')
    expect(liveSocketUrl({ protocol: 'http:', host: 'localhost:3009' })).toBe('ws://localhost:3009/api/live-view')
  })
})

describe('live view reconnects (APIARY#4324)', () => {
  it('retries a restart or a drop, with a growing wait, a few times', () => {
    expect(reconnectDelayMs(1012, 0)).toBe(2000)
    expect(reconnectDelayMs(1006, 1)).toBe(4000)
    expect(reconnectDelayMs(0, 2)).toBe(6000)
    expect(reconnectDelayMs(1001, 0)).toBe(2000)
    expect(reconnectDelayMs(1012, LIVE_MAX_RECONNECTS)).toBeNull()
  })
  it('does not retry what the sandbox host ended or refused', () => {
    expect(reconnectDelayMs(1000, 0)).toBeNull()
    expect(reconnectDelayMs(4403, 0)).toBeNull()
    expect(reconnectDelayMs(1008, 0)).toBeNull()
    expect(reconnectDelayMs(1011, 0)).toBeNull()
  })
})
