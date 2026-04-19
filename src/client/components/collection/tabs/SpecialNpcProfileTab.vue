<script setup lang="ts">
import { enumLabel } from "@shared/enums";
import type { GameItem } from "@shared/types";
import { Cake } from "lucide-vue-next";
import { computed } from "vue";
import ItemLink from "../ItemLink.vue";

const props = defineProps<{ item: GameItem }>();

interface ItemRef {
	id: string | null;
	name: string;
	image: string | null;
	variation?: string | null;
}

interface SpecialNpcData {
	gender?: number | null;
	gender_asia?: number | null;
	hobby?: number | null;
	birthday?: { month: number; day: number } | null;
	umbrella?: ItemRef | null;
	umbrella_hhp?: ItemRef | null;
	photo?: ItemRef | null;
	poster?: ItemRef | null;
	name_color?: string | null;
	bubble_color?: string | null;
	description?: string | null;
	appearances?: string[];
}

const data = computed<SpecialNpcData>(() => (props.item.data ?? {}) as SpecialNpcData);

const gender = computed(() => enumLabel("VillagerGender", data.value.gender));
const genderAsia = computed(() => enumLabel("VillagerGender", data.value.gender_asia));
const hobby = computed(() => enumLabel("Hobby", data.value.hobby));

const MONTH_NAMES = [
	"January", "February", "March", "April", "May", "June",
	"July", "August", "September", "October", "November", "December",
];
const birthday = computed(() => {
	const b = data.value.birthday;
	if (!b) return null;
	return `${MONTH_NAMES[b.month - 1]} ${b.day}`;
});

const umbrella = computed(() => data.value.umbrella ?? null);
const umbrellaHhp = computed(() => data.value.umbrella_hhp ?? null);
const photo = computed(() => data.value.photo ?? null);
const poster = computed(() => data.value.poster ?? null);
</script>

<template>
  <div class="special-npc-profile">
    <!-- Identity strip: compact chip row, same aesthetic as villagers so
         special NPCs don't read as a second-class detail card. -->
    <section v-if="gender || hobby || birthday" class="identity-strip">
      <span v-if="birthday" class="chip birthday">
        <Cake :size="12" />
        {{ birthday }}
      </span>
      <span v-if="gender" class="chip">{{ gender }}</span>
      <span v-if="genderAsia && genderAsia !== gender" class="chip muted">
        {{ genderAsia }} (Asia)
      </span>
      <span v-if="hobby" class="chip hobby">{{ hobby }}</span>
    </section>

    <!-- Nookipedia description, treated as a highlight block to match the
         villager card's favorite-saying quote treatment. -->
    <blockquote v-if="data.description" class="quote">
      {{ data.description }}
    </blockquote>

    <!-- Default umbrella (and HHP variant, when different). -->
    <section v-if="umbrella || umbrellaHhp" class="defaults">
      <h3>Default Look</h3>
      <dl>
        <template v-if="umbrella">
          <dt>Umbrella</dt>
          <dd>
            <ItemLink :id="umbrella.id" :name="umbrella.name" :image="umbrella.image" />
          </dd>
        </template>
        <template v-if="umbrellaHhp">
          <dt>Umbrella (HHP)</dt>
          <dd>
            <ItemLink :id="umbrellaHhp.id" :name="umbrellaHhp.name" :image="umbrellaHhp.image" />
          </dd>
        </template>
      </dl>
    </section>

    <!-- Reward photo + matching poster, when the NPC has them in the catalog.
         Same shape as the villager card's Related Items so drill-downs behave
         identically across categories. -->
    <section v-if="photo || poster" class="related">
      <h3>Related Items</h3>
      <dl>
        <template v-if="photo">
          <dt>Photo</dt>
          <dd>
            <ItemLink :id="photo.id" :name="photo.name" :image="photo.image" />
          </dd>
        </template>
        <template v-if="poster">
          <dt>Poster</dt>
          <dd>
            <ItemLink :id="poster.id" :name="poster.name" :image="poster.image" />
          </dd>
        </template>
      </dl>
    </section>

    <section v-if="data.appearances?.length" class="appearances">
      <h3>Appearances</h3>
      <ul>
        <li v-for="a in data.appearances" :key="a">{{ a }}</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.special-npc-profile {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

section h3 {
  margin: 0 0 var(--space-3);
  font-size: var(--text-base);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
}

.identity-strip {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 24%, transparent);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.chip.hobby {
  background: color-mix(in srgb, var(--accent-primary) 22%, transparent);
  font-weight: var(--weight-semibold);
}

.chip.muted {
  opacity: 0.7;
}

.quote {
  margin: 0;
  padding: var(--space-4) var(--space-5);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  border-left: 3px solid var(--accent-primary);
  border-radius: var(--radius-blob-xs);
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--accent-text);
}

dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--space-2) var(--space-5);
  margin: 0;
  font-size: var(--text-sm);
}

dt {
  color: var(--accent-text-muted);
  font-weight: var(--weight-medium);
}

dd {
  margin: 0;
  color: var(--accent-text);
}

.appearances ul {
  margin: 0;
  padding-left: var(--space-5);
  font-size: var(--text-sm);
  color: var(--accent-text);
}

.appearances li {
  margin-bottom: var(--space-1);
}
</style>
