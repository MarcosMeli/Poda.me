import './estilos.css';
import { crearEscena } from './escena';
import { construirMalla, generarLimonero } from './arbol';

const canvas = document.querySelector<HTMLCanvasElement>('#escena')!;
const selector = document.querySelector<HTMLSelectElement>('#tipo-arbol')!;

const { escena, iniciar } = crearEscena(canvas);

let arbolActual = construirMalla(generarLimonero());
escena.add(arbolActual);

selector.addEventListener('change', () => {
  // Por ahora solo hay limonero; los otros tipos se agregan más adelante
  escena.remove(arbolActual);
  arbolActual = construirMalla(generarLimonero({ semilla: Math.floor(Math.random() * 1000) }));
  escena.add(arbolActual);
});

iniciar();
