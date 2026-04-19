import { weekStartISO } from "@shared/turnips/predict";
import { defineStore } from "pinia";
import { ref } from "vue";
import { type TurnipWeek, turnips as turnipsApi } from "@/lib/api";

/** Current-week turnip rows per village, cached across route mounts.
 *
 *  Dashboard and village pages both read this; without a store they each
 *  re-fire N GETs (one per village) every time they mount. Cache keys are
 *  `${villageId}|${weekStartISO}` so a new week naturally invalidates the
 *  previous one. 404s land as `null` so we don't re-request a known-empty row.
 */
export const useTurnipsStore = defineStore("turnips", () => {
	const rows = ref<Map<string, TurnipWeek | null>>(new Map());
	const pending = new Map<string, Promise<TurnipWeek | null>>();

	function key(villageId: string, weekStart: string) {
		return `${villageId}|${weekStart}`;
	}

	async function getCurrentWeek(villageId: string): Promise<TurnipWeek | null> {
		const weekStart = weekStartISO(new Date());
		const k = key(villageId, weekStart);

		if (rows.value.has(k)) return rows.value.get(k) ?? null;

		const existing = pending.get(k);
		if (existing) return existing;

		const run = (async () => {
			try {
				const row = await turnipsApi.get(villageId, weekStart);
				rows.value.set(k, row);
				return row;
			} catch {
				// 404 or similar — record the empty result so we don't retry this tick.
				rows.value.set(k, null);
				return null;
			} finally {
				pending.delete(k);
			}
		})();

		pending.set(k, run);
		return run;
	}

	async function fetchCurrentWeekForVillages(
		villageIds: string[],
	): Promise<Map<string, TurnipWeek>> {
		const weekStart = weekStartISO(new Date());

		// Partition: already-cached (skip), already in-flight (await existing
		// single-village promise), needs-fetch (include in the batch request).
		const needsFetch: string[] = [];
		const awaitingInflight: Promise<unknown>[] = [];
		for (const id of villageIds) {
			const k = key(id, weekStart);
			if (rows.value.has(k)) continue;
			const inflight = pending.get(k);
			if (inflight) {
				awaitingInflight.push(inflight);
				continue;
			}
			needsFetch.push(id);
		}

		if (needsFetch.length > 0) {
			// One batch request for every remaining village — replaces N
			// round-trips with a single /api/turnips/current-week call.
			const batchRun = (async () => {
				try {
					const byId = await turnipsApi.currentWeekBatch(needsFetch, weekStart);
					for (const id of needsFetch) {
						rows.value.set(key(id, weekStart), byId[id] ?? null);
					}
				} catch {
					// Record all as empty so a transient failure doesn't block the
					// dashboard — a retry will happen on the next mount.
					for (const id of needsFetch) rows.value.set(key(id, weekStart), null);
				} finally {
					for (const id of needsFetch) pending.delete(key(id, weekStart));
				}
			})();
			for (const id of needsFetch)
				pending.set(
					key(id, weekStart),
					batchRun.then(() => rows.value.get(key(id, weekStart)) ?? null),
				);
			await batchRun;
		}

		if (awaitingInflight.length > 0) await Promise.all(awaitingInflight);

		const next = new Map<string, TurnipWeek>();
		for (const id of villageIds) {
			const row = rows.value.get(key(id, weekStart));
			if (row && (row.buyPrice != null || (row.sellPrices ?? []).some((s) => s != null))) {
				next.set(id, row);
			}
		}
		return next;
	}

	/** Drop a cached row — called after a mutation so the next read refetches. */
	function invalidate(villageId: string, weekStart?: string) {
		if (weekStart) {
			rows.value.delete(key(villageId, weekStart));
			return;
		}
		for (const k of [...rows.value.keys()]) {
			if (k.startsWith(`${villageId}|`)) rows.value.delete(k);
		}
	}

	return {
		rows,
		getCurrentWeek,
		fetchCurrentWeekForVillages,
		invalidate,
	};
});
