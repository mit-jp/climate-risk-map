import eslintPlugin from '@nabla/vite-plugin-eslint'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer'
import { defineConfig, PluginOption } from 'vite'

export default defineConfig({
    plugins: [react(), eslintPlugin(), visualizer() as PluginOption],
    build: {
        outDir: './build',
        rollupOptions: {
            output: {
                // Libraries change less often than the app, so browsers can keep
                // them cached across deploys. Only libraries that import nothing
                // from the rest of vendor are split out: chunks that import each
                // other in a cycle fail to load.
                manualChunks: (id) => {
                    if (!id.includes('node_modules')) return undefined
                    if (/node_modules\/(d3|d3-[^/]+|topojson-client|internmap)\//.test(id))
                        return 'd3'
                    if (/node_modules\/(luxon|immutable|papaparse)\//.test(id)) return 'utils'
                    if (/node_modules\/(react|react-dom|scheduler|object-assign)\//.test(id))
                        return 'react'
                    return 'vendor'
                },
            },
        },
    },
    server: {
        proxy: {
            '/api/editor': {
                target: 'http://127.0.0.1:4040',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/editor/, ''),
            },
            '/api': {
                target: 'http://127.0.0.1:8080',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api/, ''),
            },
        },
    },
    css: {
        modules: {
            localsConvention: 'camelCaseOnly',
        },
    },
})
