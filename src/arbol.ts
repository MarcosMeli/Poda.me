import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Tipos de rama que reconoce el juego.
 * - normal: rama sana
 * - seca: madera muerta (prioridad 1)
 * - hijuelo: brote que sale debajo del injerto (siempre se saca)
 * - chupon: brote vertical muy vigoroso
 * - adentro: rama que crece hacia el centro de la copa
 * - codominante: segunda guía que compite con la principal (ornamentales)
 * - cruzada: rama que cruza la copa y roza a otras
 * - debil: tallo más fino que un lápiz (rosales)
 * - bajo: brote en el tronco por debajo de la altura de la copa (árboles en formación)
 * - sobresale: rama que se sale de la forma recortada (topiaria); se recorta al contorno
 */
export type Categoria =
  | 'normal'
  | 'seca'
  | 'hijuelo'
  | 'chupon'
  | 'adentro'
  | 'codominante'
  | 'cruzada'
  | 'debil'
  | 'sobresale'
  | 'bajo';

export interface Yema {
  /** Posición a lo largo de la rama (0 = base, 1 = punta). */
  t: number;
  /** Dirección hacia donde apunta la yema (perpendicular a la rama). */
  dir: THREE.Vector3;
}

export interface Rama {
  id: number;
  inicio: THREE.Vector3;
  fin: THREE.Vector3;
  radioBase: number;
  radioPunta: number;
  nivel: number;
  padre: Rama | null;
  /** Dónde nace sobre la rama madre (0 a 1). */
  tEnPadre: number;
  hijas: Rama[];
  categoria: Categoria;
  /** true si es la rama "raíz" de un problema que hay que corregir (cuenta para el objetivo). */
  prioritaria: boolean;
  yemas: Yema[];
  eliminada: boolean;
  /** Guía principal (cortarla es descopar). */
  esLider?: boolean;
  /** Si la punta fue cortada: el plano del corte (la rama ya no se alarga; rebrota desde las yemas). */
  corte?: { normal: THREE.Vector3 };
  /** Si ya rebrotó desde el último corte. */
  rebrotado?: boolean;
  /** Crecimiento acumulado desde el último brote lateral (m). */
  crecido?: number;
}

// ---------- utilidades geométricas ----------

export const largoDe = (r: Rama) => r.inicio.distanceTo(r.fin);
export const ejeDe = (r: Rama) => r.fin.clone().sub(r.inicio).normalize();
export const puntoEn = (r: Rama, t: number) => r.inicio.clone().lerp(r.fin, t);
export const radioEn = (r: Rama, t: number) => r.radioBase + (r.radioPunta - r.radioBase) * t;

export function volumenDe(r: Rama) {
  const L = largoDe(r);
  return (Math.PI * L * (r.radioBase ** 2 + r.radioBase * r.radioPunta + r.radioPunta ** 2)) / 3;
}

export function recorrer(rama: Rama, visitar: (r: Rama) => void) {
  visitar(rama);
  rama.hijas.forEach((h) => recorrer(h, visitar));
}

/** Distancia desde la superficie de la rama madre hasta el punto t (aprox. dónde está el cuello). */
export function distanciaAlCuello(r: Rama, t: number) {
  if (!r.padre) return t * largoDe(r);
  const angulo = ejeDe(r).angleTo(ejeDe(r.padre));
  const rp = radioEn(r.padre, r.tEnPadre);
  const enterrado = Math.min(rp / Math.max(Math.sin(angulo), 0.3), rp * 1.6);
  return t * largoDe(r) - enterrado;
}

/** Generador pseudoaleatorio con semilla, para que el mismo árbol salga siempre igual. */
export function aleatorio(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function perpendicular(dir: THREE.Vector3) {
  const ref = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  return ref.clone().sub(dir.clone().multiplyScalar(ref.dot(dir))).normalize();
}

/** Herramientas para que cada especie construya su árbol. */
export function crearConstructor(semilla: number) {
  const rnd = aleatorio(semilla);
  let siguienteId = 0;

  const nueva = (
    padre: Rama | null,
    tEnPadre: number,
    direccion: THREE.Vector3,
    largo: number,
    radio: number,
    categoria: Categoria = 'normal',
    inicioRaiz = new THREE.Vector3(),
  ): Rama => {
    const inicio = padre ? puntoEn(padre, tEnPadre) : inicioRaiz.clone();
    const rama: Rama = {
      id: siguienteId++,
      inicio,
      fin: inicio.clone().addScaledVector(direccion.clone().normalize(), largo),
      radioBase: radio,
      radioPunta: radio * 0.6,
      nivel: padre ? padre.nivel + 1 : 0,
      padre,
      tEnPadre,
      hijas: [],
      categoria,
      prioritaria: categoria !== 'normal',
      yemas: [],
      eliminada: false,
    };
    padre?.hijas.push(rama);
    return rama;
  };

  /** Dirección que se abre `apertura` radianes respecto de `dir` y gira `giro` alrededor de ella. */
  const abrir = (dir: THREE.Vector3, apertura: number, giro: number, haciaArriba = 0.2) => {
    const nd = dir.clone().applyAxisAngle(perpendicular(dir), apertura).applyAxisAngle(dir, giro);
    nd.y += haciaArriba;
    return nd.normalize();
  };

  /** Marca una rama y todo lo que nace de ella como seca. */
  const secar = (r: Rama) => {
    recorrer(r, (x) => {
      x.categoria = 'seca';
      x.prioritaria = false;
    });
    r.prioritaria = true;
  };

  /** Agrega yemas a lo largo de cada rama (no en la raíz). */
  const agregarYemas = (raiz: Rama, paso = 0.075) => {
    recorrer(raiz, (r) => {
      if (r.nivel === 0) return;
      const L = largoDe(r);
      const eje = ejeDe(r);
      const base = perpendicular(eje);
      let i = 0;
      for (let d = 0.06; d < L - 0.02; d += paso, i++) {
        const dir = base.clone().applyAxisAngle(eje, i * 2.4 + rnd() * 0.3).normalize();
        r.yemas.push({ t: d / L, dir });
      }
    });
  };

  return { rnd, nueva, abrir, secar, agregarYemas };
}

// ---------- representación 3D ----------

interface Extra {
  obj: THREE.Object3D;
  t: number;
}

interface PartesRama {
  cilindro: THREE.Mesh;
  yemas: { yema: Yema; malla: THREE.Mesh }[];
  extras: Extra[];
}

const MAT_JOVEN = new THREE.MeshStandardMaterial({ color: 0x6f7a3c, roughness: 0.9 });
const MAT_SECA = new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: 1 });
const MAT_YEMA = new THREE.MeshStandardMaterial({ color: 0x8fae4a, roughness: 0.7 });
export const MAT_YEMA_RESALTADA = new THREE.MeshStandardMaterial({
  color: 0xffe14d,
  emissive: 0xffc400,
  emissiveIntensity: 0.8,
});
const MAT_LIMON = new THREE.MeshStandardMaterial({ color: 0xf2d43a, roughness: 0.5 });
const MAT_ACEITUNA = new THREE.MeshStandardMaterial({ color: 0x3b2a3f, roughness: 0.35 });
const MAT_CENTRO_FLOR = new THREE.MeshStandardMaterial({ color: 0xf6c945, roughness: 0.6 });
const MAT_HERIDA = new THREE.MeshStandardMaterial({ color: 0xe8d3a8, roughness: 0.9 });

const GEO_YEMA = new THREE.SphereGeometry(0.009, 8, 6);
const ARRIBA = new THREE.Vector3(0, 1, 0);

/**
 * Cilindro de `a` a `b`. Si se pasa la normal de un plano de corte para un extremo, ese extremo
 * (y su tapa) se inclina sobre el plano, así el corte queda con el ángulo elegido.
 */
function cilindroEntre(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rA: number,
  rB: number,
  mat: THREE.Material,
  corte?: { extremo: 'arriba' | 'abajo'; normal: THREE.Vector3 },
) {
  const largo = a.distanceTo(b);
  const geo = new THREE.CylinderGeometry(rB, rA, largo, 12, 1);
  geo.translate(0, largo / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(ARRIBA, b.clone().sub(a).normalize());
  let materiales: THREE.Material | THREE.Material[] = mat;
  if (corte) {
    const n = corte.normal.clone().normalize().applyQuaternion(q.clone().invert());
    if (n.y < 0) n.negate();
    const yPlano = corte.extremo === 'arriba' ? largo : 0;
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - yPlano) > 1e-6) continue;
      pos.setY(i, yPlano - (n.x * pos.getX(i) + n.z * pos.getZ(i)) / Math.max(n.y, 0.15));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    // Grupos del cilindro: 0 = costado, 1 = tapa de arriba, 2 = tapa de abajo
    materiales = corte.extremo === 'arriba' ? [mat, MAT_HERIDA, mat] : [mat, mat, MAT_HERIDA];
  }
  const malla = new THREE.Mesh(geo, materiales);
  malla.position.copy(a);
  malla.quaternion.copy(q);
  malla.castShadow = true;
  return malla;
}

/** Material de la corteza de una malla (puede tener varios si tiene una herida). */
export function materialCorteza(malla: THREE.Mesh) {
  const m = malla.material;
  return (Array.isArray(m) ? m[0] : m) as THREE.MeshStandardMaterial;
}

/** Cómo se ve cada especie. */
export interface Apariencia {
  colorCorteza: number;
  colorHoja: number;
  /** Largo y ancho de cada hoja (m). */
  hoja: [number, number];
  hojasPorTramo: number;
  /** Desde qué nivel de rama hay hojas. */
  hojasDesdeNivel: number;
  fruto: 'limon' | 'flor' | 'aceituna' | null;
  colorFlor?: number;
  /** Altura del injerto sobre la raíz (t), o null si no tiene. */
  injerto: number | null;
}

function materialPara(r: Rama, ap: Apariencia) {
  if (r.categoria === 'seca') return MAT_SECA.clone();
  if (r.categoria === 'chupon' || r.categoria === 'hijuelo' || r.categoria === 'debil') return MAT_JOVEN.clone();
  return new THREE.MeshStandardMaterial({ color: ap.colorCorteza, roughness: 0.95 });
}

export interface ResultadoCorte {
  /** Objetos que se desprendieron (para animar su caída). */
  caidos: THREE.Object3D[];
  volumenQuitado: number;
}

export class ArbolVisual {
  readonly grupo = new THREE.Group();
  readonly raiz: Rama;
  readonly volumenCopa: number;
  private partes = new Map<number, PartesRama>();
  private ramas = new Map<number, Rama>();
  private rnd = aleatorio(99);
  private matHoja: THREE.MeshStandardMaterial;
  private matFlor: THREE.MeshStandardMaterial;

  constructor(
    raiz: Rama,
    private ap: Apariencia,
  ) {
    this.raiz = raiz;
    this.matHoja = new THREE.MeshStandardMaterial({ color: ap.colorHoja, roughness: 0.75, flatShading: true });
    this.matFlor = new THREE.MeshStandardMaterial({ color: ap.colorFlor ?? 0xd81b60, roughness: 0.6 });
    this.grupo.name = 'arbol';
    let vol = 0;
    recorrer(raiz, (r) => {
      this.ramas.set(r.id, r);
      if (r.nivel > 0) vol += volumenDe(r);
      this.construirRama(r);
    });
    this.volumenCopa = vol;

    // Marca del injerto: un leve engrosamiento en el tronco
    if (ap.injerto !== null) {
      const injerto = new THREE.Mesh(
        new THREE.TorusGeometry(radioEn(raiz, ap.injerto) * 1.02, radioEn(raiz, ap.injerto) * 0.15, 8, 24),
        new THREE.MeshStandardMaterial({ color: ap.colorCorteza, roughness: 0.95 }),
      );
      injerto.position.copy(puntoEn(raiz, ap.injerto));
      injerto.rotation.x = Math.PI / 2;
      this.grupo.add(injerto);
    }
  }

  private construirRama(r: Rama) {
    const cilindro = cilindroEntre(
      r.inicio,
      r.fin,
      r.radioBase,
      r.radioPunta,
      materialPara(r, this.ap),
      r.corte ? { extremo: 'arriba', normal: r.corte.normal } : undefined,
    );
    cilindro.userData.rama = r;
    this.grupo.add(cilindro);

    const yemas = r.yemas.map((yema) => {
      const malla = new THREE.Mesh(GEO_YEMA, MAT_YEMA);
      malla.position.copy(puntoEn(r, yema.t)).addScaledVector(yema.dir, radioEn(r, yema.t) * 0.9);
      malla.scale.set(1, 1.4, 1);
      malla.quaternion.setFromUnitVectors(ARRIBA, yema.dir.clone().add(ejeDe(r)).normalize());
      if (r.categoria !== 'seca') this.grupo.add(malla);
      return { yema, malla };
    });

    const extras: Extra[] = [];
    const conHojas =
      r.categoria !== 'seca' &&
      r.nivel >= this.ap.hojasDesdeNivel &&
      (r.hijas.length === 0 || r.categoria !== 'normal');
    if (conHojas) {
      const tramos: [number, number][] = [
        [0.3, 0.55],
        [0.55, 0.78],
        [0.78, 1.02],
      ];
      for (const [t0, t1] of tramos) {
        const hojas = this.racimoDeHojas(r, t0, t1, this.ap.hojasPorTramo);
        this.grupo.add(hojas);
        extras.push({ obj: hojas, t: t0 });
      }
      if (this.ap.fruto === 'limon' && r.categoria === 'normal' && this.rnd() < 0.5) {
        const t = 0.6 + this.rnd() * 0.3;
        const limon = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8), MAT_LIMON);
        limon.scale.set(1, 1.3, 1);
        limon.position.copy(puntoEn(r, t)).add(new THREE.Vector3(0, -0.05, 0));
        limon.castShadow = true;
        this.grupo.add(limon);
        extras.push({ obj: limon, t });
      }
      if (this.ap.fruto === 'aceituna' && r.categoria === 'normal' && this.rnd() < 0.45) {
        for (let k = 0; k < 2; k++) {
          const t = 0.5 + this.rnd() * 0.45;
          const aceituna = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), MAT_ACEITUNA);
          aceituna.scale.set(1, 1.35, 1);
          aceituna.position.copy(puntoEn(r, t)).add(new THREE.Vector3(0, -0.018, 0));
          this.grupo.add(aceituna);
          extras.push({ obj: aceituna, t });
        }
      }
      if (this.ap.fruto === 'flor' && r.categoria === 'normal' && r.hijas.length === 0) {
        const flor = this.flor();
        flor.position.copy(r.fin);
        flor.quaternion.setFromUnitVectors(ARRIBA, ejeDe(r));
        this.grupo.add(flor);
        extras.push({ obj: flor, t: 0.96 });
      }
    }
    this.partes.set(r.id, { cilindro, yemas, extras });
  }

  private racimoDeHojas(r: Rama, t0: number, t1: number, cantidad: number) {
    const geos: THREE.BufferGeometry[] = [];
    const eje = ejeDe(r);
    const base = perpendicular(eje);
    for (let i = 0; i < cantidad; i++) {
      const t = Math.min(1, t0 + (t1 - t0) * this.rnd());
      const lado = base.clone().applyAxisAngle(eje, this.rnd() * Math.PI * 2);
      const g = new THREE.SphereGeometry(1, 5, 3);
      g.scale(this.ap.hoja[1], 0.006, this.ap.hoja[0]);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        lado.clone().add(eje.clone().multiplyScalar(0.6)).normalize(),
      );
      g.applyQuaternion(q);
      const pos = puntoEn(r, t).addScaledVector(lado, radioEn(r, t) + this.ap.hoja[0] * 0.7);
      g.translate(pos.x, pos.y, pos.z);
      geos.push(g);
    }
    const malla = new THREE.Mesh(mergeGeometries(geos), this.matHoja);
    malla.castShadow = true;
    malla.userData.follaje = true;
    return malla;
  }

  /** Flor simple: pétalos alrededor de un centro, mirando hacia +Y. */
  private flor() {
    const grupo = new THREE.Group();
    const geos: THREE.BufferGeometry[] = [];
    for (let capa = 0; capa < 2; capa++) {
      for (let i = 0; i < 6; i++) {
        const g = new THREE.SphereGeometry(1, 8, 6);
        g.scale(0.014 - capa * 0.004, 0.006, 0.02 - capa * 0.006);
        g.rotateX(-0.5 - capa * 0.5);
        g.translate(0, 0.008 + capa * 0.004, 0.012 - capa * 0.004);
        g.rotateY((i / 6) * Math.PI * 2 + capa * 0.5);
        geos.push(g);
      }
    }
    const petalos = new THREE.Mesh(mergeGeometries(geos), this.matFlor);
    const centro = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), MAT_CENTRO_FLOR);
    centro.position.y = 0.012;
    grupo.add(petalos, centro);
    grupo.traverse((o) => (o.castShadow = true));
    return grupo;
  }

  /** Mallas sobre las que se puede apuntar (solo madera, nunca hojas). */
  get seleccionables(): THREE.Object3D[] {
    const lista: THREE.Object3D[] = [];
    this.partes.forEach((p, id) => {
      if (!this.ramas.get(id)!.eliminada) lista.push(p.cilindro);
    });
    return lista;
  }

  mallaDe(r: Rama) {
    return this.partes.get(r.id)?.cilindro;
  }

  mallaYema(r: Rama, y: Yema) {
    return this.partes.get(r.id)?.yemas.find((x) => x.yema === y)?.malla;
  }

  /** Muestra u oculta el follaje para ver mejor la estructura. */
  mostrarFollaje(visible: boolean) {
    this.grupo.traverse((o) => {
      if (o.userData.follaje) o.visible = visible;
    });
  }

  ramasPrioritariasPendientes(): Rama[] {
    const orden: Categoria[] = ['seca', 'hijuelo', 'codominante', 'bajo', 'debil', 'chupon', 'cruzada', 'adentro', 'sobresale'];
    return [...this.ramas.values()]
      .filter((r) => r.prioritaria && !r.eliminada)
      .sort((a, b) => orden.indexOf(a.categoria) - orden.indexOf(b.categoria));
  }

  /** Aplica un corte en la rama `r` a la altura `t`, con el plano de corte de normal `normal`. */
  cortar(r: Rama, t: number, normal: THREE.Vector3): ResultadoCorte {
    const caidos: THREE.Object3D[] = [];
    let volumenQuitado = 0;
    const partes = this.partes.get(r.id)!;
    const punto = puntoEn(r, t);
    const radioCorte = radioEn(r, t);

    // Pedazo de la propia rama que cae
    const corteza = materialCorteza(partes.cilindro);
    const pedazo = cilindroEntre(punto, r.fin, radioCorte, r.radioPunta, corteza, { extremo: 'abajo', normal });
    caidos.push(pedazo);
    volumenQuitado += volumenDe({ ...r, inicio: punto, radioBase: radioCorte });

    // Yemas y extras por encima del corte
    partes.yemas
      .filter((y) => y.yema.t > t)
      .forEach((y) => caidos.push(y.malla));
    partes.yemas = partes.yemas.filter((y) => y.yema.t <= t);
    r.yemas = r.yemas.filter((y) => y.t <= t);
    partes.extras
      .filter((e) => e.t > t - 0.05)
      .forEach((e) => caidos.push(e.obj));
    partes.extras = partes.extras.filter((e) => e.t <= t - 0.05);

    // Ramas hijas que nacen por encima del corte, con todo lo que tienen
    const quitadas = r.hijas.filter((h) => h.tEnPadre > t);
    r.hijas = r.hijas.filter((h) => h.tEnPadre <= t);
    quitadas.forEach((h) =>
      recorrer(h, (x) => {
        x.eliminada = true;
        volumenQuitado += volumenDe(x);
        const p = this.partes.get(x.id)!;
        caidos.push(p.cilindro, ...p.yemas.map((y) => y.malla), ...p.extras.map((e) => e.obj));
      }),
    );

    // Lo que queda de la rama: un cilindro más corto con la herida del corte
    this.grupo.remove(partes.cilindro);
    r.fin = punto;
    r.radioPunta = radioCorte;
    const resto = cilindroEntre(r.inicio, r.fin, r.radioBase, r.radioPunta, corteza, { extremo: 'arriba', normal });
    resto.userData.rama = r;
    partes.cilindro = resto;
    this.grupo.add(resto);

    // Si se cortó cerca de la base, la rama se considera eliminada
    r.corte = { normal: normal.clone() };
    r.rebrotado = false;
    if (distanciaAlCuello(r, t) < 0.08) r.eliminada = true;
    // Una rama que sobresalía de la forma queda resuelta con cualquier corte
    if (r.categoria === 'sobresale') r.prioritaria = false;

    // Lo que cae deja de ser parte del árbol
    this.grupo.add(pedazo);
    return { caidos, volumenQuitado };
  }
}
