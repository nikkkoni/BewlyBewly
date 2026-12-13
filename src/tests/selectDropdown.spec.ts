import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue'

import Select from '~/components/Select.vue'
import type { BewlyAppProvider } from '~/composables/useAppProvider'
import { settings } from '~/logic'

interface RecordedGlassProps {
  className: string
  variant?: string
  tier?: string
  disabled?: boolean
  reduced?: boolean
}

const recordedGlassMounts: RecordedGlassProps[] = []

vi.mock('~/logic', async () => {
  const { ref } = await import('vue')
  return {
    settings: ref({
      disableFrostedGlass: false,
      reduceFrostedGlassBlur: false,
    }),
  }
})

vi.mock('~/components/LiquidGlass.vue', () => ({
  default: defineComponent({
    name: 'LiquidGlassStub',
    inheritAttrs: false,
    props: {
      variant: String,
      tier: String,
      disabled: Boolean,
      reduced: Boolean,
      interactive: Boolean,
      active: Boolean,
      frost: Number,
      bevel: Number,
      strength: Number,
    },
    setup(props, { attrs }) {
      const className = typeof attrs.class === 'string' ? attrs.class : ''
      recordedGlassMounts.push({
        className,
        variant: props.variant,
        tier: props.tier,
        disabled: props.disabled,
        reduced: props.reduced,
      })
      return () => h('div', {
        'class': ['bew-liquid-glass-stub', attrs.class],
        'data-variant': props.variant,
        'data-tier': props.tier,
        'data-disabled': String(Boolean(props.disabled)),
        'data-reduced': String(Boolean(props.reduced)),
      })
    },
  }),
}))

const DEFAULT_OPTIONS = [
  { value: 'currentTab', label: 'Current Tab' },
  { value: 'newTab', label: 'New Tab' },
  { value: 'background', label: 'Background Tab' },
  { value: 'drawer', label: 'Drawer' },
]

const originalInnerWidth = window.innerWidth
const originalInnerHeight = window.innerHeight

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement
let mainAppEl: HTMLDivElement | undefined
const frames = new Map<number, FrameRequestCallback>()
let nextFrame = 0

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
}

function makeRect(partial: { left: number, top: number, width: number, height?: number }): DOMRect {
  const height = partial.height ?? 36
  const right = partial.left + partial.width
  const bottom = partial.top + height
  return {
    x: partial.left,
    y: partial.top,
    left: partial.left,
    top: partial.top,
    width: partial.width,
    height,
    right,
    bottom,
    toJSON: () => ({}),
  } as DOMRect
}

async function settle() {
  for (let i = 0; i < 3; i++) {
    await nextTick()
    const pending = [...frames.values()]
    frames.clear()
    pending.forEach(callback => callback(performance.now()))
  }
  await nextTick()
}

interface MountOptions {
  withProvider?: boolean
  useShadowDom?: boolean
  options?: { value: any, label: string }[]
  modelValue?: any
  keepAlive?: boolean
}

async function mountSelect(opts: MountOptions = {}) {
  const {
    withProvider = true,
    useShadowDom = false,
    options = DEFAULT_OPTIONS,
    modelValue = 'currentTab',
    keepAlive = false,
  } = opts

  const currentValue = ref(modelValue)
  const visible = ref(true)
  const onUpdate = vi.fn((val: any) => {
    currentValue.value = val
  })
  const onChange = vi.fn()

  let mountTarget: HTMLElement = host
  let shadowRoot: ShadowRoot | undefined

  if (useShadowDom) {
    shadowRoot = host.attachShadow({ mode: 'open' })
    const wrapper = document.createElement('div')
    wrapper.id = 'bewly-wrapper'
    wrapper.className = 'bewly-wrapper'
    const innerHost = document.createElement('div')
    innerHost.className = 'settings-masked-scroll'
    wrapper.append(innerHost)
    shadowRoot.append(wrapper)
    mainAppEl = wrapper
    mountTarget = innerHost
  }
  else if (withProvider) {
    mainAppEl = document.createElement('div')
    mainAppEl.id = 'bewly-wrapper'
    mainAppEl.className = 'bewly-wrapper'
    document.body.append(mainAppEl)
  }

  const mainAppRef = ref(mainAppEl!)

  app = createApp({
    render: () => {
      const selectVNode = () => h(Select, {
        options,
        modelValue: currentValue.value,
        'onUpdate:modelValue': onUpdate,
        onChange,
      })
      if (keepAlive) {
        return h(KeepAlive, null, {
          default: () => (visible.value ? selectVNode() : null),
        })
      }
      return selectVNode()
    },
  })

  if (withProvider) {
    app.provide<BewlyAppProvider>('BEWLY_APP', {
      mainAppRef,
    } as unknown as BewlyAppProvider)
  }

  app.mount(mountTarget)
  await settle()

  const root: ParentNode = shadowRoot ?? document
  const trigger = mountTarget.querySelector<HTMLElement>('.bew-select-trigger')!
  const selectEl = mountTarget.querySelector<HTMLElement>('.bew-select')!

  return {
    currentValue,
    visible,
    onUpdate,
    onChange,
    mountTarget,
    shadowRoot,
    root,
    trigger,
    selectEl,
    mainAppEl,
  }
}

beforeEach(() => {
  recordedGlassMounts.length = 0
  frames.clear()
  nextFrame = 0
  settings.value.disableFrostedGlass = false
  settings.value.reduceFrostedGlassBlur = false
  setViewport(1280, 800)

  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback)
    return nextFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))

  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  app?.unmount()
  app = undefined
  host.remove()
  mainAppEl?.remove()
  mainAppEl = undefined
  setViewport(originalInnerWidth, originalInnerHeight)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('select dropdown teleport, liquid glass, and positioning', () => {
  it('teleports .bew-select-dropdown into BEWLY_APP.mainAppRef and degrades inline when absent', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    // 1. With BEWLY_APP provider: dropdown teleports to mainAppRef (outside .bew-select)
    const mounted = await mountSelect({ withProvider: true })
    vi.spyOn(mounted.trigger, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 200, top: 180, width: 220 }),
    )

    mounted.trigger.click()
    await settle()

    expect(mounted.selectEl.querySelector('.bew-select-dropdown')).toBeNull()
    const teleportedDropdown = mounted.mainAppEl!.querySelector<HTMLElement>('.bew-select-dropdown')
    expect(teleportedDropdown).not.toBeNull()
    expect(teleportedDropdown!.parentElement).toBe(mounted.mainAppEl)
    expect(teleportedDropdown!.hasAttribute('will-change-transform')).toBe(false)
    expect(teleportedDropdown!.hasAttribute('transform-gpu')).toBe(false)
    expect(teleportedDropdown!.classList.contains('will-change-transform')).toBe(false)
    expect(teleportedDropdown!.classList.contains('transform-gpu')).toBe(false)

    // Clean unmount before testing inline fallback
    app!.unmount()
    app = undefined
    mounted.mainAppEl!.remove()
    mainAppEl = undefined

    // 2. Without BEWLY_APP provider: renders cleanly inline inside .bew-select with zero warnings
    const inline = await mountSelect({ withProvider: false })
    vi.spyOn(inline.trigger, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 100, top: 100, width: 180 }),
    )

    inline.trigger.click()
    await settle()

    const inlineDropdown = inline.selectEl.querySelector<HTMLElement>('.bew-select-dropdown')
    expect(inlineDropdown).not.toBeNull()
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('passes variant="popover" and tier="micro" to the dropdown LiquidGlass and hides hover lens at rest', async () => {
    const { trigger, mainAppEl: target } = await mountSelect({ withProvider: true })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 120, top: 140, width: 240 }),
    )

    trigger.click()
    await settle()

    const dropdown = target!.querySelector<HTMLElement>('.bew-select-dropdown')!
    const popupGlass = dropdown.querySelector<HTMLElement>('.bew-select__popup-glass.popup-material')!
    expect(popupGlass).not.toBeNull()
    expect(popupGlass.dataset.variant).toBe('popover')
    expect(popupGlass.dataset.tier).toBe('micro')

    const popupMount = recordedGlassMounts.find(entry => entry.className.includes('bew-select__popup-glass'))
    expect(popupMount).toMatchObject({
      variant: 'popover',
      tier: 'micro',
    })

    // Hover lens must stay hidden at rest (hideWhenIdle: true) so it doesn't double-frame the selected option
    const hoverLens = dropdown.querySelector<HTMLElement>('.bew-select__hover-lens')!
    expect(hoverLens).not.toBeNull()
    expect(hoverLens.style.display).toBe('none')
  })

  it('uses select-dropdown transition (not global dropdown) and targets teleported .bew-select-dropdown in CSS overrides', () => {
    const source = readFileSync(resolve(__dirname, '../components/Select.vue'), 'utf-8')

    expect(source).toContain('<Transition name="select-dropdown"')
    expect(source).not.toContain('<Transition name="dropdown"')
    expect(source).toContain('.select-dropdown-enter-active')
    expect(source).toContain('.select-dropdown-leave-active')
    expect(source).not.toMatch(/\.dropdown-(?:enter|leave)-/)

    // Removed permanent GPU promotion and z-index: 0 override on popup-material
    expect(source).not.toContain('will-change-transform')
    expect(source).not.toContain('transform-gpu')
    const popupGlassBlock = source.match(/>\s*\.bew-select__popup-glass\s*\{[\s\S]*?\}/)?.[0] ?? ''
    expect(popupGlassBlock).not.toContain('z-index: 0')

    // Teleported dropdown fallback & dark selectors target .bew-select-dropdown directly
    expect(source).toContain(':host(.disable-frosted-glass) .bew-select-dropdown')
    expect(source).toContain(':root.disable-frosted-glass .bew-select-dropdown')
    expect(source).toContain(':host(.disable-shadow) .bew-select-dropdown')
    expect(source).toContain(':root.disable-shadow .bew-select-dropdown')
    expect(source).toContain(':host(.dark) .bew-select-dropdown .bew-select-option.is-selected')
    expect(source).toContain('hideWhenIdle: true')
  })

  it('positions below trigger by default, flips upward near viewport bottom, and clamps width & left within viewport margins', async () => {
    const { trigger, mainAppEl: target } = await mountSelect({ withProvider: true })
    const rectSpy = vi.spyOn(trigger, 'getBoundingClientRect')

    // Case 1: Normal position below trigger
    rectSpy.mockReturnValue(makeRect({ left: 320, top: 200, width: 240, height: 36 }))
    trigger.click()
    await settle()

    let dropdown = target!.querySelector<HTMLElement>('.bew-select-dropdown')!
    expect(dropdown.style.position).toBe('fixed')
    expect(dropdown.style.zIndex).toBe('10003')
    expect(dropdown.style.left).toBe('320px')
    expect(dropdown.style.top).toBe('244px') // 236 + 8
    expect(dropdown.style.bottom).toBe('')
    expect(dropdown.style.width).toBe('240px')
    expect(dropdown.style.maxHeight).toBe('300px')
    expect(dropdown.classList.contains('is-flipped')).toBe(false)

    // Case 2: Near bottom of viewport -> flips upward above trigger & caps max-height within viewport
    setViewport(1280, 320)
    rectSpy.mockReturnValue(makeRect({ left: 320, top: 250, width: 240, height: 36 }))
    window.dispatchEvent(new Event('resize'))
    await settle()

    dropdown = target!.querySelector<HTMLElement>('.bew-select-dropdown')!
    expect(dropdown.classList.contains('is-flipped')).toBe(true)
    expect(dropdown.style.top).toBe('')
    expect(dropdown.style.bottom).toBe('78px') // 320 - 250 + 8
    expect(dropdown.style.maxHeight).toBe('234px') // 250 - 8 - 8
    const optionsList = dropdown.querySelector<HTMLElement>('.bew-select-options')!
    expect(optionsList.style.maxHeight).toBe('234px')

    // Case 3: Near right viewport edge -> clamps left inside 8px margin
    setViewport(1000, 800)
    rectSpy.mockReturnValue(makeRect({ left: 860, top: 120, width: 220, height: 36 }))
    window.dispatchEvent(new Event('resize'))
    await settle()

    expect(dropdown.classList.contains('is-flipped')).toBe(false)
    expect(dropdown.style.width).toBe('220px')
    expect(dropdown.style.left).toBe('772px') // 1000 - 8 - 220

    // Case 4: Left edge overflow -> clamps left to 8px
    rectSpy.mockReturnValue(makeRect({ left: -24, top: 120, width: 220, height: 36 }))
    window.dispatchEvent(new Event('resize'))
    await settle()

    expect(dropdown.style.left).toBe('8px')

    // Case 5: Narrow viewport narrower than trigger -> clamps width to viewportWidth - 16 and left to 8px
    setViewport(200, 800)
    rectSpy.mockReturnValue(makeRect({ left: 20, top: 120, width: 260, height: 36 }))
    window.dispatchEvent(new Event('resize'))
    await settle()

    expect(dropdown.style.width).toBe('184px') // 200 - 16
    expect(dropdown.style.left).toBe('8px')
  })

  it('selects option inside teleported dropdown without premature close, closes on outside click, and handles internal vs external scroll', async () => {
    const { trigger, mainAppEl: target, onUpdate, onChange } = await mountSelect({
      withProvider: true,
      useShadowDom: true,
    })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 100, top: 160, width: 220 }),
    )

    // Open dropdown
    trigger.click()
    await nextTick()

    const dropdown = target!.querySelector<HTMLElement>('.bew-select-dropdown')
    expect(dropdown).not.toBeNull()

    // Scrolling INSIDE .bew-select-options must keep dropdown open
    const optionsList = dropdown!.querySelector<HTMLElement>('.bew-select-options')!
    optionsList.dispatchEvent(new Event('scroll', { bubbles: false, composed: false }))
    await nextTick()
    expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

    // Pointerdown + click on an option inside Teleported dropdown selects it cleanly
    const secondOption = dropdown!.querySelectorAll<HTMLElement>('.bew-select-option')[1]!
    secondOption.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true }))
    secondOption.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    await settle()

    expect(onUpdate).toHaveBeenCalledWith('newTab')
    expect(onChange).toHaveBeenCalledWith('newTab')
    expect(trigger.querySelector('.bew-select-label')?.textContent).toBe('New Tab')
    expect(target!.querySelector('.bew-select-dropdown')).toBeNull()

    // Re-open and test Shadow DOM outside click closes dropdown
    trigger.click()
    await nextTick()
    expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

    const outsideInShadow = document.createElement('div')
    target!.append(outsideInShadow)
    outsideInShadow.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    await settle()
    expect(target!.querySelector('.bew-select-dropdown')).toBeNull()

    // Re-open and test Light DOM external click closes dropdown
    trigger.click()
    await nextTick()
    expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

    const outsideInBody = document.createElement('div')
    document.body.append(outsideInBody)
    outsideInBody.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    await settle()
    expect(target!.querySelector('.bew-select-dropdown')).toBeNull()
    outsideInBody.remove()

    // Re-open and test Shadow DOM external container scroll (non-composed, like Settings OverlayScrollbars) closes dropdown
    trigger.click()
    await nextTick()
    expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

    const externalScrollBox = target!.querySelector<HTMLElement>('.settings-masked-scroll')!
    externalScrollBox.dispatchEvent(new Event('scroll', { bubbles: false, composed: false }))
    await settle()
    expect(target!.querySelector('.bew-select-dropdown')).toBeNull()

    // Re-open and test window external scroll closes dropdown
    trigger.click()
    await nextTick()
    expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

    window.dispatchEvent(new Event('scroll'))
    await settle()
    expect(target!.querySelector('.bew-select-dropdown')).toBeNull()
  })

  it('supports keyboard navigation (ArrowDown/ArrowUp/Enter/Escape) and closes on KeepAlive deactivation', async () => {
    const { trigger, mainAppEl: target, visible, onUpdate, onChange } = await mountSelect({
      withProvider: true,
      keepAlive: true,
    })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 100, top: 160, width: 220 }),
    )

    const parentEscapeSpy = vi.fn()
    const onParentKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape')
        parentEscapeSpy()
    }
    window.addEventListener('keydown', onParentKeydown)

    try {
      // Open via ArrowDown on trigger
      trigger.focus()
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      await nextTick()
      expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

      // ArrowDown moves highlight to index 1 ('newTab'), ArrowDown again to index 2 ('background'), ArrowUp back to index 1
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
      await nextTick()

      const highlighted = target!.querySelectorAll<HTMLElement>('.bew-select-option')[1]
      expect(highlighted.classList.contains('is-highlighted')).toBe(true)

      // Enter selects highlighted option and closes
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await settle()

      expect(onUpdate).toHaveBeenCalledWith('newTab')
      expect(onChange).toHaveBeenCalledWith('newTab')
      expect(target!.querySelector('.bew-select-dropdown')).toBeNull()

      // Open again and press Escape -> closes dropdown without letting parent bubble handler run
      trigger.click()
      await nextTick()
      expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

      const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      trigger.dispatchEvent(escEvent)
      await settle()

      expect(target!.querySelector('.bew-select-dropdown')).toBeNull()
      expect(escEvent.defaultPrevented).toBe(true)
      expect(parentEscapeSpy).not.toHaveBeenCalled()

      // Open again and deactivate KeepAlive -> closes cleanly without leaving orphaned dropdown
      trigger.click()
      await nextTick()
      expect(target!.querySelector('.bew-select-dropdown')).not.toBeNull()

      visible.value = false
      await settle()
      expect(target!.querySelector('.bew-select-dropdown')).toBeNull()
    }
    finally {
      window.removeEventListener('keydown', onParentKeydown)
    }
  })
})
