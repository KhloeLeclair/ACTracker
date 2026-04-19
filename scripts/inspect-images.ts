import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";

const buf = readFileSync("Data.xlsx");
const workbook = XLSX.read(buf);

const sheetsToCheck = [
	"Insects",
	"Fish",
	"Villagers",
	"Housewares",
	"Music",
	"Fossils",
	"Artwork",
	"Tops",
	"Recipes",
];

for (const name of sheetsToCheck) {
	const sheet = workbook.Sheets[name];
	const rows = XLSX.utils.sheet_to_json(sheet) as Record<string, unknown>[];
	const headers = Object.keys(rows[0] || {});
	const imageColumns = headers.filter((h) => /image|icon|photo|texture/i.test(h));

	console.log(`\n--- ${name} ---`);
	console.log(`Image columns: ${imageColumns.join(", ")}`);

	// Check first 3 rows for sample values
	for (let i = 0; i < Math.min(3, rows.length); i++) {
		const vals: Record<string, unknown> = {};
		for (const col of imageColumns) {
			vals[col] = rows[i][col];
		}
		console.log(`  Row ${i}: ${JSON.stringify(vals)}`);
	}
}
