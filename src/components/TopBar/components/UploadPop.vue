<script setup>
import { useI18n } from 'vue-i18n'

import { settings } from '~/logic'

const { t } = useI18n()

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
    p="3"
    min-w="120px"
    flex="~ col gap-1"
  >
    <LiquidGlass
      class="popup-material"
      variant="popover"
      :disabled="settings.disableFrostedGlass"
      :reduced="settings.reduceFrostedGlassBlur"
    />
    <a
      v-for="(item, index) in list"
      :key="index"
      class="upload-item group"
      :href="item.url"
      target="_blank"
      pos="relative"
      flex="~ items-center gap-2.5"
      p="x-3.5 y-2"
      bg="hover:$bew-fill-2"
      hover:shadow="[var(--bew-shadow-edge-glow-1)]"
      rounded="10px"
    >
      <i :class="item.icon" text="$bew-text-2 group-hover:$bew-text-1" transition-colors duration-200 />

      <div text-nowrap>{{ item.name }}</div>
    </a>
  </div>
</template>

<style lang="scss" scoped>
.upload-item {
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease);
}
</style>
