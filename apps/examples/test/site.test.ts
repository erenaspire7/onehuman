import { describe, expect, it } from 'vitest'
import { createProductApp } from '../src/http.ts'
import { createProduct } from '../src/product.ts'

const onehuman = {
  createChallenge: async () => ({ platformId: 'quill', challenge: 'c', expiresAt: 0 }),
} as never
const links = {
  origin: 'http://quill.test',
  onehumanWeb: 'http://web.test',
  onehumanApi: 'http://api.test',
}

describe('example product website', () => {
  const app = createProductApp(createProduct({ id: 'quill', name: 'Quill', onehuman }), links)

  it('serves a page that explains agent sign-up with OneHuman', async () => {
    const html = await (await app.request('/')).text()
    expect(html).toContain('<h1>Quill, a writing assistant')
    expect(html).toContain('Sign up as an agent')
    expect(html).toContain('http://quill.test/v1/signup/challenge')
    expect(html).toContain('href="http://web.test/agents.md"')
  })

  it('serves an llms.txt an agent can follow', async () => {
    const text = await (await app.request('/llms.txt')).text()
    expect(text).toMatch(/^# Quill/)
    expect(text).toContain('GET http://api.test/v1/config')
    expect(text).toContain('has the origin http://quill.test')
    expect(text).toContain('onehuman/agent-signup/v1')
  })

  it('keeps answering as JSON when no site links are given', async () => {
    const bare = createProductApp(createProduct({ id: 'quill', name: 'Quill', onehuman }))
    expect((await bare.request('/')).headers.get('content-type')).toContain('application/json')
  })
})
