// El repo no trae @types/three (three se usa en el kit del iframe como módulo
// suelto). El carril rápido lo importa sin tipos; la API usada está acotada a
// src/lib/rapido/globo3d.ts.
declare module "three";
