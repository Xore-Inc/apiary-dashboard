/** IANA zones worth a shortcut; the store accepts any valid zone. */
export const TIMEZONES = [
  'browser',
  'UTC',
  'Europe/Berlin',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
]
export const timezoneOption = (zone: string) => ({
  value: zone,
  label: zone === 'browser' ? 'Browser time zone' : zone,
})
