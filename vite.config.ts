import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: './',
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  plugins: mode === 'yandex'
    ? [{
        name: 'yandex-games-sdk',
        transformIndexHtml() {
          return [{ tag: 'script', attrs: { src: '/sdk.js' }, injectTo: 'head-prepend' }]
        },
      }]
    : [],
}))
