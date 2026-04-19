import type { CollectionEntry, Village } from "@shared/types";
import type { ChecklistResponse } from "@/lib/api";
import { useChecklistStore } from "@/stores/checklist";
import { useCollectionStore } from "@/stores/collection";
import { useVillageStore } from "@/stores/village";

/** Server → client live update message. Server broadcasts live via
 *  src/server/lib/broadcast.ts from mutation routes. */
type LiveMessage =
	| { type: "collection_update"; villageId: string; entry: CollectionEntry }
	| { type: "collection_bulk_update"; villageId: string; count: number }
	| {
			type: "collection_delete";
			villageId: string;
			category: string;
			itemId: string;
	  }
	| {
			type: "checklist_toggle";
			villageId: string;
			checklistId: string;
			subItemId: string | null;
			completed: boolean;
	  }
	| { type: "checklist_add"; villageId: string; checklist: any }
	| {
			type: "checklist_update";
			villageId: string;
			checklistId: string;
			changes: any;
	  }
	| { type: "checklist_delete"; villageId: string; checklistId: string }
	| { type: "checklist_reorder"; villageId: string; data: ChecklistResponse }
	| { type: "village_update"; villageId: string; village: Village }
	| { type: "village_delete"; villageId: string };

/** Manages a persistent WebSocket connection to /api/ws and routes incoming
 *  messages to the appropriate Pinia store. Call `start()` once the user is
 *  authenticated and `stop()` on sign-out. */
export function useLiveUpdates() {
	const collectionStore = useCollectionStore();
	const checklistStore = useChecklistStore();
	const villageStore = useVillageStore();

	let ws: WebSocket | null = null;
	let reconnectAttempt = 0;
	let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	let stopped = true;

	function dispatch(msg: LiveMessage) {
		switch (msg.type) {
			case "collection_update":
				collectionStore.upsertEntry(msg.entry);
				break;
			case "collection_bulk_update":
				collectionStore.refetchVillage(msg.villageId).catch(() => {});
				break;
			case "collection_delete":
				collectionStore.removeEntry(msg.villageId, msg.category as any, msg.itemId);
				break;
			case "checklist_toggle":
				checklistStore.applyToggle(
					msg.villageId,
					msg.checklistId,
					msg.subItemId,
					msg.completed,
				);
				break;
			case "checklist_add":
				checklistStore.applyAdd(msg.villageId, msg.checklist);
				break;
			case "checklist_update":
				checklistStore.applyUpdate(msg.villageId, msg.checklistId, msg.changes);
				break;
			case "checklist_delete":
				checklistStore.applyDelete(msg.villageId, msg.checklistId);
				break;
			case "checklist_reorder":
				checklistStore.hydrate(msg.villageId, msg.data);
				break;
			case "village_update": {
				const idx = villageStore.villages.findIndex((v) => v.id === msg.villageId);
				if (idx !== -1) villageStore.villages[idx] = msg.village;
				break;
			}
			case "village_delete":
				villageStore.villages = villageStore.villages.filter((v) => v.id !== msg.villageId);
				collectionStore.dropVillage(msg.villageId);
				checklistStore.dropVillage(msg.villageId);
				break;
		}
	}

	function connect() {
		if (stopped) return;
		const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
		const url = `${proto}//${window.location.host}/api/ws`;
		try {
			ws = new WebSocket(url);
		} catch {
			scheduleReconnect();
			return;
		}

		ws.addEventListener("open", () => {
			reconnectAttempt = 0;
		});

		ws.addEventListener("message", (event) => {
			try {
				const msg = JSON.parse(event.data) as LiveMessage;
				dispatch(msg);
			} catch {
				// ignore malformed messages
			}
		});

		ws.addEventListener("close", () => {
			ws = null;
			if (!stopped) scheduleReconnect();
		});

		// error handler omitted — `close` fires immediately after `error`
	}

	function scheduleReconnect() {
		if (stopped) return;
		// Exponential backoff: 1s, 2s, 4s, 8s, 16s, 30s cap
		const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempt);
		reconnectAttempt++;
		reconnectTimer = setTimeout(connect, delay);
	}

	function start() {
		if (!stopped) return;
		stopped = false;
		reconnectAttempt = 0;
		connect();
	}

	function stop() {
		stopped = true;
		if (reconnectTimer) {
			clearTimeout(reconnectTimer);
			reconnectTimer = null;
		}
		if (ws) {
			try {
				ws.close();
			} catch {
				/* ignore */
			}
			ws = null;
		}
	}

	return { start, stop };
}
