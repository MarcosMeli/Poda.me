import * as THREE from 'three';
import { type Apariencia, type Categoria, type Rama, crearConstructor, largoDe, ejeDe, puntoEn, radioEn, recorrer } from './arbol';

export type TipoArbol = 'frutal' | 'ornamental' | 'floral';
export type EspecieId = 'limonero' | 'limoneroJoven' | 'olivo' | 'oleaTexana' | 'liquidambar' | 'rosal';

/** Todo lo que define a una especie en el juego: cómo crece, cómo se ve y sus reglas propias. */
export interface Especie {
  tipo: TipoArbol;
  nombre: string;
  /** "del limonero", "del liquidámbar", "del rosal" */
  delNombre: string;
  apariencia: Apariencia;
  /** Altura a la que mira la cámara al empezar. */
  alturaVista: number;
  distanciaVista: number;
  /** Máximo de copa que conviene sacar en una temporada. */
  limiteCopa: number;
  generar(semilla: number): Rama;
  /** Por qué se saca cada tipo de rama, según la especie (criterio "Reglas de ..."). */
  reglas: Partial<Record<Categoria, string>>;
  /** Pistas para encontrar cada problema. */
  pistas: Partial<Record<Categoria, string>>;
  /** Cómo crece con el tiempo (para la línea de tiempo). */
  crecimiento: {
    /** Cuánto se alarga por año una rama principal (m). */
    anual: number;
    /** Edad de la planta al empezar (años). */
    edadInicial: number;
    /** Probabilidad por año de que aparezca un chupón / un hijuelo nuevo. */
    chupon: number;
    hijuelo: number;
    /** Hasta qué nivel de ramificación brotan ramas nuevas. */
    maxNivel: number;
    /** Cada cuántos metros de crecimiento brota una rama lateral (por defecto 0.14). */
    brote?: number;
    /** Tope de ramas para que la simulación no se vuelva pesada (por defecto 450). */
    maxRamas?: number;
  };
  /** Forma recortada (topiaria) que hay que mantener, si la tiene. */
  forma?: { centro: THREE.Vector3; radio: number };
}

// ---------------------------------------------------------------- limonero

function generarLimonero(semilla: number): Rama {
  const { rnd, nueva, abrir, secar, agregarYemas } = crearConstructor(semilla);
  const NIVELES = 4;
  const crecer = (rama: Rama) => {
    if (rama.nivel >= NIVELES) return;
    const dir = ejeDe(rama);
    const cantidad = rama.nivel === 0 ? 4 : 2 + Math.floor(rnd() * 2);
    const largo = largoDe(rama);
    for (let i = 0; i < cantidad; i++) {
      const giro = (i / cantidad) * Math.PI * 2 + rnd() * 0.7;
      const apertura = rama.nivel === 0 ? 0.85 + rnd() * 0.2 : 0.4 + rnd() * 0.4;
      const t = rama.nivel === 0 ? 1 : 0.5 + rnd() * 0.45;
      const nuevoLargo = rama.nivel === 0 ? 0.75 + rnd() * 0.15 : largo * (0.6 + rnd() * 0.15);
      crecer(nueva(rama, t, abrir(dir, apertura, giro), nuevoLargo, radioEn(rama, t) * 0.75));
    }
  };

  const tronco = nueva(null, 0, new THREE.Vector3(0, 1, 0), 0.7, 0.085);
  tronco.radioPunta = 0.07;
  crecer(tronco);
  const principales = [...tronco.hijas];

  // Hijuelos debajo del injerto
  for (let i = 0; i < 2; i++) {
    const ang = rnd() * Math.PI * 2;
    nueva(tronco, 0.12 + i * 0.13, new THREE.Vector3(Math.cos(ang), 1.1, Math.sin(ang)), 0.4 + rnd() * 0.15, 0.016, 'hijuelo');
  }
  // Chupones sobre las ramas principales
  [principales[0], principales[2]].forEach((p) => {
    if (!p) return;
    const t = 0.35 + rnd() * 0.25;
    nueva(p, t, new THREE.Vector3(rnd() * 0.1 - 0.05, 1, rnd() * 0.1 - 0.05), 0.75, radioEn(p, t) * 0.5, 'chupon');
  });
  // Rama hacia adentro
  {
    const p = principales[1] ?? principales[0];
    const pt = puntoEn(p, 0.65);
    const d = new THREE.Vector3(-pt.x, 0, -pt.z).normalize();
    d.y = 0.45;
    nueva(p, 0.65, d, 0.5, radioEn(p, 0.65) * 0.5, 'adentro');
  }
  // Dos ramas secas
  const nivel2: Rama[] = [];
  recorrer(tronco, (r) => r.nivel === 2 && r.categoria === 'normal' && nivel2.push(r));
  [nivel2[1], nivel2[Math.floor(nivel2.length * 0.6)]].forEach((r) => r && secar(r));

  agregarYemas(tronco);
  return tronco;
}

const LIMONERO: Especie = {
  tipo: 'frutal',
  nombre: 'Limonero',
  delNombre: 'del limonero',
  apariencia: {
    colorCorteza: 0x6b4f36,
    colorHoja: 0x2f7a35,
    hoja: [0.05, 0.022],
    hojasPorTramo: 7,
    hojasDesdeNivel: 2,
    fruto: 'limon',
    injerto: 0.4,
  },
  alturaVista: 1.05,
  distanciaVista: 2.3,
  limiteCopa: 0.25,
  generar: generarLimonero,
  crecimiento: { anual: 0.13, edadInicial: 6, chupon: 0.7, hijuelo: 0.4, maxNivel: 6 },
  reglas: {
    hijuelo: 'En los cítricos, todo lo que sale debajo del injerto se saca siempre.',
    chupon: 'Sacar chupones deja la energía para las ramas que dan limones.',
    seca: 'La madera seca es la prioridad número uno de cualquier poda.',
    adentro: 'Aclarar un poco el centro mejora la luz y el aire, sin vaciarlo.',
  },
  pistas: {
    seca: 'Hay una rama seca (gris, sin hojas). Sacala entera, cortando justo por fuera del cuello.',
    hijuelo: 'Mirá la base del tronco: hay un hijuelo debajo del injerto. Sacalo desde su nacimiento.',
    chupon: 'Hay un chupón: un brote verde, vertical y vigoroso. Sacalo entero junto a la rama que lo sostiene.',
    adentro: 'Hay una rama que crece hacia el centro de la copa. Sacala desde su base para abrir el centro.',
  },
};

// ---------------------------------------------------------------- limonero joven (poda de formación)

function generarLimoneroJoven(semilla: number): Rama {
  const { rnd, nueva, abrir, agregarYemas } = crearConstructor(semilla);
  const ARRIBA = new THREE.Vector3(0, 1, 0);

  // Plantita de 2 años: tronco corto con el injerto y una guía central
  const tronco = nueva(null, 0, ARRIBA, 0.38, 0.026);
  tronco.radioPunta = 0.022;
  const guia = nueva(tronco, 1, new THREE.Vector3(0.03, 1, -0.02), 0.85, 0.02);
  guia.esLider = true;
  guia.radioPunta = 0.007;

  // Ramas madre bien repartidas: en espiral alrededor de la guía, separadas en altura y con ángulo abierto
  const giro0 = rnd() * Math.PI * 2;
  [0.22, 0.42, 0.6, 0.78].forEach((t, i) => {
    const d = abrir(ARRIBA, 0.95 + rnd() * 0.15, giro0 + i * 2.2, 0.25);
    const madre = nueva(guia, t, d, 0.42 - i * 0.05, radioEn(guia, t) * 0.65);
    for (let k = 0; k < 2; k++) {
      const tk = 0.45 + k * 0.35;
      const h = nueva(madre, tk, abrir(ejeDe(madre), 0.6 + rnd() * 0.3, rnd() * Math.PI * 2, 0.2), 0.16 + rnd() * 0.06, radioEn(madre, tk) * 0.6);
      h.radioPunta = h.radioBase * 0.7;
    }
  });
  // Brotecitos en la punta de la guía, para que tenga hojas arriba
  for (let k = 0; k < 2; k++) {
    nueva(guia, 0.9 + k * 0.05, abrir(ARRIBA, 0.6, giro0 + k * 3, 0.3), 0.14, 0.004);
  }

  // Problemas típicos de un árbol en formación
  nueva(tronco, 0.18, new THREE.Vector3(0.8, 0.9, 0.3), 0.3, 0.006, 'hijuelo'); // debajo del injerto
  nueva(tronco, 0.75, new THREE.Vector3(-0.7, 0.8, 0.4), 0.3, 0.006, 'bajo'); // en el tronco, muy bajo
  nueva(guia, 0.06, new THREE.Vector3(0.3, 0.7, -0.8), 0.28, 0.006, 'bajo');
  // Una rama que compite con la guía: casi vertical y pegada a ella
  nueva(guia, 0.5, abrir(ARRIBA, 0.18, giro0 + 1, 0), 0.55, radioEn(guia, 0.5) * 0.8, 'codominante');
  // Una rama de ángulo cerrado y que cruza hacia el centro
  {
    const p = guia.hijas[1];
    const pt = puntoEn(p, 0.6);
    const d = new THREE.Vector3(-pt.x, 0.15, -pt.z).normalize();
    nueva(p, 0.6, d, 0.3, radioEn(p, 0.6) * 0.6, 'cruzada');
  }

  agregarYemas(tronco, 0.05);
  return tronco;
}

const LIMONERO_JOVEN: Especie = {
  tipo: 'frutal',
  nombre: 'Limonero joven',
  delNombre: 'de la poda de formación',
  apariencia: {
    colorCorteza: 0x6f6a3e,
    colorHoja: 0x3a8a3c,
    hoja: [0.045, 0.02],
    hojasPorTramo: 6,
    hojasDesdeNivel: 1,
    fruto: null,
    injerto: 0.45,
  },
  alturaVista: 0.75,
  distanciaVista: 1.6,
  limiteCopa: 0.3,
  generar: generarLimoneroJoven,
  crecimiento: { anual: 0.3, edadInicial: 2, chupon: 0.5, hijuelo: 0.5, maxNivel: 6 },
  reglas: {
    hijuelo: 'Lo que nace debajo del injerto es del portainjerto: en un árbol joven se saca apenas aparece.',
    bajo: 'En la formación se limpia el tronco hasta 40–50 cm para que la copa arranque a buena altura.',
    codominante: 'Una sola guía fuerte: si dos ejes compiten, se forma una horqueta débil que se puede abrir con el peso de la fruta.',
    cruzada: 'Las ramas madre tienen que salir abiertas y hacia afuera. Una rama de ángulo cerrado que va hacia el centro se saca.',
  },
  pistas: {
    hijuelo: 'Mirá debajo del injerto: hay un brote del portainjerto. Sacalo desde donde nace.',
    bajo: 'Hay brotes muy bajos en el tronco. Sacalos para dejar el tronco limpio hasta unos 45 cm.',
    codominante: 'Hay una rama casi vertical que compite con la guía. Sacala desde su base y dejá un solo eje.',
    cruzada: 'Hay una rama que sale cerrada hacia el centro. Sacala desde su base.',
  },
};

// ---------------------------------------------------------------- olivo ornamental (Olea europaea)

function generarOlivo(semilla: number): Rama {
  const { rnd, nueva, abrir, secar, agregarYemas } = crearConstructor(semilla);

  // Tronco grueso y algo inclinado, con una copa en vaso de tres o cuatro ramas principales
  const tronco = nueva(null, 0, new THREE.Vector3(0.08, 1, 0.05), 0.85, 0.1);
  tronco.radioPunta = 0.08;
  const NIVELES = 4;
  const crecer = (rama: Rama) => {
    if (rama.nivel >= NIVELES) return;
    const dir = ejeDe(rama);
    const cantidad = rama.nivel === 0 ? 4 : 3;
    const largo = largoDe(rama);
    for (let i = 0; i < cantidad; i++) {
      const giro = (i / cantidad) * Math.PI * 2 + rnd() * 0.6;
      const apertura = rama.nivel === 0 ? 0.6 + rnd() * 0.2 : 0.45 + rnd() * 0.4;
      const t = rama.nivel === 0 ? 1 : 0.35 + (i / cantidad) * 0.55 + rnd() * 0.08;
      const nuevoLargo = rama.nivel === 0 ? 0.6 + rnd() * 0.15 : largo * (0.55 + rnd() * 0.15);
      crecer(nueva(rama, t, abrir(dir, apertura, giro, 0.05), nuevoLargo, radioEn(rama, t) * 0.7));
    }
  };
  crecer(tronco);
  const principales = [...tronco.hijas];

  // Brotes de pie (varetas) al pie del tronco
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + rnd() * 0.8;
    nueva(tronco, 0.03 + i * 0.04, new THREE.Vector3(Math.cos(ang) * 0.5, 1, Math.sin(ang) * 0.5), 0.35 + rnd() * 0.15, 0.01, 'hijuelo');
  }
  // Chupones verticales en el centro de la copa
  [principales[0], principales[2]].forEach((p) => {
    if (!p) return;
    nueva(p, 0.3, new THREE.Vector3(rnd() * 0.1 - 0.05, 1, rnd() * 0.1 - 0.05), 0.65, radioEn(p, 0.3) * 0.45, 'chupon');
  });
  // Rama hacia adentro
  {
    const p = principales[1] ?? principales[0];
    const pt = puntoEn(p, 0.55);
    const d = new THREE.Vector3(-pt.x, 0, -pt.z).normalize();
    d.y = 0.35;
    nueva(p, 0.55, d, 0.45, radioEn(p, 0.55) * 0.5, 'adentro');
  }
  // Una rama seca
  {
    const nivel2: Rama[] = [];
    recorrer(tronco, (r) => r.nivel === 2 && r.categoria === 'normal' && nivel2.push(r));
    const r = nivel2[Math.floor(nivel2.length / 2)];
    if (r) secar(r);
  }

  agregarYemas(tronco, 0.07);
  return tronco;
}

const OLIVO: Especie = {
  tipo: 'ornamental',
  nombre: 'Olivo',
  delNombre: 'del olivo',
  apariencia: {
    colorCorteza: 0x7a7266,
    colorHoja: 0x7f9c6e,
    hoja: [0.055, 0.011],
    hojasPorTramo: 9,
    hojasDesdeNivel: 2,
    fruto: 'aceituna',
    injerto: null,
  },
  alturaVista: 1.1,
  distanciaVista: 2.4,
  limiteCopa: 0.25,
  generar: generarOlivo,
  crecimiento: { anual: 0.1, edadInicial: 15, chupon: 0.8, hijuelo: 0.8, maxNivel: 6 },
  reglas: {
    hijuelo: 'El olivo echa muchos brotes de pie (varetas). Se sacan siempre, desde donde nacen.',
    chupon: 'Los chupones del olivo crecen en el centro y le quitan luz a la copa. Se sacan enteros.',
    adentro: 'Al olivo se lo poda con el centro abierto para que entre la luz: dicen que tiene que poder pasar un pájaro volando.',
    seca: 'La madera seca se saca primero: no aporta nada y puede alojar enfermedades.',
  },
  pistas: {
    hijuelo: 'Mirá el pie del tronco: hay brotes de pie (varetas). Sacalos desde donde nacen.',
    chupon: 'Hay chupones verticales en el centro de la copa. Sacalos enteros, junto a la rama.',
    adentro: 'Hay una rama que se mete hacia el centro. Sacala desde su base para abrir el vaso.',
    seca: 'Hay una rama seca (gris, sin hojas). Sacala entera, cortando por fuera del cuello.',
  },
};

// ---------------------------------------------------------------- olea texana (Ligustrum japonicum 'Texanum')

const CENTRO_BOLA = new THREE.Vector3(0, 1.2, 0);
const RADIO_BOLA = 0.36;

function generarOleaTexana(semilla: number): Rama {
  const { rnd, nueva, abrir, secar, agregarYemas } = crearConstructor(semilla);

  // Arbolito de tronco limpio con la copa recortada en bola
  const tronco = nueva(null, 0, new THREE.Vector3(0, 1, 0), 1.0, 0.045);
  tronco.radioPunta = 0.038;
  const dentroDeLaBola = (r: Rama) => {
    const d = r.fin.distanceTo(CENTRO_BOLA);
    if (d > RADIO_BOLA) {
      // acortar la rama para que no se salga de la forma
      const L = largoDe(r);
      for (let k = L; k > 0.04; k -= 0.01) {
        const fin = r.inicio.clone().addScaledVector(ejeDe(r), k);
        if (fin.distanceTo(CENTRO_BOLA) <= RADIO_BOLA) {
          r.fin.copy(fin);
          break;
        }
      }
    }
  };
  const NIVELES = 4;
  const crecer = (rama: Rama) => {
    if (rama.nivel >= NIVELES) return;
    const dir = ejeDe(rama);
    const cantidad = rama.nivel === 0 ? 7 : 3;
    for (let i = 0; i < cantidad; i++) {
      const giro = (i / cantidad) * Math.PI * 2 * 1.618 + rnd() * 0.5;
      // Desde la punta del tronco salen ramas en todas direcciones para llenar la bola
      const apertura = rama.nivel === 0 ? 0.15 + (i / (cantidad - 1)) * 1.45 + rnd() * 0.15 : 0.45 + rnd() * 0.4;
      const t = rama.nivel === 0 ? 1 : 0.4 + (i / cantidad) * 0.5;
      const largo = rama.nivel === 0 ? 0.3 : largoDe(rama) * (0.75 + rnd() * 0.2);
      const h = nueva(rama, t, abrir(dir, apertura, giro, 0.05), largo, radioEn(rama, t) * 0.7);
      dentroDeLaBola(h);
      crecer(h);
    }
  };
  crecer(tronco);

  // Ramas que se salen de la bola: se recortan al contorno
  const bordes: Rama[] = [];
  recorrer(tronco, (r) => r.nivel === 2 && bordes.push(r));
  const superficie: Rama[] = [];
  recorrer(tronco, (r) => r.nivel === 3 && r.fin.distanceTo(CENTRO_BOLA) > RADIO_BOLA * 0.75 && superficie.push(r));
  [0.1, 0.35, 0.6, 0.85].forEach((f) => {
    const p = superficie[Math.floor(f * superficie.length)];
    if (!p) return;
    const pt = puntoEn(p, 0.9);
    const afuera = pt.clone().sub(CENTRO_BOLA).normalize();
    nueva(p, 0.9, afuera.add(new THREE.Vector3(0, 0.25, 0)), 0.3, Math.max(0.006, radioEn(p, 0.9) * 0.8), 'sobresale');
  });
  // Brotes en el tronco, por debajo de la copa
  nueva(tronco, 0.35, new THREE.Vector3(0.8, 1, 0.2), 0.3, 0.008, 'hijuelo');
  nueva(tronco, 0.62, new THREE.Vector3(-0.6, 1, -0.5), 0.25, 0.007, 'hijuelo');
  // Una rama seca dentro de la copa
  {
    const p = bordes[Math.floor(bordes.length / 3)];
    if (p) secar(p);
  }
  // Una rama que cruza la bola
  {
    const p = tronco.hijas[0];
    const d = CENTRO_BOLA.clone().sub(puntoEn(p, 0.6)).normalize();
    nueva(p, 0.6, d, 0.45, radioEn(p, 0.6) * 0.6, 'cruzada');
  }

  agregarYemas(tronco, 0.05);
  return tronco;
}

const OLEA_TEXANA: Especie = {
  tipo: 'ornamental',
  nombre: 'Olea texana',
  delNombre: 'de la olea texana',
  apariencia: {
    colorCorteza: 0x6e675c,
    colorHoja: 0x1f5a2a,
    hoja: [0.045, 0.028],
    hojasPorTramo: 12,
    hojasDesdeNivel: 2,
    fruto: null,
    injerto: null,
  },
  alturaVista: 1.0,
  distanciaVista: 2.0,
  limiteCopa: 0.35,
  generar: generarOleaTexana,
  crecimiento: { anual: 0.2, edadInicial: 5, chupon: 0.3, hijuelo: 0.5, maxNivel: 6 },
  forma: { centro: CENTRO_BOLA, radio: RADIO_BOLA },
  reglas: {
    sobresale: 'En un arbolito recortado en bola, las ramas que se salen del contorno se recortan a la altura de la forma.',
    hijuelo: 'En un arbolito de tronco limpio, todo brote que sale del tronco se saca desde su base.',
    seca: 'La madera seca adentro de la bola se saca para que no se pudra y entre la luz.',
    cruzada: 'Una rama que atraviesa la copa la desordena y roza a las demás.',
  },
  pistas: {
    sobresale: 'Hay ramas que se salen de la bola. Recortalas justo en el contorno, sobre una yema.',
    hijuelo: 'Mirá el tronco: hay brotes por debajo de la copa. Sacalos desde donde nacen.',
    seca: 'Hay una rama seca adentro de la copa (gris, sin hojas). Sacala entera.',
    cruzada: 'Hay una rama que atraviesa la copa por el medio. Sacala desde su base.',
  },
};

// ---------------------------------------------------------------- liquidámbar (ornamental)

function generarLiquidambar(semilla: number): Rama {
  const { rnd, nueva, abrir, secar, agregarYemas } = crearConstructor(semilla);
  const ARRIBA = new THREE.Vector3(0, 1, 0);

  // Forma cónica natural: un tronco recto con una guía central y pisos de ramas laterales
  const tronco = nueva(null, 0, ARRIBA, 1.0, 0.075);
  tronco.radioPunta = 0.06;
  const lider = nueva(tronco, 1, new THREE.Vector3(rnd() * 0.04 - 0.02, 1, rnd() * 0.04 - 0.02), 1.0, 0.05);
  lider.esLider = true;
  lider.radioPunta = 0.018;

  const laterales: Rama[] = [];
  const piso = (padre: Rama, t: number, cantidad: number, largo: number, giro0: number) => {
    for (let i = 0; i < cantidad; i++) {
      const giro = giro0 + (i / cantidad) * Math.PI * 2 + rnd() * 0.4;
      const d = abrir(ejeDe(padre), 1.05 + rnd() * 0.2, giro, 0.15);
      const r = nueva(padre, t, d, largo * (0.85 + rnd() * 0.3), radioEn(padre, t) * 0.5);
      laterales.push(r);
      // ramas secundarias
      const n = 2 + Math.floor(rnd() * 2);
      for (let k = 0; k < n; k++) {
        const tk = 0.4 + (k / n) * 0.5 + rnd() * 0.1;
        const dk = abrir(ejeDe(r), 0.5 + rnd() * 0.3, rnd() * Math.PI * 2, 0.15);
        nueva(r, tk, dk, largoDe(r) * (0.45 + rnd() * 0.15), radioEn(r, tk) * 0.65);
      }
    }
  };
  piso(tronco, 0.72, 3, 0.75, 0);
  piso(tronco, 0.95, 3, 0.65, 1);
  piso(lider, 0.3, 3, 0.5, 2);
  piso(lider, 0.62, 3, 0.36, 0.5);
  piso(lider, 0.88, 2, 0.22, 1.5);

  // Guía codominante: compite con la guía principal desde el mismo punto
  nueva(tronco, 0.99, new THREE.Vector3(0.22, 1, 0.1), 0.85, 0.032, 'codominante');
  // Rebrotes de raíz al pie del tronco
  for (let i = 0; i < 2; i++) {
    const ang = rnd() * Math.PI * 2;
    nueva(tronco, 0.03 + i * 0.05, new THREE.Vector3(Math.cos(ang) * 0.6, 1, Math.sin(ang) * 0.6), 0.45, 0.012, 'hijuelo');
  }
  // Chupón sobre una rama baja
  {
    const p = laterales[0];
    nueva(p, 0.45, new THREE.Vector3(0.03, 1, -0.02), 0.6, radioEn(p, 0.45) * 0.55, 'chupon');
  }
  // Rama cruzada: sale de una lateral y vuelve atravesando la copa
  {
    const p = laterales[4];
    const pt = puntoEn(p, 0.5);
    const d = new THREE.Vector3(-pt.x, 0.2, -pt.z).normalize();
    nueva(p, 0.5, d, 0.6, radioEn(p, 0.5) * 0.55, 'cruzada');
  }
  // Una rama secundaria seca
  {
    const p = laterales[2];
    const h = p.hijas.find((x) => x.categoria === 'normal');
    if (h) secar(h);
  }

  agregarYemas(tronco, 0.08);
  return tronco;
}

const LIQUIDAMBAR: Especie = {
  tipo: 'ornamental',
  nombre: 'Liquidámbar',
  delNombre: 'del liquidámbar',
  apariencia: {
    colorCorteza: 0x5d5249,
    colorHoja: 0x3f8f3a,
    hoja: [0.055, 0.04],
    hojasPorTramo: 6,
    hojasDesdeNivel: 1,
    fruto: null,
    injerto: null,
  },
  alturaVista: 1.3,
  distanciaVista: 2.6,
  limiteCopa: 0.25,
  generar: generarLiquidambar,
  crecimiento: { anual: 0.25, edadInicial: 8, chupon: 0.4, hijuelo: 0.4, maxNivel: 5 },
  reglas: {
    codominante: 'Dos guías del mismo grosor forman una horqueta débil que se parte con el viento. Se deja una sola guía.',
    hijuelo: 'Los rebrotes de raíz le quitan energía al árbol y desarman su forma. Se sacan al ras del suelo.',
    chupon: 'Los chupones arruinan la forma natural del árbol y suelen quedar mal sujetos.',
    cruzada: 'Una rama que atraviesa la copa roza a las demás y les lastima la corteza.',
    seca: 'La madera seca se saca primero: puede caerse y es entrada para hongos.',
  },
  pistas: {
    codominante: 'Mirá la punta del árbol: hay dos guías compitiendo. Sacá la más débil o torcida desde su base.',
    hijuelo: 'Hay rebrotes de raíz al pie del tronco. Sacalos desde donde nacen.',
    chupon: 'Hay un chupón vertical sobre una de las ramas bajas. Sacalo entero junto a la rama.',
    cruzada: 'Hay una rama que vuelve hacia el centro y cruza la copa. Sacala desde su base.',
    seca: 'Hay una rama seca (gris, sin hojas). Sacala entera, cortando por fuera del cuello.',
  },
};

// ---------------------------------------------------------------- rosal (floral)

function generarRosal(semilla: number): Rama {
  const { rnd, nueva, abrir, secar, agregarYemas } = crearConstructor(semilla);
  const ARRIBA = new THREE.Vector3(0, 1, 0);

  // Corona: la base leñosa de donde salen los tallos (no se corta)
  const corona = nueva(null, 0, ARRIBA, 0.1, 0.04);
  corona.radioPunta = 0.036;

  const tallo = (giro: number, apertura: number, largo: number, radio: number, categoria: Categoria = 'normal') => {
    const d = abrir(ARRIBA, apertura, giro, 0);
    const r = nueva(corona, 0.92 + rnd() * 0.08, d, largo, radio, categoria);
    r.radioPunta = radio * 0.7;
    return r;
  };

  // Tallos sanos en forma de vaso abierto, con brotes laterales florecidos
  const sanos: Rama[] = [];
  for (let i = 0; i < 5; i++) {
    const r = tallo((i / 5) * Math.PI * 2 + rnd() * 0.3, 0.3 + rnd() * 0.15, 0.75 + rnd() * 0.25, 0.011 + rnd() * 0.002);
    sanos.push(r);
    const n = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < n; k++) {
      const tk = 0.55 + (k / n) * 0.4;
      nueva(r, tk, abrir(ejeDe(r), 0.6 + rnd() * 0.3, rnd() * Math.PI * 2, 0.25), 0.18 + rnd() * 0.1, radioEn(r, tk) * 0.6);
    }
  }
  // Un tallo seco
  secar(tallo(1.1, 0.45, 0.6, 0.01));
  // Dos tallos débiles, más finos que un lápiz
  tallo(2.6, 0.55, 0.45, 0.0045, 'debil');
  tallo(4.4, 0.5, 0.4, 0.004, 'debil');
  // Un tallo que cruza el centro del arbusto
  {
    const r = tallo(5.5, 0.15, 0.7, 0.009, 'adentro');
    const d = new THREE.Vector3(-r.fin.x, 0, -r.fin.z).normalize().multiplyScalar(0.55);
    d.y = 1;
    r.fin.copy(r.inicio).addScaledVector(d.normalize(), 0.7);
  }
  // Rebrote del portainjerto, debajo del injerto
  nueva(corona, 0.2, new THREE.Vector3(0.9, 0.6, 0.3), 0.5, 0.006, 'hijuelo');

  agregarYemas(corona, 0.065);
  return corona;
}

const ROSAL: Especie = {
  tipo: 'floral',
  nombre: 'Rosal',
  delNombre: 'del rosal',
  apariencia: {
    colorCorteza: 0x4f6b2e,
    colorHoja: 0x2e6b2a,
    hoja: [0.032, 0.02],
    hojasPorTramo: 6,
    hojasDesdeNivel: 1,
    fruto: 'flor',
    colorFlor: 0xd81b60,
    injerto: 0.55,
  },
  alturaVista: 0.5,
  distanciaVista: 1.5,
  limiteCopa: 0.75,
  generar: generarRosal,
  crecimiento: { anual: 0.5, edadInicial: 4, chupon: 0, hijuelo: 0.3, maxNivel: 2, brote: 0.45, maxRamas: 170 },
  reglas: {
    seca: 'En los rosales, los tallos secos o ennegrecidos se sacan desde la base.',
    debil: 'Los tallos más finos que un lápiz no dan buenas flores: se sacan desde la base.',
    adentro: 'El rosal se forma como un vaso abierto: los tallos que cruzan el centro se sacan.',
    hijuelo: 'Los rebrotes que salen debajo del injerto son del portainjerto: se sacan siempre.',
  },
  pistas: {
    seca: 'Hay un tallo seco (gris, sin hojas). Sacalo desde la base.',
    debil: 'Hay tallos muy finos, más delgados que un lápiz. Sacalos desde la base.',
    adentro: 'Hay un tallo que cruza el centro del rosal. Sacalo desde la base para abrir el vaso.',
    hijuelo: 'Mirá debajo del injerto: hay un rebrote del portainjerto. Sacalo desde donde nace.',
  },
};

export const ESPECIES: Record<EspecieId, Especie> = {
  limonero: LIMONERO,
  limoneroJoven: LIMONERO_JOVEN,
  olivo: OLIVO,
  oleaTexana: OLEA_TEXANA,
  liquidambar: LIQUIDAMBAR,
  rosal: ROSAL,
};
