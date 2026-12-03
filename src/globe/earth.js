// La Tierra con imágenes de la NASA, dibujada con WebGL debajo del mapa de d3.
// Usa la misma proyección ortográfica y la misma rotación que d3 (proj.rotate()), así los pines,
// las fronteras y los nombres que dibuja d3 encima calzan con la imagen.
// Luz: el sol real (src/lib/sun.js) ilumina el lado de día; en el de noche se ven las luces de las
// ciudades; el mar refleja el sol y la atmósfera brilla en el borde.
// Imágenes (dominio público): Blue Marble Next Generation, julio 2004, y Black Marble 2016,
// de NASA Earth Observatory (ver textures/CREDITS.txt).
import dayUrl from "./textures/earth-day-2k.jpg";
import day4kUrl from "./textures/earth-day-4k.jpg";
import nightUrl from "./textures/earth-night-2k.jpg";
import waterUrl from "./textures/earth-water-1k.png";

import { RAD } from "./math.js";
export { viewToLonLat, sunView } from "./math.js";

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
uniform vec2 uRes;      // tamaño del lienzo en píxeles del dispositivo
uniform vec2 uCenter;   // centro del globo (desde arriba a la izquierda)
uniform float uR;       // radio del globo
uniform vec3 uRot;      // rotación de d3 en radianes: λ, φ, γ
uniform vec3 uSun;      // dirección del sol en la pantalla
uniform sampler2D uDay, uNight, uWater;
const float PI = 3.14159265;
const vec3 ATMO = vec3(0.32, 0.62, 1.0);

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 q = (p - uCenter) / uR;
  q.y = -q.y;
  float r2 = dot(q, q);

  // fuera de la esfera: halo de la atmósfera, más brillante del lado del sol
  if (r2 > 1.0) {
    float h = (sqrt(r2) - 1.0) / 0.075;
    if (h > 1.0) discard;
    float lit = smoothstep(-0.6, 0.9, dot(normalize(q), normalize(uSun.xy + vec2(1e-4))) * 0.7 + uSun.z * 0.3);
    float a = pow(1.0 - h, 2.2) * (0.18 + 0.62 * lit);
    gl_FragColor = vec4(ATMO * a, a);
    return;
  }

  // de la pantalla a la esfera, y de ahí a longitud y latitud (inversa de la rotación de d3)
  float z = sqrt(1.0 - r2);
  vec3 N = vec3(q, z);
  float lam = atan(N.x, N.z), phi = asin(clamp(N.y, -1.0, 1.0));
  float cp = cos(phi);
  float px = cos(lam) * cp, py = sin(lam) * cp, pz = sin(phi);
  float cdp = cos(uRot.y), sdp = sin(uRot.y), cdg = cos(uRot.z), sdg = sin(uRot.z);
  float k = pz * cdg - py * sdg;
  float lam1 = atan(py * cdg + pz * sdg, px * cdp + k * sdp);
  float phi1 = asin(clamp(k * cdp - px * sdp, -1.0, 1.0));
  float u = (lam1 - uRot.x + PI) / (2.0 * PI);
  vec2 uv = vec2(fract(u), (0.5 * PI - phi1) / PI);
#ifdef GL_OES_standard_derivatives
  // en la línea de cambio de fecha la coordenada salta de 1 a 0: se usa la versión sin salto
  vec2 uv2 = vec2(fract(u + 0.5) - 0.5, uv.y);
  if (fwidth(uv2.x) < fwidth(uv.x)) uv = uv2;
#endif

  vec3 day = texture2D(uDay, uv).rgb;
  float lights = texture2D(uNight, uv).r;
  float water = texture2D(uWater, uv).r;

  float ndl = dot(N, uSun);
  float dayAmt = smoothstep(-0.10, 0.20, ndl);
  vec3 col = day * (0.10 + 0.95 * clamp(ndl * 1.15 + 0.12, 0.0, 1.0));
  // de noche: un poco de la imagen de día y las luces de las ciudades
  col = mix(day * 0.04 + vec3(0.004, 0.008, 0.02), col, dayAmt);
  col += vec3(1.0, 0.76, 0.42) * pow(lights, 1.7) * 1.25 * (1.0 - dayAmt);
  // reflejo del sol en el mar
  vec3 H = normalize(uSun + vec3(0.0, 0.0, 1.0));
  float nh = max(dot(N, H), 0.0);
  float spec = (pow(nh, 220.0) * 0.45 + pow(nh, 24.0) * 0.06) * water * dayAmt;
  col += vec3(1.0, 0.93, 0.80) * spec;
  // franja anaranjada del atardecer en la línea de día y noche
  col += vec3(1.0, 0.42, 0.18) * exp(-pow(ndl * 8.0, 2.0)) * 0.07;
  // atmósfera en el borde de la esfera
  float fres = pow(1.0 - z, 2.6);
  col = mix(col, ATMO * (0.12 + 0.95 * clamp(ndl + 0.35, 0.0, 1.0)), fres * 0.8);
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * Prepara el lienzo. Devuelve null si el navegador no tiene WebGL (el globo sigue con el dibujo
 * de siempre). onReady se llama cuando están las imágenes, para volver a pintar.
 */
export function createEarth(canvas, onReady) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true });
  if (!gl) return null;
  gl.getExtension("OES_standard_derivatives");
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = sh(gl.VERTEX_SHADER, VERT),
    fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ["uRes", "uCenter", "uR", "uRot", "uSun", "uDay", "uNight", "uWater"])
    U[n] = gl.getUniformLocation(prog, n);
  gl.uniform1i(U.uDay, 0);
  gl.uniform1i(U.uNight, 1);
  gl.uniform1i(U.uWater, 2);

  let pending = 3,
    hiAsked = false,
    dpr = 1;
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const load = (unit, url, done) => {
    const tex = gl.createTexture(),
      img = new Image();
    img.decoding = "async";
    img.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      done();
    };
    img.onerror = () => {};
    img.src = url;
  };
  const ready = () => {
    if (--pending === 0) onReady();
  };
  load(0, dayUrl, ready);
  load(1, nightUrl, ready);
  load(2, waterUrl, ready);

  return {
    get ready() {
      return pending === 0;
    },
    resize(w, h, ratio) {
      dpr = ratio;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    },
    /** cx, cy y R en píxeles de CSS; rot es proj.rotate(); sun, la dirección de sunView(). */
    draw(cx, cy, R, rot, sun) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (pending) return;
      // de cerca, la imagen de 4096 píxeles (se descarga una sola vez, la primera vez que hace falta)
      if (!hiAsked && maxTex >= 4096 && R * dpr > 1100) {
        hiAsked = true;
        load(0, day4kUrl, onReady);
      }
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform2f(U.uCenter, cx * dpr, cy * dpr);
      gl.uniform1f(U.uR, R * dpr);
      gl.uniform3f(U.uRot, (rot[0] || 0) * RAD, (rot[1] || 0) * RAD, (rot[2] || 0) * RAD);
      gl.uniform3f(U.uSun, sun[0], sun[1], sun[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
