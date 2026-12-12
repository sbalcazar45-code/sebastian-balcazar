import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const page = (f) => resolve(import.meta.dirname, f);

// Solo se publica lo que sale en dist/: las páginas, el JS y CSS empaquetados y lo que está en public/.
// El código del servidor (api/, lib/), los scripts y el esquema SQL ya no quedan accesibles por URL.
// Solo en desarrollo (npm run dev): sirve las funciones de api/ como lo hace el Worker en producción,
// para probar la ficha completa y los formularios en local. No afecta al build.
const devApi = () => ({
  name: "dev-api",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const m = req.url.match(/^\/api\/([a-z-]+)(\?.*)?$/);
      if (!m) return next();
      try {
        const mod = await import(pathToFileURL(page(`api/${m[1]}.mjs`)).href + "?t=" + Date.now());
        const handler = mod[req.method];
        if (!handler) return next();
        let body;
        if (req.method !== "GET" && req.method !== "HEAD") {
          const chunks = [];
          for await (const c of req) chunks.push(c);
          body = Buffer.concat(chunks);
        }
        const r = await handler(
          new Request("http://localhost" + req.url, { method: req.method, headers: req.headers, body }),
        );
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await r.arrayBuffer()));
      } catch (e) {
        if (e.code === "ERR_MODULE_NOT_FOUND") return next();
        res.statusCode = 500;
        res.end(String(e));
      }
    });
  },
});

export default defineConfig({
  // Tailwind CSS v4: procesa src/styles.css (tema en src/styles/theme.css)
  plugins: [tailwindcss(), devApi()],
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
        notFound: page("404.html"),
        artistas: page("artistas.html"),
        artista: page("artista.html"),
      },
    },
  },
});
