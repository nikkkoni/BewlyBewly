<script setup lang="ts">
import { useThrottleFn } from '@vueuse/core'
import type { CSSProperties } from 'vue'
import { useI18n } from 'vue-i18n'

import { useBewlyApp } from '~/composables/useAppProvider'
import { useSlidingGlassLens } from '~/composables/useGlassSpring'
import { TOP_BAR_VISIBILITY_CHANGE } from '~/constants/globalEvents'
import { gridLayout, settings } from '~/logic'
import type { HomeTab } from '~/stores/mainStore'
import { useMainStore } from '~/stores/mainStore'
import emitter from '~/utils/mitt'

import type { GridLayoutIcon } from './types'
import { HomeSubPage } from './types'

const { locale } = useI18n()
const mainStore = useMainStore()
const { handleBackToTop, scrollbarRef } = useBewlyApp()
const handleThrottledBackToTop = useThrottleFn((targetScrollTop: number = 0) => handleBackToTop(targetScrollTop), 1000)

const tabsTrackRef = ref<HTMLElement | null>(null)
const gridSwitcherTrackRef = ref<HTMLElement | null>(null)

const {
  style: tabLensStyle,
  ready: tabLensReady,
  moving: tabLensMoving,
  update: updateTabLens,
} = useSlidingGlassLens(tabsTrackRef, '.tab-activated', {
  maxStretchX: 0.16,
  maxStretchY: 0.24,
})

const {
  style: gridLensStyle,
  ready: gridLensReady,
  moving: gridLensMoving,
  update: updateGridLens,
} = useSlidingGlassLens(gridSwitcherTrackRef, '.grid-layout-item-activated', {
  maxStretchX: 0.16,
  maxStretchY: 0.24,
})

function syncTabLens(immediate = false) {
  nextTick(() => updateTabLens(immediate))
}

const activatedPage = ref<HomeSubPage>(HomeSubPage.ForYou)
const pages = {
  [HomeSubPage.ForYou]: defineAsyncComponent(() => import('./components/ForYou.vue')),
  [HomeSubPage.Following]: defineAsyncComponent(() => import('./components/Following.vue')),
  [HomeSubPage.SubscribedSeries]: defineAsyncComponent(() => import('./components/SubscribedSeries.vue')),
  [HomeSubPage.Trending]: defineAsyncComponent(() => import('./components/Trending.vue')),
  [HomeSubPage.Ranking]: defineAsyncComponent(() => import('./components/Ranking.vue')),
  [HomeSubPage.Live]: defineAsyncComponent(() => import('./components/Live.vue')),
}
const showSearchPageMode = ref<boolean>(false)
const shouldMoveTabsUp = ref<boolean>(false)
const tabContentLoading = ref<boolean>(false)
const currentTabs = ref<HomeTab[]>([])
const tabPageRef = ref()
const topBarVisibility = ref<boolean>(false)
const gridLayoutIcons = computed((): GridLayoutIcon[] => {
  return [
    { icon: 'i-mingcute:table-3-line', iconActivated: 'i-mingcute:table-3-fill', value: 'adaptive' },
    { icon: 'i-mingcute:layout-grid-line', iconActivated: 'i-mingcute:layout-grid-fill', value: 'twoColumns' },
    { icon: 'i-mingcute:list-check-3-line', iconActivated: 'i-mingcute:list-check-3-fill', value: 'oneColumn' },
  ]
})

const searchPageBannerBlurIntensity = computed((): number => {
  if (!settings.value.searchPageEnableWallpaperMasking)
    return 0
  return Math.max(0, Number(settings.value.searchPageWallpaperBlurIntensity) || 0)
})

const searchPageBannerWallpaperStyle = computed<CSSProperties>(() => {
  const blur = searchPageBannerBlurIntensity.value
  const pad = blur > 0 ? blur * 2 : 0
  const baseStyle: CSSProperties = {
    position: 'absolute',
    backgroundImage: settings.value.searchPageWallpaper
      ? `url('${settings.value.searchPageWallpaper}')`
      : undefined,
    backgroundPosition: 'center',
    backgroundSize: 'cover',
    filter: blur > 0 ? `blur(${blur}px)` : undefined,
  }

  if (settings.value.searchPageModeWallpaperFixed) {
    return {
      ...baseStyle,
      top: pad > 0 ? `${-pad}px` : '0',
      left: pad > 0 ? `${-pad}px` : '0',
      width: pad > 0 ? `calc(100% + ${pad * 2}px)` : '100%',
      height: pad > 0 ? `calc(100dvh + ${pad * 2}px)` : '100dvh',
    }
  }

  return {
    ...baseStyle,
    inset: pad > 0 ? `${-pad}px` : '0',
    width: 'auto',
    height: 'auto',
  }
})

// use Json stringify to watch the changes of the array item properties
watch(() => JSON.stringify(settings.value.homePageTabVisibilityList), () => {
  currentTabs.value = computeTabs()
  syncTabLens(true)
})

watch(activatedPage, () => {
  syncTabLens(false)
})

watch(locale, () => {
  syncTabLens(true)
})

watch(() => gridLayout.value.home, () => {
  nextTick(() => updateGridLens(false))
})

function computeTabs(): HomeTab[] {
  // if homePageTabVisibilityList not fresh , set it to default
  if (!settings.value.homePageTabVisibilityList.length || settings.value.homePageTabVisibilityList.length !== mainStore.homeTabs.length)
    settings.value.homePageTabVisibilityList = mainStore.homeTabs.map(tab => ({ page: tab.page, visible: true }))

  const targetTabs: HomeTab[] = []

  for (const tab of settings.value.homePageTabVisibilityList) {
    tab.visible && targetTabs.push({
      i18nKey: (mainStore.homeTabs.find(defaultTab => defaultTab.page === tab.page) || {})?.i18nKey || tab.page,
      page: tab.page,
    })
  }

  return targetTabs
}

onMounted(() => {
  showSearchPageMode.value = true
  emitter.off(TOP_BAR_VISIBILITY_CHANGE)
  emitter.on(TOP_BAR_VISIBILITY_CHANGE, (val) => {
    topBarVisibility.value = val
    shouldMoveTabsUp.value = false

    // Allow moving tabs up only when the top bar is not hidden & is set to auto-hide
    // This feature is primarily designed to compatible with the Bilibili Evolved's top bar
    // Even when the BewlyBewly top bar is hidden, the Bilibili Evolved top bar still exists, so not moving up
    if (settings.value.autoHideTopBar && settings.value.showTopBar) {
      if (!settings.value.useSearchPageModeOnHomePage) {
        if (val)
          shouldMoveTabsUp.value = false

        else
          shouldMoveTabsUp.value = true
      }
      else {
        // fix #349
        const osInstance = scrollbarRef.value?.osInstance()
        const scrollTop = osInstance.elements().viewport.scrollTop as number

        if (val)
          shouldMoveTabsUp.value = false

        else if (scrollTop > 510 + 40)
          shouldMoveTabsUp.value = true
      }
    }
  })

  currentTabs.value = computeTabs()
  if (currentTabs.value.length)
    activatedPage.value = currentTabs.value[0].page
  syncTabLens(true)
  nextTick(() => updateGridLens(true))
  document.fonts?.ready.then(() => {
    updateTabLens(true)
    updateGridLens(true)
  })
})

onUnmounted(() => {
  emitter.off(TOP_BAR_VISIBILITY_CHANGE)
})

function handleChangeTab(tab: HomeTab) {
  if (activatedPage.value === tab.page) {
    const osInstance = scrollbarRef.value?.osInstance()
    const scrollTop = osInstance.elements().viewport.scrollTop as number

    if ((!settings.value.useSearchPageModeOnHomePage && scrollTop > 0) || (settings.value.useSearchPageModeOnHomePage && scrollTop > 510)) {
      handleThrottledBackToTop(settings.value.useSearchPageModeOnHomePage ? 510 : 0)
    }
    else {
      if (tabContentLoading.value)
        return
      tabPageRef.value && tabPageRef.value.initData()
    }
    return
  }
  else {
    handleThrottledBackToTop(settings.value.useSearchPageModeOnHomePage ? 510 : 0)
  }

  if (tabContentLoading.value)
    toggleTabContentLoading(false)

  activatedPage.value = tab.page
}

function toggleTabContentLoading(loading: boolean) {
  tabContentLoading.value = loading
}
</script>

<template>
  <div>
    <!-- Home search page mode background -->
    <Transition name="bg">
      <div
        v-if="settings.useSearchPageModeOnHomePage && settings.individuallySetSearchPageWallpaper && showSearchPageMode"
        pos="absolute left-0 top-0" w-full h-580px isolate
        pointer-events-none bg="$bew-homepage-bg"
        style="overflow: clip"
      >
        <div
          v-if="settings.searchPageModeWallpaperFixed"
          z-0 pointer-events-none
          style="position: sticky; top: 0; width: 100%; height: 0; overflow: visible"
        >
          <div
            z-0 pointer-events-none
            :style="searchPageBannerWallpaperStyle"
          />
        </div>
        <div
          v-else
          z-0 pointer-events-none
          :style="searchPageBannerWallpaperStyle"
        />
        <!-- background mask -->
        <Transition name="fade">
          <div
            v-if="settings.searchPageEnableWallpaperMasking"
            class="search-page-banner-mask"
            pos="absolute inset-0" z-0 pointer-events-none
            bg="$bew-homepage-bg"
            :style="{
              '--bew-search-page-banner-mask-opacity': `${settings.searchPageWallpaperMaskOpacity}%`,
            }"
          />
        </Transition>
      </div>
    </Transition>

    <main>
      <!-- Home search page mode content -->
      <Transition name="content">
        <div
          v-if="settings.useSearchPageModeOnHomePage && showSearchPageMode"
          flex="~ col"
          justify-center
          items-center relative
          w-full z-10 mb-4
          h-500px
        >
          <Logo
            v-if="settings.searchPageShowLogo" :size="180" :color="settings.searchPageLogoColor === 'white' ? 'white' : 'var(--bew-theme-color)'"
            :glow="settings.searchPageLogoGlow"
            m="t--70px b-12" z-1
          />
          <SearchBar
            :darken-on-focus="settings.searchPageDarkenOnSearchFocus"
            :blurred-on-focus="settings.searchPageBlurredOnSearchFocus"
            :focused-character="settings.searchPageSearchBarFocusCharacter"
          />
        </div>
      </Transition>

      <header
        pos="sticky top-[calc(var(--bew-top-bar-height)+10px)]" w-full z-9 m="b-4" duration-300
        ease-in-out flex="~ justify-between items-start gap-4"
        :class="{ hide: shouldMoveTabsUp }"
      >
        <section
          v-if="!(!settings.alwaysShowTabsOnHomePage && currentTabs.length === 1)"
          class="bew-liquid-tabs"
          p-1
          w="[calc(100vw-280px)]" max-w="fit"
          h-38px rounded-full
          text="sm"
          box-border
        >
          <LiquidGlass
            variant="control"
            interactive
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <OverlayScrollbarsComponent
            class="home-tabs-inside"
            element="div" defer
            :options="{
              x: 'scroll',
              y: 'hidden',
            }"
            h-full of-hidden rounded-full
            @os-initialized="syncTabLens(true)"
          >
            <div ref="tabsTrackRef" class="home-tabs-track">
              <span
                aria-hidden="true"
                class="home-tab-lens bew-glass-lens-indicator bew-glass-control--tinted"
                :class="{ 'is-moving': tabLensMoving }"
                :style="tabLensStyle"
              />
              <button
                v-for="tab in currentTabs" :key="tab.page"
                type="button"
                class="home-tab-btn"
                :class="{
                  'tab-activated': activatedPage === tab.page,
                  'tab-activated-fallback bew-glass-control--tinted': activatedPage === tab.page && !tabLensReady,
                }"
                px-3 h-full
                bg-transparent text="$bew-text-2" fw-bold rounded-full
                cursor-pointer
                flex="~ gap-2 items-center shrink-0" relative
                @click="handleChangeTab(tab)"
              >
                <span class="home-tab-label text-center">{{ $t(tab.i18nKey) }}</span>

                <Transition name="fade">
                  <div
                    v-show="activatedPage === tab.page && tabContentLoading"
                    i-svg-spinners:ring-resize
                    pos="absolute right-4px top-4px" duration-300
                    text="8px white"
                  />
                </Transition>
              </button>
            </div>
          </OverlayScrollbarsComponent>
        </section>

        <div
          v-if="settings.enableGridLayoutSwitcher"
          class="bew-liquid-tabs"
          shrink-0 p-1 h-38px
          ml-auto rounded-full
          box-border
        >
          <LiquidGlass
            variant="control"
            interactive
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <div ref="gridSwitcherTrackRef" class="grid-switcher-track">
            <span
              aria-hidden="true"
              class="home-tab-lens bew-glass-lens-indicator bew-glass-control--tinted"
              :class="{ 'is-moving': gridLensMoving }"
              :style="gridLensStyle"
            />
            <div
              v-for="icon in gridLayoutIcons" :key="icon.value"
              class="grid-layout-item"
              :class="{
                'grid-layout-item-activated': gridLayout.home === icon.value,
                'tab-activated-fallback bew-glass-control--tinted': gridLayout.home === icon.value && !gridLensReady,
              }"
              flex="~ justify-center items-center"
              h-full aspect-square text="$bew-text-2"
              rounded-full
              cursor-pointer
              @click="gridLayout.home = icon.value"
            >
              <div class="grid-layout-icon" :class="gridLayout.home === icon.value ? icon.iconActivated : icon.icon" text-base />
            </div>
          </div>
        </div>
      </header>

      <Transition name="page-fade">
        <KeepAlive include="ForYou">
          <Component
            :is="pages[activatedPage]" :key="activatedPage"
            ref="tabPageRef"
            :grid-layout="gridLayout.home"
            :top-bar-visibility="topBarVisibility"
            @before-loading="toggleTabContentLoading(true)"
            @after-loading="toggleTabContentLoading(false)"
          />
        </KeepAlive>
      </Transition>
    </main>
  </div>
</template>

<style scoped lang="scss">
.search-page-banner-mask {
  opacity: var(--bew-search-page-banner-mask-opacity, 0);

  &.fade-enter-from,
  &.fade-leave-to {
    opacity: 0;
  }
}

.bew-liquid-tabs {
  position: relative;
  isolation: isolate;

  > :not(.bew-liquid-glass) {
    position: relative;
    z-index: 1;
  }
}

.bg-enter-active,
.bg-leave-active {
  --uno: "duration-1000 ease-in-out";
}
.bg-enter-from,
.bg-leave-to {
  --uno: "h-100vh";
}
.bg-leave-to {
  --uno: "hidden";
}

.content-enter-active,
.content-leave-active {
  --uno: "duration-1000 ease-in-out";
}
.content-enter-from,
.content-leave-to {
  --uno: "opacity-0 h-100vh";
}
.content-leave-to {
  --uno: "hidden";
}

.hide {
  --uno: "important-translate-y--70px";
}

.home-tabs-inside {
  :deep([data-overlayscrollbars-contents]) {
    --uno: "flex items-center h-full rounded-full";
  }
  :deep(.os-scrollbar) {
    --uno: "mb--4px";
  }
}

.home-tabs-track,
.grid-switcher-track {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  height: 100%;
}

.home-tabs-track {
  width: max-content;
  min-width: 100%;
}

@mixin jewel-tab-lens {
  background-color: color-mix(in srgb, var(--bew-theme-color) 66%, transparent);
  background-image: radial-gradient(
      ellipse 84% 56% at var(--lens-light-x, 26%) var(--lens-light-y, 12%),
      rgb(255 255 255 / 56%) 0%,
      rgb(220 248 255 / 18%) 46%,
      transparent 76%
    ),
    linear-gradient(
      180deg,
      rgb(255 255 255 / 44%) 0%,
      rgb(224 248 255 / 12%) 34%,
      transparent 64%,
      rgb(0 0 0 / 16%) 100%
    );
  border: 1px solid rgb(255 255 255 / 40%);
  box-shadow:
    inset 0 1.25px 0.75px rgb(255 255 255 / 80%),
    inset 0 2px 6px -2px rgb(220 248 255 / 44%),
    inset 0 -1.5px 2.5px rgb(0 0 0 / 28%),
    inset 0 0 0 1.25px rgb(10 18 34 / 22%),
    0 6px 18px -6px color-mix(in srgb, var(--bew-theme-color) 58%, transparent);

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
}

.home-tab-lens.bew-glass-lens-indicator.bew-glass-control--tinted {
  @include jewel-tab-lens;
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  box-sizing: border-box;

  &.is-moving {
    will-change: transform, width, height;
  }
}

.home-tab-btn,
.grid-layout-item {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  border: 1px solid transparent;
  text-shadow: var(--bew-glass-text-shadow);
  transition:
    color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    text-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);

  .home-tab-label,
  .grid-layout-icon {
    display: inline-block;
    transition: transform var(--bew-glass-tempo-out) var(--bew-glass-spring-ease);
  }

  &:hover .home-tab-label,
  &:hover .grid-layout-icon {
    transform: scale(1.04);
  }

  &:active .home-tab-label,
  &:active .grid-layout-icon {
    transform: scale(0.95);
  }
}

.home-tab-btn:not(.tab-activated):hover,
.grid-layout-item:not(.grid-layout-item-activated):hover {
  background-color: var(--bew-fill-2);
  color: var(--bew-text-1);
}

.tab-activated,
.grid-layout-item-activated {
  color: #fff;
  background-color: transparent;
  text-shadow:
    0 1px 2px rgb(0 0 0 / 34%),
    0 0 10px rgb(255 255 255 / 26%);
}

.tab-activated-fallback.bew-glass-control--tinted {
  @include jewel-tab-lens;
  color: #fff;
}

:host(.disable-frosted-glass),
:root.disable-frosted-glass {
  .home-tab-lens.bew-glass-lens-indicator.bew-glass-control--tinted,
  .tab-activated-fallback.bew-glass-control--tinted {
    background-color: var(--bew-theme-color);
    background-image: none;
    border-color: transparent;
    box-shadow: none;

    &::after {
      display: none;
    }
  }

  .tab-activated,
  .grid-layout-item-activated {
    text-shadow: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .home-tab-lens.bew-glass-lens-indicator.bew-glass-control--tinted,
  .tab-activated-fallback.bew-glass-control--tinted {
    background-color: var(--bew-theme-color);
    background-image: none;
    border-color: transparent;
    box-shadow: none;

    &::after {
      display: none;
    }
  }

  .tab-activated,
  .grid-layout-item-activated {
    text-shadow: none;
  }
}
</style>
