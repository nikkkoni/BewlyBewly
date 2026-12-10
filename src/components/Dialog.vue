<script setup lang="ts">
import { onKeyStroke } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

import Button from '~/components/Button.vue'
import LiquidGlass from '~/components/LiquidGlass.vue'
import { useBewlyApp } from '~/composables/useAppProvider'
import { useGlassMotion } from '~/composables/useGlassSpring'
import { settings } from '~/logic'

const props = withDefaults(defineProps<{
  title?: string
  desc?: string
  center?: boolean
  frostedGlass?: boolean
  appendToBewlyBody?: boolean
  width?: string | number
  maxWidth?: string | number
  contentHeight?: string | number
  contentMaxHeight?: string | number
  showFooter?: boolean
  centerFooter?: boolean
  loading?: boolean
  preventCloseWhenLoading?: boolean
}>(), {
  preventCloseWhenLoading: true,
  frostedGlass: true,
  showFooter: true,
})

const emit = defineEmits(['close', 'confirm'])

onKeyStroke('Enter', (e: KeyboardEvent) => {
  e.preventDefault()
  if (!props.loading)
    handleConfirm()
})
onKeyStroke('Escape', (e: KeyboardEvent) => {
  e.preventDefault()
  if (props.loading && props.preventCloseWhenLoading)
    return
  handleClose()
})

const showShortcut = ref<boolean>(false)
const { mainAppRef } = useBewlyApp()
const showDialog = ref<boolean>(false)
const closeBtnRef = ref<HTMLButtonElement | null>(null)

const closeMotion = useGlassMotion(closeBtnRef, {
  hoverScale: 1.045,
  pressScale: 1.08,
  maxGrowPx: 6,
  hoverWobble: 0.032,
  pull: true,
})

const dialogWidth = computed(() => {
  return typeof props.width === 'number' ? `${props.width}px` : props.width || '400px'
})
const dialogMaxWidth = computed(() => {
  return typeof props.maxWidth === 'number' ? `${props.maxWidth}px` : props.maxWidth || 'unset'
})
const dialogContentHeight = computed(() => {
  return typeof props.contentHeight === 'number' ? `${props.contentHeight}px` : props.contentHeight || 'auto'
})
const dialogContentMaxHeight = computed(() => {
  return typeof props.contentMaxHeight === 'number' ? `${props.contentMaxHeight}px` : props.contentMaxHeight || 'auto'
})

onKeyStroke('Alt', (e: KeyboardEvent) => {
  e.preventDefault()
  showShortcut.value = true
}, { eventName: 'keydown' })
onKeyStroke('Alt', (e: KeyboardEvent) => {
  e.preventDefault()
  showShortcut.value = false
}, { eventName: 'keyup' })

onMounted(() => {
  showDialog.value = true
})

onBeforeUnmount(() => {
  handleClose()
})

function handleClose() {
  if (props.loading && props.preventCloseWhenLoading)
    return

  showDialog.value = false
  nextTick(() => {
    emit('close')
  })
}

function handleConfirm() {
  emit('confirm')
  if (!props.loading) {
    nextTick(() => {
      handleClose()
    })
  }
}
</script>

<template>
  <Teleport :to="mainAppRef" :disabled="!appendToBewlyBody">
    <Transition name="modal">
      <div
        v-if="showDialog"
        class="dialog"
        pos="fixed top-0 left-0" w-full h-full z-10002
        transform-gpu pointer-events-auto
      >
        <div
          class="dialog-scrim bew-glass-scrim"
          pos="absolute top-0 left-0" w-full h-full z-0
          @click="handleClose"
        />
        <div
          class="dialog-sheet"
          :class="frostedGlass ? 'bew-liquid-dialog' : 'bew-solid-dialog'"
          :style="{
            width: dialogWidth,
            maxWidth: dialogMaxWidth,
          }"
          pos="absolute top-1/2 left-1/2" rounded="$bew-radius"
          transform="translate--1/2" z-2
          antialiased
        >
          <LiquidGlass
            v-if="frostedGlass"
            variant="modal"
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <!-- loading masking -->
          <Transition name="fade">
            <div
              v-if="loading"
              pos="absolute top-0 left-0" w-full h-full rounded="$bew-radius"
              bg="white dark:black opacity-60 dark:opacity-60"
              flex="~ justify-center items-center"
              z-2
            >
              <div i-svg-spinners-ring-resize text="4xl" />
            </div>
          </Transition>

          <header
            pos="sticky top-0 left-0" w-full h-70px px-12 flex
            items-center justify-between
            rounded="t-$bew-radius" z-1
          >
            <div
              :style="{ textAlign: center ? 'center' : 'left' }"
              w-full
            >
              <slot name="title">
                <p text-xl fw-bold>
                  {{ title }}
                </p>
              </slot>
              <p text="sm $bew-text-2">
                <slot name="desc">
                  {{ desc }}
                </slot>
              </p>
            </div>

            <button
              ref="closeBtnRef"
              type="button"
              aria-label="Close"
              class="dialog-close bew-glass-control bew-glass-control--pill bew-glass-control--refracting"
              :style="closeMotion.style.value"
              text="!16px" w="32px" h="32px" p-0
              flex="~ items-center justify-center shrink-0"
              ml-8 cursor="pointer"
              box-border
              @click="handleClose"
            >
              <LiquidGlass
                class="dialog-close__glass"
                variant="control"
                tier="micro"
                :can-melt="false"
                interactive
                :bevel="14"
                :strength="42"
                :active="closeMotion.hovered.value || closeMotion.pressed.value"
                :disabled="settings.disableFrostedGlass"
                :reduced="settings.reduceFrostedGlassBlur"
              />
              <div class="dialog-close__icon" i-ic-baseline-clear />
            </button>
          </header>

          <main
            :style="{
              height: dialogContentHeight,
              maxHeight: dialogContentMaxHeight,
              paddingBottom: !showFooter ? '2rem' : '0.5rem',
            }"
            p="x-12 y-2" relative overflow="x-hidden y-overlay"
          >
            <!-- <div h-80px mt--8 /> -->
            <slot />
          </main>
          <footer
            v-if="showFooter"
            :style="{ justifyContent: centerFooter || center ? 'center' : 'flex-end' }"
            flex="~ gap-2" p="x-12 t-2 b-6"
          >
            <Button type="tertiary" @click="handleClose">
              <div>
                {{ $t('common.operation.cancel') }}
                <span
                  v-show="showShortcut"
                  text="xs $bew-text-2 lh-0" p="x-1" rounded-4px bg="$bew-fill-1"
                  border="1 $bew-border-color"
                  mix-blend-color-dodge
                >
                  ESC
                </span>
              </div>
            </Button>
            <Button type="primary" @click="handleConfirm">
              <div>
                {{ $t('common.operation.confirm') }}
                <span
                  v-show="showShortcut"
                  text="xs $bew-text-2 lh-0" p="x-1" rounded-4px bg="$bew-fill-1"
                  border="1 $bew-border-color"
                  mix-blend-color-dodge
                >
                  ENTER
                </span>
              </div>
            </Button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.bew-liquid-dialog {
  isolation: isolate;
  background-color: transparent;
  border: none;
  box-shadow: none;

  > :is(header, main) {
    text-shadow: var(--bew-glass-text-shadow);
  }

  > :is(main, footer) {
    position: relative;
    z-index: 1;
  }
}

.bew-solid-dialog {
  background-color: var(--bew-elevated-solid);
  border: 1px solid var(--bew-border-color);
  box-shadow: var(--bew-shadow-4);
}

.dialog-close.bew-glass-control.bew-glass-control--refracting {
  --dialog-close-hover-tint: rgb(255 255 255 / 22%);

  position: relative;
  isolation: isolate;
  color: var(--bew-text-1);
  background-color: transparent;
  background-image: none;
  border: 0;
  box-shadow: var(--bew-shadow-1);
  transition-property: background-color, border-color, box-shadow, color, opacity;

  > .dialog-close__glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
  }

  .dialog-close__icon {
    position: relative;
    z-index: 1;
  }

  &:hover {
    --bew-lens-tint: var(--dialog-close-hover-tint);
    color: var(--bew-theme-color);
  }
}

.modal-enter-active {
  transition: opacity var(--bew-glass-tempo-in) var(--bew-glass-ease);

  .dialog-sheet {
    transition: transform var(--bew-glass-tempo-in) var(--bew-glass-spring-ease);
  }
}

.modal-leave-active {
  transition: opacity var(--bew-glass-tempo-out) var(--bew-glass-ease);

  .dialog-sheet {
    transition: transform var(--bew-glass-tempo-out) var(--bew-glass-spring-ease);
  }
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
  transform: none;

  .dialog-sheet {
    transform: translate(-50%, -50%) scale(0.95);
  }
}

:host(.dark) .dialog-close.bew-glass-control.bew-glass-control--refracting,
:root.dark .dialog-close.bew-glass-control.bew-glass-control--refracting {
  --dialog-close-hover-tint: rgb(255 255 255 / 12%);
}

@mixin opaque-dialog {
  .bew-liquid-dialog > :is(header, main) {
    text-shadow: none;
  }

  .dialog-close.bew-glass-control.bew-glass-control--refracting {
    --bew-lens-tint: var(--bew-glass-control);
    background-color: var(--bew-glass-control);
    box-shadow: none;

    > .dialog-close__glass {
      box-shadow: none;

      :deep(.lens-backdrop) {
        background: var(--bew-glass-control);
      }
    }

    &:hover {
      --bew-lens-tint: var(--bew-glass-control-hover);
      background-color: var(--bew-glass-control-hover);

      > .dialog-close__glass :deep(.lens-backdrop) {
        background: var(--bew-glass-control-hover);
      }
    }
  }
}

:host(.disable-frosted-glass) .dialog,
:root.disable-frosted-glass .dialog {
  @include opaque-dialog;
}

:host(.disable-shadow) .dialog-close.bew-glass-control.bew-glass-control--refracting,
:root.disable-shadow .dialog-close.bew-glass-control.bew-glass-control--refracting {
  box-shadow: none;

  > .dialog-close__glass {
    box-shadow: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .dialog,
  :host(.dark) .dialog,
  :root.dark .dialog {
    @include opaque-dialog;
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .dialog,
  :host(.dark) .dialog,
  :root.dark .dialog {
    @include opaque-dialog;
  }
}

@media (prefers-reduced-motion: reduce) {
  .modal-enter-from .dialog-sheet,
  .modal-leave-to .dialog-sheet {
    transform: translate(-50%, -50%);
  }
}
</style>
