import browser from 'webextension-polyfill'

import { setupApiMsgLstnrs } from './messageListeners/api'
import { setupTabMsgLstnrs } from './messageListeners/tabs'

browser.runtime.onInstalled.addListener(async () => {
  // eslint-disable-next-line no-console
  console.log('Extension installed')
})

// eslint-disable-next-line node/prefer-global/process
if (process.env.FIREFOX) {
  browser.webRequest.onBeforeSendHeaders.addListener(
    (details) => {
      const sourceUrl = details.originUrl ?? details.documentUrl
      if (!sourceUrl?.startsWith(browser.runtime.getURL('/')))
        return

      const originalHeaders = details.requestHeaders ?? []
      const containerCookie = originalHeaders.find(header => header.name.toLowerCase() === 'firefox-multi-account-cookie')
      const requestHeaders = originalHeaders.flatMap((header) => {
        const name = header.name.toLowerCase()
        if (name === 'firefox-multi-account-cookie' || (containerCookie && name === 'cookie'))
          return []
        if (name === 'origin' || name === 'referer')
          return [{ name: header.name, value: 'https://www.bilibili.com' }]
        return [header]
      })

      if (containerCookie?.value)
        requestHeaders.push({ name: 'Cookie', value: containerCookie.value })

      return { requestHeaders }
    },
    { urls: ['https://*.bilibili.com/*'], types: ['xmlhttprequest'] },
    ['blocking', 'requestHeaders'],
  )
}

// Setup all message listeners
setupApiMsgLstnrs()
setupTabMsgLstnrs()
