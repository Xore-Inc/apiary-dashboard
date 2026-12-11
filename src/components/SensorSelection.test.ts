// The sensor selection a sensor-scoped panel keeps in its URL param (dash#525).
import { describe, expect, it } from 'vitest'
import { paramOf, selectedSensors, sensorParam } from './SensorSelection'

const OFFERED = ['cowrie', 'dionaea', 'hellpot']

describe('sensor selection', () => {
  it('reads an absent param as every offered sensor, an empty one as none', () => {
    expect(selectedSensors(undefined, OFFERED)).toEqual(OFFERED)
    expect(selectedSensors('', OFFERED)).toEqual([])
  })

  it('keeps the offered sensors a list names, in the offered order', () => {
    expect(selectedSensors('hellpot,cowrie,nope', OFFERED)).toEqual([
      'cowrie',
      'hellpot',
    ])
  })

  it('writes every offered sensor as no param, none as an empty one', () => {
    expect(paramOf(['hellpot', 'dionaea', 'cowrie'], OFFERED)).toBeUndefined()
    expect(paramOf([], OFFERED)).toBe('')
    expect(paramOf(['cowrie', 'hellpot'], OFFERED)).toBe('cowrie,hellpot')
  })

  it('takes a string or a number from the URL, nothing else', () => {
    expect(sensorParam('')).toBe('')
    expect(sensorParam('a,b')).toBe('a,b')
    expect(sensorParam(1200)).toBe('1200')
    expect(sensorParam(undefined)).toBeUndefined()
    expect(sensorParam(['a'])).toBeUndefined()
  })
})
