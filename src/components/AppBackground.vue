<script setup lang="ts">
import { useDebounceFn } from '@vueuse/core'
import type { CSSProperties } from 'vue'

import { useDark } from '~/composables/useDark'
import { AppPage } from '~/enums/appEnums'
import { settings } from '~/logic'
import { useMainStore } from '~/stores/mainStore'
import { hexToHSL } from '~/utils/main'

const props = defineProps<{ activatedPage: AppPage }>()

const { isDark } = useDark()
const { getActivatedCover } = useMainStore()

const currentActivatedCover = ref<string>('')
const isBlurredCoverLoaded = ref<boolean>(false)

// Use a more aggressive debounce and skip unnecessary updates
const debouncedCoverUpdate = useDebounceFn((newValue: string) => {
  if (newValue === currentActivatedCover.value)
    return

  const nextCover = newValue

  requestAnimationFrame(() => {
    currentActivatedCover.value = nextCover
    isBlurredCoverLoaded.value = false
  })
}, 800)

// Watch with immediate to handle initial value
watch(
  () => getActivatedCover(),
  debouncedCoverUpdate,
  {
    flush: 'post',
  },
)

const themeColorHsl = computed(() => {
  return hexToHSL(settings.value.themeColor).replace('hsl(', '').replace(')', '')
})
const themeColorHue = computed((): number => {
  return Number(themeColorHsl.value.split(',')[0]) || 0
})
const themeColorSaturation = computed((): number => {
  return Number(themeColorHsl.value.split(',')[1].replace('%', '')) || 0
})
const themeColorLightness = computed((): number => {
  return Number(themeColorHsl.value.split(',')[2].replace('%', '')) || 0
})
const themeColorLinearGradientBackground = computed((): string => {
  return `linear-gradient(180deg, 
    transparent 0% 44%,
    hsla(${themeColorHue.value}, ${themeColorSaturation.value + 20}%, ${themeColorLightness.value}%, 0.4) 62%, 
    hsl(${themeColorHue.value}, ${themeColorSaturation.value}%, ${themeColorLightness.value}%) 80%,
    hsl(${themeColorHue.value}, ${themeColorSaturation.value}%, 100%) 100%)`
})

function normalizeBlurIntensity(value: number): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0
}

function buildWallpaperStyle(wallpaper: string, isMaskEnabled: boolean, blurIntensity: number): CSSProperties {
  const backgroundImage = wallpaper ? `url('${wallpaper}')` : 'var(--bew-glass-ambient)'
  const blur = isMaskEnabled ? normalizeBlurIntensity(blurIntensity) : 0

  if (blur > 0) {
    return {
      backgroundImage,
      filter: `blur(${blur}px)`,
      inset: `-${blur * 2}px`,
      width: 'auto',
      height: 'auto',
    }
  }

  return {
    backgroundImage,
    inset: '0',
    width: '100%',
    height: '100%',
  }
}

const isSearchPageMaskEnabled = computed((): boolean => {
  return settings.value.individuallySetSearchPageWallpaper
    ? settings.value.searchPageEnableWallpaperMasking
    : settings.value.enableWallpaperMasking
})

const searchPageWallpaperUrl = computed((): string => {
  return settings.value.individuallySetSearchPageWallpaper
    ? settings.value.searchPageWallpaper
    : settings.value.wallpaper
})

const searchPageBlurIntensity = computed((): number => {
  return settings.value.individuallySetSearchPageWallpaper
    ? settings.value.searchPageWallpaperBlurIntensity
    : settings.value.wallpaperBlurIntensity
})

const searchPageWallpaperStyle = computed((): CSSProperties => {
  return buildWallpaperStyle(
    searchPageWallpaperUrl.value,
    isSearchPageMaskEnabled.value,
    searchPageBlurIntensity.value,
  )
})

const globalWallpaperStyle = computed((): CSSProperties => {
  return buildWallpaperStyle(
    settings.value.wallpaper,
    settings.value.enableWallpaperMasking,
    settings.value.wallpaperBlurIntensity,
  )
})

watch(() => settings.value.wallpaperMaskOpacity, () => {
  setAppWallpaperMaskingOpacity()
})

watch(() => settings.value.searchPageWallpaperMaskOpacity, () => {
  setAppWallpaperMaskingOpacity()
})

watch(() => settings.value.individuallySetSearchPageWallpaper, () => {
  if (props.activatedPage === AppPage.Search)
    setAppWallpaperMaskingOpacity()
})

watch(() => props.activatedPage, (newValue, oldValue) => {
  // If u have set the `individuallySetSearchPageWallpaper`, reapply the wallpaper when the new page is search page
  // or when switching from a search page to another page, since search page has its own wallpaper.
  if (settings.value.individuallySetSearchPageWallpaper && (newValue === AppPage.Search || oldValue === AppPage.Search))
    setAppWallpaperMaskingOpacity()
})

onMounted(() => {
  setAppWallpaperMaskingOpacity()
})

function setAppWallpaperMaskingOpacity() {
  const bewlyElement = document.querySelector('#bewly') as HTMLElement | null
  if (!bewlyElement)
    return

  if (settings.value.individuallySetSearchPageWallpaper && props.activatedPage === AppPage.Search)
    bewlyElement.style.setProperty('--bew-homepage-bg-mask-opacity', `${settings.value.searchPageWallpaperMaskOpacity}%`)
  else
    bewlyElement.style.setProperty('--bew-homepage-bg-mask-opacity', `${settings.value.wallpaperMaskOpacity}%`)
}
</script>

<template>
  <div
    data-glass-scene="background"
    pos="absolute inset-0"
    bg="$bew-homepage-bg"
    pointer-events-none overflow-hidden isolate z--1
  >
    <!-- linear gradient background -->
    <Transition name="fade">
      <div
        v-if="settings.useLinearGradientThemeColorBackground && isDark"
        :style="{
          opacity: activatedPage === AppPage.Search ? 1 : 0.4,
          background: themeColorLinearGradientBackground,
        }"
        pos="absolute top-0 left-0" w-full h-full z-1 pointer-events-none
      />
    </Transition>

    <Transition name="fade">
      <div v-if="activatedPage === AppPage.Search">
        <!-- background -->
        <div
          data-wallpaper-layer="search"
          pos="absolute" transition-opacity duration-300 bg="cover center $bew-homepage-bg"
          z-0 transform-gpu
          :style="searchPageWallpaperStyle"
        />
        <!-- background mask -->
        <Transition name="fade">
          <div
            v-if="isSearchPageMaskEnabled"
            data-wallpaper-mask="search"
            pos="absolute top-0 left-0" w-full h-full pointer-events-none bg="$bew-homepage-bg-mask"
            duration-300 z-0
          />
        </Transition>
      </div>
      <div v-else>
        <!-- background -->
        <div
          data-wallpaper-layer="global"
          pos="absolute" transition-opacity duration-300 bg="cover center $bew-homepage-bg"
          z-0 transform-gpu
          :style="globalWallpaperStyle"
        />

        <!-- background mask -->
        <Transition name="fade">
          <div
            v-if="settings.enableWallpaperMasking"
            data-wallpaper-mask="global"
            pos="absolute top-0 left-0" w-full h-full pointer-events-none bg="$bew-homepage-bg-mask"
            duration-300 z-0
          />
        </Transition>

        <!-- blurred cover background -->
        <Transition name="fade">
          <Transition
            v-if="!settings.wallpaper && !settings.disableFrostedGlass"
            v-show="isBlurredCoverLoaded"
            name="slide-fade"
          >
            <img
              :key="currentActivatedCover"
              :src="currentActivatedCover"
              loading="eager"
              style="
                mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 50%, transparent);
                filter: blur(20px) opacity(0.15);
                will-change: transform, opacity;
              "
              pointer-events-none
              pos="absolute top--40px left-0" w="100%" h="50%" of-hidden z-0
              transform-gpu
              object-cover @load="isBlurredCoverLoaded = true"
            >
          </Transition>
        </Transition>
      </div>
    </Transition>
  </div>
</template>
