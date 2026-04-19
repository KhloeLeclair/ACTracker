<script setup lang="ts">
import { Monitor, Moon, Sun } from "lucide-vue-next";
import { type ThemeMode, useTheme } from "@/composables/useTheme";

const { mode, isDark, setTheme } = useTheme();

const modes: { value: ThemeMode; label: string }[] = [
	{ value: "light", label: "Light" },
	{ value: "dark", label: "Dark" },
	{ value: "system", label: "System" },
];

function cycle() {
	const order: ThemeMode[] = ["system", "light", "dark"];
	const idx = order.indexOf(mode.value);
	setTheme(order[(idx + 1) % order.length]);
}
</script>

<template>
  <button
    class="theme-toggle"
    :title="`Theme: ${mode} (click to cycle)`"
    @click="cycle"
  >
    <Monitor v-if="mode === 'system'" :size="18" />
    <Sun v-else-if="!isDark" :size="18" />
    <Moon v-else :size="18" />
  </button>
</template>

<style scoped>
.theme-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: var(--radius-md);
  border: none;
  background: transparent;
  color: var(--accent-text-muted);
  cursor: pointer;
  transition: color 0.15s, background-color 0.15s;
}

.theme-toggle:hover {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}
</style>
