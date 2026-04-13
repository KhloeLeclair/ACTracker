<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import draggable from 'vuedraggable'
import { checklistApi, collections as collectionsApi, type ChecklistItem } from '@/lib/api'
import { useItemStore } from '@/stores/items'
import { useChecklistStore } from '@/stores/checklist'
import type { Village } from '@shared/types'
import { itemImageUrl } from '@shared/item-image'
import {
  Check, Circle, Plus, X, ChevronDown, ChevronRight,
  Pencil, GripVertical, Trash2, Image as ImageIcon,
} from 'lucide-vue-next'
import IconPickerModal from './IconPickerModal.vue'

const props = defineProps<{
  village: Village
}>()

const itemStore = useItemStore()
const checklistStore = useChecklistStore()

const loading = ref(true)
const currentVillagers = ref<Array<{ id: string; name: string; imageUrl: string | null }>>([])
const collapsed = useLocalStorage<boolean>(`actracker-checklist-collapsed-${props.village.id}`, false)

// ── Edit mode ──
const editing = ref(false)
const newTaskLabel = ref('')
const newTaskCategory = ref<'daily' | 'weekly' | 'ongoing'>('daily')

// ── Icon picker ──
const iconPickerOpen = ref(false)
const iconPickerTarget = ref<ChecklistItem | null>(null)

function openIconPicker(task: ChecklistItem) {
  iconPickerTarget.value = task
  iconPickerOpen.value = true
}

async function handleIconSelected(itemId: string) {
  const task = iconPickerTarget.value
  if (!task) return
  // Make sure the item store has this item so the icon renders immediately
  await itemStore.fetchItemsByIds([itemId]).catch(() => { /* ignore */ })
  try {
    await checklistApi.update(props.village.id, task.id, { icon: itemId })
    checklistStore.applyUpdate(props.village.id, task.id, { icon: itemId })
  } catch { /* ignore */ }
  iconPickerTarget.value = null
}

async function clearIcon(task: ChecklistItem) {
  try {
    await checklistApi.update(props.village.id, task.id, { icon: null })
    checklistStore.applyUpdate(props.village.id, task.id, { icon: null })
  } catch { /* ignore */ }
}

// ── Icon resolution ──
// Built-in tasks look up their icon from the hardcoded map below (keyed by
// label). Custom tasks use their `icon` field, which stores an items-table
// ID — resolved via the item store.
const TASK_ICONS: Record<string, { type: 'url' | 'emoji'; value: string }> = {
  "Check Nook's Cranny":             { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/rcm.png' },
  "Use Nook Stop":                   { type: 'url', value: 'https://acnhcdn.com/latest/FtrIcon/MilePlaneTicket.png' },
  "Check Able Sisters":              { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/hgh.png' },
  "Talk to Sabel":                   { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/hgs.png' },
  "Talk to Katrina":                 { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/bpt.png' },
  "Get coffee":                      { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/pge.png' },
  "Boat tour with Kapp'n":           { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/kpp.png' },
  "Fossil 1":                        { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/Fossil.png' },
  "Fossil 2":                        { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/Fossil.png' },
  "Fossil 3":                        { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/Fossil.png' },
  "Fossil 4":                        { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/Fossil.png' },
  "Hit rocks":                       { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/OreStone.png' },
  "Find message bottle":             { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/BottleRecipe.png' },
  "Shake trees":                     { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/PltOak.png' },
  "Money tree spot":                 { type: 'url', value: 'https://acnhcdn.com/latest/MenuIcon/PltMoney.png' },
  "Water Produce":                   { type: 'url', value: 'https://acnhcdn.com/latest/FtrIcon/ToolWatering_Remake_6_0.png' },
  "Collect Scallop and talk to Pascal": { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/seo.png' },
  "Buy turnips":                     { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/boc.png' },
  "Visit Harv's island":             { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/spn.png' },
  "Attend K.K. concert":             { type: 'url', value: 'https://acnhcdn.com/latest/NpcIcon/tkkA.png' },
}

/** Resolve a task's icon URL. Returns null if no icon is available. */
function taskIconUrl(task: ChecklistItem): string | null {
  if (task.icon) {
    const item = itemStore.getItem(task.icon)
    return item ? itemImageUrl(item) : null
  }
  const builtin = TASK_ICONS[task.label]
  return builtin?.type === 'url' ? builtin.value : null
}

function hasIcon(task: ChecklistItem): boolean {
  return !!taskIconUrl(task)
}

// ── Data load ──
async function fetchData() {
  loading.value = true
  try {
    const [data, villagerEntries] = await Promise.all([
      checklistStore.fetch(props.village.id, true),
      collectionsApi.list(props.village.id, 'villager'),
    ])

    // Preload items referenced by custom task icons so the icon renders
    // without a flash of nothing on first paint.
    const iconIds = (data?.checklists ?? [])
      .map(c => c.icon)
      .filter((id): id is string => !!id)
    if (iconIds.length > 0) {
      await itemStore.fetchItemsByIds(iconIds).catch(() => { /* ignore */ })
    }

    // Resolve current villagers for the Social section
    const currentEntries = villagerEntries.filter(e => e.status === 'current')
    if (currentEntries.length > 0) {
      const villagerItems = await itemStore.fetchItemsByIds(currentEntries.map(e => e.itemId))
      const itemMap = new Map(villagerItems.map(i => [i.id, i]))
      currentVillagers.value = currentEntries.map(e => {
        const item = itemMap.get(e.itemId)
        return {
          id: e.itemId,
          name: item?.name ?? e.itemId,
          imageUrl: item ? itemImageUrl(item) : null,
        }
      }).sort((a, b) => a.name.localeCompare(b.name))
    } else {
      currentVillagers.value = []
    }
  } catch { /* ignore */ } finally {
    loading.value = false
  }
}

onMounted(fetchData)

// ── Store-backed reactive data ──
const data = computed(() => checklistStore.getData(props.village.id))
const completedKeys = computed(() => new Set(data.value?.completedKeys ?? []))

const allChecklists = computed(() => data.value?.checklists ?? [])

function isCompleted(checklistId: string, subItemId?: string): boolean {
  return completedKeys.value.has(`${checklistId}:${subItemId ?? ''}`)
}

// ── Toggle ──
async function toggle(checklistId: string, subItemId?: string) {
  try {
    const result = await checklistApi.toggle(props.village.id, checklistId, subItemId)
    checklistStore.applyToggle(props.village.id, checklistId, subItemId ?? null, result.completed)
  } catch { /* ignore */ }
}

// ── Add / remove tasks ──
async function addTask() {
  const label = newTaskLabel.value.trim()
  if (!label) return
  try {
    const item = await checklistApi.add(props.village.id, {
      label,
      category: newTaskCategory.value,
    })
    checklistStore.applyAdd(props.village.id, item)
    newTaskLabel.value = ''
  } catch { /* ignore */ }
}

async function removeTask(task: ChecklistItem) {
  if (task.taskType !== 'custom') return // guard: built-ins are non-deletable
  try {
    await checklistApi.remove(props.village.id, task.id)
    checklistStore.applyDelete(props.village.id, task.id)
  } catch { /* ignore */ }
}

// ── Editable groups (used only in edit mode; syncs from the store) ──
// Each section is its own mutable array for vuedraggable. We sync from the
// store via a watcher, but only when we're NOT mid-drag so the drop target
// doesn't snap back as the store refreshes.

const dailyItems = ref<ChecklistItem[]>([])
const weeklyItems = ref<ChecklistItem[]>([])
const ongoingItems = ref<ChecklistItem[]>([])
const disabledItems = ref<ChecklistItem[]>([])
const isDragging = ref(false)

function syncFromStore() {
  if (isDragging.value) return
  const all = allChecklists.value
  // The villager_talk task is excluded from editable groups entirely — it's
  // auto-driven by the villager roster and has no user-editable state.
  const editable = all.filter(c => c.taskType !== 'villager_talk')
  const sortByOrder = (a: ChecklistItem, b: ChecklistItem) => a.sortOrder - b.sortOrder
  dailyItems.value = editable.filter(c => c.active && c.category === 'daily').sort(sortByOrder)
  weeklyItems.value = editable.filter(c => c.active && c.category === 'weekly').sort(sortByOrder)
  ongoingItems.value = editable.filter(c => c.active && c.category === 'ongoing').sort(sortByOrder)
  disabledItems.value = editable.filter(c => !c.active).sort(sortByOrder)
}

watch(allChecklists, syncFromStore, { immediate: true })

// ── Drag handler ──
// vuedraggable's @change fires with { added, removed, moved } — we treat
// "added" as the truth source since it represents the destination state
// after the drop, and skip "removed" (it fires on the source list but the
// "added" on the destination already covers it). "moved" is an in-list
// reorder.
async function onDragChange(
  evt: { added?: { element: ChecklistItem; newIndex: number }; moved?: { element: ChecklistItem; newIndex: number } },
  targetCategory: 'daily' | 'weekly' | 'ongoing' | 'disabled',
) {
  const info = evt.added ?? evt.moved
  if (!info) return

  const task = info.element
  const newIndex = info.newIndex

  // Determine the updated category and active state
  const isDisabledTarget = targetCategory === 'disabled'
  const nextCategory = isDisabledTarget ? task.category : targetCategory
  const nextActive = !isDisabledTarget

  // The list the item lives in now (post-drop)
  const targetList = listForTarget(targetCategory)
  // Build a new sortOrder that slots this item between neighbors. Using the
  // average of the neighbor sortOrders (or ±1 at the ends) avoids rewriting
  // every other row.
  const prev = targetList[newIndex - 1]
  const next = targetList[newIndex + 1]
  let nextSortOrder: number
  if (prev && next) {
    nextSortOrder = (prev.sortOrder + next.sortOrder) / 2
  } else if (prev) {
    nextSortOrder = prev.sortOrder + 1
  } else if (next) {
    nextSortOrder = next.sortOrder - 1
  } else {
    nextSortOrder = task.sortOrder
  }

  // Optimistic store update so the UI stays in sync while the request flies
  const patch: Partial<ChecklistItem> = {
    sortOrder: nextSortOrder,
    category: nextCategory,
    active: nextActive,
  }
  checklistStore.applyUpdate(props.village.id, task.id, patch)

  try {
    await checklistApi.update(props.village.id, task.id, {
      sortOrder: nextSortOrder,
      category: nextCategory,
      active: nextActive,
    })
  } catch {
    // On failure, reload from server to recover
    await checklistStore.fetch(props.village.id, true)
  }
}

function listForTarget(target: 'daily' | 'weekly' | 'ongoing' | 'disabled'): ChecklistItem[] {
  switch (target) {
    case 'daily': return dailyItems.value
    case 'weekly': return weeklyItems.value
    case 'ongoing': return ongoingItems.value
    case 'disabled': return disabledItems.value
  }
}

function onDragStart() { isDragging.value = true }
function onDragEnd() {
  isDragging.value = false
  // One final sync to pick up any store updates queued while dragging
  syncFromStore()
}

// ── Normal-mode active tasks (derived from the store directly) ──
// Using active-only computeds separately so normal mode doesn't accidentally
// show disabled items if the local draggable refs fall out of sync.
const activeChecklists = computed(() => allChecklists.value.filter(c => c.active))

const villagerTalkTask = computed(() => activeChecklists.value.find(c => c.taskType === 'villager_talk'))

const dailyActive = computed(() =>
  activeChecklists.value
    .filter(c => c.category === 'daily' && c.taskType !== 'villager_talk')
    .sort((a, b) => a.sortOrder - b.sortOrder),
)
const weeklyActive = computed(() =>
  activeChecklists.value.filter(c => c.category === 'weekly').sort((a, b) => a.sortOrder - b.sortOrder),
)
const ongoingActive = computed(() =>
  activeChecklists.value.filter(c => c.category === 'ongoing').sort((a, b) => a.sortOrder - b.sortOrder),
)

// ── Counts (only active tasks count toward progress; disabled is invisible) ──
const totalItems = computed(() => {
  let count = 0
  for (const task of activeChecklists.value) {
    if (task.taskType === 'villager_talk') count += currentVillagers.value.length
    else count++
  }
  return count
})

const completedCount = computed(() => {
  let count = 0
  for (const task of activeChecklists.value) {
    if (task.taskType === 'villager_talk') {
      for (const v of currentVillagers.value) {
        if (isCompleted(task.id, v.id)) count++
      }
    } else {
      if (isCompleted(task.id)) count++
    }
  }
  return count
})

const allDone = computed(() => totalItems.value > 0 && completedCount.value >= totalItems.value)
</script>

<template>
  <div class="checklist-widget" :class="{ 'all-done': allDone }">
    <div class="checklist-header" @click="collapsed = !collapsed">
      <component :is="collapsed ? ChevronRight : ChevronDown" :size="14" />
      <span class="checklist-village-name">{{ village.name }}</span>
      <span class="checklist-progress">{{ completedCount }}/{{ totalItems }}</span>
      <div class="checklist-bar">
        <div
          class="checklist-bar-fill"
          :style="{ width: totalItems > 0 ? `${(completedCount / totalItems) * 100}%` : '0%' }"
        />
      </div>
    </div>

    <!-- Normal mode -->
    <div v-if="!collapsed && !loading && !editing" class="checklist-body">
      <button
        class="checklist-edit-btn"
        title="Edit tasks"
        @click="editing = true"
      >
        <Pencil :size="12" />
      </button>

      <!-- Social (villagers) -->
      <template v-if="villagerTalkTask && currentVillagers.length > 0">
        <div class="section-label">Social</div>
        <div class="icon-grid">
          <button
            v-for="v in currentVillagers"
            :key="v.id"
            class="icon-btn"
            :class="{ done: isCompleted(villagerTalkTask.id, v.id) }"
            :title="v.name"
            @click="toggle(villagerTalkTask.id, v.id)"
          >
            <img v-if="v.imageUrl" :src="v.imageUrl" :alt="v.name" class="icon-img" />
            <span v-else class="icon-fallback">{{ v.name.charAt(0) }}</span>
            <Check v-if="isCompleted(villagerTalkTask.id, v.id)" :size="12" class="done-check" />
          </button>
        </div>
      </template>

      <!-- To-do (daily) -->
      <template v-if="dailyActive.length > 0">
        <div class="section-label">To-do</div>
        <div class="mixed-task-list">
          <template v-for="task in dailyActive" :key="task.id">
            <button
              v-if="hasIcon(task)"
              class="icon-btn"
              :class="{ done: isCompleted(task.id) }"
              :title="task.label"
              @click="toggle(task.id)"
            >
              <img :src="taskIconUrl(task)!" :alt="task.label" class="icon-img" />
              <Check v-if="isCompleted(task.id)" :size="12" class="done-check" />
            </button>
            <div
              v-else
              class="text-task"
              :class="{ done: isCompleted(task.id) }"
              @click="toggle(task.id)"
            >
              <Check v-if="isCompleted(task.id)" :size="14" class="text-check" />
              <Circle v-else :size="14" class="text-check" />
              <span class="text-task-label">{{ task.label }}</span>
            </div>
          </template>
        </div>
      </template>

      <!-- Weekly -->
      <template v-if="weeklyActive.length > 0">
        <div class="section-label">Weekly</div>
        <div class="mixed-task-list">
          <template v-for="task in weeklyActive" :key="task.id">
            <button
              v-if="hasIcon(task)"
              class="icon-btn"
              :class="{ done: isCompleted(task.id) }"
              :title="task.label"
              @click="toggle(task.id)"
            >
              <img :src="taskIconUrl(task)!" :alt="task.label" class="icon-img" />
              <Check v-if="isCompleted(task.id)" :size="12" class="done-check" />
            </button>
            <div
              v-else
              class="text-task"
              :class="{ done: isCompleted(task.id) }"
              @click="toggle(task.id)"
            >
              <Check v-if="isCompleted(task.id)" :size="14" class="text-check" />
              <Circle v-else :size="14" class="text-check" />
              <span class="text-task-label">{{ task.label }}</span>
            </div>
          </template>
        </div>
      </template>

      <!-- Ongoing -->
      <template v-if="ongoingActive.length > 0">
        <div class="section-label">Ongoing</div>
        <div class="mixed-task-list">
          <template v-for="task in ongoingActive" :key="task.id">
            <button
              v-if="hasIcon(task)"
              class="icon-btn"
              :class="{ done: isCompleted(task.id) }"
              :title="task.label"
              @click="toggle(task.id)"
            >
              <img :src="taskIconUrl(task)!" :alt="task.label" class="icon-img" />
              <Check v-if="isCompleted(task.id)" :size="12" class="done-check" />
            </button>
            <div
              v-else
              class="text-task"
              :class="{ done: isCompleted(task.id) }"
              @click="toggle(task.id)"
            >
              <Check v-if="isCompleted(task.id)" :size="14" class="text-check" />
              <Circle v-else :size="14" class="text-check" />
              <span class="text-task-label">{{ task.label }}</span>
            </div>
          </template>
        </div>
      </template>
    </div>

    <!-- Edit mode -->
    <div v-else-if="!collapsed && !loading && editing" class="checklist-body editing">
      <button
        class="checklist-edit-btn active"
        title="Done editing"
        @click="editing = false"
      >
        <Check :size="12" />
      </button>

      <template v-for="group in [
        { key: 'daily', label: 'To-do', list: dailyItems },
        { key: 'weekly', label: 'Weekly', list: weeklyItems },
        { key: 'ongoing', label: 'Ongoing', list: ongoingItems },
        { key: 'disabled', label: 'Disabled', list: disabledItems },
      ]" :key="group.key">
        <div class="section-label edit-section-label">{{ group.label }}</div>
        <draggable
          :list="group.list"
          :group="{ name: 'checklist-tasks', pull: true, put: true }"
          item-key="id"
          class="edit-task-list"
          :class="{ 'is-empty': group.list.length === 0 }"
          handle=".drag-handle"
          :animation="160"
          ghost-class="drag-ghost"
          @start="onDragStart"
          @end="onDragEnd"
          @change="(evt: any) => onDragChange(evt, group.key as any)"
        >
          <template #item="{ element: task }: { element: ChecklistItem }">
            <div class="edit-task-row">
              <GripVertical :size="14" class="drag-handle" />
              <div class="edit-task-icon">
                <img v-if="taskIconUrl(task)" :src="taskIconUrl(task)!" :alt="task.label" />
                <ImageIcon v-else :size="16" class="no-icon" />
              </div>
              <span class="edit-task-label">{{ task.label }}</span>
              <button
                v-if="task.taskType === 'custom'"
                class="edit-task-btn"
                title="Choose icon"
                @click="openIconPicker(task)"
              >
                <ImageIcon :size="12" />
              </button>
              <button
                v-if="task.taskType === 'custom' && task.icon"
                class="edit-task-btn"
                title="Clear icon"
                @click="clearIcon(task)"
              >
                <X :size="12" />
              </button>
              <button
                v-if="task.taskType === 'custom'"
                class="edit-task-btn edit-task-delete"
                title="Delete"
                @click="removeTask(task)"
              >
                <Trash2 :size="12" />
              </button>
            </div>
          </template>
          <template #footer>
            <div v-if="group.list.length === 0" class="edit-empty-hint">Drop tasks here</div>
          </template>
        </draggable>
      </template>

      <!-- Add task -->
      <div class="add-row">
        <select v-model="newTaskCategory" class="add-select">
          <option value="daily">To-do</option>
          <option value="weekly">Weekly</option>
          <option value="ongoing">Ongoing</option>
        </select>
        <input
          v-model="newTaskLabel"
          type="text"
          placeholder="New task…"
          class="add-input"
          @keydown.enter="addTask"
        />
        <button class="add-btn" :disabled="!newTaskLabel.trim()" @click="addTask">
          <Plus :size="12" />
          Add
        </button>
      </div>
    </div>

    <!-- Icon picker modal -->
    <IconPickerModal
      :open="iconPickerOpen"
      :current-id="iconPickerTarget?.icon"
      @close="iconPickerOpen = false"
      @select="handleIconSelected"
    />
  </div>
</template>

<style scoped>
.checklist-widget {
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  overflow: hidden;
}

.checklist-widget.all-done {
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
}

.checklist-header {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  cursor: pointer;
  transition: background 0.15s;
  color: var(--accent-text-muted);
}

.checklist-header:hover {
  background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
}

.checklist-village-name {
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.checklist-progress {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  margin-left: auto;
}

.checklist-bar {
  width: 3rem;
  height: 0.3rem;
  background: color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-full);
  overflow: hidden;
}

.checklist-bar-fill {
  height: 100%;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  transition: width 0.3s ease;
}

.checklist-body {
  padding: 0 var(--space-5) var(--space-5);
  position: relative;
}

/* Floating edit toggle — pinned to the top-right corner of the body, sitting
   beside the first section label without taking up its own row. */
.checklist-edit-btn {
  position: absolute;
  top: 0.45rem;
  right: 0.6rem;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  background: none;
  border: 1.5px solid color-mix(in srgb, var(--accent-text-muted) 25%, transparent);
  color: var(--accent-text-muted);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s;
  z-index: 1;
}

.checklist-edit-btn:hover {
  color: var(--accent-primary);
  border-color: var(--accent-primary);
}

.checklist-edit-btn.active {
  background: var(--accent-primary);
  color: white;
  border-color: var(--accent-primary);
}

.section-label {
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
  padding: var(--space-2) 0 var(--space-1);
}

.edit-section-label {
  margin-top: var(--space-1);
}

/* Normal-mode mixed list — icon buttons and text rows inline */
.mixed-task-list,
.icon-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.icon-btn {
  position: relative;
  width: 3.5rem;
  height: 3.5rem;
  border-radius: var(--radius-full);
  border: 2.5px solid color-mix(in srgb, var(--accent-text-muted) 25%, transparent);
  background: color-mix(in srgb, var(--accent-text-muted) 5%, transparent);
  cursor: pointer;
  transition: all 0.15s;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: visible;
  padding: var(--space-1);
  box-sizing: border-box;
}

.icon-btn:hover {
  border-color: var(--accent-primary);
  transform: scale(1.08);
}

.icon-btn.done {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
}

.icon-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: var(--radius-full);
}

.icon-btn.done .icon-img {
  opacity: 0.5;
}

.icon-fallback {
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  color: var(--accent-text-muted);
}

.done-check {
  position: absolute;
  bottom: -3px;
  right: -3px;
  background: var(--accent-primary);
  color: white;
  border-radius: var(--radius-full);
  padding: 2px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.2);
}

/* Text tasks (no icon) */
.text-task {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  cursor: pointer;
  border-radius: var(--radius-sm);
  transition: background 0.15s;
  flex: 1 0 12rem;
}

.text-task:hover {
  background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
}

.text-check {
  flex-shrink: 0;
  color: var(--accent-text-muted);
}

.text-task.done .text-check {
  color: var(--accent-primary);
}

.text-task-label {
  flex: 1;
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
}

.text-task.done .text-task-label {
  text-decoration: line-through;
  color: var(--accent-text-muted);
  opacity: 0.6;
}

/* ── Edit mode ── */

.editing {
  padding-top: var(--space-1);
}

.edit-task-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-height: 2rem;
  padding: var(--space-1);
  background: color-mix(in srgb, var(--accent-text-muted) 4%, transparent);
  border-radius: var(--radius-sm);
  border: 1.5px dashed transparent;
}

.edit-task-list.is-empty {
  border-color: color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
}

.drag-ghost {
  opacity: 0.35;
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent) !important;
}

.edit-task-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-2);
  background: var(--accent-surface);
  border-radius: var(--radius-sm);
  border: 1px solid color-mix(in srgb, var(--accent-text-muted) 10%, transparent);
}

.drag-handle {
  color: var(--accent-text-muted);
  cursor: grab;
  flex-shrink: 0;
}

.drag-handle:active {
  cursor: grabbing;
}

.edit-task-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  flex-shrink: 0;
}

.edit-task-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.edit-task-icon .no-icon {
  color: color-mix(in srgb, var(--accent-text-muted) 60%, transparent);
}

.edit-task-label {
  flex: 1;
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.edit-task-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.4rem;
  height: 1.4rem;
  background: none;
  border: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
  transition: color 0.15s, background 0.15s;
}

.edit-task-btn:hover {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.edit-task-delete:hover {
  color: var(--color-rose-500);
  background: color-mix(in srgb, var(--color-rose-500) 10%, transparent);
}

.edit-empty-hint {
  text-align: center;
  padding: var(--space-3);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  opacity: 0.6;
}

/* ── Add task input (edit mode only) ── */

.add-row {
  display: flex;
  gap: var(--space-1);
  margin-top: var(--space-5);
}

.add-select {
  padding: var(--space-1) var(--space-2);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-sm);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  outline: none;
  cursor: pointer;
}

.add-input {
  flex: 1;
  padding: var(--space-1) var(--space-3);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-sm);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  outline: none;
}

.add-btn {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-4);
  background: var(--accent-primary);
  color: white;
  border: none;
  border-radius: var(--radius-sm);
  font-family: var(--font-sans);
  font-weight: var(--weight-medium);
  font-size: var(--text-xs);
  cursor: pointer;
}

</style>
