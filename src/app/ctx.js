// Contexto compartido de la app: el estado y las funciones que siguen en src/main.js, para los
// módulos que se separaron de él (src/app/*). main.js define cada valor como getter, así los
// módulos siempre leen el valor actual (DATA, por ejemplo, se rearma al cargar cada género).
export const app = {};
