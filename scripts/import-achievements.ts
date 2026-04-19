/** Nook Miles achievement importer. Pure xlsx — Nookipedia doesn't expose
 *  achievements. Rewired to use scripts/lib/ for coercion. */
import { fileURLToPath } from "node:url";
import { generateSQL, type ImportedItem, makeId, readSheet, toBool, toInt, toStr } from "./lib";

export function buildAchievements(): ImportedItem[] {
	const rows = readSheet("Achievements");
	const items: ImportedItem[] = [];

	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;

		const internalId = toInt(row["Internal ID"]);
		const id = makeId("achievement", internalId, name);

		const numTiers = toInt(row["Num of Tiers"]) ?? 0;

		const tiers: Array<{
			requirement: number | null;
			reward: number | null;
			modifier: string | null;
			noun: string | null;
		}> = [];
		for (let i = 1; i <= 6; i++) {
			const req = row[`Tier ${i}`];
			if (req === undefined || req === "NA") break;
			tiers.push({
				requirement: toInt(req),
				reward: toInt(row[`Tier ${i} Reward`]),
				modifier: toStr(row[`Tier ${i} Modifier`]),
				noun: toStr(row[`Tier ${i} Noun`]),
			});
		}

		items.push({
			id,
			category: "achievement",
			name,
			image: null,
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: null,
				wiki_url: null,
				version_added: toStr(row["Version Added"]),
				unlocked: true,
				internalName: toStr(row["Internal Name"]),
				internalCategory: toStr(row["Internal Category"]),
				number: toInt(row["#"]),
				description: toStr(row["Achievement Description"]),
				criteria: toStr(row["Achievement Criteria"]),
				num_tiers: numTiers,
				tiers,
				sequential: toBool(row.Sequential) ?? false,
			},
		});
	}

	return items;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
	const items = buildAchievements();
	console.log(`-- Achievements: ${items.length}`);
	console.log(generateSQL(items));
}
