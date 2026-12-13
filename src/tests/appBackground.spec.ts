import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

import AppBackground from '~/components/AppBackground.vue'
import { AppPage } from '~/enums/appEnums'
import { settings } from '~/logic'

const mockIsDark = ref(false)
const mockActivatedCover = ref('')

vi.mock('~/logic', async () => {
  const { ref } = await import('vue')
  return {
    settings: ref({
      themeColor: '#00a1d6',
      useLinearGradientThemeColorBackground: false,
      disableFrostedGlass: false,
      wallpaper: '',
      enableWallpaperMasking: false,
      wallpaperMaskOpacity: 40,
      wallpaperBlurIntensity: 0,
      individuallySetSearchPageWallpaper: false,
      searchPageWallpaper: '',
      searchPageEnableWallpaperMasking: false,
      searchPageWallpaperMaskOpacity: 60,
      searchPageWallpaperBlurIntensity: 0,
    }),
  }
})

vi.mock('~/composables/useDark', () => ({
  useDark: () => ({
    isDark: mockIsDark,
  }),
}))

vi.mock('~/stores/mainStore', () => ({
  useMainStore: () => ({
    getActivatedCover: () => mockActivatedCover.value,
  }),
}))

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement
let bewlyHost: HTMLDivElement | undefined
const frames = new Map<number, FrameRequestCallback>()
let nextFrame = 0

async function settle() {
  for (let i = 0; i < 3; i++) {
    await nextTick()
    const pending = [...frames.values()]
    frames.clear()
    pending.forEach(callback => callback(performance.now()))
  }
  await nextTick()
}

function resetSettings() {
  Object.assign(settings.value, {
    themeColor: '#00a1d6',
    useLinearGradientThemeColorBackground: false,
    disableFrostedGlass: false,
    wallpaper: 'https://example.com/global.jpg',
    enableWallpaperMasking: false,
    wallpaperMaskOpacity: 40,
    wallpaperBlurIntensity: 0,
    individuallySetSearchPageWallpaper: false,
    searchPageWallpaper: 'https://example.com/search.jpg',
    searchPageEnableWallpaperMasking: false,
    searchPageWallpaperMaskOpacity: 65,
    searchPageWallpaperBlurIntensity: 0,
  })
}

async function mountAppBackground(initialPage: AppPage = AppPage.Home, withBewlyElement = true) {
  if (withBewlyElement) {
    bewlyHost = document.createElement('div')
    bewlyHost.id = 'bewly'
    document.body.append(bewlyHost)
  }

  const activatedPage = ref(initialPage)
  app = createApp({
    render: () => h(AppBackground, { activatedPage: activatedPage.value }),
  })
  app.mount(host)
  await settle()
  return { activatedPage }
}

function assertNoBackdropFilterAnywhere(root: HTMLElement) {
  const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))]
  for (const el of elements) {
    expect(el.style.getPropertyValue('backdrop-filter')).toBe('')
    expect(el.style.getPropertyValue('-webkit-backdrop-filter')).toBe('')
    expect(el.style.backdropFilter ?? '').toBe('')
    expect(el.getAttribute('style') ?? '').not.toMatch(/backdrop-filter/i)
  }
}

beforeEach(() => {
  frames.clear()
  nextFrame = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback)
    return nextFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  mockIsDark.value = false
  mockActivatedCover.value = ''
  resetSettings()
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  app?.unmount()
  app = undefined
  host.remove()
  bewlyHost?.remove()
  bewlyHost = undefined
  vi.unstubAllGlobals()
})

describe('appBackground wallpaper masking and blur', () => {
  it('applies direct filter blur and 2x negative inset overscan on Global wallpaper without backdropFilter on mask', async () => {
    settings.value.enableWallpaperMasking = true
    settings.value.wallpaperBlurIntensity = 30

    await mountAppBackground(AppPage.Home)

    const scene = host.querySelector<HTMLElement>('[data-glass-scene="background"]')!
    const wallpaper = scene.querySelector<HTMLElement>('[data-wallpaper-layer="global"]')!
    const mask = scene.querySelector<HTMLElement>('[data-wallpaper-mask="global"]')!

    expect(scene).toBeTruthy()
    expect(scene.hasAttribute('overflow-hidden')).toBe(true)
    expect(scene.hasAttribute('isolate')).toBe(true)
    expect(scene.hasAttribute('z--1')).toBe(true)
    expect(scene.getAttribute('bg')).toBe('$bew-homepage-bg')

    expect(wallpaper).toBeTruthy()
    expect(wallpaper.hasAttribute('z-0')).toBe(true)
    expect(wallpaper.hasAttribute('transition-opacity')).toBe(true)
    expect(wallpaper.style.filter).toBe('blur(30px)')
    expect(wallpaper.style.inset).toBe('-60px')
    expect(wallpaper.style.width).toBe('auto')
    expect(wallpaper.style.height).toBe('auto')
    expect(wallpaper.style.backgroundImage).toContain('https://example.com/global.jpg')

    expect(mask).toBeTruthy()
    expect(mask.hasAttribute('z-0')).toBe(true)
    expect(mask.hasAttribute('transform-gpu')).toBe(false)
    expect(mask.getAttribute('bg')).toBe('$bew-homepage-bg-mask')
    expect(wallpaper.compareDocumentPosition(mask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    assertNoBackdropFilterAnywhere(scene)
  })

  it('omits filter and overscan on Global wallpaper when masking is disabled or blur is 0', async () => {
    settings.value.enableWallpaperMasking = false
    settings.value.wallpaperBlurIntensity = 30

    await mountAppBackground(AppPage.Home)

    const scene = host.querySelector<HTMLElement>('[data-glass-scene="background"]')!
    const wallpaper = scene.querySelector<HTMLElement>('[data-wallpaper-layer="global"]')!

    expect(scene.querySelector('[data-wallpaper-mask="global"]')).toBeNull()
    expect(wallpaper.style.filter).toBe('')
    expect(wallpaper.style.inset).toBe('0')
    expect(wallpaper.style.width).toBe('100%')
    expect(wallpaper.style.height).toBe('100%')

    // Enable masking with 0 blur: plain mask renders, still no filter or negative inset
    settings.value.enableWallpaperMasking = true
    settings.value.wallpaperBlurIntensity = 0
    await nextTick()

    const mask = scene.querySelector<HTMLElement>('[data-wallpaper-mask="global"]')!
    expect(mask).toBeTruthy()
    expect(wallpaper.style.filter).toBe('')
    expect(wallpaper.style.inset).toBe('0')
    expect(wallpaper.style.width).toBe('100%')
    expect(wallpaper.style.height).toBe('100%')

    // Dynamically transition from blurred (24px) back to 0px clears filter & overscan cleanly
    settings.value.wallpaperBlurIntensity = 24
    await nextTick()
    expect(wallpaper.style.filter).toBe('blur(24px)')
    expect(wallpaper.style.inset).toBe('-48px')
    expect(wallpaper.style.width).toBe('auto')
    expect(wallpaper.style.height).toBe('auto')

    settings.value.wallpaperBlurIntensity = 0
    await nextTick()
    expect(wallpaper.style.filter).toBe('')
    expect(wallpaper.style.inset).toBe('0')
    expect(wallpaper.style.width).toBe('100%')
    expect(wallpaper.style.height).toBe('100%')

    assertNoBackdropFilterAnywhere(scene)
  })

  it('obeys individuallySetSearchPageWallpaper on Search page and ignores stale searchPageEnableWallpaperMasking when off', async () => {
    settings.value.individuallySetSearchPageWallpaper = false
    settings.value.enableWallpaperMasking = false
    settings.value.wallpaperBlurIntensity = 20
    settings.value.searchPageEnableWallpaperMasking = true
    settings.value.searchPageWallpaperBlurIntensity = 45

    await mountAppBackground(AppPage.Search)

    const scene = host.querySelector<HTMLElement>('[data-glass-scene="background"]')!
    const wallpaper = scene.querySelector<HTMLElement>('[data-wallpaper-layer="search"]')!

    // Stale searchPageEnableWallpaperMasking=true must NOT mask or blur when individual mode & global mask are off
    expect(scene.querySelector('[data-wallpaper-mask="search"]')).toBeNull()
    expect(wallpaper.style.filter).toBe('')
    expect(wallpaper.style.inset).toBe('0')
    expect(wallpaper.style.width).toBe('100%')
    expect(wallpaper.style.height).toBe('100%')
    expect(wallpaper.style.backgroundImage).toContain('https://example.com/global.jpg')

    // With individual mode off and global masking on, Search inherits global wallpaper, mask, and blur
    settings.value.enableWallpaperMasking = true
    settings.value.searchPageEnableWallpaperMasking = false
    await nextTick()

    const inheritedMask = scene.querySelector<HTMLElement>('[data-wallpaper-mask="search"]')!
    expect(inheritedMask).toBeTruthy()
    expect(inheritedMask.hasAttribute('z-0')).toBe(true)
    expect(inheritedMask.hasAttribute('transform-gpu')).toBe(false)
    expect(wallpaper.style.filter).toBe('blur(20px)')
    expect(wallpaper.style.inset).toBe('-40px')
    expect(wallpaper.style.width).toBe('auto')
    expect(wallpaper.style.height).toBe('auto')

    // Enable individual Search wallpaper with searchPageEnableWallpaperMasking=true
    settings.value.individuallySetSearchPageWallpaper = true
    settings.value.enableWallpaperMasking = false
    settings.value.searchPageEnableWallpaperMasking = true
    settings.value.searchPageWallpaperBlurIntensity = 18
    await nextTick()

    const searchMask = scene.querySelector<HTMLElement>('[data-wallpaper-mask="search"]')!
    expect(searchMask).toBeTruthy()
    expect(wallpaper.style.backgroundImage).toContain('https://example.com/search.jpg')
    expect(wallpaper.style.filter).toBe('blur(18px)')
    expect(wallpaper.style.inset).toBe('-36px')
    expect(wallpaper.style.width).toBe('auto')
    expect(wallpaper.style.height).toBe('auto')
    expect(wallpaper.compareDocumentPosition(searchMask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // With individual Search wallpaper on and searchPageEnableWallpaperMasking=false, global masking does not leak in
    settings.value.enableWallpaperMasking = true
    settings.value.searchPageEnableWallpaperMasking = false
    await settle()

    expect(scene.querySelector('[data-wallpaper-mask="search"]')).toBeNull()
    expect(wallpaper.style.filter).toBe('')
    expect(wallpaper.style.inset).toBe('0')
    expect(wallpaper.style.width).toBe('100%')
    expect(wallpaper.style.height).toBe('100%')

    assertNoBackdropFilterAnywhere(scene)
  })

  it('preserves paint stacking order: hover cover above wallpaper & mask, dark linear gradient at z-1', async () => {
    mockIsDark.value = true
    settings.value.wallpaper = ''
    settings.value.disableFrostedGlass = false
    settings.value.enableWallpaperMasking = true
    settings.value.wallpaperBlurIntensity = 12
    settings.value.useLinearGradientThemeColorBackground = true

    await mountAppBackground(AppPage.Home)

    const scene = host.querySelector<HTMLElement>('[data-glass-scene="background"]')!
    const wallpaper = scene.querySelector<HTMLElement>('[data-wallpaper-layer="global"]')!
    const mask = scene.querySelector<HTMLElement>('[data-wallpaper-mask="global"]')!
    const hoverCover = scene.querySelector<HTMLImageElement>('img')!
    const gradient = scene.querySelector<HTMLElement>('[z-1]')!

    expect(wallpaper.style.filter).toBe('blur(12px)')
    expect(wallpaper.style.inset).toBe('-24px')
    expect(wallpaper.style.width).toBe('auto')
    expect(wallpaper.style.height).toBe('auto')

    expect(hoverCover).toBeTruthy()
    expect(hoverCover.hasAttribute('z-0')).toBe(true)
    // Hover cover sits DOM-after both wallpaper and mask (all z-0) so it paints above both
    expect(wallpaper.compareDocumentPosition(mask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(mask.compareDocumentPosition(hoverCover) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // Dark theme linear gradient sits at z-1 above wallpaper, mask, and hover cover
    expect(gradient).toBeTruthy()
    expect(gradient.hasAttribute('z-1')).toBe(true)
    expect(gradient.style.opacity).toBe('0.4')

    assertNoBackdropFilterAnywhere(scene)
  })

  it('updates --bew-homepage-bg-mask-opacity when toggling individuallySetSearchPageWallpaper and null-guards #bewly', async () => {
    settings.value.wallpaperMaskOpacity = 35
    settings.value.searchPageWallpaperMaskOpacity = 75
    settings.value.individuallySetSearchPageWallpaper = false

    // Missing #bewly element must not throw on mount or settings updates
    await expect(mountAppBackground(AppPage.Search, false)).resolves.toBeTruthy()
    settings.value.individuallySetSearchPageWallpaper = true
    await nextTick()
    app?.unmount()
    app = undefined

    // With #bewly present, toggling individuallySetSearchPageWallpaper on Search updates CSS var immediately
    settings.value.individuallySetSearchPageWallpaper = false
    const { activatedPage } = await mountAppBackground(AppPage.Search, true)
    expect(bewlyHost!.style.getPropertyValue('--bew-homepage-bg-mask-opacity')).toBe('35%')

    settings.value.individuallySetSearchPageWallpaper = true
    await nextTick()
    expect(bewlyHost!.style.getPropertyValue('--bew-homepage-bg-mask-opacity')).toBe('75%')

    settings.value.individuallySetSearchPageWallpaper = false
    await nextTick()
    expect(bewlyHost!.style.getPropertyValue('--bew-homepage-bg-mask-opacity')).toBe('35%')

    settings.value.individuallySetSearchPageWallpaper = true
    await nextTick()
    expect(bewlyHost!.style.getPropertyValue('--bew-homepage-bg-mask-opacity')).toBe('75%')

    activatedPage.value = AppPage.Home
    await nextTick()
    expect(bewlyHost!.style.getPropertyValue('--bew-homepage-bg-mask-opacity')).toBe('35%')
  })
})
