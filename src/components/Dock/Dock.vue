<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useElementSize, useWindowSize } from '@vueuse/core'
import { computed, ref } from 'vue'

import { useBewlyApp } from '~/composables/useAppProvider'
import { useDark } from '~/composables/useDark'
import { useDelayedHover } from '~/composables/useDelayedHover'
import { useGlassMotion, useSlidingGlassLens } from '~/composables/useGlassSpring'
import { AppPage } from '~/enums/appEnums'
import { settings } from '~/logic'
import type { DockItem } from '~/stores/mainStore'
import { useMainStore } from '~/stores/mainStore'
import { isHomePage, openLinkToNewTab } from '~/utils/main'

import Tooltip from '../Tooltip.vue'
import type { HoveringDockItem } from './types'

const props = defineProps<{
  activatedPage: AppPage
}>()

// const emit = defineEmits(['pageChange', 'settingsVisibilityChange', 'refresh', 'backToTop'])
const emit = defineEmits<{
  (e: 'dockItemClick', dockItem: DockItem): void
  (e: 'dockItemMiddleClick', dockItem: DockItem): void
  (e: 'settingsVisibilityChange'): void
  (e: 'refresh'): void
  (e: 'backToTop'): void
}>()

const mainStore = useMainStore()
const { isDark, toggleDark } = useDark()
const { reachTop } = useBewlyApp()

const hideDock = ref<boolean>(false)
const dockContentHover = ref<boolean>(false)
const dockContentRef = useDelayedHover({
  enterDelay: 100,
  leaveDelay: 600,
  enter: () => {
    dockContentHover.value = true
    toggleHideDock(false)
  },
  leave: () => {
    dockContentHover.value = false
    toggleHideDock(true)
  },
})

const hoveringDockItem = reactive<HoveringDockItem>({
  themeMode: false,
  settings: false,
})
const currentDockItems = ref<DockItem[]>([])
const activatedDockItem = ref<DockItem>()

const tooltipPlacement = computed(() => {
  if (settings.value.dockPosition === 'left')
    return 'right'
  else if (settings.value.dockPosition === 'right')
    return 'left'
  else if (settings.value.dockPosition === 'bottom')
    return 'top'
  return 'right'
})

/**
 * Whether to show the back to top or refresh button
 */
const showBackToTopOrRefreshButton = computed((): boolean => {
  const dockItemConfig = settings.value.dockItemsConfig.find(e => e.page === props.activatedPage)
  if (dockItemConfig && dockItemConfig.useOriginalBiliPage) {
    return false
  }

  return props.activatedPage !== AppPage.Search && isHomePage()
})

watch(() => settings.value.autoHideDock, (newValue) => {
  hideDock.value = newValue
}, { immediate: true })

// use Json stringify to watch the changes of the array item properties
watch(() => JSON.stringify(settings.value.dockItemsConfig), () => {
  currentDockItems.value = computeDockItem()
}, { immediate: true })

function computeDockItem(): DockItem[] {
  // Transfer the data from dockItemVisibilityList into dockItemsConfig
  if (settings.value.dockItemVisibilityList.length > 0 && settings.value.dockItemsConfig.length === 0) {
    settings.value.dockItemsConfig = settings.value.dockItemVisibilityList.map(item =>
      ({
        page: item.page,
        visible: item.visible,
        openInNewTab: false,
        useOriginalBiliPage: false,
      }))
  }

  if (Array.isArray(settings.value.dockItemsConfig) && settings.value.dockItemsConfig.length < mainStore.dockItems.length) {
    // Add missing items to dockItemsConfig
    const missingItems = mainStore.dockItems.filter(dock => !settings.value.dockItemsConfig.some(item => item.page === dock.page))
    settings.value.dockItemsConfig = [
      ...settings.value.dockItemsConfig,
      ...missingItems.map(dock => ({ page: dock.page, visible: true, openInNewTab: false, useOriginalBiliPage: false })),
    ]
  }
  // if dockItemVisibilityList not fresh , set it to default
  else if (!Array.isArray(settings.value.dockItemsConfig) || settings.value.dockItemsConfig.length !== mainStore.dockItems.length) {
    settings.value.dockItemsConfig = mainStore.dockItems.map(dock =>
      ({ page: dock.page, visible: true, openInNewTab: false, useOriginalBiliPage: false }),
    )
  }

  const targetDockItems: DockItem[] = []

  settings.value.dockItemsConfig.forEach((item) => {
    const foundItem = mainStore.dockItems.find(defaultItem => defaultItem.page === item.page)
    // If the dock item does not have Bewly page, then use the original BiliBili page
    if (!foundItem?.hasBewlyPage)
      item.useOriginalBiliPage = true

    item.visible && targetDockItems.push({
      i18nKey: foundItem?.i18nKey || '',
      icon: foundItem?.icon || '',
      iconActivated: foundItem?.iconActivated || '',
      page: foundItem?.page || AppPage.Home,
      openInNewTab: item.openInNewTab,
      useOriginalBiliPage: item.useOriginalBiliPage || !foundItem?.hasBewlyPage,
      url: foundItem?.url || '',
      hasBewlyPage: foundItem?.hasBewlyPage || false,
    })
  })
  return targetDockItems
}

function toggleHideDock(hide: boolean) {
  if (settings.value.autoHideDock)
    hideDock.value = hide
  else
    hideDock.value = false
}

function handleDockItemClick($event: MouseEvent, dockItem: DockItem) {
  if ($event.ctrlKey || $event.metaKey) {
    openDockItemInNewTab(dockItem)
    return
  }

  activatedDockItem.value = dockItem
  emit('dockItemClick', dockItem)
}

function openDockItemInNewTab(dockItem: DockItem) {
  activatedDockItem.value = dockItem
  openLinkToNewTab(`https://www.bilibili.com/?page=${dockItem.page}`)
}

function handleBackToTopOrRefresh(action: 'backToTop' | 'refresh' | 'auto' = 'auto') {
  if (action === 'backToTop') {
    emit('backToTop')
  }
  else if (action === 'refresh') {
    emit('refresh')
    emit('backToTop')
  }
  else {
    if (reachTop.value)
      emit('refresh')
    else
      emit('backToTop')
  }
}

function isDockItemActivated(dockItem: DockItem): boolean {
  return props.activatedPage === dockItem.page && isHomePage()
}

const { width: windowWidth, height: windowHeight } = useWindowSize()
const { width: dockWidth, height: dockHeight } = useElementSize(dockContentRef)

const dockNavRef = ref<HTMLElement | null>(null)
const refreshBtnRef = ref<HTMLElement | null>(null)
const backToTopBtnRef = ref<HTMLElement | null>(null)
const autoActionBtnRef = ref<HTMLElement | null>(null)

const utilityMotionDisabled = computed(() => settings.value.disableFrostedGlass)
const { style: refreshBtnMotionStyle } = useGlassMotion(refreshBtnRef, {
  pressScale: 1.08,
  disabled: utilityMotionDisabled,
})
const { style: backToTopBtnMotionStyle } = useGlassMotion(backToTopBtnRef, {
  pressScale: 1.08,
  disabled: utilityMotionDisabled,
})
const { style: autoActionBtnMotionStyle } = useGlassMotion(autoActionBtnRef, {
  pressScale: 1.08,
  disabled: utilityMotionDisabled,
})
const { style: dockHoverLensStyle } = useSlidingGlassLens(dockNavRef, '', {
  followHover: true,
  itemSelector: '.dock-item-slot',
  hideWhenIdle: true,
  maxStretchX: 0.14,
  maxStretchY: 0.24,
})

const dockScale = computed((): number => {
  if (!dockHeight.value || !dockWidth.value)
    return 1

  const maxAllowedHeight = windowHeight.value - 180
  const maxAllowedWidth = windowWidth.value - 180

  // Calculate scale factors for both dimensions
  const heightScale = dockHeight.value > maxAllowedHeight
    ? maxAllowedHeight / dockHeight.value
    : 1

  const widthScale = dockWidth.value > maxAllowedWidth
    ? maxAllowedWidth / dockWidth.value
    : 1

  // Use the smaller scale to ensure dock fits in both dimensions
  return Math.min(heightScale, widthScale)
})

const dockTransformStyle = computed((): { transform: string, transformOrigin: string } => {
  const position = settings.value.dockPosition
  const scale = dockScale.value
  dockContentRef.value?.style.setProperty('--scale', `${scale}`)

  // Adjust origin based on dock position
  const origin = {
    left: 'left center',
    right: 'right center',
    bottom: 'center bottom',
  }[position] || 'center center'

  return {
    transform: `scale(${scale})`,
    transformOrigin: origin,
  }
})

const dockHoverLensEnabled = computed(() => !settings.value.disableFrostedGlass && dockScale.value === 1)
</script>

<template>
  <aside
    class="dock-wrap"
    pos="fixed top-0" z-100 flex="~ col justify-center items-center" w-full h-full
    z-10 pointer-events-none
  >
    <!-- Edge Div -->
    <div
      v-if="settings.autoHideDock && hideDock"
      class="dock-edge"
      :class="`dock-edge-${settings.dockPosition}`"
      @mouseenter="toggleHideDock(false)"
      @mouseleave="toggleHideDock(true)"
    />

    <!-- Dock Content -->
    <div
      ref="dockContentRef"
      class="dock-content"
      :class="{
        'left': settings.dockPosition === 'left',
        'right': settings.dockPosition === 'right',
        'bottom': settings.dockPosition === 'bottom',
        'hide': hideDock,
        'half-hide': settings.halfHideDock,
        'hover': dockContentHover,
      }"
      :style="dockTransformStyle"
      @mouseenter="toggleHideDock(false)"
      @mouseleave="toggleHideDock(true)"
    >
      <div
        class="dock-content-inner"
      >
        <LiquidGlass
          variant="chrome"
          interactive
          :disabled="settings.disableFrostedGlass"
          :reduced="settings.reduceFrostedGlassBlur"
        />
        <div
          ref="dockNavRef"
          class="dock-nav-items"
          :class="{ 'has-hover-lens': dockHoverLensEnabled }"
        >
          <span
            v-if="dockHoverLensEnabled"
            aria-hidden="true"
            class="dock-hover-lens bew-glass-hover-lens"
            :style="dockHoverLensStyle"
          />
          <Tooltip
            v-for="dockItem in currentDockItems"
            :key="dockItem.page"
            class="dock-item-slot"
            :content="$t(dockItem.i18nKey)"
            :placement="tooltipPlacement"
          >
            <button
              class="dock-item group"
              :class="{
                'active': isDockItemActivated(dockItem),
                'bew-glass-control--tinted': isDockItemActivated(dockItem) && !isDark,
                'dock-item--light-lens': isDockItemActivated(dockItem) && isDark,
                'inactive': hoveringDockItem.themeMode && isDark,
                'disable-glowing-effect': settings.disableDockGlowingEffect,
              }"
              @click="handleDockItemClick($event, dockItem)"
              @click.middle="openDockItemInNewTab(dockItem)"
            >
              <div
                v-show="!isDockItemActivated(dockItem)"
                :class="dockItem.icon"
                text-xl
              />
              <div
                v-show="isDockItemActivated(dockItem)"
                :class="dockItem.iconActivated"
                text-xl
              />
            </button>
          </Tooltip>
        </div>

        <!-- dividing line -->
        <div class="divider" />

        <Tooltip
          v-if="!settings.disableLightDarkModeSwitcherOnDock"
          :content="isDark ? $t('dock.dark_mode') : $t('dock.light_mode')" :placement="tooltipPlacement"
          class="group"
          pointer-events-none
        >
          <!-- moon -->
          <div
            v-if="isDark"
            pos="absolute top-0 left-0 group-hover:top-2px group-hover:left--4px"
            w-full h-full bg-white rounded="1/2"
            z--2 pointer-events-none
            :shadow="
              settings.disableDockGlowingEffect
                ? 'none'
                : 'group-hover:[-8px_4px_160px_20px_hsla(226deg,85%,77%,1),-8px_4px_100px_12px_hsla(226deg,85%,77%,0.8),-8px_4px_60px_10px_hsla(226deg,85%,77%,0.6),-8px_4px_20px_4px_hsla(226deg,85%,77%,0.4),-4px_2px_8px_0_hsla(226deg,85%,77%,0.8)]'"
            opacity-0 group-hover:opacity-100
            duration-600
          />

          <button
            class="dock-item"
            bg="!dark-hover:$bew-bg" transform="!dark-hover:scale-100"
            :shadow="settings.disableDockGlowingEffect ? 'none' : '!dark-hover:[inset_4px_-2px_8px_hsla(226deg,85%,77%,1)]'"
            pointer-events-auto
            @click="toggleDark"
            @mouseenter="hoveringDockItem.themeMode = true"
            @mouseleave="hoveringDockItem.themeMode = false"
          >
            <Transition name="fade">
              <div v-show="hoveringDockItem.themeMode" absolute>
                <Icon v-if="isDark" icon="line-md:sunny-outline-to-moon-loop-transition" />
                <Icon v-else icon="line-md:moon-alt-to-sunny-outline-loop-transition" />
              </div>
            </Transition>
            <Transition name="fade">
              <div v-show="!hoveringDockItem.themeMode" absolute>
                <Icon v-if="isDark" icon="line-md:sunny-outline-to-moon-transition" />
                <Icon v-else icon="line-md:moon-to-sunny-outline-transition" />
              </div>
            </Transition>
          </button>
        </Tooltip>

        <Tooltip :content="$t('dock.settings')" :placement="tooltipPlacement">
          <button
            class="dock-item group"
            :class="{
              inactive: hoveringDockItem.themeMode && isDark,
            }"
            @click="emit('settingsVisibilityChange')"
          >
            <div i-mingcute:settings-3-line text-xl group-hover:rotate-180 transition="all 2000 ease-out" />
          </button>
        </Tooltip>
      </div>

      <!-- Back to top & refresh buttons -->
      <div
        v-if="showBackToTopOrRefreshButton"
        :style="{
          bottom: settings.dockPosition === 'bottom' ? 'unset' : 0,
          right: settings.dockPosition === 'bottom' ? 0 : 'unset',
          transform: settings.dockPosition === 'bottom' ? 'translate(100%, 0)' : 'translateY(100%)',
          flexDirection: settings.dockPosition === 'bottom' ? 'row' : 'column',
        }"
        pos="absolute"
        flex="~ gap-2"
      >
        <template
          v-if="settings.backToTopAndRefreshButtonsAreSeparated"
        >
          <button
            ref="refreshBtnRef"
            class="back-to-top-or-refresh-btn bew-glass-control bew-glass-control--pill bew-glass-control--refracting"
            :class="{
              inactive: hoveringDockItem.themeMode && isDark,
            }"
            :style="refreshBtnMotionStyle"
            @click="handleBackToTopOrRefresh('refresh')"
          >
            <LiquidGlass
              variant="control"
              interactive
              :bevel="16"
              :strength="46"
              :disabled="settings.disableFrostedGlass"
              :reduced="settings.reduceFrostedGlassBlur"
            />
            <Icon
              icon="line-md:rotate-270"
              shrink-0 rotate-90 absolute z-1 text-2xl
            />
          </button>
          <Transition name="fade">
            <button
              v-if="!reachTop"
              ref="backToTopBtnRef"
              class="back-to-top-or-refresh-btn bew-glass-control bew-glass-control--pill bew-glass-control--refracting"
              :class="{
                inactive: hoveringDockItem.themeMode && isDark,
              }"
              :style="backToTopBtnMotionStyle"
              @click="handleBackToTopOrRefresh('backToTop')"
            >
              <LiquidGlass
                variant="control"
                interactive
                :bevel="16"
                :strength="46"
                :disabled="settings.disableFrostedGlass"
                :reduced="settings.reduceFrostedGlassBlur"
              />
              <Icon
                icon="line-md:arrow-small-up"
                shrink-0 absolute z-1 text-2xl
              />
            </button>
          </Transition>
        </template>
        <template v-else>
          <button
            ref="autoActionBtnRef"
            class="back-to-top-or-refresh-btn bew-glass-control bew-glass-control--pill bew-glass-control--refracting"
            :class="{
              inactive: hoveringDockItem.themeMode && isDark,
            }"
            :style="autoActionBtnMotionStyle"
            @click="handleBackToTopOrRefresh('auto')"
          >
            <LiquidGlass
              variant="control"
              interactive
              :bevel="16"
              :strength="46"
              :disabled="settings.disableFrostedGlass"
              :reduced="settings.reduceFrostedGlassBlur"
            />
            <Transition name="fade">
              <Icon
                v-if="reachTop"
                icon="line-md:rotate-270"
                shrink-0 rotate-90 absolute z-1 text-2xl
              />
              <Icon
                v-else
                icon="line-md:arrow-small-up"
                shrink-0 absolute z-1 text-2xl
              />
            </Transition>
          </button>
        </template>
      </div>
    </div>
  </aside>
</template>

<style lang="scss" scoped>
.dock-wrap {
  > * {
    --uno: "pointer-events-auto";
  }
}

.dock-edge {
  &-left,
  &-right,
  &-bottom {
    --uno: "absolute z--1";
  }

  &-left {
    --uno: "left-0 top-0 w-14px h-full hover:w-60px";
  }

  &-right {
    --uno: "right-0 top-0 w-14px h-full hover:w-60px";
  }

  &-bottom {
    --uno: "left-0 bottom-0 w-full h-14px hover-h-60px";
  }
}

.dock-content {
  --uno: "absolute flex justify-center items-center duration-300 scale-$scale";

  &.left {
    --uno: "left-2 after:right--4px";
  }
  &.left.hide:not(.hover) {
    --uno: "opacity-0 !translate-x--100%";
  }
  &.left.half-hide:not(.hover) {
    --uno: "!opacity-60 !translate-x--50%";
  }

  &.right {
    --uno: "right-2 after:left--4px";
  }
  &.right.hide:not(.hover) {
    --uno: "opacity-0 !translate-x-100%";
  }
  &.right.half-hide:not(.hover) {
    --uno: "!opacity-60 !translate-x-50%";
  }

  &.bottom {
    --uno: "top-unset bottom-0";
  }
  &.bottom.hide:not(.hover) {
    --uno: "opacity-0 !translate-y-100%";
  }
  &.bottom.half-hide:not(.hover) {
    --uno: "!opacity-60 !translate-y-50%";
  }

  .divider {
    --uno: "my-1 mx-2.5 h-1px bg-$bew-glass-border rounded-full";
  }

  &.bottom .divider {
    --uno: "w-1px h-auto my-2.5 mx-1";
  }

  .dock-content-inner {
    --uno: "duration-300 ease-in-out transform-gpu";
    --uno: "relative p-2 m-2";
    --uno: "flex flex-col gap-2 shrink-0";
    --uno: "rounded-full";
    isolation: isolate;

    > :not(.bew-liquid-glass) {
      position: relative;
      z-index: 1;
    }
  }

  .dock-nav-items {
    --uno: "relative flex flex-col gap-2 overflow-visible";

    .dock-hover-lens {
      border-radius: 9999px;
      z-index: 0;
    }

    .dock-item-slot {
      position: relative;
      z-index: 1;

      &:hover {
        z-index: 2;
      }
    }

    &.has-hover-lens .dock-item:not(.active):hover {
      background-color: transparent;
      border-color: transparent;
      box-shadow: none;
    }
  }

  &.bottom .dock-content-inner,
  &.bottom .dock-nav-items {
    --uno: "flex-row";
  }

  .back-to-top-or-refresh-btn {
    --uno: "cursor-pointer";
    --uno: "lg:w-45px w-35px lg:h-45px h-35px";
    --uno: "grid place-items-center text-$bew-text-1";
    border: 0;
    transition:
      border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease),
      opacity 450ms var(--bew-glass-ease);

    &.active {
      --uno: "important-bg-$bew-theme-color-auto text-$bew-text-auto";
    }

    &.inactive {
      --uno: "opacity-80 !shadow-none";
    }
  }

  &.bottom .back-to-top-or-refresh-btn {
    --uno: "bottom-unset lg:right--45px right--35px";
  }
}

.dock-item {
  --uno: "relative transform active:important-scale-92 hover:scale-108";
  --uno: "lg:w-45px w-35px";
  --uno: "lg:lh-45px lh-35px";
  --uno: "p-0 flex items-center justify-center";
  --uno: "aspect-square";
  --uno: "leading-0";
  --uno: "rounded-full antialiased cursor-pointer";

  background-color: transparent;
  border: 1px solid transparent;
  box-shadow: none;
  transition:
    transform 280ms var(--bew-glass-spring-ease),
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-in) var(--bew-glass-ease),
    opacity 450ms var(--bew-glass-ease);

  &:not(.active):hover {
    background-color: var(--bew-glass-control-hover);
    border-color: color-mix(in srgb, var(--bew-glass-border) 60%, rgb(255 255 255 / 48%));
    box-shadow: var(--bew-glass-control-edge), var(--bew-shadow-1);
  }

  &.active {
    background-color: color-mix(in srgb, var(--bew-theme-color) 66%, transparent);
    background-image: radial-gradient(
        ellipse 82% 52% at var(--lens-light-x, 28%) var(--lens-light-y, 12%),
        rgb(255 255 255 / 56%) 0%,
        rgb(224 248 255 / 16%) 46%,
        transparent 74%
      ),
      linear-gradient(
        180deg,
        rgb(255 255 255 / 40%) 0%,
        rgb(255 255 255 / 8%) 36%,
        transparent 66%,
        rgb(0 0 0 / 16%) 100%
      );
    border-color: rgb(255 255 255 / 44%);
    color: white;
    box-shadow:
      inset 0 1.5px 1px rgb(255 255 255 / 78%),
      inset 0 2px 6px -2px rgb(224 248 255 / 44%),
      inset 0 -1.5px 2px rgb(0 0 0 / 26%),
      inset 0 0 0 1.25px rgb(10 18 34 / 18%),
      0 6px 22px -2px color-mix(in srgb, var(--bew-theme-color) 56%, transparent);

    &::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
      padding: 1px;
      background: linear-gradient(var(--lens-rim-angle, 135deg), var(--bew-glass-rim-stops));
      pointer-events: none;
      -webkit-mask:
        linear-gradient(#000 0 0) content-box,
        linear-gradient(#000 0 0);
      mask:
        linear-gradient(#000 0 0) content-box,
        linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
    }

    &:active {
      box-shadow:
        inset 0 1.5px 1px rgb(255 255 255 / 82%),
        inset 0 -1.5px 2px rgb(0 0 0 / 28%),
        inset 0 0 0 1.25px rgb(10 18 34 / 20%),
        0 3px 14px -1px color-mix(in srgb, var(--bew-theme-color) 74%, transparent);
    }

    &.disable-glowing-effect {
      box-shadow: var(--bew-glass-control-edge-tinted) !important;
    }

    &.dock-item--light-lens {
      background-color: rgb(236 244 255 / 76%);
      background-image: radial-gradient(
          ellipse 84% 54% at var(--lens-light-x, 28%) var(--lens-light-y, 12%),
          rgb(255 255 255 / 96%) 0%,
          rgb(220 244 255 / 44%) 48%,
          transparent 78%
        ),
        linear-gradient(180deg, rgb(255 255 255 / 88%) 0%, rgb(230 240 252 / 64%) 54%, rgb(210 224 242 / 78%) 100%);
      border-color: rgb(255 255 255 / 86%);
      color: #0b0d12;
      box-shadow:
        inset 0 1.5px 0.75px rgb(255 255 255 / 100%),
        inset 0 -2px 3px rgb(15 23 42 / 24%),
        inset 0 0 0 1.5px rgb(255 255 255 / 58%),
        0 6px 22px -4px rgb(255 255 255 / 42%),
        0 8px 20px -6px rgb(0 0 0 / 48%);

      &:active {
        box-shadow:
          inset 0 1.5px 0.75px rgb(255 255 255 / 100%),
          inset 0 -2px 3px rgb(15 23 42 / 28%),
          inset 0 0 0 1.5px rgb(255 255 255 / 66%),
          0 4px 16px -2px rgb(255 255 255 / 52%),
          0 4px 12px -4px rgb(0 0 0 / 52%);
      }

      &.disable-glowing-effect {
        box-shadow:
          inset 0 1.5px 0.75px rgb(255 255 255 / 100%),
          inset 0 -2px 3px rgb(15 23 42 / 24%),
          inset 0 0 0 1.5px rgb(255 255 255 / 58%),
          var(--bew-shadow-2) !important;
      }
    }
  }

  &.inactive {
    --uno: "opacity-80 !shadow-none";
  }

  svg {
    --uno: "lg:w-22px w-18px lg:h-22px h-18px block align-middle";
  }
}

:host(.disable-frosted-glass),
:root.disable-frosted-glass {
  .dock-nav-items {
    .dock-hover-lens {
      display: none;
    }
  }

  .dock-item:not(.active) {
    background-color: var(--bew-fill-alt);
    border-color: var(--bew-border-color);

    &:hover {
      background-color: var(--bew-glass-control-hover);
      border-color: var(--bew-border-color);
      box-shadow: none;
    }
  }

  .dock-content .dock-nav-items.has-hover-lens .dock-item:not(.active):hover {
    background-color: var(--bew-glass-control-hover);
    border-color: var(--bew-border-color);
    box-shadow: none;
  }

  .back-to-top-or-refresh-btn {
    transition:
      transform 240ms var(--bew-glass-spring-ease),
      background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      opacity 450ms var(--bew-glass-ease);

    &:hover {
      background-color: var(--bew-glass-control-hover);
      transform: scale(1.05);
    }

    &:active {
      transform: scale(0.94);
    }
  }

  .dock-item.active {
    background-color: var(--bew-theme-color);
    background-image: none;
    border-color: transparent;
    box-shadow: none;

    &::after {
      display: none;
    }

    &.dock-item--light-lens {
      background-color: #f4f7fb;
      background-image: none;
      border-color: var(--bew-border-color);
      box-shadow: none;
    }
  }
}

@media (prefers-reduced-transparency: reduce) {
  .dock-nav-items {
    .dock-hover-lens {
      display: none;
    }
  }

  .dock-item:not(.active) {
    background-color: var(--bew-fill-alt);
    border-color: var(--bew-border-color);

    &:hover {
      background-color: var(--bew-glass-control-hover);
      border-color: var(--bew-border-color);
      box-shadow: none;
    }
  }

  .dock-content .dock-nav-items.has-hover-lens .dock-item:not(.active):hover {
    background-color: var(--bew-glass-control-hover);
    border-color: var(--bew-border-color);
    box-shadow: none;
  }

  .dock-item.active {
    background-color: var(--bew-theme-color);
    background-image: none;
    border-color: transparent;
    box-shadow: none;

    &::after {
      display: none;
    }

    &.dock-item--light-lens {
      background-color: #f4f7fb;
      background-image: none;
      border-color: var(--bew-border-color);
      box-shadow: none;
    }
  }
}
</style>
