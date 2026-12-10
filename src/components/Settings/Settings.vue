<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'

import { useGlassMotion, useSlidingGlassLens } from '~/composables/useGlassSpring'
import { settings } from '~/logic'
import { createTransformer } from '~/utils/transformer'

import type { MenuItem } from './types'
import { MenuType } from './types'

const emit = defineEmits(['close'])

const { t } = useI18n()

const settingsMenu = {
  [MenuType.General]: defineAsyncComponent(() => import('./General/General.vue')),
  [MenuType.DesktopAndDock]: defineAsyncComponent(() => import('./DesktopAndDock/DesktopAndDock.vue')),
  [MenuType.Appearance]: defineAsyncComponent(() => import('./Appearance/Appearance.vue')),
  [MenuType.BewlyPages]: defineAsyncComponent(() => import('./BewlyPages/BewlyPages.vue')),
  [MenuType.Compatibility]: defineAsyncComponent(() => import('./Compatibility/Compatibility.vue')),
  // [MenuType.BilibiliSettings]: defineAsyncComponent(() => import('./BilibiliSettings/BilibiliSettings.vue')),
  [MenuType.About]: defineAsyncComponent(() => import('./About/About.vue')),
}
const activatedMenuItem = ref<MenuType>(MenuType.General)
const title = ref<string>(t('settings.title'))
const settingsWindow = ref<HTMLDivElement>()
const navListRef = ref<HTMLElement | null>(null)
const closeBtnRef = ref<HTMLElement | null>(null)

const {
  style: navLensStyle,
  ready: navLensReady,
  moving: navLensMoving,
  update: updateNavLens,
} = useSlidingGlassLens(navListRef, '.menu-item-activated', {
  padding: 8,
  maxStretchX: 0.12,
  maxStretchY: 0.24,
})

const { style: navHoverLensStyle } = useSlidingGlassLens(navListRef, '', {
  padding: 8,
  followHover: true,
  itemSelector: '.settings-nav-item',
  hideWhenIdle: true,
  maxStretchX: 0.1,
  maxStretchY: 0.24,
})

const { style: closeBtnMotionStyle } = useGlassMotion(closeBtnRef, {
  disabled: computed(() => settings.value.disableFrostedGlass),
})

useEventListener(window, 'resize', () => {
  createTransformer(settingsWindow, {
    x: '50%',
    y: '50%',
    notrigger: true,
    centerTarget: {
      x: true,
      y: true,
    },
  })
})

const scrollbarRef = ref()

watch(
  () => activatedMenuItem.value,
  () => {
    const osInstance = scrollbarRef.value.osInstance()
    osInstance.elements().viewport.scrollTop = 0
    nextTick(() => updateNavLens(false))
  },
)

const settingsMenuItems = computed((): MenuItem[] => {
  return [
    {
      value: MenuType.General,
      icon: 'i-mingcute:settings-3-line',
      iconActivated: 'i-mingcute:settings-3-fill',
      title: t('settings.menu_general'),
    },
    {
      value: MenuType.DesktopAndDock,
      icon: 'i-mingcute:imac-line',
      iconActivated: 'i-mingcute:imac-fill',
      title: t('settings.menu_desktop_and_dock'),
    },
    {
      value: MenuType.Appearance,
      title: t('settings.menu_appearance'),
      icon: 'i-mingcute:paint-brush-line',
      iconActivated: 'i-mingcute:paint-brush-fill',
    },
    {
      value: MenuType.BewlyPages,
      icon: 'i-mingcute:table-2-line',
      iconActivated: 'i-mingcute:table-2-fill',
      title: t('settings.menu_bewly_pages'),
    },
    {
      value: MenuType.Compatibility,
      icon: 'i-mingcute:polygon-line',
      iconActivated: 'i-mingcute:polygon-fill',
      title: t('settings.menu_compatibility'),
    },
    // {
    //   value: MenuType.BilibiliSettings,
    //   icon: 'ant-design:bilibili-outlined',
    //   iconActivated: 'ant-design:bilibili-outlined',
    //   title: 'Bilibili',
    // },
    {
      value: MenuType.About,
      icon: 'i-mingcute:information-line',
      iconActivated: 'i-mingcute:information-fill',
      title: t('settings.menu_about'),
    },
  ]
})

/**
 * When changing language, set current title again to ensure it switches to the corresponding language
 */
watch(() => settings.value.language, () => {
  setCurrentTitle()
  nextTick(() => updateNavLens(true))
})

onMounted(() => {
  setCurrentTitle()
  nextTick(() => updateNavLens(true))
  document.fonts?.ready.then(() => {
    updateNavLens(true)
  })
})

function handleClose() {
  emit('close')
}

function changeMenuItem(menuItem: MenuType) {
  activatedMenuItem.value = menuItem
  setCurrentTitle()
}

function setCurrentTitle() {
  settingsMenuItems.value.forEach((item) => {
    if (item.value === activatedMenuItem.value)
      title.value = item.title
  })
}
</script>

<template>
  <div class="fixed w-full h-full top-0 left-0">
    <div
      class="settings-scrim bew-glass-scrim fixed w-full h-full top-0 left-0"
      @click="handleClose"
    />
    <div
      id="settings-window"
      ref="settingsWindow"
      pos="fixed top-1/2 left-1/2" w="90%" h="90%"
      max-w-1000px max-h-900px transform="~ translate-x--1/2 translate-y--1/2 gpu"
      flex="~ justify-between items-center"
    >
      <aside
        :class="{ group: !settings.touchScreenOptimization }"
        shrink-0 p="x-4" pos="absolute xl:left--84px left--44px" z-2
      >
        <ul
          ref="navListRef"
          class="settings-navigation bew-refracting-popup"
          :class="{ 'is-solid': settings.disableFrostedGlass }"
          relative flex="~ gap-2 col" rounded="30px group-hover:25px" p-2
          overflow-hidden antialiased transform-gpu
        >
          <LiquidGlass
            class="popup-material"
            variant="popover"
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <span
            v-if="!settings.disableFrostedGlass"
            aria-hidden="true"
            class="settings-nav-hover-lens bew-glass-hover-lens"
            :style="navHoverLensStyle"
          />
          <span
            aria-hidden="true"
            class="settings-nav-lens bew-glass-lens-indicator bew-glass-control--tinted"
            :class="{ 'is-moving': navLensMoving }"
            :style="navLensStyle"
          />
          <li v-for="menuItem in settingsMenuItems" :key="menuItem.value" pos="relative" z="1">
            <a
              class="settings-nav-item bew-glass-control--pill"
              cursor-pointer w="40px group-hover:190px" h-40px
              flex items-center overflow-x-hidden
              :class="{
                'menu-item-activated': menuItem.value === activatedMenuItem,
                'menu-item-activated-fallback bew-glass-control--tinted': menuItem.value === activatedMenuItem && !navLensReady,
              }"
              @click="changeMenuItem(menuItem.value)"
            >
              <div
                v-show="menuItem.value !== activatedMenuItem"
                text="xl center" w-38px h-20px flex="~ shrink-0" justify-center
                :class="menuItem.icon"
              />
              <div
                v-show="menuItem.value === activatedMenuItem"
                text="xl center" w-38px h-20px flex="~ shrink-0" justify-center
                :class="menuItem.iconActivated"
              />
              <span shrink-0>{{ menuItem.title }}</span>
            </a>
          </li>
        </ul>
      </aside>

      <div
        class="settings-content"
        relative overflow-hidden w-full h-full
        rounded="$bew-radius" transform-gpu
      >
        <LiquidGlass
          variant="modal"
          z--1
          :disabled="settings.disableFrostedGlass"
          :reduced="settings.reduceFrostedGlassBlur"
        />
        <header
          class="settings-header"
          flex justify-between items-center w-full h-80px
          pos="fixed top-0 left-0" p="x-11"
          z-1 rounded="t-$bew-radius"
        >
          <!-- Mask -->
          <div
            class="settings-header-mask"
            pos="absolute top-0 left-0" w-inherit h-inherit pointer-events-none
            z--1 rounded-inherit transform-gpu
          />
          <div text="3xl" fw-bold>
            {{ title }}
          </div>
          <button
            ref="closeBtnRef"
            type="button"
            class="settings-close-btn bew-glass-control bew-glass-control--pill bew-glass-control--refracting"
            :style="closeBtnMotionStyle"
            text="!16px $bew-text-1 hover:$bew-theme-color" w="32px" h="32px" p-0
            flex="~ items-center justify-center shrink-0"
            cursor="pointer" box-border
            @click="handleClose"
          >
            <LiquidGlass
              variant="control"
              tier="micro"
              :can-melt="false"
              interactive
              :bevel="14"
              :strength="42"
              :disabled="settings.disableFrostedGlass"
              :reduced="settings.reduceFrostedGlassBlur"
            />
            <div relative z-1 i-ic-baseline-clear />
          </button>
        </header>
        <OverlayScrollbarsComponent
          ref="scrollbarRef"
          style="
            mask-image: linear-gradient(to bottom, transparent 0%, black 80px 30%);
            -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 80px 30%);
          "
          element="div" defer
          h-inherit
        >
          <main
            pos="absolute top-80px left-0" w-full min-h="[calc(100%-80px)]" p="x-12 b-10"
          >
            <!-- <div h-80px mt--8 /> -->

            <Transition name="page-fade">
              <Component :is="settingsMenu[activatedMenuItem as keyof typeof settingsMenu]" />
            </Transition>
          </main>
        </OverlayScrollbarsComponent>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.settings-scrim {
  animation: settings-scrim-fade-in var(--bew-glass-tempo-in) var(--bew-glass-ease) both;
  transition:
    opacity var(--bew-glass-tempo-out) var(--bew-glass-ease),
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

@keyframes settings-scrim-fade-in {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

#settings-window {
  animation: settings-window-enter var(--bew-glass-tempo-in) var(--bew-glass-spring-ease) both;
}

@keyframes settings-window-enter {
  from {
    opacity: 0;
    scale: 0.94;
  }

  to {
    opacity: 1;
    scale: 1;
  }
}

@mixin settings-jewel-pill {
  background-color: color-mix(in srgb, var(--bew-theme-color) 68%, transparent);
  background-image: radial-gradient(
      ellipse 84% 56% at var(--lens-light-x, 26%) var(--lens-light-y, 12%),
      rgb(255 255 255 / 56%) 0%,
      rgb(220 248 255 / 18%) 46%,
      transparent 76%
    ),
    linear-gradient(
      180deg,
      rgb(255 255 255 / 42%) 0%,
      rgb(224 248 255 / 10%) 34%,
      transparent 64%,
      rgb(0 0 0 / 16%) 100%
    );
  border: 1px solid rgb(255 255 255 / 40%);
  box-shadow:
    inset 0 1.25px 0.75px rgb(255 255 255 / 78%),
    inset 0 2px 6px -2px rgb(220 248 255 / 44%),
    inset 0 -1.5px 2.5px rgb(0 0 0 / 28%),
    inset 0 0 0 1.25px rgb(10 18 34 / 20%),
    0 6px 18px -6px color-mix(in srgb, var(--bew-theme-color) 56%, transparent);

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

.settings-navigation {
  transition:
    border-radius var(--bew-glass-tempo-in) var(--bew-glass-spring-ease),
    transform var(--bew-glass-tempo-in) var(--bew-glass-spring-ease);

  .settings-nav-hover-lens {
    border-radius: 9999px;
    z-index: 0;
  }

  &.is-solid .settings-nav-item:hover:not(.menu-item-activated) {
    background-color: var(--bew-glass-control-hover);
    border-color: var(--bew-border-color);
  }
}

.settings-nav-lens.bew-glass-lens-indicator.bew-glass-control--tinted {
  @include settings-jewel-pill;
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  box-sizing: border-box;

  &.is-moving {
    will-change: transform, width, height;
  }
}

.settings-nav-item {
  position: relative;
  box-sizing: border-box;
  border: 1px solid transparent;
  background-color: transparent;
  text-shadow: var(--bew-glass-text-shadow);
  transition:
    width var(--bew-glass-tempo-in) var(--bew-glass-ease),
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.menu-item-activated {
  color: #fff;
  text-shadow: 0 1px 2px rgb(0 0 0 / 28%);
}

.menu-item-activated-fallback.bew-glass-control--tinted {
  @include settings-jewel-pill;
}

.settings-header {
  text-shadow: var(--bew-glass-text-shadow);
}

.settings-content {
  isolation: isolate;
  background-color: transparent;
  box-shadow: var(--bew-shadow-4);
}

.settings-header-mask {
  background: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--bew-lens-tint-modal) 48%, transparent) 0%,
    transparent 100%
  );
}

.settings-close-btn {
  text-shadow: none;
  transition:
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

:host(.dark),
:root.dark {
  .settings-nav-lens.bew-glass-lens-indicator.bew-glass-control--tinted,
  .menu-item-activated-fallback.bew-glass-control--tinted {
    background-color: rgb(236 244 255 / 76%);
    background-image: radial-gradient(
        ellipse 84% 56% at var(--lens-light-x, 26%) var(--lens-light-y, 12%),
        rgb(255 255 255 / 96%) 0%,
        rgb(220 244 255 / 44%) 48%,
        transparent 78%
      ),
      linear-gradient(180deg, rgb(255 255 255 / 88%) 0%, rgb(230 240 252 / 64%) 54%, rgb(210 224 242 / 78%) 100%);
    border-color: rgb(255 255 255 / 86%);
    box-shadow:
      inset 0 1.5px 0.75px rgb(255 255 255 / 100%),
      inset 0 -2px 3px rgb(15 23 42 / 24%),
      inset 0 0 0 1.5px rgb(255 255 255 / 58%),
      0 6px 20px -4px rgb(255 255 255 / 38%),
      0 8px 20px -6px rgb(0 0 0 / 46%);
  }

  .menu-item-activated {
    color: #0b0d12;
    text-shadow: none;
  }
}

:host(.disable-frosted-glass),
:root.disable-frosted-glass {
  .settings-nav-hover-lens {
    display: none;
  }

  .settings-nav-item:hover:not(.menu-item-activated) {
    background-color: var(--bew-glass-control-hover);
    border-color: var(--bew-border-color);
  }

  .settings-nav-lens.bew-glass-lens-indicator.bew-glass-control--tinted,
  .menu-item-activated-fallback.bew-glass-control--tinted {
    background-color: var(--bew-theme-color-auto);
    background-image: none;
    border-color: transparent;
    box-shadow: none;

    &::after {
      display: none;
    }
  }

  .menu-item-activated {
    color: var(--bew-text-auto);
    text-shadow: none;
  }

  .settings-close-btn {
    transition:
      transform 220ms var(--bew-glass-spring-ease),
      background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      color var(--bew-glass-tempo-out) var(--bew-glass-ease);

    &:hover {
      background-color: var(--bew-glass-control-hover);
    }

    &:active {
      transform: scale(0.94);
    }
  }
}

@media (prefers-reduced-transparency: reduce) {
  .settings-nav-hover-lens {
    display: none;
  }

  .settings-nav-item:hover:not(.menu-item-activated) {
    background-color: var(--bew-glass-control-hover);
    border-color: var(--bew-border-color);
  }

  .settings-nav-lens.bew-glass-lens-indicator.bew-glass-control--tinted,
  .menu-item-activated-fallback.bew-glass-control--tinted {
    background-color: var(--bew-theme-color-auto);
    background-image: none;
    border-color: transparent;
    box-shadow: none;

    &::after {
      display: none;
    }
  }

  .menu-item-activated {
    color: var(--bew-text-auto);
    text-shadow: none;
  }
}
</style>
