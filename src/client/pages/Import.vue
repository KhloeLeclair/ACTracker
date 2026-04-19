<script setup lang="ts">
import { CATEGORY_LABELS } from "@shared/constants";
import { type ItemCategory, type Village } from "@shared/types";
import {
	AlertCircle,
	AlertTriangle,
	BookOpen,
	Check,
	FileCheck,
	Landmark,
	MapPin,
	Package,
	Plus,
	Smile,
	Upload,
	Users,
} from "lucide-vue-next";
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import PatternFlag from "@/components/ui/PatternFlag.vue";
import { collections as collectionsApi, turnips as turnipsApi } from "@/lib/api";
import {
	collectFilesFromDrop,
	collectFilesFromInput,
	type ImportResult,
	importSaveFiles,
} from "@/lib/save";
import { type MappedImportResult, type MappedItem, mapImportResult } from "@/lib/save/mapping";
import { useTurnipsStore } from "@/stores/turnips";
import { useVillageStore } from "@/stores/village";

const router = useRouter();
const villageStore = useVillageStore();
const turnipsStore = useTurnipsStore();

const isDragging = ref(false);
const loading = ref(false);
const loadingStatus = ref("");
const error = ref<string | null>(null);
const result = ref<ImportResult | null>(null);
const mapped = ref<MappedImportResult | null>(null);

// Apply flow state
const step = ref<"parse" | "select-village" | "diff" | "applying" | "done">("parse");
const selectedVillageId = ref<string | null>(null);
const createNewMode = ref(false); // true = creating a new village on apply
const updateMetadata = ref(true); // update village metadata from save
const existingEntries = ref<Set<string>>(new Set());
const applying = ref(false);
const applyProgress = ref("");

// Matching village by name
const matchingVillage = computed(() => {
	if (!result.value?.island) return null;
	const islandName = result.value.island.name.toLowerCase();
	return villageStore.villages.find((v) => v.name.toLowerCase() === islandName) ?? null;
});

// Generate a unique village name (avoid collisions)
function uniqueVillageName(baseName: string): string {
	const existing = new Set(villageStore.villages.map((v) => v.name.toLowerCase()));
	if (!existing.has(baseName.toLowerCase())) return baseName;
	let i = 2;
	while (existing.has(`${baseName} (${i})`.toLowerCase())) i++;
	return `${baseName} (${i})`;
}

const newVillageName = computed(() => {
	if (!result.value?.island) return "";
	return uniqueVillageName(result.value.island.name);
});

async function handleFiles(files: Map<string, Uint8Array>) {
	loading.value = true;
	loadingStatus.value = "Decrypting and parsing...";
	error.value = null;
	result.value = null;
	mapped.value = null;
	step.value = "parse";
	createNewMode.value = false;
	updateMetadata.value = true;

	try {
		const importResult = await importSaveFiles(files);
		result.value = importResult;

		loadingStatus.value = "Mapping items to database...";
		mapped.value = await mapImportResult(importResult.save, importResult.player);
		step.value = "select-village";

		// Auto-select matching village
		if (matchingVillage.value) {
			selectedVillageId.value = matchingVillage.value.id;
		}
	} catch (err: any) {
		error.value = err.message ?? "Failed to parse save files";
		console.error("Import error:", err);
	} finally {
		loading.value = false;
		loadingStatus.value = "";
	}
}

// Village selection
function selectVillage(villageId: string) {
	selectedVillageId.value = villageId;
	createNewMode.value = false;
}

function selectCreateNew() {
	selectedVillageId.value = null;
	createNewMode.value = true;
}

const hasSelection = computed(() => selectedVillageId.value !== null || createNewMode.value);

async function proceedToDiff() {
	if (!hasSelection.value) return;
	loading.value = true;
	loadingStatus.value = "Loading existing collection...";

	try {
		if (createNewMode.value) {
			// New village — empty collection
			existingEntries.value = new Set();
		} else {
			const entries = await collectionsApi.list(selectedVillageId.value!);
			existingEntries.value = new Set(entries.map((e) => `${e.category}:${e.itemId}`));
		}
		step.value = "diff";
	} catch (err: any) {
		error.value = "Failed to load existing collection";
	} finally {
		loading.value = false;
		loadingStatus.value = "";
	}
}

// Diff computations
interface DiffEntry {
	category: string;
	itemId: string;
	itemName: string;
	status: string;
	isNew: boolean;
	metadata?: Record<string, unknown>;
}

// Status to assign based on category and source
function statusForImport(
	category: string,
	source: "villager" | "museum" | "recipe" | "catalog" | "reaction",
): string {
	if (source === "villager") return "current";
	if (source === "museum") return "donated";
	if (source === "recipe") return "learned";
	if (source === "reaction") return "learned";
	// Catalog items
	switch (category) {
		case "bug":
		case "fish":
		case "sea_creature":
			return "caught";
		case "fossil":
			return "found";
		case "art":
			return "owned";
		case "song":
		case "gyroid":
		case "tool":
		case "photo":
		case "poster":
			return "owned";
		case "furniture":
		case "clothing":
		case "wallpaper":
		case "flooring":
		case "rug":
			return "owned";
		default:
			return "owned";
	}
}

const diffEntries = computed((): DiffEntry[] => {
	if (!mapped.value) return [];
	const entries: DiffEntry[] = [];
	const seen = new Set<string>();

	function add(
		items: MappedItem[],
		source: "villager" | "museum" | "recipe" | "catalog" | "reaction",
	) {
		for (const item of items) {
			const key = `${item.category}:${item.id}`;
			if (seen.has(key)) continue;
			seen.add(key);

			const status = statusForImport(item.category, source);

			// Museum donations upgrade: if already in catalog as 'owned'/'caught', museum sets 'donated'
			const existingKey = existingEntries.value.has(key);

			entries.push({
				category: item.category,
				itemId: item.id,
				itemName: item.name,
				status,
				isNew: !existingKey,
			});
		}
	}

	add(mapped.value.villagers, "villager");
	add(mapped.value.museumDonations, "museum");
	add(mapped.value.recipesKnown, "recipe");
	add(mapped.value.catalogItems, "catalog");
	add(mapped.value.reactions, "reaction");

	// Achievements with tier metadata
	for (const ach of mapped.value.achievements) {
		const key = `achievement:${ach.id}`;
		if (seen.has(key)) continue;
		seen.add(key);

		const isComplete = ach.tiersCompleted >= ach.totalTiers;
		const isNonSequential =
			ach.completedTiers.length > 0 &&
			ach.completedTiers.some((t, i) => i > 0 && t !== ach.completedTiers[i - 1] + 1);

		entries.push({
			category: "achievement",
			itemId: ach.id,
			itemName: `${ach.name} (${ach.tiersCompleted}/${ach.totalTiers} tiers)`,
			status: isComplete ? "completed" : "in_progress",
			isNew: !existingEntries.value.has(key),
			metadata: isNonSequential
				? { tier: ach.tiersCompleted, completedTiers: ach.completedTiers }
				: { tier: ach.tiersCompleted },
		});
	}

	return entries;
});

const newEntries = computed(() => diffEntries.value.filter((e) => e.isNew));
const existingCount = computed(() => diffEntries.value.filter((e) => !e.isNew).length);

/** What the apply flow will actually do for the current selection. Drives the
 *  apply button's label, disabled state, and the final "import complete"
 *  summary. Collection items aren't the only actionable thing — metadata
 *  updates (hemisphere / fruit / weather seed / flag) and turnip imports can
 *  still be useful even when every collected item is already tracked. */
const applyActions = computed(() => {
	const hasNewItems = newEntries.value.length > 0;
	const hasMetadata =
		!createNewMode.value &&
		updateMetadata.value &&
		!!result.value?.island &&
		!!selectedVillageId.value;
	const hasTurnips = !!result.value?.turnips;
	const creating = createNewMode.value;
	return {
		hasNewItems,
		hasMetadata,
		hasTurnips,
		creating,
		canApply: hasNewItems || hasMetadata || hasTurnips || creating,
	};
});

const applyButtonLabel = computed(() => {
	const a = applyActions.value;
	if (a.creating) {
		return a.hasNewItems
			? `Create Village with ${newEntries.value.length} Items`
			: "Create Village";
	}
	if (a.hasNewItems) return `Apply ${newEntries.value.length} Changes`;
	if (a.hasMetadata && a.hasTurnips) return "Update Metadata & Turnips";
	if (a.hasMetadata) return "Update Village Metadata";
	if (a.hasTurnips) return "Import Turnip Prices";
	return "Apply";
});

/** Human-readable summary of what applyToVillage() just did. */
const doneSummary = computed(() => {
	const parts: string[] = [];
	if (newEntries.value.length > 0) {
		parts.push(
			`${newEntries.value.length} item${newEntries.value.length === 1 ? "" : "s"} added`,
		);
	}
	if (applyActions.value.hasMetadata) parts.push("village metadata updated");
	if (applyActions.value.hasTurnips) parts.push("turnip prices imported");
	if (parts.length === 0) return "Nothing to import.";
	return `${parts.join(", ")}.`;
});

const diffCategories = computed(() => {
	const cats = new Map<string, DiffEntry[]>();
	for (const entry of newEntries.value) {
		if (!cats.has(entry.category)) cats.set(entry.category, []);
		cats.get(entry.category)!.push(entry);
	}
	return [...cats.entries()].sort(([a], [b]) => a.localeCompare(b));
});

// Apply
async function applyToVillage() {
	if (!hasSelection.value || !applyActions.value.canApply) return;
	applying.value = true;
	step.value = "applying";

	try {
		const island = result.value?.island;

		// Create new village if needed
		if (createNewMode.value && island) {
			applyProgress.value = "Creating village...";
			const village = await villageStore.createVillage({
				name: newVillageName.value,
				hemisphere: island.hemisphere,
				nativeFruit: island.nativeFruit as any,
				weatherSeed: island.weatherSeed,
				flagPattern: island.flagPattern ?? undefined,
			});
			selectedVillageId.value = village.id;
		}

		// Update existing village metadata if requested
		if (!createNewMode.value && updateMetadata.value && selectedVillageId.value && island) {
			applyProgress.value = "Updating village metadata...";
			await villageStore.updateVillage(selectedVillageId.value, {
				hemisphere: island.hemisphere,
				nativeFruit: island.nativeFruit as any,
				weatherSeed: island.weatherSeed,
				flagPattern: island.flagPattern ?? undefined,
			});
		}

		// Upsert turnip data for the save's week. Derive previousPattern by
		// looking up the prior Sunday's row for this village — the save struct
		// doesn't store it. If the prior week isn't in our DB yet, prev stays
		// null (manual users get the same fallback).
		const turnipImport = result.value?.turnips;
		if (turnipImport && selectedVillageId.value) {
			applyProgress.value = "Saving turnip prices...";
			try {
				// Parse YYYY-MM-DD as local time, not UTC, so the day shift lands on
				// the right Sunday regardless of timezone.
				const [py, pm, pd] = turnipImport.weekStart.split("-").map(Number);
				const prevSundayDate = new Date(py!, (pm ?? 1) - 1, pd ?? 1);
				prevSundayDate.setDate(prevSundayDate.getDate() - 7);
				const prevWeekStart = `${prevSundayDate.getFullYear()}-${String(prevSundayDate.getMonth() + 1).padStart(2, "0")}-${String(prevSundayDate.getDate()).padStart(2, "0")}`;
				let previousPattern: 0 | 1 | 2 | 3 | null = null;
				try {
					const prev = await turnipsApi.get(selectedVillageId.value, prevWeekStart);
					previousPattern = prev.pattern;
				} catch {
					// 404 is expected if no prior week recorded
				}
				await turnipsApi.upsert(selectedVillageId.value, {
					weekStart: turnipImport.weekStart,
					buyPrice: turnipImport.buyPrice,
					sellPrices: turnipImport.sellPrices,
					pattern: turnipImport.pattern,
					previousPattern,
					source: "save",
				});
				turnipsStore.invalidate(selectedVillageId.value, turnipImport.weekStart);
			} catch (err) {
				// Don't fail the whole import if turnip save fails — just log.
				console.warn("Turnip upsert failed:", err);
			}
		}

		// Apply collection entries in batches (server batches SQL internally)
		const batchSize = 500;
		const entries = newEntries.value;
		for (let i = 0; i < entries.length; i += batchSize) {
			const batch = entries.slice(i, i + batchSize);
			applyProgress.value = `Applying ${Math.min(i + batchSize, entries.length)} / ${entries.length} items...`;

			await collectionsApi.bulkSet(
				selectedVillageId.value!,
				batch.map((e) => ({
					category: e.category as any,
					itemId: e.itemId,
					status: e.status as any,
					...(e.metadata && { metadata: e.metadata }),
				})),
			);
		}

		step.value = "done";
	} catch (err: any) {
		error.value = `Failed to apply changes: ${err.message ?? ""}`;
		step.value = "diff";
	} finally {
		applying.value = false;
		applyProgress.value = "";
	}
}

async function onDrop(e: DragEvent) {
	isDragging.value = false;
	if (!e.dataTransfer) return;

	try {
		const files = await collectFilesFromDrop(e.dataTransfer);
		if (files.size > 0) handleFiles(files);
	} catch (err: any) {
		error.value = err.message ?? "Failed to read dropped files";
	}
}

function onDragOver(_e: DragEvent) {
	isDragging.value = true;
}

function onDragLeave() {
	isDragging.value = false;
}

async function onFileSelect(e: Event) {
	const input = e.target as HTMLInputElement;
	if (input.files && input.files.length > 0) {
		const files = await collectFilesFromInput(input.files);
		handleFiles(files);
	}
}
</script>

<template>
  <div class="import-page">
    <h1 class="page-title">Import Save File</h1>
    <p class="subtitle">
      Drop your decrypted AC:NH save folder to automatically detect your collection progress.
    </p>

    <!-- Drop zone -->
    <div
      class="drop-zone"
      :class="{ dragging: isDragging, loading, 'has-result': !!result }"
      @drop.prevent="onDrop"
      @dragover.prevent="onDragOver"
      @dragleave="onDragLeave"
    >
      <template v-if="loading">
        <div class="drop-zone-content">
          <div class="spinner" />
          <span>{{ loadingStatus }}</span>
        </div>
      </template>
      <template v-else-if="!result">
        <div class="drop-zone-content">
          <Upload :size="32" class="drop-icon" />
          <span class="drop-text">
            Drag your save folder here
          </span>
          <span class="drop-hint">
            Needs main.dat, mainHeader.dat, and Villager0/personal.dat + personalHeader.dat
          </span>
          <label class="browse-btn">
            <input
              type="file"
              multiple
              webkitdirectory
              @change="onFileSelect"
              class="file-input"
            />
            Or browse for folder
          </label>
        </div>
      </template>
    </div>

    <!-- Error -->
    <div v-if="error" class="error-card">
      <AlertCircle :size="16" />
      <span>{{ error }}</span>
    </div>

    <!-- Results -->
    <div v-if="result" class="results">
      <div class="result-header">
        <FileCheck :size="20" />
        <h2 class="section-title">Save Parsed Successfully</h2>
        <span class="version-badge">{{ result.save.versionString }}</span>
      </div>

      <!-- Island info -->
      <div v-if="result.island" class="island-info-card">
        <PatternFlag
          v-if="result.island.flagPattern"
          :pattern="result.island.flagPattern"
        />
        <div>
          <h3>{{ result.island.name }}</h3>
          <div class="island-details">
            <span>{{ result.island.hemisphere === 'north' ? 'Northern' : 'Southern' }} hemisphere</span>
            <span v-if="result.island.nativeFruit">{{ result.island.nativeFruit }}</span>
            <span>Seed: {{ result.island.weatherSeed }}</span>
          </div>
        </div>
      </div>

      <!-- Mapped results -->
      <template v-if="mapped">
        <div class="result-grid">
          <div class="result-card">
            <Users :size="20" />
            <div class="result-card-info">
              <span class="result-count">{{ mapped.villagers.length }}</span>
              <span class="result-label text-meta">Villagers</span>
              <span v-if="mapped.villagers.length > 0" class="result-names">
                {{ mapped.villagers.map(v => v.name).join(', ') }}
              </span>
            </div>
          </div>
          <div class="result-card">
            <Landmark :size="20" />
            <div class="result-card-info">
              <span class="result-count">{{ mapped.museumDonations.length }}</span>
              <span class="result-label text-meta">Museum Donations</span>
              <span v-if="mapped.unmappedMuseum.length > 0" class="result-unmapped">
                +{{ mapped.unmappedMuseum.length }} unmapped
              </span>
            </div>
          </div>
          <div class="result-card">
            <BookOpen :size="20" />
            <div class="result-card-info">
              <span class="result-count">{{ mapped.recipesKnown.length }}</span>
              <span class="result-label text-meta">Recipes Known</span>
              <span v-if="mapped.unmappedRecipes.length > 0" class="result-unmapped">
                +{{ mapped.unmappedRecipes.length }} unmapped
              </span>
            </div>
          </div>
          <div class="result-card">
            <Package :size="20" />
            <div class="result-card-info">
              <span class="result-count">{{ mapped.catalogItems.length.toLocaleString() }}</span>
              <span class="result-label text-meta">Catalog Items</span>
              <span v-if="mapped.unmappedCatalog.length > 0" class="result-unmapped">
                +{{ mapped.unmappedCatalog.length.toLocaleString() }} unmapped
              </span>
            </div>
          </div>
          <div class="result-card">
            <Smile :size="20" />
            <div class="result-card-info">
              <span class="result-count">{{ mapped.reactions.length }}</span>
              <span class="result-label text-meta">Reactions</span>
            </div>
          </div>
          <div class="result-card">
            <div class="result-card-info">
              <span class="result-count">{{ mapped.achievements.length }}</span>
              <span class="result-label text-meta">Achievements</span>
            </div>
          </div>
        </div>

        <div v-if="mapped.unmappedMuseum.length > 0 || mapped.unmappedRecipes.length > 0 || mapped.unmappedCatalog.length > 0" class="unmapped-note">
          <AlertTriangle :size="14" />
          <span>Some save IDs couldn't be matched to our database. This is normal for unused or internal-only items.</span>
        </div>
      </template>

      <!-- Raw counts (fallback while mapping) -->
      <template v-else>
        <div class="result-grid">
          <div class="result-card">
            <span class="result-label text-meta">Processing...</span>
          </div>
        </div>
      </template>

      <!-- Village selection -->
      <div v-if="step === 'select-village'" class="apply-section">
        <h3>Apply to Village</h3>
        <p class="apply-note">Choose a village to apply this save data to, or create a new one.</p>

        <div v-if="villageStore.villages.length > 0" class="village-select-list">
          <button
            v-for="village in villageStore.villages"
            :key="village.id"
            class="village-select-btn"
            :class="{
              selected: selectedVillageId === village.id && !createNewMode,
              match: matchingVillage?.id === village.id,
            }"
            @click="selectVillage(village.id)"
          >
            <MapPin :size="14" />
            <span class="village-select-name">{{ village.name }}</span>
            <span v-if="matchingVillage?.id === village.id" class="match-badge">Name match</span>
            <Check v-if="selectedVillageId === village.id && !createNewMode" :size="14" class="select-check" />
          </button>
        </div>

        <button
          class="village-select-btn create-btn"
          :class="{ selected: createNewMode }"
          @click="selectCreateNew"
        >
          <Plus :size="14" />
          <span>Create "{{ newVillageName }}" as new village</span>
          <Check v-if="createNewMode" :size="14" class="select-check" />
        </button>

        <div class="apply-actions">
          <button
            class="ac-btn ac-btn--primary"
            :disabled="!hasSelection"
            @click="proceedToDiff"
          >
            Next: Review Changes
          </button>
          <button class="ac-btn ac-btn--outline" @click="result = null; mapped = null; error = null; step = 'parse'">
            Start Over
          </button>
        </div>
      </div>

      <!-- Diff view -->
      <div v-else-if="step === 'diff'" class="apply-section">
        <h3>Review Changes</h3>
        <p class="apply-note">
          <template v-if="createNewMode">
            A new village "{{ newVillageName }}" will be created with <strong>{{ newEntries.length }}</strong> items.
          </template>
          <template v-else>
            <strong>{{ newEntries.length }}</strong> new items will be added.
            <strong>{{ existingCount }}</strong> items already tracked.
          </template>
        </p>

        <!-- Metadata update option for existing villages -->
        <label v-if="!createNewMode && result?.island" class="metadata-toggle">
          <input type="checkbox" v-model="updateMetadata" />
          <span>Update village metadata (hemisphere, fruit, weather seed) from save</span>
        </label>

        <div v-if="newEntries.length > 0" class="diff-list">
          <div class="diff-group" v-for="[cat, entries] in diffCategories" :key="cat">
            <h4>{{ CATEGORY_LABELS[cat as ItemCategory] ?? cat }} <span class="diff-count">+{{ entries.length }}</span></h4>
            <div class="diff-items">
              <span
                v-for="entry in entries.slice(0, 20)"
                :key="entry.itemId"
                class="diff-item"
              >
                {{ entry.itemName }}
              </span>
              <span v-if="entries.length > 20" class="diff-more">
                +{{ entries.length - 20 }} more
              </span>
            </div>
          </div>
        </div>

        <div v-else class="apply-note">
          <template v-if="applyActions.hasMetadata || applyActions.hasTurnips">
            Every collected item is already tracked. You can still apply metadata and turnip
            updates from this save.
          </template>
          <template v-else>
            Everything in this save is already tracked. Nothing to apply.
          </template>
        </div>

        <div class="apply-actions">
          <button
            class="ac-btn ac-btn--primary"
            :disabled="!applyActions.canApply"
            @click="applyToVillage"
          >
            {{ applyButtonLabel }}
          </button>
          <button class="ac-btn ac-btn--outline" @click="step = 'select-village'">
            Back
          </button>
        </div>
      </div>

      <!-- Applying -->
      <div v-else-if="step === 'applying'" class="apply-section">
        <div class="applying-status">
          <div class="spinner" />
          <span>{{ applyProgress }}</span>
        </div>
      </div>

      <!-- Done -->
      <div v-else-if="step === 'done'" class="apply-section">
        <div class="done-message">
          <Check :size="24" />
          <h3>Import Complete</h3>
          <p>{{ doneSummary }}</p>
        </div>
        <div class="apply-actions">
          <button class="ac-btn ac-btn--primary" @click="router.push(`/v/${selectedVillageId}`)">
            View Village
          </button>
          <button class="ac-btn ac-btn--outline" @click="result = null; mapped = null; error = null; step = 'parse'">
            Import Another Save
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>

.subtitle {
  color: var(--accent-text-muted);
  margin: var(--space-1) 0 var(--space-8);
}

/* Drop zone */

.drop-zone {
  border: 3px dashed color-mix(in srgb, var(--accent-primary) 30%, transparent);
  border-radius: var(--radius-blob-wide);
  background: color-mix(in srgb, var(--accent-primary) 3%, var(--accent-bg));
  padding: var(--space-10) var(--space-9);
  text-align: center;
  transition: all 0.2s;
  cursor: pointer;
}

.drop-zone.dragging {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-bg));
  transform: scale(1.01);
}

.drop-zone.has-result {
  display: none;
}

.drop-zone-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
}

.drop-icon {
  color: var(--accent-primary);
  opacity: 0.6;
}

.drop-text {
  font-size: var(--text-xl);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.drop-hint {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  max-width: 24rem;
}

.browse-btn {
  margin-top: var(--space-3);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-primary);
  cursor: pointer;
  padding: var(--space-2) var(--space-5);
  border-radius: var(--radius-md);
  transition: background 0.15s;
}

.browse-btn:hover {
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.file-input {
  display: none;
}

.spinner {
  width: 2rem;
  height: 2rem;
  border: 3px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-top-color: var(--accent-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Error */

.error-card {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-5) var(--space-6);
  margin-top: var(--space-6);
  background: color-mix(in srgb, var(--color-rose-500) 10%, var(--accent-surface));
  color: var(--color-rose-500);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-md);
}

/* Results */

.results {
  margin-top: var(--space-8);
}

.result-header {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-7);
  color: var(--accent-primary);
}

.result-header h2 {
  margin: 0;
  color: var(--accent-text);
}

.version-badge {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.15rem var(--space-2);
  border-radius: var(--radius-sm);
}

.island-info-card {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  padding: var(--space-5) 1.1rem;
  margin-bottom: var(--space-7);
}


.island-info-card h3 {
  font-size: var(--text-xl);
  font-weight: var(--weight-heavy);
  margin: 0 0 var(--space-1);
  color: var(--accent-primary);
}

.island-details {
  display: flex;
  gap: var(--space-6);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.result-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-8);
}

.result-card {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-5) var(--space-6);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  color: var(--accent-primary);
}

.result-card-info {
  display: flex;
  flex-direction: column;
}

.result-count {
  font-size: 1.25rem;
  font-weight: var(--weight-heavy);
  color: var(--accent-text);
  line-height: 1;
}


.result-names {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  line-height: 1.3;
}

.result-unmapped {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  opacity: 0.7;
}

.unmapped-note {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  margin-bottom: var(--space-6);
  background: color-mix(in srgb, var(--color-gold-400) 8%, var(--accent-surface));
  color: var(--color-gold-500);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-md);
}

.unmapped-note span {
  color: var(--accent-text-muted);
}

/* Apply flow */

.apply-section {
  margin-top: var(--space-8);
}

.apply-section h3 {
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  margin: 0 0 var(--space-3);
}

.apply-note {
  font-size: var(--text-base);
  color: var(--accent-text-muted);
  margin: 0 0 var(--space-6);
  line-height: 1.5;
}

.apply-note strong {
  color: var(--accent-primary);
}

.village-select-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.village-select-btn {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-4) var(--space-5);
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-blob-subtle);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  cursor: pointer;
  transition: all 0.15s;
  text-align: left;
}

.village-select-btn:hover {
  border-color: var(--accent-primary);
}

.village-select-btn.selected {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
}

.village-select-btn.match .match-badge {
  display: inline;
}

.village-select-name {
  flex: 1;
}

.match-badge {
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  color: var(--color-gold-500);
  background: color-mix(in srgb, var(--color-gold-400) 12%, transparent);
  padding: 0.1rem var(--space-2);
  border-radius: var(--radius-sm);
}

.select-check {
  color: var(--accent-primary);
}

.create-btn {
  border-style: dashed;
  color: var(--accent-text-muted);
  margin-bottom: var(--space-6);
}

.create-btn:hover {
  color: var(--accent-primary);
}

.apply-actions {
  display: flex;
  gap: var(--space-3);
  margin-top: var(--space-6);
}

.metadata-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  cursor: pointer;
  margin-bottom: var(--space-6);
}

.metadata-toggle input[type="checkbox"] {
  accent-color: var(--accent-primary);
}

/* Diff */

.diff-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  margin-bottom: var(--space-6);
}

.diff-group h4 {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  margin: 0 0 var(--space-2);
}

.diff-count {
  font-weight: var(--weight-medium);
  color: var(--accent-primary);
  opacity: 0.7;
}

.diff-items {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.diff-item {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
}

.diff-more {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  padding: var(--space-1) var(--space-2);
}

/* Applying / Done */

.applying-status {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  padding: var(--space-9);
  justify-content: center;
  color: var(--accent-text-muted);
  font-weight: var(--weight-normal);
}

.done-message {
  text-align: center;
  padding: var(--space-9) var(--space-6);
}

.done-message :first-child {
  color: var(--accent-primary);
  margin-bottom: var(--space-3);
}

.done-message h3 {
  font-size: var(--text-2xl);
  margin: var(--space-3) 0 var(--space-1);
}

.done-message p {
  color: var(--accent-text-muted);
  margin: 0;
}

</style>
