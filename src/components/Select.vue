<script setup lang="ts">
import type { CSSProperties } from 'vue'
import { computed, inject, nextTick, onBeforeUnmount, onDeactivated, onMounted, onUpdated, ref, watch } from 'vue'

import LiquidGlass from '~/components/LiquidGlass.vue'
import type { BewlyAppProvider } from '~/composables/useAppProvider'
import { useGlassMotion, useSlidingGlassLens } from '~/composables/useGlassSpring'
import { settings } from '~/logic'

const props = defineProps<{
  options: OptionType[]
  modelValue: any
}>()

const emit = defineEmits(['update:modelValue', 'change'])

interface OptionType {
  value: any
  label: string
}

interface DropdownPosition {
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
}

const VIEWPORT_MARGIN = 8
const DROPDOWN_OFFSET = 8
const DEFAULT_MAX_HEIGHT = 300
const ESTIMATED_OPTION_HEIGHT = 40
const OPTIONS_VERTICAL_PADDING = 12
const DROPDOWN_Z_INDEX = 10003

const bewlyApp = inject<BewlyAppProvider | undefined>('BEWLY_APP', undefined)
const teleportTarget = computed<HTMLElement | null>(() => bewlyApp?.mainAppRef?.value ?? null)

const instanceId = `bew-select-${Math.random().toString(36).slice(2, 9)}`
const listboxId = `${instanceId}-listbox`

const selectRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const optionsListRef = ref<HTMLElement | null>(null)
const label = ref<string>('')
const showOptions = ref<boolean>(false)
const isFlipped = ref<boolean>(false)
const activeIndex = ref<number>(-1)
const keyboardNav = ref<boolean>(false)
const dropdownPosition = ref<DropdownPosition>({
  left: VIEWPORT_MARGIN,
  width: 0,
  top: VIEWPORT_MARGIN,
  maxHeight: DEFAULT_MAX_HEIGHT,
})

const dropdownStyle = computed<CSSProperties>(() => {
  const pos = dropdownPosition.value
  const style: CSSProperties = {
    position: 'fixed',
    zIndex: DROPDOWN_Z_INDEX,
    left: `${pos.left}px`,
    maxHeight: `${pos.maxHeight}px`,
  }
  if (pos.width > 0)
    style.width = `${pos.width}px`
  if (pos.bottom !== undefined)
    style.bottom = `${pos.bottom}px`
  else if (pos.top !== undefined)
    style.top = `${pos.top}px`
  return style
})

const optionsListStyle = computed<CSSProperties>(() => ({
  maxHeight: `${dropdownPosition.value.maxHeight}px`,
}))

const triggerMotion = useGlassMotion(triggerRef, {
  hoverScale: 1.02,
  pressScale: 1.045,
  maxGrowPx: 4,
  hoverWobble: 0.018,
  pull: true,
  maxPullPx: 5,
})

const {
  style: lensStyle,
  ready: lensReady,
  update: lensUpdate,
} = useSlidingGlassLens(optionsListRef, '.bew-select-option--selected', {
  followHover: true,
  itemSelector: '.bew-select-option',
  hideWhenIdle: true,
  maxStretchX: 0.1,
  maxStretchY: 0.24,
})

function getOptionId(index: number) {
  return `${instanceId}-option-${index}`
}

function getSelectedIndex(): number {
  if (!props.options?.length)
    return -1
  const selectedIdx = props.options.findIndex((item: OptionType) => item.value === props.modelValue)
  return selectedIdx >= 0 ? selectedIdx : 0
}

function syncLabel() {
  if (props.options)
    label.value = props.options.find((item: OptionType) => item.value === props.modelValue)?.label ?? ''
}

function updateDropdownPosition() {
  const trigger = triggerRef.value
  if (!trigger || typeof window === 'undefined')
    return

  const rect = trigger.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight

  const maxViewportWidth = Math.max(0, viewportWidth - VIEWPORT_MARGIN * 2)
  const width = rect.width > 0
    ? (maxViewportWidth > 0 ? Math.min(rect.width, maxViewportWidth) : rect.width)
    : 0
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - VIEWPORT_MARGIN - width)
  const left = Math.min(Math.max(rect.left, VIEWPORT_MARGIN), maxLeft)

  const availableBelow = Math.max(0, viewportHeight - rect.bottom - DROPDOWN_OFFSET - VIEWPORT_MARGIN)
  const availableAbove = Math.max(0, rect.top - DROPDOWN_OFFSET - VIEWPORT_MARGIN)

  const measuredHeight = optionsListRef.value?.scrollHeight || dropdownRef.value?.scrollHeight || 0
  const optionCount = props.options?.length ?? 0
  const estimatedHeight = Math.min(
    DEFAULT_MAX_HEIGHT,
    Math.max(48, optionCount * ESTIMATED_OPTION_HEIGHT + OPTIONS_VERTICAL_PADDING),
  )
  const desiredHeight = measuredHeight > 0
    ? Math.min(DEFAULT_MAX_HEIGHT, measuredHeight)
    : estimatedHeight

  const shouldFlip = availableBelow < desiredHeight && availableAbove > availableBelow
  isFlipped.value = shouldFlip

  if (shouldFlip) {
    const bottom = Math.max(VIEWPORT_MARGIN, viewportHeight - rect.top + DROPDOWN_OFFSET)
    const maxHeight = Math.max(0, Math.floor(Math.min(DEFAULT_MAX_HEIGHT, availableAbove)))
    dropdownPosition.value = {
      left,
      width,
      bottom,
      maxHeight,
    }
  }
  else {
    const top = Math.max(VIEWPORT_MARGIN, Math.min(rect.bottom + DROPDOWN_OFFSET, viewportHeight - VIEWPORT_MARGIN))
    const maxHeight = Math.max(0, Math.floor(Math.min(DEFAULT_MAX_HEIGHT, viewportHeight - top - VIEWPORT_MARGIN)))
    dropdownPosition.value = {
      left,
      width,
      top,
      maxHeight,
    }
  }
}

function isEventInside(event: Event, el: HTMLElement | null): boolean {
  if (!el)
    return false
  if (typeof event.composedPath === 'function') {
    const path = event.composedPath()
    if (path.length > 0 && path.includes(el))
      return true
  }
  return event.target instanceof Node && el.contains(event.target)
}

function onOutsideInteraction(event: Event) {
  if (!showOptions.value)
    return
  if (isEventInside(event, selectRef.value) || isEventInside(event, dropdownRef.value))
    return
  closeOptions()
}

function onExternalScroll(event: Event) {
  if (!showOptions.value)
    return
  if (isEventInside(event, dropdownRef.value))
    return
  closeOptions()
}

function onWindowResize() {
  if (!showOptions.value)
    return
  updateDropdownPosition()
}

function scrollActiveOptionIntoView() {
  const list = optionsListRef.value
  if (!list || activeIndex.value < 0)
    return
  const optionEls = list.querySelectorAll<HTMLElement>('.bew-select-option')
  optionEls[activeIndex.value]?.scrollIntoView?.({ block: 'nearest' })
}

function onGlobalKeydown(event: KeyboardEvent) {
  if (!showOptions.value)
    return

  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeOptions()
    triggerRef.value?.focus()
    return
  }

  if (event.key === 'Tab') {
    closeOptions()
    return
  }

  const count = props.options?.length ?? 0
  if (count === 0)
    return

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    keyboardNav.value = true
    activeIndex.value = activeIndex.value < 0 ? 0 : (activeIndex.value + 1) % count
    nextTick(scrollActiveOptionIntoView)
  }
  else if (event.key === 'ArrowUp') {
    event.preventDefault()
    keyboardNav.value = true
    activeIndex.value = activeIndex.value <= 0 ? count - 1 : activeIndex.value - 1
    nextTick(scrollActiveOptionIntoView)
  }
  else if (event.key === 'Home') {
    event.preventDefault()
    keyboardNav.value = true
    activeIndex.value = 0
    nextTick(scrollActiveOptionIntoView)
  }
  else if (event.key === 'End') {
    event.preventDefault()
    keyboardNav.value = true
    activeIndex.value = count - 1
    nextTick(scrollActiveOptionIntoView)
  }
  else if (event.key === 'Enter' || event.key === ' ') {
    if (activeIndex.value >= 0 && activeIndex.value < count) {
      event.preventDefault()
      event.stopPropagation()
      onClickOption(props.options[activeIndex.value])
      triggerRef.value?.focus()
    }
  }
}

let cleanupGlobalListeners: (() => void) | null = null
let attachedTargets = new Set<EventTarget>()

function collectListenerTargets(): Set<EventTarget> {
  const targets = new Set<EventTarget>()
  if (typeof window !== 'undefined')
    targets.add(window)
  const selectRoot = selectRef.value?.getRootNode?.()
  if (typeof ShadowRoot !== 'undefined' && selectRoot instanceof ShadowRoot)
    targets.add(selectRoot)
  const dropdownRoot = dropdownRef.value?.getRootNode?.()
  if (typeof ShadowRoot !== 'undefined' && dropdownRoot instanceof ShadowRoot)
    targets.add(dropdownRoot)
  return targets
}

function detachGlobalListeners() {
  cleanupGlobalListeners?.()
  cleanupGlobalListeners = null
  attachedTargets = new Set()
}

function attachGlobalListeners() {
  if (typeof window === 'undefined')
    return

  const nextTargets = collectListenerTargets()
  if (
    cleanupGlobalListeners
    && nextTargets.size === attachedTargets.size
    && [...nextTargets].every(target => attachedTargets.has(target))
  ) {
    return
  }

  detachGlobalListeners()
  attachedTargets = nextTargets

  nextTargets.forEach((target) => {
    target.addEventListener('pointerdown', onOutsideInteraction, true)
    target.addEventListener('click', onOutsideInteraction, true)
    target.addEventListener('scroll', onExternalScroll, { capture: true, passive: true })
  })
  window.addEventListener('resize', onWindowResize, { passive: true })
  window.addEventListener('keydown', onGlobalKeydown, true)

  cleanupGlobalListeners = () => {
    nextTargets.forEach((target) => {
      target.removeEventListener('pointerdown', onOutsideInteraction, true)
      target.removeEventListener('click', onOutsideInteraction, true)
      target.removeEventListener('scroll', onExternalScroll, true)
    })
    window.removeEventListener('resize', onWindowResize)
    window.removeEventListener('keydown', onGlobalKeydown, true)
  }
}

function openOptions(viaKeyboard = false) {
  keyboardNav.value = viaKeyboard
  activeIndex.value = getSelectedIndex()
  updateDropdownPosition()
  showOptions.value = true
}

function closeOptions() {
  detachGlobalListeners()
  keyboardNav.value = false
  showOptions.value = false
}

function toggleOptions() {
  if (showOptions.value)
    closeOptions()
  else
    openOptions(false)
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (showOptions.value)
    return

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    openOptions(true)
  }
}

function onClickOption(val: OptionType) {
  label.value = val.label
  emit('update:modelValue', val.value)
  emit('change', val.value)
  closeOptions()
}

function onAfterEnter() {
  updateDropdownPosition()
  lensUpdate(true)
}

onUpdated(syncLabel)
onMounted(syncLabel)

watch(showOptions, async (open) => {
  if (!open) {
    detachGlobalListeners()
    keyboardNav.value = false
    return
  }

  updateDropdownPosition()
  attachGlobalListeners()
  await nextTick()
  if (!showOptions.value)
    return
  updateDropdownPosition()
  attachGlobalListeners()
  lensUpdate(true)
})

watch([() => props.modelValue, () => props.options], async () => {
  syncLabel()
  if (!showOptions.value)
    return
  activeIndex.value = getSelectedIndex()
  await nextTick()
  if (!showOptions.value)
    return
  updateDropdownPosition()
  lensUpdate(false)
}, { deep: true })

onDeactivated(closeOptions)
onBeforeUnmount(closeOptions)
</script>

<template>
  <div
    ref="selectRef"
    class="bew-select"
    pos="relative"
  >
    <div
      ref="triggerRef"
      class="bew-select-trigger bew-glass-control bew-glass-control--refracting"
      :class="{ 'is-open': showOptions }"
      :style="triggerMotion.style.value"
      role="combobox"
      tabindex="0"
      aria-haspopup="listbox"
      :aria-expanded="showOptions"
      :aria-controls="showOptions ? listboxId : undefined"
      :aria-activedescendant="showOptions && activeIndex >= 0 ? getOptionId(activeIndex) : undefined"
      p="x-4"
      rounded="$bew-radius"
      text="left $bew-text-1"
      cursor="pointer"
      flex="~"
      justify="between"
      items="center" w="full"
      box-border
      @click="toggleOptions"
      @keydown="onTriggerKeydown"
    >
      <LiquidGlass
        class="bew-select__glass"
        variant="control"
        tier="micro"
        interactive
        :frost="0.3"
        :bevel="16"
        :strength="42"
        :active="showOptions || triggerMotion.hovered.value"
        :disabled="settings.disableFrostedGlass"
        :reduced="settings.reduceFrostedGlassBlur"
      />
      <div
        class="bew-select-label"
        truncate
        overflow="hidden"
        m="r-2"
        v-text="label"
      />

      <!-- arrow -->
      <div
        class="bew-select-chevron"
        :class="{ 'is-open': showOptions }"
      />
    </div>
    <Teleport :to="teleportTarget" :disabled="!teleportTarget">
      <Transition name="select-dropdown" @after-enter="onAfterEnter">
        <div
          v-if="showOptions"
          ref="dropdownRef"
          class="bew-select-dropdown bew-glass-surface bew-refracting-popup"
          :class="{ 'is-flipped': isFlipped }"
          :style="dropdownStyle"
          border="!0"
          rounded="$bew-radius"
          overflow="hidden"
        >
          <LiquidGlass
            class="bew-select__popup-glass popup-material"
            variant="popover"
            tier="micro"
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <div
            :id="listboxId"
            ref="optionsListRef"
            class="bew-select-options"
            :style="optionsListStyle"
            role="listbox"
            flex="~ col gap-1"
            @pointermove="keyboardNav = false"
          >
            <span
              v-show="lensReady"
              class="bew-glass-hover-lens bew-select__hover-lens"
              :style="lensStyle"
              aria-hidden="true"
            />
            <div
              v-for="(option, index) in options"
              :id="getOptionId(index)"
              :key="option.value"
              class="bew-select-option"
              :class="{
                'is-selected': option.value === modelValue,
                'bew-select-option--selected': option.value === modelValue,
                'is-highlighted': keyboardNav && index === activeIndex,
              }"
              role="option"
              :aria-selected="option.value === modelValue"
              w="full"
              box-border
              cursor="pointer"
              @click="onClickOption(option)"
            >
              <span v-text="option.label" />
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style lang="scss" scoped>
.bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
  --bew-select-hover-tint: rgb(255 255 255 / 20%);

  position: relative;
  isolation: isolate;
  min-height: 35px;
  padding-block: 6px;
  background-color: transparent;
  background-image: none;
  border: 0;
  box-shadow: var(--bew-shadow-1);
  user-select: none;
  transition-property: background-color, border-color, box-shadow, color, opacity;
  transition-duration: var(--bew-glass-tempo-out);
  transition-timing-function: var(--bew-glass-ease);

  > .bew-select__glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
  }

  &:hover:not(.is-open) {
    --bew-lens-tint: var(--bew-select-hover-tint);

    .bew-select-chevron {
      border-color: var(--bew-text-1);
    }
  }

  &.is-open {
    --bew-lens-tint: color-mix(in srgb, var(--bew-lens-tint-control) 74%, var(--bew-theme-color-20));
    box-shadow:
      0 0 0 1.25px color-mix(in srgb, var(--bew-theme-color) 76%, white 18%),
      0 0 0 4px var(--bew-theme-color-20),
      0 8px 22px -8px var(--bew-theme-color-40);
  }
}

.bew-select-label {
  position: relative;
  z-index: 1;
  text-shadow: var(--bew-glass-text-shadow);
}

.bew-select-chevron {
  position: relative;
  z-index: 1;
  display: inline-block;
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  margin-left: 8px;
  border-right: 1.75px solid var(--bew-text-2);
  border-bottom: 1.75px solid var(--bew-text-2);
  border-bottom-right-radius: 1px;
  transform: translateY(-2px) rotate(45deg);
  transition:
    transform var(--bew-glass-tempo-in) var(--bew-glass-spring-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &.is-open {
    border-color: var(--bew-theme-color);
    transform: translateY(2px) rotate(225deg);
  }
}

.bew-select-dropdown.bew-refracting-popup {
  position: fixed;
  z-index: 10003;
  isolation: isolate;
  box-sizing: border-box;
  text-align: left;
  color: var(--bew-text-1);
  transform-origin: top center;

  &.is-flipped {
    transform-origin: bottom center;
  }

  > .bew-select__popup-glass {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
  }
}

.bew-select-options {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  max-height: inherit;
  padding: 6px;
  overflow-y: auto;
}

.bew-select__hover-lens {
  border-radius: calc(var(--bew-radius) - 5px);
}

.bew-select-option {
  position: relative;
  z-index: 1;
  padding: 7px 10px;
  border-radius: calc(var(--bew-radius) - 5px);
  color: var(--bew-text-1);
  text-shadow: var(--bew-glass-text-shadow);
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &.is-highlighted:not(.is-selected) {
    background-color: var(--bew-fill-2);
  }

  &.is-selected {
    background-color: color-mix(in srgb, var(--bew-theme-color) 18%, transparent);
    color: var(--bew-theme-color);
    font-weight: 600;
    box-shadow: inset 0 0 0 1px var(--bew-theme-color-30);
  }
}

.select-dropdown-enter-active {
  transition:
    opacity var(--bew-glass-tempo-in) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-in) var(--bew-glass-spring-ease);
}

.select-dropdown-leave-active {
  pointer-events: none;
  transition:
    opacity var(--bew-glass-tempo-out) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.select-dropdown-enter-from,
.select-dropdown-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.95);

  &.is-flipped {
    transform: translateY(6px) scale(0.95);
  }
}

:host(.dark) .bew-select-trigger.bew-glass-control.bew-glass-control--refracting,
:root.dark .bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
  --bew-select-hover-tint: rgb(255 255 255 / 12%);
}

:host(.dark) .bew-select-dropdown .bew-select-option.is-selected,
:root.dark .bew-select-dropdown .bew-select-option.is-selected {
  background-color: color-mix(in srgb, var(--bew-theme-color) 24%, transparent);
}

@mixin opaque-select-trigger {
  .bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
    --bew-lens-tint: var(--bew-glass-control);
    background-color: var(--bew-glass-control);
    background-image: none;
    box-shadow: none;

    > .bew-select__glass {
      box-shadow: none;

      :deep(.lens-backdrop) {
        background: var(--bew-glass-control);
      }
    }

    &:hover:not(.is-open) {
      --bew-lens-tint: var(--bew-glass-control-hover);
      background-color: var(--bew-glass-control-hover);

      > .bew-select__glass :deep(.lens-backdrop) {
        background: var(--bew-glass-control-hover);
      }
    }

    &.is-open {
      --bew-lens-tint: var(--bew-glass-control);
      box-shadow:
        0 0 0 1px var(--bew-theme-color),
        0 0 0 3px var(--bew-theme-color-20);

      > .bew-select__glass :deep(.lens-backdrop) {
        background: var(--bew-glass-control);
      }
    }
  }

  .bew-select-label {
    text-shadow: none;
  }
}

@mixin opaque-select-dropdown {
  .bew-select__hover-lens {
    display: none;
  }

  .bew-select-option {
    text-shadow: none;

    &:hover:not(.is-selected),
    &.is-highlighted:not(.is-selected) {
      background-color: var(--bew-fill-2);
    }

    &.is-selected {
      background-color: var(--bew-theme-color-20);
      box-shadow: inset 0 0 0 1px var(--bew-theme-color-30);
    }
  }
}

:host(.disable-frosted-glass) .bew-select,
:root.disable-frosted-glass .bew-select {
  @include opaque-select-trigger;
}

:host(.disable-frosted-glass) .bew-select-dropdown,
:root.disable-frosted-glass .bew-select-dropdown {
  @include opaque-select-dropdown;
}

:host(.disable-shadow) .bew-select,
:root.disable-shadow .bew-select {
  .bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
    box-shadow: none;

    > .bew-select__glass {
      box-shadow: none;
    }

    &.is-open {
      outline: 2px solid var(--bew-theme-color-30);
      outline-offset: 0;
    }
  }
}

:host(.disable-shadow) .bew-select-dropdown,
:root.disable-shadow .bew-select-dropdown {
  box-shadow: none;

  .bew-select-option.is-selected {
    box-shadow: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-select,
  :host(.dark) .bew-select,
  :root.dark .bew-select {
    @include opaque-select-trigger;
  }

  .bew-select-dropdown,
  :host(.dark) .bew-select-dropdown,
  :root.dark .bew-select-dropdown {
    @include opaque-select-dropdown;
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .bew-select,
  :host(.dark) .bew-select,
  :root.dark .bew-select {
    @include opaque-select-trigger;
  }

  .bew-select-dropdown,
  :host(.dark) .bew-select-dropdown,
  :root.dark .bew-select-dropdown {
    @include opaque-select-dropdown;
  }
}

@media (prefers-reduced-motion: reduce) {
  .select-dropdown-enter-from,
  .select-dropdown-leave-to,
  .select-dropdown-enter-from.is-flipped,
  .select-dropdown-leave-to.is-flipped {
    transform: none;
  }
}
</style>
