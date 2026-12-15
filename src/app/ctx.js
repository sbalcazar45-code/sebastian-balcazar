// Contexto compartido de la app: el estado y las funciones que siguen en src/main.js, para los
// módulos que se separaron de él (src/app/*). main.js los comparte con share() como getters (y
// setters, si un módulo los cambia), así los módulos siempre leen el valor actual: DATA, por
// ejemplo, se rearma al cargar cada género.
export const app = {};

/**
 * Comparte valores de main.js: { nombre: [get, set?] }. Cada nombre se define una sola vez, aunque
 * varios módulos lo pidan.
 */
export function share(entries) {
  for (const [k, [get, set]] of Object.entries(entries))
    if (!Object.hasOwn(app, k)) Object.defineProperty(app, k, { get, set, enumerable: true });
}
