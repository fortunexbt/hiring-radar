import { defineConfig } from 'vite';
import { BASE } from './src/ui/base.ts';

// The polyfill is Vite's own code for browsers older than this page supports.
export default defineConfig({ base: `${BASE}/`, build: { modulePreload: { polyfill: false } } });
