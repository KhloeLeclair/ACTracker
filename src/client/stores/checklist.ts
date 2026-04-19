import { defineStore } from "pinia";
import { ref } from "vue";
import { type ChecklistItem, type ChecklistResponse, checklistApi } from "@/lib/api";

/** Multi-village checklist store. Holds checklists + today's completion set
 *  per village. Updated by local API writes and by live events from other
 *  tabs/devices. */
export const useChecklistStore = defineStore("checklist", () => {
	const byVillage = ref<Map<string, ChecklistResponse>>(new Map());
	const loadedVillages = ref<Set<string>>(new Set());
	const loadingVillages = ref<Set<string>>(new Set());
	// Shared in-flight promises keyed by villageId. Lets concurrent callers
	// (Dashboard's fetchMany + DailyChecklist's per-village fetch) await the
	// same request instead of firing a duplicate.
	const pendingByVillage = new Map<string, Promise<ChecklistResponse | null>>();

	function getData(villageId: string): ChecklistResponse | null {
		return byVillage.value.get(villageId) ?? null;
	}

	function isLoaded(villageId: string): boolean {
		return loadedVillages.value.has(villageId);
	}

	async function fetch(villageId: string, force = false): Promise<ChecklistResponse | null> {
		if (!force && loadedVillages.value.has(villageId))
			return byVillage.value.get(villageId) ?? null;
		const existing = pendingByVillage.get(villageId);
		if (existing) return existing;

		const run = (async () => {
			loadingVillages.value.add(villageId);
			try {
				const data = await checklistApi.get(villageId);
				byVillage.value.set(villageId, data);
				byVillage.value = new Map(byVillage.value);
				loadedVillages.value.add(villageId);
				return data;
			} finally {
				loadingVillages.value.delete(villageId);
				pendingByVillage.delete(villageId);
			}
		})();
		pendingByVillage.set(villageId, run);
		return run;
	}

	/** Batch fetch for multiple villages via one `/api/checklists?villageIds`
	 *  request. Skips already-loaded villages; awaits in-flight fetches for
	 *  any concurrently-loading ones; issues a single batch request for the
	 *  rest. Falls through to the single-village endpoint when only one
	 *  remains to avoid the query-string overhead. */
	async function fetchMany(villageIds: string[]): Promise<void> {
		const needsFetch: string[] = [];
		const awaiting: Promise<unknown>[] = [];
		for (const id of villageIds) {
			if (loadedVillages.value.has(id)) continue;
			const inflight = pendingByVillage.get(id);
			if (inflight) {
				awaiting.push(inflight);
				continue;
			}
			needsFetch.push(id);
		}

		if (needsFetch.length === 0) {
			await Promise.all(awaiting);
			return;
		}
		if (needsFetch.length === 1) {
			awaiting.push(fetch(needsFetch[0]));
			await Promise.all(awaiting);
			return;
		}

		const batchRun = (async (): Promise<Record<string, ChecklistResponse | undefined>> => {
			for (const id of needsFetch) loadingVillages.value.add(id);
			try {
				const byId = await checklistApi.getBatch(needsFetch);
				for (const id of needsFetch) {
					const data = byId[id];
					if (data) {
						byVillage.value.set(id, data);
						loadedVillages.value.add(id);
					}
				}
				byVillage.value = new Map(byVillage.value);
				return byId;
			} finally {
				for (const id of needsFetch) {
					loadingVillages.value.delete(id);
					pendingByVillage.delete(id);
				}
			}
		})();
		// Each per-village pending slot resolves with its slice of the batch
		// response (snapshotted at resolution time) rather than a deferred read
		// of byVillage — otherwise a live event firing between batch completion
		// and the deferred read could hand the waiter stale data.
		for (const id of needsFetch) {
			pendingByVillage.set(
				id,
				batchRun.then((byId) => byId[id] ?? null),
			);
		}
		awaiting.push(batchRun);
		await Promise.all(awaiting);
	}

	/** Apply a toggle event: flip completion for the given checklist/subItem. */
	function applyToggle(
		villageId: string,
		checklistId: string,
		subItemId: string | null,
		completed: boolean,
	) {
		const data = byVillage.value.get(villageId);
		if (!data) return;
		const key = `${checklistId}:${subItemId ?? ""}`;
		const completedKeys = new Set(data.completedKeys);
		if (completed) {
			completedKeys.add(key);
		} else {
			completedKeys.delete(key);
		}
		byVillage.value.set(villageId, {
			...data,
			completedKeys: [...completedKeys],
			completions: completedKeys.size,
		});
		byVillage.value = new Map(byVillage.value);
	}

	/** Apply an add event: insert a new checklist item. */
	function applyAdd(villageId: string, checklist: ChecklistItem) {
		const data = byVillage.value.get(villageId);
		if (!data) return;
		if (data.checklists.some((c) => c.id === checklist.id)) return;
		byVillage.value.set(villageId, {
			...data,
			checklists: [...data.checklists, checklist],
		});
		byVillage.value = new Map(byVillage.value);
	}

	/** Replace the entire checklist response for a village with a fresh copy
	 *  from the server. Used by the reorder flow (and `checklist_reorder`
	 *  live events) where the server returns the canonical list rather than
	 *  a row-level diff. */
	function hydrate(villageId: string, data: ChecklistResponse) {
		byVillage.value.set(villageId, data);
		byVillage.value = new Map(byVillage.value);
		loadedVillages.value.add(villageId);
	}

	/** Apply an update event: merge changes into the checklist row. */
	function applyUpdate(villageId: string, checklistId: string, changes: Partial<ChecklistItem>) {
		const data = byVillage.value.get(villageId);
		if (!data) return;
		const idx = data.checklists.findIndex((c) => c.id === checklistId);
		if (idx === -1) return;
		const next = [...data.checklists];
		next[idx] = { ...next[idx], ...changes };
		byVillage.value.set(villageId, { ...data, checklists: next });
		byVillage.value = new Map(byVillage.value);
	}

	/** Apply a delete event: drop the checklist and any completions referencing it. */
	function applyDelete(villageId: string, checklistId: string) {
		const data = byVillage.value.get(villageId);
		if (!data) return;
		const filtered = data.checklists.filter((c) => c.id !== checklistId);
		const completedKeys = data.completedKeys.filter((k) => !k.startsWith(`${checklistId}:`));
		byVillage.value.set(villageId, {
			...data,
			checklists: filtered,
			completedKeys,
			completions: completedKeys.length,
		});
		byVillage.value = new Map(byVillage.value);
	}

	function dropVillage(villageId: string) {
		byVillage.value.delete(villageId);
		byVillage.value = new Map(byVillage.value);
		loadedVillages.value.delete(villageId);
	}

	function clear() {
		byVillage.value = new Map();
		loadedVillages.value = new Set();
		loadingVillages.value = new Set();
		// Drop any in-flight promises so a post-signout listener can't see
		// the previous user's data when they settle.
		pendingByVillage.clear();
	}

	return {
		byVillage,
		loadedVillages,
		getData,
		isLoaded,
		fetch,
		fetchMany,
		hydrate,
		applyToggle,
		applyAdd,
		applyUpdate,
		applyDelete,
		dropVillage,
		clear,
	};
});
