<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { authClient } from '@/lib/auth'
import { CATEGORY_GROUPS, CATEGORY_LABELS } from '@shared/constants'

const loggedIn = ref<boolean | null>(null)

onMounted(async () => {
  try {
    const res = await authClient.getSession()
    loggedIn.value = !!res.data
  } catch {
    loggedIn.value = false
  }
})
</script>

<template>
  <div class="home">
    <section class="hero">
      <h1>ACTracker</h1>
      <p>Track your Animal Crossing: New Horizons collection. Villagers, museum donations, DIY recipes, catalog items, and more.</p>
      <div class="hero-actions">
        <RouterLink v-if="loggedIn" to="/dashboard" class="btn btn-primary">View Dashboard</RouterLink>
        <RouterLink v-else-if="loggedIn === false" to="/login" class="btn btn-primary">Get Started</RouterLink>
      </div>
    </section>

    <section class="categories-overview">
      <h2>Track Everything</h2>
      <div class="category-groups">
        <div v-for="group in CATEGORY_GROUPS" :key="group.label" class="category-group">
          <h3>{{ group.label }}</h3>
          <ul>
            <li v-for="cat in group.categories" :key="cat">
              <RouterLink :to="`/collection/${cat}`">
                {{ CATEGORY_LABELS[cat] }}
              </RouterLink>
            </li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hero {
  text-align: center;
  padding: 4rem 1rem;
}

.hero h1 {
  font-size: 3rem;
  font-weight: 900;
  color: var(--accent-primary);
  margin-bottom: 0.75rem;
}

.hero p {
  font-size: 1.15rem;
  color: var(--accent-text-muted);
  max-width: 36rem;
  margin: 0 auto 2rem;
  line-height: 1.6;
}

.hero-actions {
  display: flex;
  gap: 1rem;
  justify-content: center;
}

.btn {
  display: inline-block;
  padding: 0.75rem 1.75rem;
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  font-weight: 700;
  font-size: 0.95rem;
  text-decoration: none;
  transition: transform 0.1s, box-shadow 0.15s;
}

.btn:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-md);
}

.btn-primary {
  background: var(--accent-primary);
  color: white;
}

.btn-secondary {
  background: var(--accent-surface);
  color: var(--accent-text);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 25%, transparent);
}

.categories-overview {
  padding: 2rem 0;
}

.categories-overview h2 {
  font-size: 1.75rem;
  font-weight: 800;
  text-align: center;
  margin-bottom: 2rem;
}

.category-groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 1.5rem;
}

.category-group {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.1));
  padding: 1.5rem;
}

.category-group h3 {
  font-size: 1rem;
  font-weight: 800;
  color: var(--accent-primary);
  margin-bottom: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-size: 0.8rem;
}

.category-group ul {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.category-group a {
  color: var(--accent-text);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9rem;
  padding: 0.3rem 0.5rem;
  border-radius: var(--radius-sm);
  transition: background-color 0.15s;
}

.category-group a:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}
</style>
