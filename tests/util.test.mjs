// Pruebas de las utilidades del frontend que protegen contra HTML inyectado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ytId, esc } from "../src/lib/util.js";
import { supabaseUrl } from "../lib/billing.mjs";

test("supabaseUrl acepta la URL del panel con o sin /rest/v1/", () => {
  for (const u of [
    "https://abc.supabase.co",
    "https://abc.supabase.co/",
    "https://abc.supabase.co/rest/v1/",
    "https://abc.supabase.co/rest/v1",
    " https://abc.supabase.co/auth/v1/ ",
  ]) {
    process.env.SUPABASE_URL = u;
    assert.equal(supabaseUrl(), "https://abc.supabase.co", u);
  }
  delete process.env.SUPABASE_URL;
});

test("ytId acepta los formatos de enlace de YouTube", () => {
  assert.equal(ytId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(ytId("https://youtu.be/dQw4w9WgXcQ?t=10"), "dQw4w9WgXcQ");
  assert.equal(ytId("https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=x"), "dQw4w9WgXcQ");
  assert.equal(ytId("https://music.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(ytId("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(ytId("https://www.youtube.com/embed/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
});

test("ytId rechaza IDs con caracteres que podrían inyectar HTML", () => {
  assert.equal(ytId('https://www.youtube.com/watch?v=abc"onmouseover="alert(1)'), null);
  assert.equal(ytId("https://www.youtube.com/watch?v=<script>"), null);
  assert.equal(ytId("https://youtu.be/abc%22%3E"), null);
});

test("ytId rechaza dominios que solo terminan parecido", () => {
  assert.equal(ytId("https://evilyoutube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(ytId("https://youtube.com.evil.net/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(ytId("no es un enlace"), null);
});

test("esc escapa los caracteres especiales de HTML", () => {
  assert.equal(esc(`<a href="x" onclick='y'>&</a>`), "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
});
