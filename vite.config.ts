import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [vue(), tailwindcss()],
	resolve: {
		alias: {
			"@": resolve(__dirname, "src/client"),
			"@server": resolve(__dirname, "src/server"),
			"@shared": resolve(__dirname, "src/shared"),
		},
	},
	root: ".",
	build: {
		outDir: "dist/client",
	},
	server: {
		hmr: false,
		proxy: {
			"/api": {
				target: "http://localhost:8787",
				changeOrigin: true,
				ws: true,
			},
		},
	},
});
