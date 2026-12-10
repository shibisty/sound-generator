import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5190 },
  // @blueprintsjs/sound may come from a local checkout of the monorepo (file: dependency): one copy of the core and
  // the editor for the app and the package
  resolve: { dedupe: ['@blueprintsjs/core', '@blueprintsjs/editor'] },
});
