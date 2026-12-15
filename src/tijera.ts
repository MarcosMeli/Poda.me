import * as THREE from 'three';

/**
 * Tijera de podar de tipo "bypass": una hoja de corte convexa que pasa al lado de un gancho (contrahoja).
 * Origen en el eje; hojas hacia +Y, mangos hacia -Y. El plano de las hojas es el plano XY.
 *
 * Tiene dos modos:
 * - en la mano: pegada a la cámara, abajo a la derecha;
 * - en el corte: abrazando la rama, alineada con el plano de corte que elige el jugador.
 */

/** Altura (en Y local) donde queda la rama dentro de las hojas abiertas. */
const ALTURA_BOCA = 0.032;

function extruir(forma: THREE.Shape, espesor: number, bisel: number) {
  const geo = new THREE.ExtrudeGeometry(forma, {
    depth: espesor,
    bevelEnabled: true,
    bevelThickness: bisel,
    bevelSize: bisel,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(0, 0, -espesor / 2);
  return geo;
}

function formaHojaCorte() {
  // Hoja convexa con el filo hacia +X
  const s = new THREE.Shape();
  s.moveTo(-0.009, -0.004);
  s.bezierCurveTo(-0.013, 0.028, -0.007, 0.058, 0.003, 0.074);
  s.bezierCurveTo(0.011, 0.052, 0.011, 0.02, 0.007, -0.004);
  s.lineTo(-0.009, -0.004);
  return s;
}

function formaFilo() {
  // Franja brillante a lo largo del filo
  const s = new THREE.Shape();
  s.moveTo(0.003, 0.074);
  s.bezierCurveTo(0.011, 0.052, 0.011, 0.02, 0.007, 0.004);
  s.lineTo(0.004, 0.004);
  s.bezierCurveTo(0.008, 0.02, 0.008, 0.05, 0.003, 0.07);
  return s;
}

function formaGancho() {
  // Contrahoja gruesa, cóncava hacia -X, con la punta curvada
  const s = new THREE.Shape();
  s.moveTo(0.002, -0.004);
  s.bezierCurveTo(-0.003, 0.02, -0.003, 0.044, 0.0, 0.058);
  s.quadraticCurveTo(0.001, 0.066, 0.008, 0.064);
  s.bezierCurveTo(0.018, 0.05, 0.02, 0.02, 0.016, -0.004);
  s.lineTo(0.002, -0.004);
  return s;
}

function formaMango(lado: 1 | -1) {
  const s = new THREE.Shape();
  s.moveTo(lado * -0.005, -0.006);
  s.quadraticCurveTo(lado * 0.004, -0.07, lado * 0.02, -0.17);
  s.quadraticCurveTo(lado * 0.028, -0.18, lado * 0.036, -0.168);
  s.quadraticCurveTo(lado * 0.019, -0.07, lado * 0.011, -0.006);
  s.lineTo(lado * -0.005, -0.006);
  return s;
}

function formaPuno(lado: 1 | -1) {
  // Recubrimiento de goma sobre la parte baja del mango
  const s = new THREE.Shape();
  s.moveTo(lado * 0.004, -0.06);
  s.quadraticCurveTo(lado * 0.01, -0.11, lado * 0.019, -0.172);
  s.quadraticCurveTo(lado * 0.028, -0.185, lado * 0.038, -0.17);
  s.quadraticCurveTo(lado * 0.026, -0.11, lado * 0.019, -0.06);
  s.lineTo(lado * 0.004, -0.06);
  return s;
}

export class Tijera {
  readonly grupo = new THREE.Group();
  private brazoA = new THREE.Group(); // hoja de corte + mango derecho
  private brazoB = new THREE.Group(); // gancho + mango izquierdo
  private apertura = 0.22;
  private aperturaObjetivo = 0.22;
  private cerrando = 0;
  private enCorte = false;
  private volverAlTerminar = false;
  private aspecto = 1;

  constructor(
    private camara: THREE.Camera,
    private escena: THREE.Scene,
  ) {
    const acero = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 0.95, roughness: 0.22 });
    const filo = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 });
    const aceroOscuro = new THREE.MeshStandardMaterial({ color: 0x4a4f57, metalness: 0.8, roughness: 0.35 });
    const aluminio = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.7, roughness: 0.4 });
    const goma = new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.75 });
    const bronce = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.9, roughness: 0.3 });

    // Brazo A: hoja de corte (adelante) y mango derecho
    const hoja = new THREE.Mesh(extruir(formaHojaCorte(), 0.0022, 0.0005), acero);
    hoja.position.z = 0.0022;
    const brillo = new THREE.Mesh(new THREE.ShapeGeometry(formaFilo()), filo);
    brillo.position.z = 0.0022 + 0.0018;
    const mangoA = new THREE.Mesh(extruir(formaMango(1), 0.009, 0.0015), aluminio);
    const punoA = new THREE.Mesh(extruir(formaPuno(1), 0.012, 0.003), goma);
    this.brazoA.add(hoja, brillo, mangoA, punoA);

    // Brazo B: gancho (atrás, la hoja pasa por delante) y mango izquierdo
    const gancho = new THREE.Mesh(extruir(formaGancho(), 0.004, 0.0008), aceroOscuro);
    gancho.position.z = -0.0025;
    const mangoB = new THREE.Mesh(extruir(formaMango(-1), 0.009, 0.0015), aluminio);
    const punoB = new THREE.Mesh(extruir(formaPuno(-1), 0.012, 0.003), goma);
    this.brazoB.add(gancho, mangoB, punoB);

    // Eje, tuerca y resorte
    const eje = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.014, 20), bronce);
    eje.rotation.x = Math.PI / 2;
    const tuerca = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.016, 6), aceroOscuro);
    tuerca.rotation.x = Math.PI / 2;
    const espiral = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          Array.from({ length: 60 }, (_, i) => {
            const a = (i / 60) * Math.PI * 2 * 5;
            return new THREE.Vector3((i / 60 - 0.5) * 0.014, -0.03 + Math.cos(a) * 0.003, Math.sin(a) * 0.003);
          }),
        ),
        120,
        0.0007,
        6,
      ),
      acero,
    );
    this.grupo.add(this.brazoA, this.brazoB, eje, tuerca, espiral);
    this.grupo.traverse((o) => (o.castShadow = true));

    this.aMano();
  }

  private aplicarApertura() {
    this.brazoA.rotation.z = this.apertura;
    this.brazoB.rotation.z = -this.apertura;
  }

  private aMano() {
    this.enCorte = false;
    this.camara.add(this.grupo);
    this.grupo.scale.setScalar(0.85);
    this.grupo.position.set(this.aspecto < 1 ? 0.07 : 0.17, this.aspecto < 1 ? -0.16 : -0.1, -0.4);
    this.grupo.rotation.set(0.2, -0.6, -0.65);
    this.aperturaObjetivo = 0.16;
  }

  /** Ajusta la posición en pantallas verticales para que no tape el árbol. */
  ajustar(aspecto: number) {
    this.aspecto = aspecto;
    if (!this.enCorte) this.aMano();
  }

  /**
   * Lleva la tijera al lugar del corte: las hojas quedan en el plano de corte, abiertas alrededor
   * de la rama, y los mangos apuntan hacia el jugador.
   */
  colocarEnCorte(punto: THREE.Vector3, normal: THREE.Vector3, radio: number) {
    if (!this.enCorte) {
      this.escena.add(this.grupo);
      this.enCorte = true;
    }
    this.volverAlTerminar = false;
    const z = normal.clone().normalize();
    const haciaCamara = this.camara.getWorldPosition(new THREE.Vector3()).sub(punto);
    let mangos = haciaCamara.sub(z.clone().multiplyScalar(haciaCamara.dot(z)));
    if (mangos.lengthSq() < 1e-6) mangos = new THREE.Vector3(0, -1, 0).projectOnPlane(z);
    // Los mangos hacia el jugador y un poco hacia abajo, como se sostiene una tijera
    mangos.normalize();
    const y = mangos.negate();
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    const base = new THREE.Matrix4().makeBasis(x, y, z);
    this.grupo.quaternion.setFromRotationMatrix(base);
    this.grupo.position.copy(punto).addScaledVector(y, -ALTURA_BOCA);
    this.grupo.scale.setScalar(1);
    // Abrir lo justo para que entre la rama
    this.aperturaObjetivo = Math.min(0.7, Math.atan((radio + 0.005) / ALTURA_BOCA) + 0.08);
  }

  /** Vuelve a la mano (si está cortando, espera a que termine el cierre). */
  volverAMano() {
    if (this.cerrando > 0) {
      this.volverAlTerminar = true;
      return;
    }
    if (this.enCorte) this.aMano();
  }

  /** Anima el cierre de la tijera al hacer un corte. */
  cortar() {
    this.cerrando = 1;
  }

  actualizar(dt: number) {
    if (this.cerrando > 0) {
      this.cerrando = Math.max(0, this.cerrando - dt * 2.2);
      const fase = 1 - this.cerrando;
      // Se cierra rápido, queda cerrada un instante y vuelve
      if (fase < 0.35) this.apertura = THREE.MathUtils.lerp(this.apertura, 0.0, Math.min(1, dt * 25));
      if (this.cerrando === 0 && this.volverAlTerminar) {
        this.volverAlTerminar = false;
        this.aMano();
      }
    } else {
      this.apertura = THREE.MathUtils.lerp(this.apertura, this.aperturaObjetivo, Math.min(1, dt * 12));
    }
    this.aplicarApertura();
  }
}
