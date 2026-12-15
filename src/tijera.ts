import * as THREE from 'three';

/** Tijera de podar en primera persona, pegada a la cámara. */
export class Tijera {
  readonly grupo = new THREE.Group();
  private hojaA = new THREE.Group();
  private hojaB = new THREE.Group();
  private animacion = 0;

  constructor(camara: THREE.Camera) {
    const metal = new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.8, roughness: 0.3 });
    const mango = new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.6 });

    const armarHoja = (grupo: THREE.Group, lado: 1 | -1) => {
      const hoja = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.11, 0.004), metal);
      hoja.position.set(lado * 0.004, 0.055, 0);
      hoja.rotation.z = lado * -0.05;
      const empunadura = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.14, 0.014), mango);
      empunadura.position.set(lado * 0.012, -0.07, 0);
      empunadura.rotation.z = lado * 0.12;
      grupo.add(hoja, empunadura);
    };
    armarHoja(this.hojaA, 1);
    armarHoja(this.hojaB, -1);
    const eje = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.024, 12), metal);
    eje.rotation.x = Math.PI / 2;
    this.grupo.add(this.hojaA, this.hojaB, eje);

    this.grupo.position.set(0.17, -0.15, -0.38);
    this.grupo.rotation.set(0.35, -0.35, -0.5);
    this.abrir(0.25);
    camara.add(this.grupo);
  }

  private abrir(angulo: number) {
    this.hojaA.rotation.z = -angulo;
    this.hojaB.rotation.z = angulo;
  }

  /** Anima el cierre de la tijera al hacer un corte. */
  cortar() {
    this.animacion = 1;
  }

  /** Ajusta la posición en pantallas verticales para que no tape el árbol. */
  ajustar(aspecto: number) {
    this.grupo.position.x = aspecto < 1 ? 0.09 : 0.17;
    this.grupo.position.y = aspecto < 1 ? -0.2 : -0.15;
  }

  actualizar(dt: number) {
    if (this.animacion <= 0) return;
    this.animacion = Math.max(0, this.animacion - dt * 3);
    // 1 → 0: se cierra rápido y vuelve a abrirse
    const fase = 1 - this.animacion;
    const cierre = fase < 0.3 ? fase / 0.3 : 1 - (fase - 0.3) / 0.7;
    this.abrir(0.25 * (1 - cierre));
  }
}
