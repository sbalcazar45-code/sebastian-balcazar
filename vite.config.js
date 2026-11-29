import { defineConfig } from "vite";
import { resolve } from "node:path";

const page = (f) => resolve(import.meta.dirname, f);

// Solo se publica lo que sale en dist/: las páginas, el JS y CSS empaquetados y lo que está en public/.
// El código del servidor (api/, lib/), los scripts y el esquema SQL ya no quedan accesibles por URL.
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: page("index.html"),
        terminos: page("terminos.html"),
        privacidad: page("privacidad.html"),
        reclamos: page("reclamos.html"),
      },
    },
  },
});
