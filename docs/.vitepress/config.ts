import { defineConfig } from 'vitepress';

const base = process.env.VITEPRESS_BASE ?? '/';

export default defineConfig({
  title: 'Camera Lab',
  description: 'A composable camera system for Babylon.js, three.js and PlayCanvas.',
  base,
  head: [['link', { rel: 'icon', href: `${base}favicon.svg` }]],
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/install' },
      { text: 'API', link: '/api/' },
      { text: 'Demos', link: '/guide/demos' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Install', link: '/guide/install' },
          { text: 'First camera', link: '/guide/first-camera' },
          { text: 'Modes and presets', link: '/guide/modes' },
          { text: 'Input', link: '/guide/input' },
          { text: 'Events', link: '/guide/events' },
          { text: 'Plugins and collision', link: '/guide/extending' },
          { text: 'Cinematics', link: '/guide/cinematics' },
          { text: 'Timeline editor', link: '/guide/editor' },
          { text: 'XR and stereo', link: '/guide/xr' },
          { text: 'Lens and optics', link: '/guide/lens' },
          { text: 'Accessibility', link: '/guide/accessibility' },
          { text: 'Occlusion and focus', link: '/guide/occlusion-focus' },
          { text: 'Camera motion', link: '/guide/camera-motion' },
          { text: 'Adapters', link: '/guide/adapters' },
          { text: 'Capability matrix', link: '/guide/capabilities' },
          { text: 'Migration', link: '/guide/migration' },
          { text: 'Player', link: '/guide/player' },
          { text: 'Testing', link: '/guide/testing' },
          { text: 'Demos and hosting', link: '/guide/demos' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Generated API', link: '/api/' },
        ],
      },
    ],
    outline: { level: [2, 3] },
    search: { provider: 'local' },
  },
});
