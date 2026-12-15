import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  type ArbolVisual,
  type Rama,
  type Yema,
  MAT_YEMA_RESALTADA,
  distanciaAlCuello,
  ejeDe,
  largoDe,
  puntoEn,
  radioEn,
} from './arbol';
import { yemaDebajo } from './evaluacion';

export type Estado =
  | { tipo: 'apuntando' }
  | { tipo: 'fijado'; rama: Rama; t: number; inclinacion: number; giro: number };

export interface EventosInteraccion {
  alCambiarEstado(estado: Estado): void;
  alCortar(rama: Rama, t: number, normal: THREE.Vector3): void;
  alAviso(texto: string): void;
}

const UMBRAL_CLICK_PX = 7;

/**
 * Maneja el ciclo de un corte:
 * apuntar (aparece el anillo objetivo) → 1er click fija el lugar → mover/arrastrar gira el plano → 2do click corta.
 */
export class Interaccion {
  estado: Estado = { tipo: 'apuntando' };
  private raycaster = new THREE.Raycaster();
  private anillo: THREE.Mesh;
  private plano: THREE.Mesh;
  private yemaResaltada: { malla: THREE.Mesh; material: THREE.Material | THREE.Material[] } | null = null;
  private presion: { x: number; y: number; id: number } | null = null;
  private apuntada: { rama: Rama; t: number } | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private camara: THREE.PerspectiveCamera,
    private controles: OrbitControls,
    escena: THREE.Scene,
    private obtenerArbol: () => ArbolVisual,
    private eventos: EventosInteraccion,
  ) {
    this.anillo = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.12, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    this.anillo.renderOrder = 10;
    this.anillo.visible = false;

    this.plano = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffd54a,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const borde = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 40 }, (_, i) => {
          const a = (i / 40) * Math.PI * 2;
          return new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
        }),
      ),
      new THREE.LineBasicMaterial({ color: 0x8a6d00 }),
    );
    this.plano.add(borde);
    this.plano.visible = false;
    escena.add(this.anillo, this.plano);

    canvas.addEventListener('pointerdown', this.alPresionar);
    canvas.addEventListener('pointermove', this.alMover);
    canvas.addEventListener('pointerup', this.alSoltar);
    canvas.addEventListener('pointerleave', () => this.estado.tipo === 'apuntando' && this.ocultarObjetivo());
    canvas.addEventListener('contextmenu', (e) => {
      // El botón derecho desplaza la vista; en modo corte, cancela
      e.preventDefault();
    });
    canvas.addEventListener('wheel', this.alRueda, { passive: false });
    window.addEventListener('keydown', this.alTecla);
  }

  // ---------- entrada ----------

  private ultimoPuntero = 'mouse';

  private alPresionar = (e: PointerEvent) => {
    this.presion = { x: e.clientX, y: e.clientY, id: e.pointerId };
    this.ultimoPuntero = e.pointerType;
  };

  private alMover = (e: PointerEvent) => {
    if (this.estado.tipo === 'apuntando') {
      if (e.pointerType === 'mouse' && e.buttons === 0) this.apuntar(e.clientX, e.clientY);
      return;
    }
    // Fijado: el mouse gira el plano con solo moverse; en pantallas táctiles, arrastrando
    if (e.pointerType === 'mouse' || e.buttons !== 0) {
      this.girarPlano(e.movementX, e.movementY);
    }
  };

  private alSoltar = (e: PointerEvent) => {
    const p = this.presion;
    this.presion = null;
    // Botón derecho: cancela el corte (con el mouse capturado no llega el menú contextual)
    if (e.button === 2) {
      if (this.estado.tipo === 'fijado') this.cancelar();
      return;
    }
    if (!p || p.id !== e.pointerId) return;
    const movido = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (movido > UMBRAL_CLICK_PX) return; // fue un arrastre (girar la vista o el plano)

    if (this.estado.tipo === 'apuntando') {
      this.apuntar(e.clientX, e.clientY);
      if (this.apuntada) this.fijar(this.apuntada.rama, this.apuntada.t);
    } else {
      this.cortar();
    }
  };

  private alRueda = (e: WheelEvent) => {
    if (this.estado.tipo !== 'fijado') return;
    e.preventDefault();
    this.girarPlano(0, Math.sign(e.deltaY) * 8);
  };

  private alTecla = (e: KeyboardEvent) => {
    if (this.estado.tipo !== 'fijado') return;
    const paso = 6;
    if (e.key === 'Escape') this.cancelar();
    else if (e.key === 'ArrowUp') this.girarPlano(0, -paso);
    else if (e.key === 'ArrowDown') this.girarPlano(0, paso);
    else if (e.key === 'ArrowLeft') this.girarPlano(-paso * 2, 0);
    else if (e.key === 'ArrowRight') this.girarPlano(paso * 2, 0);
    else if (e.key === 'Enter' || e.key === ' ') this.cortar();
    else return;
    e.preventDefault();
  };

  // ---------- apuntar ----------

  private rayoDesde(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camara);
    const hits = this.raycaster.intersectObjects(this.obtenerArbol().seleccionables, false);
    if (hits.length === 0) return undefined;
    // Cerca de una unión, el rayo suele tocar primero la rama madre (más gruesa).
    // Entre impactos casi a la misma distancia preferimos la rama más fina, que es la que se suele apuntar.
    const cercanos = hits.filter((h) => h.distance - hits[0].distance < 0.03);
    const radio = (h: THREE.Intersection) => {
      const r = h.object.userData.rama as Rama;
      return radioEn(r, 0.5);
    };
    return cercanos.reduce((mejor, h) => (radio(h) < radio(mejor) ? h : mejor));
  }

  private apuntar(x: number, y: number) {
    const hit = this.rayoDesde(x, y);
    if (!hit) {
      this.ocultarObjetivo();
      return;
    }
    const rama = hit.object.userData.rama as Rama;
    const L = largoDe(rama);
    const t = THREE.MathUtils.clamp(hit.point.clone().sub(rama.inicio).dot(ejeDe(rama)) / L, 0.002, 0.985);
    this.apuntada = { rama, t };
    this.mostrarAnillo(rama, t);
    this.resaltarYema(rama, yemaDebajo(rama, t));
    this.canvas.style.cursor = 'crosshair';
  }

  private mostrarAnillo(rama: Rama, t: number) {
    this.anillo.visible = true;
    this.anillo.position.copy(puntoEn(rama, t));
    this.anillo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ejeDe(rama));
    const s = radioEn(rama, t) * 1.5 + 0.004;
    this.anillo.scale.setScalar(s);
  }

  private ocultarObjetivo() {
    this.apuntada = null;
    this.anillo.visible = false;
    this.resaltarYema(null, undefined);
    this.canvas.style.cursor = '';
  }

  private resaltarYema(rama: Rama | null, yema: Yema | undefined) {
    if (this.yemaResaltada) {
      this.yemaResaltada.malla.material = this.yemaResaltada.material;
      this.yemaResaltada = null;
    }
    if (!rama || !yema) return;
    const malla = this.obtenerArbol().mallaYema(rama, yema);
    if (!malla) return;
    this.yemaResaltada = { malla, material: malla.material };
    malla.material = MAT_YEMA_RESALTADA;
  }

  // ---------- fijar y girar ----------

  private fijar(rama: Rama, t: number) {
    if (rama.nivel === 0) {
      this.eventos.alAviso('El tronco principal no se corta. Buscá una rama.');
      return;
    }
    // Ángulo inicial: si es un despunte, el plano arranca plano y orientado hacia la yema
    // Arranca con el plano recto y el giro a 90° de la yema: el jugador tiene que inclinarlo y orientarlo
    let giro = 0;
    const yema = yemaDebajo(rama, t);
    if (yema && distanciaAlCuello(rama, t) > 0.06) {
      const { u, w } = this.baseDe(rama);
      giro = Math.atan2(yema.dir.dot(w), yema.dir.dot(u)) + Math.PI / 2;
    }
    this.estado = { tipo: 'fijado', rama, t, inclinacion: 0, giro };
    this.controles.enabled = false;
    this.anillo.visible = false; // en modo corte la tijera marca el lugar
    // Con mouse, capturamos el puntero para que el giro no se frene en el borde de la pantalla
    if (this.ultimoPuntero === 'mouse' && this.canvas.requestPointerLock) {
      try {
        const p = this.canvas.requestPointerLock() as unknown;
        if (p instanceof Promise) p.catch(() => {});
      } catch {
        /* el navegador no lo permite: se gira igual, hasta el borde */
      }
    }
    this.actualizarPlano();
    this.eventos.alCambiarEstado(this.estado);
  }

  /** Base ortonormal perpendicular al eje de la rama, para definir el giro del plano. */
  private baseDe(rama: Rama) {
    const a = ejeDe(rama);
    const ref = Math.abs(a.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = ref.sub(a.clone().multiplyScalar(ref.dot(a))).normalize();
    const w = a.clone().cross(u).normalize();
    return { a, u, w };
  }

  normalActual(): THREE.Vector3 | null {
    if (this.estado.tipo !== 'fijado') return null;
    const { rama, inclinacion, giro } = this.estado;
    const { a, u, w } = this.baseDe(rama);
    const dir = u.multiplyScalar(Math.cos(giro)).add(w.multiplyScalar(Math.sin(giro)));
    return a.multiplyScalar(Math.cos(inclinacion)).add(dir.multiplyScalar(Math.sin(inclinacion))).normalize();
  }

  private girarPlano(dx: number, dy: number) {
    if (this.estado.tipo !== 'fijado') return;
    this.estado.giro += dx * 0.015;
    // Sin topes: el plano sigue girando mientras se mueva el mouse
    this.estado.inclinacion -= THREE.MathUtils.degToRad(dy * 0.5);
    this.actualizarPlano();
    this.eventos.alCambiarEstado(this.estado);
  }

  private actualizarPlano() {
    if (this.estado.tipo !== 'fijado') return;
    const { rama, t } = this.estado;
    const n = this.normalActual()!;
    this.plano.visible = true;
    this.plano.position.copy(puntoEn(rama, t));
    this.plano.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.plano.scale.setScalar(radioEn(rama, t) * 3 + 0.02);
  }

  cancelar() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.estado = { tipo: 'apuntando' };
    this.plano.visible = false;
    this.controles.enabled = true;
    this.ocultarObjetivo();
    this.eventos.alCambiarEstado(this.estado);
  }

  cortar() {
    if (this.estado.tipo !== 'fijado') return;
    const { rama, t } = this.estado;
    const n = this.normalActual()!;
    // Primero se corta (la tijera se cierra en el lugar) y después se vuelve a apuntar
    this.eventos.alCortar(rama, t, n);
    this.cancelar();
  }

  /** Para la pista: muestra el anillo en un lugar sugerido. */
  marcar(rama: Rama, t: number) {
    this.mostrarAnillo(rama, t);
  }
}
