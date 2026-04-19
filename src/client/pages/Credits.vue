<script setup lang="ts">
import { usePageTitle } from "@/composables/usePageTitle";

usePageTitle(() => "Credits");

interface Row {
	name: string;
	href?: string;
	author: string;
	license: string;
	usedFor: string;
}

const code: Row[] = [
	{
		name: "MeteoNook",
		href: "https://github.com/Treeki/MeteoNook",
		author: 'Treeki (Ash "Ninji" Wolf)',
		license: "GPL-3.0",
		usedFor: "Weather forecasting. Ported to src/shared/weather/",
	},
	{
		name: "NHSE",
		href: "https://github.com/kwsch/NHSE",
		author: "Kurt (Cuyler36) and contributors",
		license: "GPL-3.0",
		usedFor: "Save file format reverse engineering. Basis of tsacnhsaves",
	},
	{
		name: "tsacnhsaves",
		href: "https://github.com/KhloeLeclair/tsacnhsaves",
		author: "Khloe Leclair",
		license: "GPL-3.0-or-later",
		usedFor: "TypeScript save file parser derived from NHSE. Used via npm for save imports",
	},
	{
		name: "ac-nh-turnip-prices",
		href: "https://github.com/mikebryant/ac-nh-turnip-prices",
		author: "Mike Bryant and contributors",
		license: "MIT",
		usedFor: "Turnip price prediction. Ported to src/shared/turnips/predict.ts",
	},
];

interface ResearchRow {
	label: string;
	href?: string;
	author: string;
}

const research: ResearchRow[] = [
	{
		label: "ACNH weather RNG write-up",
		href: "https://gist.github.com/Treeki/85be14d297c80c8b3c0a76375743325b",
		author: 'Ash "Ninji" Wolf',
	},
	{
		label: "Turnip RNG reverse engineering",
		author: 'Ash "Ninji" Wolf (referenced by ac-nh-turnip-prices)',
	},
];

const data: Row[] = [
	{
		name: "Nookipedia API",
		href: "https://nookipedia.com/wiki/Nookipedia:API",
		author: "Nookipedia contributors",
		license: "CC-BY-SA 3.0",
		usedFor: "Primary data source for villagers, fish, bugs, sea creatures, fossils, art, recipes, furniture, clothing, photos, interiors, gyroids, tools, and special NPCs",
	},
	{
		name: "ACNH Data Spreadsheet",
		href: "https://docs.google.com/spreadsheets/d/13d_LAJPlxMa_DubPTuirkIV4DERBMXbrWQsmSh8ReK4",
		author: "Azarro and community",
		license: "Community-compiled",
		usedFor: "Supplementary data for achievements, reactions, events, and fields not exposed by the Nookipedia API",
	},
	{
		name: "The Ultimate Catalogue CDN (nh-cdn.catalogue.ac)",
		href: "https://catalogue.ac/",
		author: "catalogue.ac",
		license: "-",
		usedFor: "Item images. Used in place of acnhcdn.com, which is missing content from the 3.0.0 update onward",
	},
	{
		name: "acnhcdn.com",
		href: "https://acnhcdn.com/",
		author: "community",
		license: "-",
		usedFor: "Art images",
	},
];

interface DepGroup {
	label: string;
	items: { name: string; href: string }[];
}

const deps: DepGroup[] = [
	{
		label: "Frontend",
		items: [
			{ name: "Vue 3", href: "https://vuejs.org/" },
			{ name: "Pinia", href: "https://pinia.vuejs.org/" },
			{ name: "vue-router", href: "https://router.vuejs.org/" },
			{ name: "Vite", href: "https://vitejs.dev/" },
			{ name: "Tailwind CSS v4", href: "https://tailwindcss.com/" },
			{ name: "Radix Vue", href: "https://www.radix-vue.com/" },
			{ name: "VueUse", href: "https://vueuse.org/" },
			{ name: "Lucide", href: "https://lucide.dev/" },
			{ name: "vuedraggable", href: "https://github.com/SortableJS/vue.draggable.next" },
			{ name: "xbr-js", href: "https://github.com/carlosascari/xbr-js" },
		],
	},
	{
		label: "Backend",
		items: [
			{ name: "Hono", href: "https://hono.dev/" },
			{ name: "Better Auth", href: "https://www.better-auth.com/" },
			{ name: "Drizzle ORM", href: "https://orm.drizzle.team/" },
			{ name: "Cloudflare Workers", href: "https://workers.cloudflare.com/" },
		],
	},
	{
		label: "Shared",
		items: [
			{ name: "Zod", href: "https://zod.dev/" },
			{ name: "SheetJS CE", href: "https://sheetjs.com/" },
		],
	},
	{
		label: "Tooling",
		items: [
			{ name: "TypeScript", href: "https://www.typescriptlang.org/" },
			{ name: "Biome", href: "https://biomejs.dev/" },
			{ name: "vue-tsc", href: "https://github.com/vuejs/language-tools" },
		],
	},
];
</script>

<template>
	<div class="credits-page">
		<h1 class="page-title">Credits</h1>
		<p class="disclaimer">
			ACTracker uses code, research, and data from the projects below. Animal Crossing: New
			Horizons and all related trademarks are property of Nintendo; ACTracker is not affiliated
			with or endorsed by Nintendo.
		</p>

		<section class="credits-section">
			<h2 class="subsection-title">Code</h2>
			<table class="credits-table">
				<thead>
					<tr>
						<th>Project</th>
						<th>Author</th>
						<th>License</th>
						<th>Used for</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in code" :key="row.name">
						<td>
							<a :href="row.href" target="_blank" rel="noopener noreferrer">{{ row.name }}</a>
						</td>
						<td>{{ row.author }}</td>
						<td><span class="license-tag">{{ row.license }}</span></td>
						<td>{{ row.usedFor }}</td>
					</tr>
				</tbody>
			</table>
		</section>

		<section class="credits-section">
			<h2 class="subsection-title">Research</h2>
			<ul class="plain-list">
				<li v-for="r in research" :key="r.label">
					<a v-if="r.href" :href="r.href" target="_blank" rel="noopener noreferrer">{{ r.label }}</a>
					<span v-else>{{ r.label }}</span>
					<span class="text-meta"> by {{ r.author }}</span>
				</li>
			</ul>
		</section>

		<section class="credits-section">
			<h2 class="subsection-title">Data</h2>
			<table class="credits-table">
				<thead>
					<tr>
						<th>Source</th>
						<th>Contributors</th>
						<th>License</th>
						<th>Used for</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in data" :key="row.name">
						<td>
							<a
								v-if="row.href"
								:href="row.href"
								target="_blank"
								rel="noopener noreferrer"
							>{{ row.name }}</a>
							<span v-else>{{ row.name }}</span>
						</td>
						<td>{{ row.author }}</td>
						<td><span class="license-tag">{{ row.license }}</span></td>
						<td>{{ row.usedFor }}</td>
					</tr>
				</tbody>
			</table>
		</section>

		<section class="credits-section">
			<h2 class="subsection-title">Runtime dependencies</h2>
			<p class="section-note">All permissively licensed (MIT / Apache-2.0 / ISC).</p>
			<div class="dep-groups">
				<div v-for="group in deps" :key="group.label" class="dep-group">
					<h3 class="dep-group-label">{{ group.label }}</h3>
					<ul class="dep-list">
						<li v-for="dep in group.items" :key="dep.name">
							<a :href="dep.href" target="_blank" rel="noopener noreferrer">{{ dep.name }}</a>
						</li>
					</ul>
				</div>
			</div>
		</section>

		<section class="credits-section">
			<h2 class="subsection-title">License</h2>
			<p>
				ACTracker is licensed under
				<a
					href="https://www.gnu.org/licenses/agpl-3.0.html"
					target="_blank"
					rel="noopener noreferrer"
				>AGPL-3.0-or-later</a>. AGPL was chosen because <code>src/shared/weather/</code> derives
				from MeteoNook (GPL-3.0) and the <code>tsacnhsaves</code> dependency derives from NHSE
				(GPL-3.0); the network-use clause applies because ACTracker is a hosted web application.
			</p>
			<p>
				Source:
				<a
					href="https://github.com/KhloeLeclair/ACTracker"
					target="_blank"
					rel="noopener noreferrer"
				>github.com/KhloeLeclair/ACTracker</a>
			</p>
		</section>
	</div>
</template>

<style scoped>
.credits-page {
	max-width: 56rem;
}

.disclaimer {
	font-size: var(--text-base);
	color: var(--accent-text-muted);
	line-height: 1.5;
	margin: var(--space-5) 0 var(--space-9);
}

.credits-section {
	margin-bottom: var(--space-9);
}

.section-note {
	font-size: var(--text-sm);
	color: var(--accent-text-muted);
	margin: 0 0 var(--space-5);
}

/* Table styling — compact, no heavy borders. Uses the surface color for
   alternating rows to keep scan-ability without clutter. */
.credits-table {
	width: 100%;
	border-collapse: collapse;
	font-size: var(--text-sm);
}

.credits-table th {
	text-align: left;
	font-size: var(--text-2xs);
	font-weight: var(--weight-bold);
	text-transform: uppercase;
	letter-spacing: 0.06em;
	color: var(--accent-text-muted);
	padding: var(--space-2) var(--space-4);
	border-bottom: 1px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
}

.credits-table td {
	padding: var(--space-3) var(--space-4);
	font-weight: var(--weight-normal);
	color: var(--accent-text);
	vertical-align: top;
	border-bottom: 1px solid color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
}

.credits-table tr:last-child td {
	border-bottom: none;
}

.credits-table a {
	color: var(--accent-primary);
	text-decoration: none;
	font-weight: var(--weight-medium);
}

.credits-table a:hover {
	text-decoration: underline;
}

.license-tag {
	display: inline-block;
	font-size: var(--text-2xs);
	font-weight: var(--weight-bold);
	color: var(--accent-primary);
	background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
	padding: 0.1rem var(--space-3);
	border-radius: var(--radius-sm);
	white-space: nowrap;
}

.plain-list {
	margin: 0;
	padding-left: var(--space-6);
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
	font-size: var(--text-sm);
	color: var(--accent-text);
}

.plain-list a {
	color: var(--accent-primary);
	text-decoration: none;
	font-weight: var(--weight-medium);
}

.plain-list a:hover {
	text-decoration: underline;
}

.dep-groups {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
	gap: var(--space-6);
}

.dep-group-label {
	font-size: var(--text-2xs);
	font-weight: var(--weight-bold);
	text-transform: uppercase;
	letter-spacing: 0.06em;
	color: var(--accent-primary);
	margin: 0 0 var(--space-3);
}

.dep-list {
	margin: 0;
	padding: 0;
	list-style: none;
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
	font-size: var(--text-sm);
}

.dep-list a {
	color: var(--accent-text);
	text-decoration: none;
	font-weight: var(--weight-normal);
}

.dep-list a:hover {
	color: var(--accent-primary);
}

.credits-section p {
	font-size: var(--text-sm);
	color: var(--accent-text);
	line-height: 1.55;
	margin: 0;
}

.credits-section p a {
	color: var(--accent-primary);
	text-decoration: none;
	font-weight: var(--weight-medium);
}

.credits-section p a:hover {
	text-decoration: underline;
}

.credits-section code {
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: var(--text-xs);
	background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
	padding: 0.1rem var(--space-2);
	border-radius: var(--radius-sm);
}
</style>
