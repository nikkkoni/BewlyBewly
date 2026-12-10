<script lang="ts" setup>
defineProps<{
  modelValue: boolean
  label?: string
}>()

const model = defineModel()
</script>

<template>
  <label
    class="bew-switch" cursor="pointer" pointer="auto" inline-flex items-center
    gap-3
  >
    <span v-if="label">{{ label }}</span>
    <input
      v-model="model"
      class="bew-switch__input"
      type="checkbox"
      role="switch"
      :aria-checked="Boolean(model)"
    >
    <span class="bew-switch__track bew-glass-track">
      <span class="bew-switch__thumb bew-glass-lens-indicator" aria-hidden="true" />
    </span>
  </label>
</template>

<style lang="scss" scoped>
.bew-switch {
  --b-button-width: 50px;
  --b-button-height: 26px;
  --b-track-padding: 3px;
  --b-thumb-size: calc(var(--b-button-height) - var(--b-track-padding) * 2);
  --b-thumb-travel: calc(var(--b-button-width) - var(--b-track-padding) * 2 - var(--b-thumb-size));
  --b-thumb-stretch: 5px;
  --b-track-lip: rgb(255 255 255 / 44%);
  --b-thumb-bg: radial-gradient(
    85% 65% at 38% 24%,
    rgb(255 255 255 / 100%) 0%,
    rgb(245 248 253 / 95%) 68%,
    rgb(227 233 243 / 92%) 100%
  );
  --b-thumb-shadow: inset 0 1px 0.5px rgb(255 255 255 / 100%), inset 0 -1.25px 1.75px rgb(15 23 42 / 10%),
    inset 0 0 0 0.75px rgb(15 23 42 / 8%), 0 3px 9px -2px rgb(15 23 42 / 24%), 0 1px 2.5px rgb(15 23 42 / 14%);

  position: relative;
  user-select: none;
}

.bew-switch__input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  opacity: 0;
  pointer-events: none;

  &:focus-visible + .bew-switch__track {
    outline: 2px solid var(--bew-theme-color);
    outline-offset: 3px;
  }

  &:checked + .bew-switch__track {
    background-color: var(--bew-theme-color);
    background-image: linear-gradient(
      180deg,
      rgb(255 255 255 / 28%) 0%,
      rgb(255 255 255 / 4%) 52%,
      rgb(0 0 0 / 14%) 100%
    );
    box-shadow:
      inset 0 1px 2px rgb(0 0 0 / 24%),
      inset 0 -1px 1px rgb(255 255 255 / 26%),
      inset 0 0 0 1px color-mix(in srgb, var(--bew-theme-color) 74%, black 20%);

    .bew-switch__thumb {
      transform: translateX(var(--b-thumb-travel));
    }
  }
}

.bew-switch__track.bew-glass-track {
  position: relative;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  width: var(--b-button-width);
  height: var(--b-button-height);
  padding: var(--b-track-padding);
  box-shadow:
    var(--bew-glass-track-shadow),
    inset 0 -1px 0 var(--b-track-lip);
  transition:
    background-color var(--bew-glass-tempo-in) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.bew-switch__thumb.bew-glass-lens-indicator {
  display: block;
  width: var(--b-thumb-size);
  height: var(--b-thumb-size);
  background: var(--b-thumb-bg);
  box-shadow: var(--b-thumb-shadow);
  transform: translateX(0);
  will-change: transform, width;
  transition:
    transform 260ms cubic-bezier(0.22, 1.18, 0.36, 1),
    width 180ms var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.bew-switch:hover {
  .bew-switch__input:not(:checked) + .bew-switch__track {
    background-color: color-mix(in srgb, var(--bew-glass-track-bg) 72%, var(--bew-fill-2));
  }

  .bew-switch__input:checked + .bew-switch__track {
    background-color: color-mix(in srgb, var(--bew-theme-color) 88%, white 12%);
    box-shadow:
      inset 0 1px 2px rgb(0 0 0 / 22%),
      inset 0 -1px 1px rgb(255 255 255 / 30%),
      inset 0 0 0 1px color-mix(in srgb, var(--bew-theme-color) 76%, black 18%),
      0 0 12px -2px var(--bew-theme-color-50);
  }
}

.bew-switch:active {
  .bew-switch__input:not(:checked) + .bew-switch__track .bew-switch__thumb {
    width: calc(var(--b-thumb-size) + var(--b-thumb-stretch));
  }

  .bew-switch__input:checked + .bew-switch__track .bew-switch__thumb {
    width: calc(var(--b-thumb-size) + var(--b-thumb-stretch));
    transform: translateX(calc(var(--b-thumb-travel) - var(--b-thumb-stretch)));
  }
}

:host(.dark) .bew-switch,
:root.dark .bew-switch {
  --b-track-lip: rgb(255 255 255 / 12%);
  --b-thumb-bg: radial-gradient(
    85% 65% at 38% 24%,
    rgb(255 255 255 / 98%) 0%,
    rgb(236 241 249 / 90%) 70%,
    rgb(214 222 236 / 86%) 100%
  );
  --b-thumb-shadow: inset 0 1px 0.75px rgb(255 255 255 / 96%), inset 0 -1.25px 1.75px rgb(0 0 0 / 24%),
    inset 0 0 0 0.75px rgb(0 0 0 / 22%), 0 4px 12px -2px rgb(0 0 0 / 48%);
}

:host(.disable-frosted-glass) .bew-switch,
:root.disable-frosted-glass .bew-switch {
  --b-thumb-bg: #fff;

  .bew-switch__input:checked + .bew-switch__track {
    background-image: none;
  }
}

:host(.disable-shadow) .bew-switch,
:root.disable-shadow .bew-switch {
  --b-thumb-shadow: none;

  .bew-switch__track.bew-glass-track,
  .bew-switch__input:checked + .bew-switch__track,
  &:hover .bew-switch__input:checked + .bew-switch__track {
    box-shadow: inset 0 0 0 1px var(--bew-border-color);
  }

  .bew-switch__thumb.bew-glass-lens-indicator {
    border: 1px solid var(--bew-border-color);
    box-sizing: border-box;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bew-switch {
    --b-thumb-stretch: 0px;
  }
}
</style>
