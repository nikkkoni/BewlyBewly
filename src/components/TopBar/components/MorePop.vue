<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { getUserID } from '~/utils/main'

const { t } = useI18n()

const list = computed((): { name: string, url: string, icon: string }[] => [
  { name: t('topbar.notifications'), url: '//message.bilibili.com', icon: 'i-mingcute:notification-line' },
  { name: t('topbar.moments'), url: '//t.bilibili.com/', icon: 'i-tabler:windmill' },
  { name: t('topbar.favorites'), url: `//space.bilibili.com/${getUserID() ?? ''}/favlist`, icon: 'i-mingcute:star-line' },
  { name: t('topbar.history'), url: '//www.bilibili.com/history', icon: 'i-mingcute:time-line' },
  { name: t('topbar.watch_later'), url: '//www.bilibili.com/watchlater/#/list', icon: 'i-mingcute:carplay-line' },
  { name: t('topbar.creative_center'), url: '//member.bilibili.com/platform/home', icon: 'i-mingcute:bulb-line' },
])
</script>

<template>
  <div
    class="bew-glass-surface"
    h="[calc(100vh-100px)]" max-h-280px important-overflow-y-auto
    w="180px"
    p="3"
    rounded="$bew-radius"
    flex="~ col gap-1"
  >
    <ALink
      v-for="item in list"
      :key="item.name"
      :href="item.url"
      class="group popup-row"
      type="topBar"
      pos="relative"
      p="x-3 y-2"
      bg="hover:$bew-fill-2"
      hover:shadow="[var(--bew-shadow-edge-glow-1)]"
      rounded="10px"
      flex="~"
      items="center"
    >
      <i :class="item.icon" class="mr-3 shrink-0" text="$bew-text-2 group-hover:$bew-text-1" transition-colors duration-200 />
      <span class="flex-1">{{ item.name }}</span>
    </ALink>
  </div>
</template>

<style lang="scss" scoped>
.popup-row {
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease);
}
</style>
