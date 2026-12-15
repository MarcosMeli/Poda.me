import * as THREE from 'three';
import { type Categoria, type Rama, ejeDe, largoDe, perpendicular, puntoEn, radioEn, recorrer } from './arbol';
import type { Especie } from './especies';

/**
 * Simulación simple de crecimiento para la línea de tiempo.
 * - Las puntas sanas se alargan (más la guía y los chupones) y todas las ramas engrosan.
 * - Cada tanto, una yema cerca de la punta brota una rama lateral.
 * - Las ramas despuntadas rebrotan desde la yema de más arriba: si estaba hacia adentro, la rama nueva cierra la copa;
 *   si era un chupón o un hijuelo despuntado, rebrota con varios brotes vigorosos.
 * - Con los años aparecen problemas nuevos: chupones, hijuelos y, en las formas recortadas, ramas que se salen.
 */

const ARRIBA = new THREE.Vector3(0, 1, 0);
const PASO_YEMAS = 0.07;

export function crecer(raiz: Rama, especie: Especie, meses: number, rnd: () => number) {
  const anios = meses / 12;
  const c = especie.crecimiento;
  const MAX_RAMAS = c.maxRamas ?? 450;
  const CRECIMIENTO_POR_BROTE = c.brote ?? 0.14;
  const todas: Rama[] = [];
  let maxId = 0;
  recorrer(raiz, (r) => {
    todas.push(r);
    maxId = Math.max(maxId, r.id);
  });
  let siguienteId = maxId + 1;
  let total = todas.length;

  const nueva = (padre: Rama, t: number, dir: THREE.Vector3, largo: number, radio: number, categoria: Categoria = 'normal') => {
    const inicio = puntoEn(padre, t);
    const r: Rama = {
      id: siguienteId++,
      inicio,
      fin: inicio.clone().addScaledVector(dir.clone().normalize(), largo),
      radioBase: radio,
      radioPunta: radio * 0.6,
      nivel: padre.nivel + 1,
      padre,
      tEnPadre: t,
      hijas: [],
      categoria,
      prioritaria: categoria !== 'normal',
      yemas: [],
      eliminada: false,
      crecido: 0,
    };
    padre.hijas.push(r);
    agregarYemasEntre(r, 0, largo, rnd);
    total++;
    return r;
  };

  const direccionDeBrote = (r: Rama, dirYema: THREE.Vector3, vigor = 0.25) =>
    dirYema.clone().multiplyScalar(0.8).add(ejeDe(r).multiplyScalar(0.55)).add(ARRIBA.clone().multiplyScalar(vigor)).normalize();

  for (const r of todas) {
    if (r.eliminada || r.categoria === 'seca') continue;

    // Engrosar: más el tronco y las ramas principales
    const engrosa = anios * (r.nivel === 0 ? 0.003 : 0.002 / r.nivel);
    r.radioBase += engrosa;
    r.radioPunta = Math.min(r.radioBase * 0.9, r.radioPunta + engrosa * 0.6);

    // Rebrote desde las yemas de un corte
    if (r.corte && !r.rebrotado && r.yemas.length > 0) {
      r.rebrotado = true;
      const yemas = [...r.yemas].sort((a, b) => b.t - a.t);
      const vigoroso = r.categoria === 'chupon' || r.categoria === 'hijuelo' || r.categoria === 'codominante';
      const cantidad = vigoroso ? Math.min(3, yemas.length) : rnd() < 0.5 ? Math.min(2, yemas.length) : 1;
      for (let i = 0; i < cantidad && total < MAX_RAMAS; i++) {
        const y = yemas[i];
        const dir = direccionDeBrote(r, y.dir, vigoroso ? 1.2 : 0.25);
        let categoria: Categoria = vigoroso ? 'chupon' : 'normal';
        const pos = puntoEn(r, y.t);
        const afuera = new THREE.Vector3(pos.x, 0, pos.z).normalize();
        if (!vigoroso && new THREE.Vector3(dir.x, 0, dir.z).normalize().dot(afuera) < -0.3) categoria = 'adentro';
        const largo = Math.max(0.03, c.anual * anios * (vigoroso ? 1.6 : 0.8));
        nueva(r, y.t, dir, largo, Math.max(0.004, radioEn(r, y.t) * 0.55), categoria);
        r.yemas = r.yemas.filter((x) => x !== y);
      }
      continue;
    }

    // Alargar la punta
    if (r.nivel === 0 || r.corte) continue;
    let vigor = c.anual * Math.pow(0.75, r.nivel - 1);
    if (r.esLider) vigor *= 1.4;
    if (r.categoria === 'chupon') vigor *= 2;
    if (r.categoria === 'hijuelo') vigor *= 1.2;
    const extra = vigor * anios;
    if (extra <= 0) continue;
    const L = largoDe(r);
    const nuevoL = L + extra;
    const k = L / nuevoL;
    r.yemas.forEach((y) => (y.t *= k));
    r.hijas.forEach((h) => (h.tEnPadre *= k));
    const eje = ejeDe(r);
    r.fin.copy(r.inicio).addScaledVector(eje, nuevoL);
    agregarYemasEntre(r, L, nuevoL, rnd);

    // Brote lateral desde una yema cerca de la punta
    r.crecido = (r.crecido ?? 0) + extra;
    while (r.crecido >= CRECIMIENTO_POR_BROTE && r.nivel < c.maxNivel && total < MAX_RAMAS) {
      r.crecido -= CRECIMIENTO_POR_BROTE;
      const candidatas = r.yemas.filter((y) => y.t > 0.45 && y.t < 0.92);
      if (candidatas.length === 0) break;
      const y = candidatas[Math.floor(rnd() * candidatas.length)];
      nueva(r, y.t, direccionDeBrote(r, y.dir), 0.05, Math.max(0.004, radioEn(r, y.t) * 0.55));
      r.yemas = r.yemas.filter((x) => x !== y);
    }
  }

  // Problemas nuevos con los años
  const vivas = todas.filter((r) => !r.eliminada && r.categoria === 'normal' && !r.corte);
  if (c.chupon > 0 && rnd() < c.chupon * anios && total < MAX_RAMAS) {
    const madres = vivas.filter((r) => r.nivel === 1 || (r.nivel === 2 && r.padre?.esLider));
    const p = madres[Math.floor(rnd() * madres.length)];
    if (p) nueva(p, 0.3 + rnd() * 0.3, new THREE.Vector3(rnd() * 0.1 - 0.05, 1, rnd() * 0.1 - 0.05), 0.12, Math.max(0.006, radioEn(p, 0.4) * 0.45), 'chupon');
  }
  if (c.hijuelo > 0 && rnd() < c.hijuelo * anios && total < MAX_RAMAS) {
    const tope = especie.apariencia.injerto !== null ? especie.apariencia.injerto * 0.8 : 0.1;
    const ang = rnd() * Math.PI * 2;
    nueva(raiz, 0.03 + rnd() * tope, new THREE.Vector3(Math.cos(ang) * 0.6, 1, Math.sin(ang) * 0.6), 0.1, 0.006, 'hijuelo');
  }
  // Rosal: cada temporada salen tallos nuevos desde la corona
  if (especie.tipo === 'floral' && rnd() < 0.9 * anios && total < MAX_RAMAS) {
    const ang = rnd() * Math.PI * 2;
    const d = new THREE.Vector3(Math.cos(ang) * 0.35, 1, Math.sin(ang) * 0.35);
    nueva(raiz, 0.95, d, 0.1, 0.009);
  }
  // Formas recortadas: las ramas que más se salen del contorno hay que recortarlas (como mucho 8 a la vez)
  if (especie.forma) {
    const { centro, radio } = especie.forma;
    let pendientes = 0;
    const candidatas: { r: Rama; d: number }[] = [];
    recorrer(raiz, (r) => {
      if (r.eliminada || r.nivel === 0) return;
      if (r.categoria === 'sobresale' && r.prioritaria) pendientes++;
      if (r.categoria !== 'normal' || r.corte) return;
      const d = r.fin.distanceTo(centro) - radio;
      if (d > 0.08 && r.inicio.distanceTo(centro) < radio + 0.02) candidatas.push({ r, d });
    });
    candidatas
      .sort((a, b) => b.d - a.d)
      .slice(0, Math.max(0, 8 - pendientes))
      .forEach(({ r }) => {
        r.categoria = 'sobresale';
        r.prioritaria = true;
      });
  }
}

/** Agrega yemas en el tramo [desde, hasta] (en metros desde la base de la rama). */
function agregarYemasEntre(r: Rama, desde: number, hasta: number, rnd: () => number) {
  const L = largoDe(r);
  if (L <= 0) return;
  const eje = ejeDe(r);
  const base = perpendicular(eje);
  const ultima = r.yemas.reduce((m, y) => Math.max(m, y.t * L), Math.max(0.04, desde - PASO_YEMAS));
  let i = r.yemas.length;
  for (let d = ultima + PASO_YEMAS; d < hasta - 0.02; d += PASO_YEMAS, i++) {
    const dir = base.clone().applyAxisAngle(eje, i * 2.4 + rnd() * 0.3).normalize();
    r.yemas.push({ t: d / L, dir });
  }
}
