<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { getCachedSession } from "@/lib/auth";
import { type CategoryNode, getCollectionGroups, pathForNode } from "@/lib/collection-tree";

const loggedIn = ref<boolean | null>(null);

onMounted(async () => {
	try {
		const res = await getCachedSession();
		loggedIn.value = !!res.data;
	} catch {
		loggedIn.value = false;
	}
});

const collectionGroups = computed(() => getCollectionGroups());

function routeForNode(node: CategoryNode) {
	const segs = pathForNode(node);
	return {
		name: "collection-shortcut" as const,
		params: { top: segs[0] ?? "", mid: segs[1] ?? "", leaf: segs[2] ?? "" },
	};
}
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
      <h2 class="section-title">Track Everything</h2>
      <div class="category-groups">
        <div v-for="group in collectionGroups" :key="group.node.id" class="category-group">
          <RouterLink :to="routeForNode(group.node)"><h3>{{ group.node.label }}</h3></RouterLink>
          <ul>
            <li v-for="child in group.children" :key="child.node.id">
              <RouterLink :to="routeForNode(child.node)">
                {{ child.node.label }}
              </RouterLink>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <footer class="home-footer">
      <p>
        Not affiliated with Nintendo. Built on community work and research.
        <RouterLink to="/credits">Credits</RouterLink>.
      </p>
    </footer>
  </div>
</template>

<style scoped>
.hero {
  text-align: center;
  padding: 4rem var(--space-6);
}

.hero h1 {
  font-size: 3rem;
  font-weight: var(--weight-heavy);
  color: var(--accent-primary);
  margin-bottom: var(--space-5);
}

.hero p {
  font-size: 1.15rem;
  color: var(--accent-text-muted);
  max-width: 36rem;
  margin: 0 auto var(--space-9);
  line-height: 1.6;
}

.hero-actions {
  display: flex;
  gap: var(--space-6);
  justify-content: center;
}

.btn {
  display: inline-block;
  padding: var(--space-5) var(--space-8);
  border-radius: var(--radius-blob-subtle);
  font-weight: var(--weight-medium);
  font-size: var(--text-md);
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

.categories-overview {
  padding: var(--space-9) 0;
}

.categories-overview h2 {
  text-align: center;
  margin-bottom: var(--space-9);
}

.category-groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--space-8);
}

.category-group {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.1));
  padding: var(--space-8);
}

.category-group h3 {
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  color: var(--accent-primary);
  margin-bottom: var(--space-5);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-size: var(--text-sm);
}

.category-group ul {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.category-group a {
  color: var(--accent-text);
  text-decoration: none;
  font-weight: var(--weight-normal);
  font-size: var(--text-md);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
  transition: background-color 0.15s;
}

.category-group a:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.home-footer {
  text-align: center;
  padding: var(--space-9) var(--space-6) var(--space-8);
  color: var(--accent-text-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
}

.home-footer a {
  color: var(--accent-primary);
  text-decoration: none;
  font-weight: var(--weight-medium);
}

.home-footer a:hover {
  text-decoration: underline;
}
</style>
