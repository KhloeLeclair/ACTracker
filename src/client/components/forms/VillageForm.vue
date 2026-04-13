<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import type { Hemisphere, NativeFruit } from '@shared/types'
import { Check, X } from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  initialName?: string
  initialHemisphere?: Hemisphere
  initialFruit?: NativeFruit | ''
  initialWeatherSeed?: string
  submitLabel?: string
  existingNames?: string[]
  loading?: boolean
}>(), {
  initialName: '',
  initialHemisphere: 'north',
  initialFruit: '',
  initialWeatherSeed: '',
  submitLabel: 'Create',
  existingNames: () => [],
  loading: false,
})

const emit = defineEmits<{
  submit: [payload: { name: string; hemisphere: Hemisphere; nativeFruit: NativeFruit | ''; weatherSeed: string }]
  cancel: []
}>()

const fruits: { value: NativeFruit; label: string }[] = [
  { value: 'apple', label: 'Apples' },
  { value: 'orange', label: 'Oranges' },
  { value: 'pear', label: 'Pears' },
  { value: 'peach', label: 'Peaches' },
  { value: 'cherry', label: 'Cherries' },
]

const name = ref(props.initialName)
const hemisphere = ref<Hemisphere>(props.initialHemisphere)
const fruit = ref<NativeFruit | ''>(props.initialFruit)
const weatherSeed = ref(props.initialWeatherSeed)

// Reset internal state when props change
watch(() => [props.initialName, props.initialHemisphere, props.initialFruit, props.initialWeatherSeed] as const, ([n, h, f, w]) => {
  name.value = n
  hemisphere.value = h
  fruit.value = f
  weatherSeed.value = w
})

const nameTaken = computed(() => {
  const trimmed = name.value.trim().toLowerCase()
  if (!trimmed) return false
  return props.existingNames.some(n => n.toLowerCase() === trimmed)
})

const valid = computed(() => name.value.trim().length > 0 && !nameTaken.value)

function handleSubmit() {
  if (!valid.value) return
  emit('submit', {
    name: name.value.trim(),
    hemisphere: hemisphere.value,
    nativeFruit: fruit.value,
    weatherSeed: weatherSeed.value,
  })
}
</script>

<template>
  <form @submit.prevent="handleSubmit">
    <div class="form-row">
      <label>
        <span>Island name</span>
        <input
          v-model="name"
          type="text"
          placeholder="e.g. Coral Isle"
          required
          class="form-input"
          :class="{ 'input-error': nameTaken }"
        />
        <span v-if="nameTaken" class="form-error">You already have a village with this name</span>
      </label>
    </div>
    <div class="form-row form-row-split">
      <label>
        <span>Hemisphere</span>
        <select v-model="hemisphere" class="form-input">
          <option value="north">Northern</option>
          <option value="south">Southern</option>
        </select>
      </label>
      <label>
        <span>Native fruit</span>
        <select v-model="fruit" class="form-input">
          <option value="">Not sure</option>
          <option v-for="f in fruits" :key="f.value" :value="f.value">{{ f.label }}</option>
        </select>
      </label>
    </div>
    <div class="form-row">
      <label>
        <span>Weather seed <span class="form-hint">(optional)</span></span>
        <input
          v-model="weatherSeed"
          type="text"
          inputmode="numeric"
          placeholder="e.g. 12345"
          class="form-input"
        />
      </label>
    </div>
    <div class="form-actions">
      <button type="submit" class="btn-save" :disabled="loading || !valid">
        <Check :size="14" />
        {{ submitLabel }}
      </button>
      <button type="button" class="btn-cancel" @click="emit('cancel')">
        <X :size="14" />
        Cancel
      </button>
    </div>
  </form>
</template>

<style scoped>
.form-row {
  margin-bottom: 0.75rem;
}

.form-row label span {
  display: block;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--accent-text-muted);
  margin-bottom: 0.3rem;
}

.form-row-split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.form-input {
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-md);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: 0.9rem;
  font-weight: 600;
  outline: none;
  transition: border-color 0.15s;
  box-sizing: border-box;
}

.form-input:focus {
  border-color: var(--accent-primary);
}

.form-input.input-error {
  border-color: var(--color-rose-500);
}

.form-error {
  color: var(--color-rose-500) !important;
  font-size: 0.7rem !important;
  font-weight: 600 !important;
  margin-top: 0.2rem;
}

.form-hint {
  font-weight: 500;
  color: var(--accent-text-muted);
  opacity: 0.7;
}

.form-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
}

.btn-save,
.btn-cancel {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  border: none;
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.8rem;
  padding: 0.4rem 0.8rem;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: filter 0.15s;
}

.btn-save {
  background: var(--accent-primary);
  color: white;
}

.btn-save:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-cancel {
  background: color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
  color: var(--accent-text-muted);
}
</style>
