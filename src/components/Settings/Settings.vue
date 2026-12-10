<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'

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
})

onMounted(() => {
  setCurrentTitle()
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
          class="settings-navigation bew-refracting-popup"
          relative flex="~ gap-2 col" rounded="30px group-hover:25px" p-2
          scale="group-hover:105" overflow-hidden antialiased transform-gpu
        >
          <LiquidGlass
            class="popup-material"
            variant="popover"
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <li v-for="menuItem in settingsMenuItems" :key="menuItem.value">
            <a
              class="settings-nav-item bew-glass-control--pill"
              cursor-pointer w="40px group-hover:190px" h-40px
              flex items-center overflow-x-hidden
              :class="{ 'menu-item-activated bew-glass-control--tinted': menuItem.value === activatedMenuItem }"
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
          flex justify-between items-center w-full h-80px
          pos="fixed top-0 left-0" p="x-11"
          z-1 rounded="t-$bew-radius"
          style="
            text-shadow: 0 0 10px var(--bew-elevated-solid), 0 0 15px var(--bew-elevated-solid)
          "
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
            type="button"
            class="settings-close-btn bew-glass-control bew-glass-control--pill"
            text="!16px $bew-text-1 hover:$bew-theme-color" w="32px" h="32px" p-0
            flex="~ items-center justify-center shrink-0"
            cursor="pointer" box-border
            @click="handleClose"
          >
            <div i-ic-baseline-clear />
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

.settings-navigation {
  transition:
    border-radius var(--bew-glass-tempo-in) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-in) var(--bew-glass-ease);
}

.settings-nav-item {
  box-sizing: border-box;
  transition:
    width var(--bew-glass-tempo-in) var(--bew-glass-ease),
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &:not(.menu-item-activated) {
    border: 1px solid transparent;
  }

  &:hover:not(.menu-item-activated) {
    background-color: color-mix(in srgb, var(--bew-glass-control-hover) 58%, transparent);
    border-color: var(--bew-glass-border);
    box-shadow: var(--bew-shadow-edge-glow-1);
  }
}

.menu-item-activated {
  --uno: "text-$bew-text-auto bg-$bew-theme-color-auto";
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
  &:hover {
    background-color: var(--bew-glass-control-hover);
  }

  &:active {
    transform: scale(0.94);
  }
}
</style>
