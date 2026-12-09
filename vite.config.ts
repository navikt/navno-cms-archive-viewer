// SvelteKit 3 has its settings here, as options of its Vite plugin. It reads no `svelte.config.js`.
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	// adapter-node makes `build/`, which `node build` runs as a server of its own
	plugins: [sveltekit({ adapter: adapter() })],
	server: { port: 5173, strictPort: true },
	preview: { port: 5173, strictPort: true },
});
