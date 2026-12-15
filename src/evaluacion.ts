import * as THREE from 'three';
import { type Rama, distanciaAlCuello, ejeDe, largoDe, puntoEn } from './arbol';

/**
 * Evaluación de un corte según las reglas de la guía de poda (public/guia/).
 * Total: 100 puntos = rama correcta 30 + ubicación 25 + ángulo 20 + orientación 15 + reglas del limonero 10.
 */

export interface Criterio {
  nombre: string;
  puntos: number;
  max: number;
  texto: string;
}

export interface Evaluacion {
  total: number;
  titulo: string;
  tipoCorte: 'raleo' | 'despunte';
  criterios: Criterio[];
}

export interface DatosCorte {
  rama: Rama;
  t: number;
  /** Normal del plano de corte. */
  normal: THREE.Vector3;
  /** Cuántas ramas prioritarias quedan (sin contar la que se está cortando). */
  prioritariasPendientes: number;
}

/** Hasta esta distancia del cuello (m) el corte se considera un raleo (sacar la rama entera). */
export const LIMITE_RALEO = 0.06;

const mm = (m: number) => Math.round(m * 1000);
const grados = (rad: number) => Math.round(THREE.MathUtils.radToDeg(rad));

/** Interpola linealmente el puntaje entre `desde` (máximo) y `hasta` (cero). */
function decae(valor: number, desde: number, hasta: number, max: number) {
  if (valor <= desde) return max;
  if (valor >= hasta) return 0;
  return Math.round(max * (1 - (valor - desde) / (hasta - desde)));
}

/** Categoría efectiva: una rama dentro de una rama seca también está seca. */
function categoriaDe(r: Rama) {
  return r.categoria;
}

const DESCRIPCION: Record<string, string> = {
  seca: 'Rama seca: no tiene hojas y es puerta de entrada para hongos.',
  hijuelo: 'Hijuelo: nace debajo del injerto, es del portainjerto y no de tu limonero.',
  chupon: 'Chupón: brote vertical muy vigoroso que gasta energía y casi no da fruta.',
  adentro: 'Rama que crece hacia el centro y cierra la copa.',
};

export function inclinacion(rama: Rama, normal: THREE.Vector3) {
  const a = ejeDe(rama);
  return Math.acos(Math.min(1, Math.abs(normal.clone().normalize().dot(a))));
}

/** Yema más cercana por debajo del corte (la que va a brotar). */
export function yemaDebajo(rama: Rama, t: number) {
  return rama.yemas.filter((y) => y.t < t).sort((a, b) => b.t - a.t)[0];
}

export function evaluarCorte({ rama, t, normal, prioritariasPendientes }: DatosCorte): Evaluacion {
  const L = largoDe(rama);
  const categoria = categoriaDe(rama);
  const especial = categoria !== 'normal';
  const dCuello = distanciaAlCuello(rama, t);
  const tipoCorte: Evaluacion['tipoCorte'] = dCuello <= LIMITE_RALEO ? 'raleo' : 'despunte';
  const estructura = categoria === 'normal' && rama.nivel === 1;
  const criterios: Criterio[] = [];

  // 1. Rama correcta (30)
  {
    let puntos: number;
    let texto: string;
    if (especial) {
      if (tipoCorte === 'raleo') {
        puntos = 30;
        texto = `${DESCRIPCION[categoria]} Bien elegida.`;
      } else if (categoria === 'seca') {
        puntos = 18;
        texto = `${DESCRIPCION.seca} Bien elegida, pero conviene sacarla entera hasta la madera sana.`;
      } else {
        puntos = 10;
        texto = `${DESCRIPCION[categoria]} Había que sacarla entera desde la base: si la despuntás, rebrota con más fuerza.`;
      }
    } else if (estructura) {
      puntos = 0;
      texto = 'Es una rama principal, parte de la estructura del árbol. Cortarla desequilibra la copa y quita mucha producción.';
    } else if (rama.nivel === 2) {
      puntos = 10;
      texto = 'Rama sana y productiva. El limonero necesita poca poda: no era una prioridad.';
    } else {
      puntos = tipoCorte === 'despunte' ? 18 : 15;
      texto = 'Rama joven y sana. Un despunte leve es aceptable para dar forma, pero no era una prioridad.';
    }
    criterios.push({ nombre: 'Rama correcta', puntos, max: 30, texto });
  }

  const yema = yemaDebajo(rama, t);

  // 2. Ubicación (25)
  {
    let puntos: number;
    let texto: string;
    if (tipoCorte === 'raleo') {
      const d = dCuello;
      if (d < 0.004) {
        puntos = 8;
        texto = 'Corte al ras: dañaste el cuello de la rama y la herida va a tardar mucho en cerrar.';
      } else if (d <= 0.03) {
        puntos = 25;
        texto = `Justo por fuera del cuello (${mm(d)} mm). Perfecto para que cicatrice.`;
      } else {
        puntos = decae(d, 0.03, 0.08, 25);
        texto = `Quedó un muñón de ${mm(d)} mm. Se va a secar y puede pudrirse: cortá más cerca del cuello, sin tocarlo.`;
      }
    } else if (!yema) {
      puntos = 3;
      texto = 'No hay ninguna yema debajo del corte: ese tramo no va a brotar y se va a secar.';
    } else {
      const d = (t - yema.t) * L;
      if (d < 0.003) {
        puntos = 10;
        texto = `Muy pegado a la yema (${mm(d)} mm): se puede dañar o secar.`;
      } else if (d <= 0.015) {
        puntos = 25;
        texto = `A ${mm(d)} mm por encima de la yema: distancia ideal.`;
      } else {
        puntos = decae(d, 0.015, 0.06, 25);
        texto = `Quedó un tocón de ${mm(d)} mm sobre la yema. Lo ideal es entre 5 y 10 mm.`;
      }
    }
    criterios.push({ nombre: 'Ubicación', puntos, max: 25, texto });
  }

  // 3. Ángulo (20)
  const incl = inclinacion(rama, normal);
  const inclG = grados(incl);
  {
    let puntos: number;
    let texto: string;
    if (tipoCorte === 'raleo') {
      if (inclG <= 25) {
        puntos = 20;
        texto = `Inclinación de ${inclG}°: sigue bien el ángulo del cuello.`;
      } else {
        puntos = decae(inclG, 25, 65, 20);
        texto = `Inclinación de ${inclG}°: demasiado sesgado, la herida queda más grande de lo necesario.`;
      }
    } else if (inclG < 25) {
      puntos = Math.round(4 + (16 * inclG) / 25);
      texto = `Corte casi plano (${inclG}°): el agua se acumula sobre la herida. Inclinalo entre 30° y 45°.`;
    } else if (inclG <= 50) {
      puntos = 20;
      texto = `Inclinación de ${inclG}°: ideal para que escurra el agua.`;
    } else {
      puntos = decae(inclG, 50, 80, 20);
      texto = `Inclinación de ${inclG}°: demasiado inclinado, la herida queda muy grande.`;
    }
    criterios.push({ nombre: 'Ángulo', puntos, max: 20, texto });
  }

  // 4. Orientación (15)
  {
    let puntos = 0;
    let texto: string;
    if (tipoCorte === 'raleo') {
      puntos = 15;
      texto = 'Al sacar la rama entera no hace falta elegir yema.';
    } else if (!yema) {
      texto = 'Sin yema debajo no hay hacia dónde dirigir el crecimiento.';
    } else {
      const p = puntoEn(rama, t);
      const afuera = new THREE.Vector3(p.x, 0, p.z).normalize();
      const dirYema = new THREE.Vector3(yema.dir.x, 0, yema.dir.z).normalize();
      const partes: string[] = [];
      if (dirYema.dot(afuera) >= 0.2) {
        puntos += 8;
        partes.push('La yema mira hacia afuera: la rama nueva va a abrir la copa.');
      } else {
        partes.push('La yema mira hacia adentro: la rama nueva va a cerrar el centro.');
      }
      if (inclG < 10) {
        puntos += 3;
        partes.push('El corte es casi plano, así que no escurre hacia ningún lado.');
      } else {
        // El lado alto del corte está opuesto a la componente perpendicular de la normal
        const a = ejeDe(rama);
        const n = normal.clone().normalize();
        if (n.dot(a) < 0) n.negate();
        const nPerp = n.sub(a.multiplyScalar(n.dot(a)));
        if (yema.dir.dot(nPerp) < 0) {
          puntos += 7;
          partes.push('La pendiente baja hacia el lado contrario a la yema, así el agua no la moja.');
        } else {
          partes.push('La pendiente baja hacia la yema: el agua va a escurrir justo sobre ella.');
        }
      }
      texto = partes.join(' ');
    }
    criterios.push({ nombre: 'Orientación', puntos, max: 15, texto });
  }

  // 5. Reglas del limonero (10)
  {
    let puntos: number;
    let texto: string;
    switch (categoria) {
      case 'hijuelo':
        puntos = 10;
        texto = 'En los cítricos, todo lo que sale debajo del injerto se saca siempre.';
        break;
      case 'chupon':
        puntos = 10;
        texto = 'Sacar chupones deja la energía para las ramas que dan limones.';
        break;
      case 'seca':
        puntos = 10;
        texto = 'La madera seca es la prioridad número uno de cualquier poda.';
        break;
      case 'adentro':
        puntos = 10;
        texto = 'Aclarar un poco el centro mejora la luz y el aire, sin vaciarlo.';
        break;
      default:
        if (estructura) {
          puntos = 0;
          texto = 'El limonero da fruta en toda la copa: cortar ramas principales es perder cosecha.';
        } else if (prioritariasPendientes > 0) {
          puntos = 3;
          texto = `Todavía quedan ${prioritariasPendientes} ramas prioritarias (secas, hijuelos, chupones). Empezá por ellas.`;
        } else {
          puntos = 7;
          texto = 'Ya sacaste lo prioritario. Recordá que el limonero necesita poca poda.';
        }
    }
    criterios.push({ nombre: 'Reglas del limonero', puntos, max: 10, texto });
  }

  const total = criterios.reduce((s, c) => s + c.puntos, 0);
  const titulo =
    total >= 85 ? '¡Excelente corte!' : total >= 65 ? 'Buen corte' : total >= 40 ? 'Corte mejorable' : 'Mal corte';
  return { total, titulo, tipoCorte, criterios };
}
