<script setup lang="ts">
import { computed } from 'vue'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap blob-subtle font-bold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer font-[family-name:var(--font-sans)]',
  {
    variants: {
      variant: {
        default: 'bg-[var(--accent-primary)] text-white hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)]',
        secondary: 'bg-[var(--accent-surface)] text-[var(--accent-text)] border-2 border-[color-mix(in_srgb,var(--accent-primary)_25%,transparent)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)]',
        outline: 'border-2 border-[var(--accent-primary)] text-[var(--accent-primary)] hover:bg-[color-mix(in_srgb,var(--accent-primary)_8%,transparent)]',
        ghost: 'text-[var(--accent-text-muted)] hover:text-[var(--accent-primary)] hover:bg-[color-mix(in_srgb,var(--accent-primary)_8%,transparent)]',
        destructive: 'bg-[var(--color-rose-500)] text-white hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)]',
      },
      size: {
        default: 'px-6 py-2.5 text-sm',
        sm: 'px-4 py-1.5 text-xs',
        lg: 'px-8 py-3 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

type ButtonVariants = VariantProps<typeof buttonVariants>

const props = withDefaults(defineProps<{
  variant?: NonNullable<ButtonVariants['variant']>
  size?: NonNullable<ButtonVariants['size']>
  as?: string
  class?: string
}>(), {
  variant: 'default',
  size: 'default',
  as: 'button',
})

const classes = computed(() => cn(buttonVariants({ variant: props.variant, size: props.size }), props.class))
</script>

<template>
  <component :is="as" :class="classes">
    <slot />
  </component>
</template>
