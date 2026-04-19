import type { Hemisphere, NativeFruit, Village } from "@shared/types";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { villages as villagesApi } from "@/lib/api";

export const useVillageStore = defineStore("village", () => {
	const villages = ref<Village[]>([]);
	const loaded = ref(false);
	const loading = ref(false);

	const hasVillages = computed(() => villages.value.length > 0);

	async function fetchVillages() {
		loading.value = true;
		try {
			villages.value = await villagesApi.list();
			loaded.value = true;
		} finally {
			loading.value = false;
		}
	}

	/** Seed the store from an already-fetched village list (e.g. from the
	 *  /api/me bootstrap response) without firing another request. */
	function hydrate(list: Village[]) {
		villages.value = list;
		loaded.value = true;
	}

	async function createVillage(data: {
		name: string;
		hemisphere: Hemisphere;
		nativeFruit?: NativeFruit;
		weatherSeed?: number;
		flagPattern?: string;
	}) {
		const village = await villagesApi.create(data);
		villages.value.push(village);
		return village;
	}

	async function updateVillage(
		id: string,
		data: Partial<Pick<Village, "name" | "hemisphere" | "nativeFruit" | "weatherSeed" | "excludedCategories">>,
	) {
		const updated = await villagesApi.update(id, data);
		const idx = villages.value.findIndex((v) => v.id === id);
		if (idx !== -1) villages.value[idx] = updated;
		return updated;
	}

	async function deleteVillage(id: string) {
		await villagesApi.delete(id);
		villages.value = villages.value.filter((v) => v.id !== id);
	}

	/** Get a short label for a village (first letter or first few chars) */
	function villageInitial(id: string): string {
		const v = villages.value.find((v) => v.id === id);
		return v?.name.charAt(0).toUpperCase() ?? "?";
	}

	/** Generate a consistent color index for a village */
	function villageColorIndex(id: string): number {
		const idx = villages.value.findIndex((v) => v.id === id);
		return idx >= 0 ? idx : 0;
	}

	return {
		villages,
		hasVillages,
		loaded,
		loading,
		fetchVillages,
		hydrate,
		createVillage,
		updateVillage,
		deleteVillage,
		villageInitial,
		villageColorIndex,
	};
});
