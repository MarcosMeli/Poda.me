import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** Altura de los ojos de una persona, para la cámara en primera persona. */
export const ALTURA_OJOS = 1.6;

export function crearEscena(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const escena = new THREE.Scene();
  escena.background = new THREE.Color(0x1a2630);
  escena.fog = new THREE.Fog(0x1a2630, 8, 22);
  // Mapa de entorno para que el metal de la tijera tenga reflejos
  const pmrem = new THREE.PMREMGenerator(renderer);
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.35;

  const camara = new THREE.PerspectiveCamera(60, 1, 0.05, 100);
  camara.position.set(0.4, ALTURA_OJOS, 2.3);
  escena.add(camara); // la tijera va colgada de la cámara

  // Luces: cielo + sol con sombras
  escena.add(new THREE.HemisphereLight(0xffffff, 0x6d8a4a, 1.2));
  const sol = new THREE.DirectionalLight(0xffffff, 2);
  sol.position.set(4, 8, 3);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  const c = sol.shadow.camera;
  c.left = c.bottom = -4;
  c.right = c.top = 4;
  escena.add(sol);

  // Suelo de pasto
  const suelo = new THREE.Mesh(
    new THREE.CircleGeometry(30, 48),
    new THREE.MeshStandardMaterial({ color: 0x415e35, roughness: 1 }),
  );
  suelo.rotation.x = -Math.PI / 2;
  suelo.receiveShadow = true;
  escena.add(suelo);

  // Controles: girar alrededor del árbol y acercarse (mouse y táctil)
  const controles = new OrbitControls(camara, canvas);
  controles.target.set(0, 1.05, 0);
  controles.enableDamping = true;
  // Botón derecho (o dos dedos) para desplazar la vista: subir y bajar por el árbol
  controles.enablePan = true;
  controles.screenSpacePanning = true;
  controles.panSpeed = 0.8;
  controles.minDistance = 0.35;
  controles.maxDistance = 4;
  controles.minPolarAngle = Math.PI * 0.2;
  controles.maxPolarAngle = Math.PI * 0.62; // no meterse debajo del suelo
  controles.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  // Que el desplazamiento no se aleje del árbol
  const limitarDesplazamiento = () => {
    const t = controles.target;
    const antes = t.clone();
    t.y = THREE.MathUtils.clamp(t.y, 0.15, 4);
    const horizontal = Math.hypot(t.x, t.z);
    if (horizontal > 2) {
      t.x *= 2 / horizontal;
      t.z *= 2 / horizontal;
    }
    camara.position.add(t.clone().sub(antes));
  };

  const alRedimensionar: ((aspecto: number) => void)[] = [];
  const ajustarTamano = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    // En pantallas verticales (celular) abrimos el campo de visión para que entre el árbol
    camara.fov = camara.aspect < 1 ? 75 : 60;
    camara.updateProjectionMatrix();
    alRedimensionar.forEach((f) => f(camara.aspect));
  };
  window.addEventListener('resize', ajustarTamano);
  ajustarTamano();

  const iniciar = (alCuadro?: (dt: number) => void) => {
    const reloj = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const dt = reloj.getDelta();
      controles.update();
      limitarDesplazamiento();
      alCuadro?.(dt);
      renderer.render(escena, camara);
    });
  };

  const enRedimension = (f: (aspecto: number) => void) => {
    alRedimensionar.push(f);
    f(camara.aspect);
  };

  return { renderer, escena, camara, controles, iniciar, enRedimension };
}
