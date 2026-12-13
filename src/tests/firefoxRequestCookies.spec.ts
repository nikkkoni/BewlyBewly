import { afterEach, expect, it, vi } from 'vitest'
import type Browser from 'webextension-polyfill'

import { apiListenerFactory } from '../background/utils'

const { getAll } = vi.hoisted(() => ({ getAll: vi.fn() }))

vi.mock('webextension-polyfill', () => ({ cookies: { getAll } }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('limits Firefox container cookies to the destination and the current request', async () => {
  const url = 'https://api.bilibili.com/x/web-interface/nav'
  getAll.mockResolvedValue([{ name: 'SESSDATA', value: 'container-session' }])
  const fetch = vi.fn().mockResolvedValue(new Response())
  vi.stubEnv('FIREFOX', 'true')
  vi.stubGlobal('fetch', fetch)

  const handle = apiListenerFactory({
    getProfile: {
      url,
      _fetch: { method: 'GET', headers: { Accept: 'application/json' } },
      afterHandle: [],
    },
  })

  await handle({ contentScriptQuery: 'getProfile' }, {
    tab: { cookieStoreId: 'firefox-container-1' } as Browser.Tabs.Tab,
  })
  await handle({ contentScriptQuery: 'getProfile' })

  expect(getAll).toHaveBeenCalledTimes(1)
  expect(getAll).toHaveBeenCalledWith({ storeId: 'firefox-container-1', url })
  expect(fetch).toHaveBeenNthCalledWith(1, url, {
    method: 'GET',
    headers: { 'Accept': 'application/json', 'firefox-multi-account-cookie': 'SESSDATA=container-session' },
    redirect: 'error',
  })
  expect(fetch).toHaveBeenNthCalledWith(2, url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: undefined,
  })
})
