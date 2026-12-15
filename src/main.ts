import * as THREE from 'three';
import './estilos.css';
import { crearEscena } from './escena';
import { ArbolVisual, distanciaAlCuello, generarLimonero, largoDe, puntoEn, radioEn, type Rama } from './arbol';
import { evaluarCorte, type Evaluacion } from './evaluacion';
import { Interaccion, type Estado } from './interaccion';
import { Tijera } from './tijera';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const canvas = $<HTMLCanvasElement>('#escena');
const { escena, camara, controles, iniciar, enRedimension } = crearEscena(canvas);
const tijera = new Tijera(camara, escena);
enRedimension((a) => tijera.ajustar(a));

// ---------- estado del juego ----------

const COSTO_PISTA = 5;
const LIMITE_COPA = 0.25;

let arbol: ArbolVisual;
let puntos = 0;
let cortes = 0;
let volumenQuitado = 0;
let terminado = false;
const cayendo: { obj: THREE.Object3D; vel: number; giro: THREE.Vector3 }[] = [];
let pista: { malla: THREE.Mesh; hasta: number } | null = null;

function nuevoArbol(semilla = 7) {
  if (arbol) escena.remove(arbol.grupo);
  arbol = new ArbolVisual(generarLimonero(semilla));
  escena.add(arbol.grupo);
  arbol.mostrarFollaje($('#btn-follaje').getAttribute('aria-pressed') === 'true');
  puntos = 0;
  cortes = 0;
  volumenQuitado = 0;
  terminado = false;
  $('#resultado').hidden = true;
  actualizarMarcador();
  actualizarAyuda(interaccion?.estado ?? { tipo: 'apuntando' });
}

// ---------- interfaz ----------

function actualizarMarcador() {
  $('#puntos').textContent = String(puntos);
  $('#cortes').textContent = String(cortes);
  $('#pendientes').textContent = String(arbol.ramasPrioritariasPendientes().length);
  const pct = volumenQuitado / arbol.volumenCopa;
  const podado = $('#podado');
  podado.textContent = `${Math.round(pct * 100)}%`;
  podado.style.color = pct > LIMITE_COPA ? 'var(--mal)' : '';
}

const esTactil = matchMedia('(pointer: coarse)').matches;

function actualizarAyuda(estado: Estado) {
  const ayuda = $('#ayuda');
  const panel = $('#angulo');
  if (estado.tipo === 'fijado') {
    const n = interaccion.normalActual();
    if (n) tijera.colocarEnCorte(puntoEn(estado.rama, estado.t), n, radioEn(estado.rama, estado.t));
  } else {
    tijera.volverAMano();
  }
  if (estado.tipo === 'apuntando') {
    panel.hidden = true;
    ayuda.textContent = esTactil
      ? 'Arrastrá para girar · Pellizcá para acercarte · Dos dedos para subir y bajar · Tocá una rama para fijar el corte'
      : 'Arrastrá para girar · Rueda para acercarte · Botón derecho para subir y bajar · Click en una rama para fijar el corte';
  } else {
    panel.hidden = false;
    const grados = Math.round(THREE.MathUtils.radToDeg(estado.inclinacion));
    $('#angulo-valor').textContent = `Inclinación ${grados}°`;
    ayuda.textContent = esTactil
      ? 'Arrastrá para inclinar (↕) y girar (↔) el corte · Tocá de nuevo para cortar'
      : 'Mové el mouse para inclinar (↕) y girar (↔) el corte · Click para cortar · Esc para cancelar';
  }
}

let temporizadorAviso = 0;
function aviso(texto: string, ms = 2600) {
  const el = $('#aviso');
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = window.setTimeout(() => (el.hidden = true), ms);
}

function mostrarResultado(ev: Evaluacion, extra?: string) {
  $('#resultado-titulo').textContent = ev.titulo;
  $('#resultado-total').textContent = `${ev.total}/100`;
  const lista = $('#resultado-criterios');
  lista.innerHTML = '';
  for (const c of ev.criterios) {
    const li = document.createElement('li');
    const ratio = c.puntos / c.max;
    li.className = ratio >= 0.8 ? 'ok' : ratio >= 0.4 ? 'medio' : 'mal';
    const cab = document.createElement('div');
    cab.className = 'cab';
    cab.innerHTML = `<span></span><span>${c.puntos}/${c.max}</span>`;
    cab.firstElementChild!.textContent = c.nombre;
    const p = document.createElement('div');
    p.textContent = c.texto;
    li.append(cab, p);
    lista.append(li);
  }
  if (extra) {
    const li = document.createElement('li');
    li.className = 'mal';
    li.textContent = extra;
    lista.append(li);
  }
  $('#resultado').hidden = false;
}

// ---------- cortes ----------

function alCortar(rama: Rama, t: number, normal: THREE.Vector3) {
  const pendientes = arbol.ramasPrioritariasPendientes().filter((r) => r !== rama).length;
  const ev = evaluarCorte({ rama, t, normal, prioritariasPendientes: pendientes });
  const { caidos, volumenQuitado: vol } = arbol.cortar(rama, t, normal);
  tijera.cortar();
  quitarPista();

  for (const obj of caidos) {
    escena.attach(obj);
    cayendo.push({
      obj,
      vel: 0,
      giro: new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(2),
    });
  }

  const antes = volumenQuitado / arbol.volumenCopa;
  volumenQuitado += vol;
  const despues = volumenQuitado / arbol.volumenCopa;
  let extra: string | undefined;
  let total = ev.total;
  if (despues > LIMITE_COPA) {
    total = Math.max(0, total - 20);
    extra =
      antes <= LIMITE_COPA
        ? `Te pasaste del 25% de la copa en esta temporada (−20). Una poda excesiva estresa al limonero y provoca chupones.`
        : `Seguís por encima del 25% de la copa (−20).`;
  }
  puntos += total;
  cortes++;
  mostrarResultado({ ...ev, total }, extra);
  actualizarMarcador();

  if (!terminado && arbol.ramasPrioritariasPendientes().length === 0) {
    terminado = true;
    aviso(`¡Sacaste todas las ramas prioritarias! Puntaje: ${puntos} en ${cortes} cortes.`, 5000);
  }
}

const interaccion = new Interaccion(canvas, camara, controles, escena, () => arbol, {
  alCambiarEstado: actualizarAyuda,
  alCortar,
  alAviso: (t) => aviso(t),
});

// ---------- pista ----------

const TEXTO_PISTA: Record<string, string> = {
  seca: 'Hay una rama seca (gris, sin hojas). Sacala entera, cortando justo por fuera del cuello.',
  hijuelo: 'Mirá la base del tronco: hay un hijuelo debajo del injerto. Sacalo desde su nacimiento.',
  chupon: 'Hay un chupón: un brote verde, vertical y vigoroso. Sacalo entero junto a la rama que lo sostiene.',
  adentro: 'Hay una rama que crece hacia el centro de la copa. Sacala desde su base para abrir el centro.',
};

function quitarPista() {
  if (!pista) return;
  (pista.malla.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
  pista = null;
}

$('#btn-pista').addEventListener('click', () => {
  const sig = arbol.ramasPrioritariasPendientes()[0];
  if (!sig) {
    aviso('No quedan ramas prioritarias. El limonero necesita poca poda: ¡ya casi está!');
    return;
  }
  quitarPista();
  const malla = arbol.mallaDe(sig)!;
  pista = { malla, hasta: performance.now() + 6000 };
  // Sugerencia de lugar: ~15 mm por fuera del cuello
  const L = largoDe(sig);
  let t = 0.02;
  while (t < 0.5 && distanciaAlCuello(sig, t) < 0.015) t += 0.005 / L;
  interaccion.marcar(sig, t);
  puntos = Math.max(0, puntos - COSTO_PISTA);
  actualizarMarcador();
  aviso(`💡 ${TEXTO_PISTA[sig.categoria]} (−${COSTO_PISTA} puntos)`, 5000);
});

// ---------- botones ----------

$('#btn-follaje').addEventListener('click', (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  const visible = b.getAttribute('aria-pressed') !== 'true';
  b.setAttribute('aria-pressed', String(visible));
  arbol.mostrarFollaje(visible);
});
$('#btn-reiniciar').addEventListener('click', () => {
  interaccion.cancelar();
  nuevoArbol(Math.floor(Math.random() * 10000));
});
$('#tipo-arbol').addEventListener('change', () => nuevoArbol(Math.floor(Math.random() * 10000)));
$('#btn-cortar').addEventListener('click', () => interaccion.cortar());
$('#btn-cancelar').addEventListener('click', () => interaccion.cancelar());
$('#btn-cerrar-resultado').addEventListener('click', () => ($('#resultado').hidden = true));
// Al volver a tocar el árbol, el panel de resultado se cierra para no tapar la vista
canvas.addEventListener('pointerdown', () => ($('#resultado').hidden = true));

// ---------- bucle ----------

nuevoArbol();

iniciar((dt) => {
  tijera.actualizar(dt);
  for (let i = cayendo.length - 1; i >= 0; i--) {
    const c = cayendo[i];
    c.vel -= 9.8 * dt;
    c.obj.position.y += c.vel * dt;
    c.obj.rotation.x += c.giro.x * dt;
    c.obj.rotation.z += c.giro.z * dt;
    if (c.obj.position.y < -3) {
      escena.remove(c.obj);
      cayendo.splice(i, 1);
    }
  }
  if (pista) {
    const m = pista.malla.material as THREE.MeshStandardMaterial;
    const k = (Math.sin(performance.now() / 180) + 1) / 2;
    m.emissive.setRGB(0.9 * k, 0.6 * k, 0);
    if (performance.now() > pista.hasta) quitarPista();
  }
});

// Para pruebas automáticas desde la consola
Object.assign(window, {
  __poda: { get arbol() { return arbol; }, interaccion, camara, controles, distanciaAlCuello, largoDe },
});
