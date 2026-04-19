/** Special NPCs — the Isabelles, Blathers, Tom Nooks of the game. Sourced
 *  from the Special NPCs sheet, optionally enriched by Nookipedia's
 *  /nh/npcs endpoint when the JSON dump is present.
 *
 *  Kept in a separate category (`special_npc`) from regular villagers so
 *  they don't inflate villager completion counts — they're not recruitable
 *  or catalogable in the same sense.
 */

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	generateSQL,
	type ImportedItem,
	type ItemRef,
	imageKey,
	makeId,
	parseEnum,
	readSheet,
	sharedResolver,
	toBirthday,
	toBool,
	toHexColor,
	toInt,
	toStr,
} from "./lib";

interface NPSpecialNpc {
	name: string;
	url: string;
	alt_name?: string;
	image_url?: string;
	nh_details?: {
		image_url?: string;
		icon_url?: string;
		gender?: string;
		hobby?: string;
		birthday_month?: string;
		birthday_day?: string;
		umbrella?: string;
	};
	gender?: string;
	description?: string;
	appearances?: string[];
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const MONTHS: Record<string, number> = {
	january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
	july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

/** Load Nookipedia special-NPC data if available. Returns an empty array
 *  when npcs.json isn't present yet (i.e. before `pnpm fetch:nookipedia`
 *  has been run with npcs support). */
function loadNpcs(): NPSpecialNpc[] {
	const path = "scripts/nookipedia-data/npcs.json";
	if (!existsSync(path)) return [];
	try {
		return JSON.parse(readFileSync(path, "utf8")) as NPSpecialNpc[];
	} catch {
		return [];
	}
}

export function buildSpecialNpcs(): ImportedItem[] {
	const rows = readSheet("Special NPCs");
	const np = loadNpcs();
	const byName = new Map<string, NPSpecialNpc>();
	for (const n of np) byName.set(norm(n.name), n);

	// The spreadsheet lists some NPCs twice — once as their base game-world
	// incarnation and once as their Happy Home Paradise variant (NPC ID
	// suffixed with "B"). We want one item per character; pick the row with
	// a usable icon as primary and fold any HHP-specific umbrella onto it.
	type RowPick = {
		primary: Record<string, unknown>;
		hhpUmbrella: string | null;
	};
	const byNpcName = new Map<string, RowPick>();
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const existing = byNpcName.get(name);
		const iconFilename = toStr(row["Icon Filename"]);
		const hhpName = toStr(row["Umbrella (HHP)"]);
		if (!existing) {
			byNpcName.set(name, { primary: row, hhpUmbrella: hhpName });
			continue;
		}
		// Prefer the row whose Icon Filename doesn't end with the "B" HHP
		// suffix AND is non-NA — CDN art only exists for the base variant.
		const existingIcon = toStr(existing.primary["Icon Filename"]);
		const existingIsHhp = !existingIcon || existingIcon.endsWith("B");
		const thisIsHhp = !iconFilename || iconFilename.endsWith("B");
		if (existingIsHhp && !thisIsHhp) {
			existing.primary = row;
		}
		if (!existing.hhpUmbrella && hhpName) existing.hhpUmbrella = hhpName;
	}

	const resolver = sharedResolver();
	const items: ImportedItem[] = [];

	for (const { primary: row, hhpUmbrella: mergedHhp } of byNpcName.values()) {
		const name = toStr(row.Name);
		if (!name) continue;
		const context = `special_npc › ${name}`;
		const match = byName.get(norm(name));
		const internalId = toInt(row["Internal ID"]);
		const npcId = toStr(row["NPC ID"]);
		const id = makeId("special_npc", internalId ?? npcId, name);

		// Parse birthday: xlsx uses "M/D", Nookipedia uses month name + day.
		let birthday = toBirthday(row.Birthday);
		if (!birthday && match?.nh_details?.birthday_month) {
			const month = MONTHS[match.nh_details.birthday_month.toLowerCase()] ?? null;
			const day = match.nh_details.birthday_day ? Number.parseInt(match.nh_details.birthday_day, 10) : null;
			if (month && day) birthday = { month, day };
		}

		const umbrellaName = toStr(row.Umbrella);
		const umbrella: ItemRef | null = umbrellaName
			? resolver.resolveByName({
				sourceCategory: "special_npc", sourceId: id, sourceName: name, field: "umbrella",
				targetCategory: "clothing", targetName: umbrellaName,
			})
			: null;
		const umbrellaHhpName = mergedHhp ?? toStr(row["Umbrella (HHP)"]);
		const umbrellaHhp: ItemRef | null = umbrellaHhpName
			? resolver.resolveByName({
				sourceCategory: "special_npc", sourceId: id, sourceName: name, field: "umbrella_hhp",
				targetCategory: "clothing", targetName: umbrellaHhpName,
			})
			: null;

		// Reward photo + matching poster — only some special NPCs have these
		// (main-staff characters like Isabelle/Blathers/Tom Nook do; one-shots
		// like Gulliver do not), so probe silently and keep the ref only when
		// it resolves. Naming follows Nintendo's "{Name}'s photo/poster".
		const photoProbe = resolver.resolveByName({
			sourceCategory: "special_npc", sourceId: id, sourceName: name, field: "photo",
			targetCategory: "photo", targetName: `${name}'s photo`, silent: true,
		});
		const photoRef: ItemRef | null = photoProbe.id ? photoProbe : null;
		const posterProbe = resolver.resolveByName({
			sourceCategory: "special_npc", sourceId: id, sourceName: name, field: "poster",
			targetCategory: "poster", targetName: `${name}'s poster`, silent: true,
		});
		const posterRef: ItemRef | null = posterProbe.id ? posterProbe : null;

		items.push({
			id,
			category: "special_npc",
			name,
			image: imageKey(row["Icon Filename"]),
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row["Icon Filename"]),
				wiki_url: match?.url ?? null,
				version_added: toStr(row["Version Added"]),
				unlocked: true,
				gender: parseEnum("VillagerGender", row.Gender, context),
				gender_asia: parseEnum("VillagerGender", row["Gender (Asia)"], context),
				hobby: parseEnum("Hobby", row.Hobby, context),
				birthday,
				umbrella,
				umbrella_hhp: umbrellaHhp,
				photo: photoRef,
				poster: posterRef,
				name_color: toHexColor(row["Name Color"]),
				bubble_color: toHexColor(row["Bubble Color"]),
				npc_id: npcId,
				icon_filename: toStr(row["Icon Filename"]),
				photo_filename: toStr(row["Photo Filename"]),
				description: toStr(match?.description),
				appearances: match?.appearances ?? [],
				images: { full: toStr(match?.image_url ?? match?.nh_details?.image_url) },
			},
		});
	}

	// Register so any future cross-refs can link to them.
	resolver.registerCategory("special_npc", items.map((i) => ({
		id: i.id, name: i.name, image: i.image,
		internalId: (i.data.internalId as number | null) ?? null,
	})));

	return items;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
	const items = buildSpecialNpcs();
	console.log(`-- Special NPCs: ${items.length}`);
	console.log(generateSQL(items));
}
