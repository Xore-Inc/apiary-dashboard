import { expect, it } from 'vitest'
import { PRIVATE_CACHE, privateByDefault } from './cacheDefault'

it('keeps a response with no rule of its own out of every cache', async () => {
  const headers = new Headers({ 'content-type': 'text/html' })
  headers.append('set-cookie', 'a=1')
  headers.append('set-cookie', 'b=2')
  const out = privateByDefault(new Response('page', { status: 404, headers }))
  expect(out.headers.get('cache-control')).toBe(PRIVATE_CACHE)
  expect(out.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
  expect(out.status).toBe(404)
  expect(await out.text()).toBe('page')
})

it('leaves a rule the route set', () => {
  const own = new Response(null, {
    headers: { 'cache-control': 'public, max-age=3600' },
  })
  expect(privateByDefault(own)).toBe(own)
})
