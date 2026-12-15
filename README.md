# Poda.Me

Juego 3D en el navegador para aprender a podar plantas. Hecho con [three.js](https://threejs.org), TypeScript y Vite.

## Desarrollo

```bash
npm install
npm run dev      # servidor local
npm run build    # compila a dist/
```

## Publicación

Cada push a `main` se publica en GitHub Pages con la acción `.github/workflows/deploy.yml`.
Hay que activarlo una vez en **Settings → Pages → Source: GitHub Actions**.

## Estructura

- `src/escena.ts`: escena, luces, cámara a la altura de los ojos y controles (mouse y táctil).
- `src/arbol.ts`: generación procedural del árbol (limonero) y su modelo de ramas.
- `public/guia/`: guía de poda en HTML, que funciona también como tutorial del juego.
