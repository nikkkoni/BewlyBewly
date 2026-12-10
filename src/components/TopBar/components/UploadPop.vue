<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useSlidingGlassLens } from '~/composables/useGlassSpring'
import { settings } from '~/logic'

const { t } = useI18n()
const listRef = ref<HTMLElement | null>(null)
const { style: hoverLensStyle } = useSlidingGlassLens(listRef, '', {
  followHover: true,
  itemSelector: '.upload-item',
  hideWhenIdle: true,
  maxStretchX: 0.1,
  maxStretchY: 0.24,
})

const list = computed(() => {
  return [
    {
      name: t('topbar.upload_dropdown.article'),
      url: 'https://member.bilibili.com/platform/upload/text/apply',
      icon: 'i-solar:document-add-bold-duotone',
    },
    {
      name: t('topbar.upload_dropdown.music'),
      url: 'https://member.bilibili.com/platform/upload/audio/frame',
      icon: 'i-solar:music-notes-bold-duotone',
    },
    {
      name: t('topbar.upload_dropdown.sticker'),
      url: 'https://member.bilibili.com/platform/upload/sticker',
      icon: 'i-solar:sticker-smile-square-bold-duotone',
    },
    {
      name: t('topbar.upload_dropdown.video'),
      url: 'https://member.bilibili.com/platform/upload/video/frame',
      icon: 'i-solar:video-frame-bold-duotone',
    },
    {
      name: t('topbar.upload_dropdown.manager'),
      url: 'https://member.bilibili.com/platform/upload-manager/article',
      icon: 'i-solar:video-library-bold-duotone',
    },
  ]
})
</script>

<template>
  <div
    class="bew-glass-surface bew-refracting-popup"
    border="!0"
    rounded="$bew-radius"
    min-w="120px"
  >
    <LiquidGlass
      class="popup-material"
      variant="popover"
      :disabled="settings.disableFrostedGlass"
      :reduced="settings.reduceFrostedGlassBlur"
    />
    <div
      ref="listRef"
      class="popup-list"
      pos="relative"
      z="1"
      p="3"
      rounded="inherit"
      flex="~ col gap-1"
    >
      <span
        v-if="!settings.disableFrostedGlass"
        aria-hidden="true"
        class="bew-glass-hover-lens"
        :style="hoverLensStyle"
      />
      <a
        v-for="(item, index) in list"
        :key="index"
        class="upload-item group"
        :class="{ 'is-solid': settings.disableFrostedGlass }"
        :href="item.url"
        target="_blank"
        pos="relative"
        z="1"
        flex="~ items-center gap-2.5"
        p="x-3.5 y-2"
        rounded="10px"
      >
        <i :class="item.icon" text="$bew-text-2 group-hover:$bew-text-1" transition-colors duration-200 />

        <div text-nowrap>{{ item.name }}</div>
      </a>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.popup-list {
  text-shadow: var(--bew-glass-text-shadow);
}

.upload-item {
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &.is-solid:hover {
    background-color: var(--bew-fill-2);
  }
}

:host(.disable-frosted-glass),
:root.disable-frosted-glass {
  .bew-glass-hover-lens {
    display: none;
  }

  .upload-item:hover {
    background-color: var(--bew-fill-2);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-glass-hover-lens {
    display: none;
  }

  .upload-item:hover {
    background-color: var(--bew-fill-2);
  }
}
</style>
