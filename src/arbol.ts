import * as THREE from 'three';

/** Estructura de datos de una rama. El prototipo de poda la va a usar para evaluar cortes. */
export interface Rama {
  id: number;
  inicio: THREE.Vector3;
  fin: THREE.Vector3;
  radioBase: number;
  radioPunta: number;
  nivel: number;
  padre: Rama | null;
  hijas: Rama[];
}

/** Generador pseudoaleatorio con semilla, para que el mismo árbol salga siempre igual. */
function aleatorio(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export interface OpcionesArbol {
  semilla?: number;
  niveles?: number;
}

/** Genera la estructura de ramas de un limonero simple: tronco corto y copa redondeada. */
export function generarLimonero({ semilla = 7, niveles = 4 }: OpcionesArbol = {}): Rama {
  const rnd = aleatorio(semilla);
  let siguienteId = 0;

  const crear = (
    inicio: THREE.Vector3,
    direccion: THREE.Vector3,
    largo: number,
    radio: number,
    nivel: number,
    padre: Rama | null,
  ): Rama => {
    const fin = inicio.clone().addScaledVector(direccion, largo);
    const rama: Rama = {
      id: siguienteId++,
      inicio,
      fin,
      radioBase: radio,
      radioPunta: radio * 0.65,
      nivel,
      padre,
      hijas: [],
    };
    if (nivel < niveles) {
      const cantidad = nivel === 0 ? 4 : 2 + Math.floor(rnd() * 2);
      for (let i = 0; i < cantidad; i++) {
        const giro = (i / cantidad) * Math.PI * 2 + rnd() * 0.8;
        const apertura = nivel === 0 ? 0.75 + rnd() * 0.25 : 0.35 + rnd() * 0.45;
        // Rotamos la dirección del padre: apertura respecto del eje y giro alrededor de él
        const eje = new THREE.Vector3(1, 0, 0);
        if (Math.abs(direccion.x) > 0.9) eje.set(0, 0, 1);
        const perpendicular = eje.cross(direccion).normalize();
        const nueva = direccion
          .clone()
          .applyAxisAngle(perpendicular, apertura)
          .applyAxisAngle(direccion, giro)
          .normalize();
        // Leve tendencia hacia arriba, como hacen las ramas buscando luz
        nueva.y += 0.15;
        nueva.normalize();
        const desde = nivel === 0 ? fin.clone() : inicio.clone().lerp(fin, 0.55 + rnd() * 0.45);
        rama.hijas.push(
          crear(desde, nueva, largo * (0.62 + rnd() * 0.15), rama.radioPunta * 0.8, nivel + 1, rama),
        );
      }
    }
    return rama;
  };

  return crear(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.9, 0.09, 0, null);
}

/** Recorre todas las ramas del árbol. */
export function recorrer(rama: Rama, visitar: (r: Rama) => void) {
  visitar(rama);
  rama.hijas.forEach((h) => recorrer(h, visitar));
}

/** Construye la malla 3D del árbol: ramas como cilindros y hojas como esferas instanciadas. */
export function construirMalla(raiz: Rama): THREE.Group {
  const grupo = new THREE.Group();
  grupo.name = 'arbol';

  const corteza = new THREE.MeshStandardMaterial({ color: 0x6b4f36, roughness: 0.95 });
  const arriba = new THREE.Vector3(0, 1, 0);
  const puntas: THREE.Vector3[] = [];

  recorrer(raiz, (r) => {
    const largo = r.inicio.distanceTo(r.fin);
    const geo = new THREE.CylinderGeometry(r.radioPunta, r.radioBase, largo, 8, 1);
    geo.translate(0, largo / 2, 0);
    const malla = new THREE.Mesh(geo, corteza);
    malla.position.copy(r.inicio);
    malla.quaternion.setFromUnitVectors(arriba, r.fin.clone().sub(r.inicio).normalize());
    malla.castShadow = true;
    malla.userData.rama = r;
    grupo.add(malla);
    if (r.hijas.length === 0) puntas.push(r.fin);
  });

  // Follaje: racimos de hojas alrededor de cada punta
  const rnd = aleatorio(99);
  const porPunta = 6;
  const hojas = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.14, 1),
    new THREE.MeshStandardMaterial({ color: 0x2f7a35, roughness: 0.8, flatShading: true }),
    puntas.length * porPunta,
  );
  const m = new THREE.Matrix4();
  let i = 0;
  for (const p of puntas) {
    for (let k = 0; k < porPunta; k++) {
      const off = new THREE.Vector3(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).multiplyScalar(0.35);
      const s = 0.7 + rnd() * 0.6;
      m.compose(p.clone().add(off), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      hojas.setMatrixAt(i++, m);
    }
  }
  hojas.castShadow = true;
  grupo.add(hojas);

  // Algunos limones entre el follaje
  const limones = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.045, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0xf2d43a, roughness: 0.5 }),
    Math.ceil(puntas.length / 2),
  );
  puntas
    .filter((_, idx) => idx % 2 === 0)
    .forEach((p, idx) => {
      m.compose(
        p.clone().add(new THREE.Vector3(rnd() - 0.5, -0.15, rnd() - 0.5).multiplyScalar(0.4)),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1.3, 1),
      );
      limones.setMatrixAt(idx, m);
    });
  grupo.add(limones);

  return grupo;
}
