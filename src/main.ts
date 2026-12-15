import * as THREE from 'three';
import './estilos.css';
import { crearEscena } from './escena';
import { ArbolVisual, distanciaAlCuello, materialCorteza, largoDe, puntoEn, radioEn, type Rama } from './arbol';
import { ESPECIES, type Especie, type EspecieId } from './especies';
import { evaluarCorte, type Evaluacion } from './evaluacion';
import { crecer } from './crecimiento';
import { aleatorio } from './arbol';
import { Interaccion, type Estado } from './interaccion';
import { Tijera } from './tijera';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const canvas = $<HTMLCanvasElement>('#escena');
const { escena, camara, controles, iniciar, enRedimension } = crearEscena(canvas);
const tijera = new Tijera(camara, escena);
enRedimension((a) => tijera.ajustar(a));

// ---------- estado del juego ----------

const COSTO_PISTA = 5;

let arbol: ArbolVisual;
let especie: Especie = ESPECIES.limonero;
let puntos = 0;
let cortes = 0;
let volumenQuitado = 0;
let terminado = false;
const cayendo: { obj: THREE.Object3D; vel: number; giro: THREE.Vector3 }[] = [];
let pista: { malla: THREE.Mesh; hasta: number } | null = null;

let mesesTranscurridos = 0;
let mesesTemporada = 0;
let rndCrecimiento = aleatorio(1);
let creciendo = false;

function quitarArbol() {
  if (!arbol) return;
  escena.remove(arbol.grupo);
  arbol.grupo.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
  });
}

function nuevoArbol(semilla = 7, id?: EspecieId) {
  quitarArbol();
  mesesTranscurridos = 0;
  mesesTemporada = 0;
  rndCrecimiento = aleatorio(semilla + 1);
  if (id) {
    especie = ESPECIES[id];
    // Encuadre inicial según el tamaño de la planta
    controles.maxDistance = 4;
    controles.target.set(0, especie.alturaVista, 0);
    camara.position.set(especie.distanciaVista * 0.2, Math.max(1.2, especie.alturaVista + 0.5), especie.distanciaVista);
    controles.update();
  }
  arbol = new ArbolVisual(especie.generar(semilla), especie.apariencia);
  escena.add(arbol.grupo);
  arbol.mostrarFollaje($('#btn-follaje').getAttribute('aria-pressed') === 'true');
  puntos = 0;
  cortes = 0;
  volumenQuitado = 0;
  terminado = false;
  $('#resultado').hidden = true;
  $('#aviso').hidden = true;
  actualizarMarcador();
  actualizarEdad();
  actualizarAyuda(interaccion?.estado ?? { tipo: 'apuntando' });
}

// ---------- línea de tiempo ----------

function textoEdad(mesesTotales: number) {
  const anios = Math.floor(mesesTotales / 12);
  const meses = mesesTotales % 12;
  const a = anios === 1 ? '1 año' : `${anios} años`;
  const m = meses === 1 ? '1 mes' : `${meses} meses`;
  return meses === 0 ? a : anios === 0 ? m : `${a} y ${m}`;
}

function actualizarEdad() {
  $('#edad').textContent = textoEdad(especie.crecimiento.edadInicial * 12 + mesesTranscurridos);
}

/** Reconstruye la malla del árbol a partir de su estructura (después de crecer). */
function reconstruir() {
  const raiz = arbol.raiz;
  quitarArbol();
  arbol = new ArbolVisual(raiz, especie.apariencia);
  escena.add(arbol.grupo);
  arbol.mostrarFollaje($('#btn-follaje').getAttribute('aria-pressed') === 'true');
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Si el árbol creció, alejamos la cámara para que entre entero. */
function encuadrar() {
  const caja = new THREE.Box3().setFromObject(arbol.grupo);
  const tam = caja.getSize(new THREE.Vector3());
  const alto = Math.max(tam.x, tam.y, tam.z);
  controles.maxDistance = Math.max(4, alto * 2.5);
  const centro = caja.getCenter(new THREE.Vector3());
  const nuevoObjetivo = new THREE.Vector3(controles.target.x, Math.min(centro.y, Math.max(especie.alturaVista, centro.y * 0.9)), controles.target.z);
  const desplazamiento = nuevoObjetivo.clone().sub(controles.target);
  controles.target.copy(nuevoObjetivo);
  camara.position.add(desplazamiento);
  const minimo = alto * 1.1;
  const dir = camara.position.clone().sub(controles.target);
  if (dir.length() < minimo) camara.position.copy(controles.target).addScaledVector(dir.normalize(), minimo);
  controles.update();
}

async function avanzar(meses: number) {
  if (creciendo) return;
  creciendo = true;
  interaccion.cancelar();
  quitarPista();
  $('#resultado').hidden = true;
  document.querySelectorAll<HTMLButtonElement>('.tiempo button').forEach((b) => (b.disabled = true));
  // Varios pasos chicos para que se vea crecer
  const pasos = meses <= 1 ? 1 : meses <= 12 ? 4 : 10;
  for (let i = 0; i < pasos; i++) {
    crecer(arbol.raiz, especie, meses / pasos, rndCrecimiento);
    reconstruir();
    mesesTranscurridos += meses / pasos;
    $('#edad').textContent = textoEdad(Math.round(especie.crecimiento.edadInicial * 12 + mesesTranscurridos));
    await esperar(140);
  }
  mesesTranscurridos = Math.round(mesesTranscurridos);
  actualizarEdad();
  encuadrar();
  mesesTemporada += meses;
  const nuevaTemporada = mesesTemporada >= 12;
  if (nuevaTemporada) {
    mesesTemporada = 0;
    volumenQuitado = 0;
  }
  const pendientes = arbol.ramasPrioritariasPendientes().length;
  if (pendientes > 0) terminado = false;
  actualizarMarcador();
  aviso(
    `⏳ Pasó ${textoEdad(meses)}. ${pendientes > 0 ? `Hay ${pendientes} ${pendientes === 1 ? 'rama' : 'ramas'} para revisar.` : 'No hay nada urgente para podar.'}${nuevaTemporada ? ' Empieza una nueva temporada de poda.' : ''}`,
    4000,
  );
  document.querySelectorAll<HTMLButtonElement>('.tiempo button').forEach((b) => (b.disabled = false));
  creciendo = false;
}

document.querySelectorAll<HTMLButtonElement>('.tiempo button[data-meses]').forEach((b) =>
  b.addEventListener('click', () => avanzar(Number(b.dataset.meses))),
);

// ---------- interfaz ----------

function actualizarMarcador() {
  $('#puntos').textContent = String(puntos);
  $('#cortes').textContent = String(cortes);
  $('#pendientes').textContent = String(arbol.ramasPrioritariasPendientes().length);
  const pct = volumenQuitado / arbol.volumenCopa;
  const podado = $('#podado');
  podado.textContent = `${Math.round(pct * 100)}%`;
  podado.style.color = pct > especie.limiteCopa ? 'var(--mal)' : '';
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
    // Inclinación equivalente entre 0° y 90° (el plano puede dar vueltas completas)
    const grados = Math.round(THREE.MathUtils.radToDeg(Math.acos(Math.abs(Math.cos(estado.inclinacion)))));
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
  const ev = evaluarCorte({ rama, t, normal, prioritariasPendientes: pendientes, especie });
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
  const limite = Math.round(especie.limiteCopa * 100);
  if (despues > especie.limiteCopa) {
    total = Math.max(0, total - 20);
    extra =
      antes <= especie.limiteCopa
        ? `Te pasaste del ${limite}% de la planta en esta temporada (−20). Una poda excesiva la estresa y provoca rebrotes débiles.`
        : `Seguís por encima del ${limite}% de la planta (−20).`;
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

function quitarPista() {
  if (!pista) return;
  materialCorteza(pista.malla).emissive.setHex(0x000000);
  pista = null;
}

$('#btn-pista').addEventListener('click', () => {
  const sig = arbol.ramasPrioritariasPendientes()[0];
  if (!sig) {
    aviso(
      especie.tipo === 'floral'
        ? 'No quedan tallos para sacar. Ahora acortá los tallos sanos a 30–50 cm, sobre una yema que mire hacia afuera.'
        : `No quedan ramas prioritarias. ${especie.tipo === 'frutal' ? 'El limonero necesita' : 'Los ornamentales necesitan'} poca poda: ¡ya casi está!`,
    );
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
  aviso(`💡 ${especie.pistas[sig.categoria] ?? 'Revisá la rama resaltada.'} (−${COSTO_PISTA} puntos)`, 5000);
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
$('#tipo-arbol').addEventListener('change', (e) => {
  interaccion.cancelar();
  nuevoArbol(7, (e.target as HTMLSelectElement).value as EspecieId);
});

// Pantalla completa (en iPhone Safari no está disponible para páginas web)
const btnPantalla = $<HTMLButtonElement>('#btn-pantalla');
if (!document.fullscreenEnabled) btnPantalla.hidden = true;
btnPantalla.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => aviso('Tu navegador no permite pantalla completa.'));
});
document.addEventListener('fullscreenchange', () => {
  const dentro = !!document.fullscreenElement;
  btnPantalla.innerHTML = dentro ? '⤡<span class="txt"> Salir</span>' : '⛶<span class="txt"> Pantalla completa</span>';
  btnPantalla.title = dentro ? 'Salir de pantalla completa' : 'Pantalla completa';
});
$('#btn-cortar').addEventListener('click', () => interaccion.cortar());
$('#btn-cancelar').addEventListener('click', () => interaccion.cancelar());
$('#btn-cerrar-resultado').addEventListener('click', () => ($('#resultado').hidden = true));
// Al volver a tocar el árbol, el panel de resultado se cierra para no tapar la vista
canvas.addEventListener('pointerdown', () => ($('#resultado').hidden = true));

// ---------- bucle ----------

nuevoArbol(7, 'limonero');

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
    const m = materialCorteza(pista.malla);
    const k = 0.45 + 0.55 * ((Math.sin(performance.now() / 180) + 1) / 2);
    m.emissive.setRGB(0.9 * k, 0.6 * k, 0);
    if (performance.now() > pista.hasta) quitarPista();
  }
});

// Para pruebas automáticas desde la consola
Object.assign(window, {
  __poda: { get arbol() { return arbol; }, interaccion, camara, controles, distanciaAlCuello, largoDe },
});
