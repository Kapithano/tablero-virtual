// La versión sale de package.json (vite.config.js la inyecta al compilar).
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'
