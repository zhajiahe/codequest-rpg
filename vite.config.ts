import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { rpgjs, tiledMapFolderPlugin } from '@rpgjs/vite'
import startServer from './src/server'

// Window polyfill is loaded via `node --import ./vite-window-polyfill.mjs`
// in the npm scripts (Vite bundles this config and would otherwise reorder
// an inline polyfill after canvasengine).

/** Decode %5B/%5D so bracketed Pipoya filenames resolve when clients encode them. */
function decodeMapAssetUrls() {
  const middleware = (req: any, _res: any, next: any) => {
    if (req.url?.startsWith('/map/') && req.url.includes('%')) {
      try {
        req.url = decodeURIComponent(req.url)
      } catch {
        // leave url unchanged
      }
    }
    next()
  }
  return {
    name: 'codequest:decode-map-urls',
    enforce: 'pre' as const,
    configureServer(server: any) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server: any) {
      server.middlewares.use(middleware)
    },
  }
}

export default defineConfig({
  optimizeDeps: {
    include: ['pixi.js > @xmldom/xmldom'],
  },
  plugins: [
    vue(),
    decodeMapAssetUrls(),
    tiledMapFolderPlugin({
      sourceFolder: './src/tiled',
      publicPath: '/map',
      buildOutputPath: 'map',
    }),
    ...rpgjs({
      server: startServer,
    }),
  ],
})
