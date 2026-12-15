import * as THREE from 'three';
import { type Rama, distanciaAlCuello, ejeDe, largoDe, puntoEn } from './arbol';
import type { Especie } from './especies';

/**
 * Evaluación de un corte según las reglas de la guía de poda (public/guia/).
 * Total: 100 puntos = rama correcta 30 + ubicación 25 + ángulo 20 + orientación 15 + reglas de la especie 10.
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
  especie: Especie;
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

const DESCRIPCION: Record<string, string> = {
  seca: 'Rama seca: no tiene hojas y es puerta de entrada para hongos.',
  hijuelo: 'Hijuelo: nace debajo del injerto, es del portainjerto y no de tu limonero.',
  chupon: 'Chupón: brote vertical muy vigoroso que gasta energía y casi no da fruta.',
  adentro: 'Rama que crece hacia el centro y cierra la copa.',
  codominante: 'Guía codominante: compite con la guía principal y forma una horqueta débil.',
  cruzada: 'Rama cruzada: atraviesa la copa y roza a otras ramas.',
  debil: 'Tallo débil: más fino que un lápiz, no va a dar buenas flores.',
  sobresale: 'Rama que se sale de la forma recortada.',
  bajo: 'Brote demasiado bajo en el tronco, por debajo de donde va a empezar la copa.',
};

export function inclinacion(rama: Rama, normal: THREE.Vector3) {
  const a = ejeDe(rama);
  return Math.acos(Math.min(1, Math.abs(normal.clone().normalize().dot(a))));
}

/** Yema más cercana por debajo del corte (la que va a brotar). */
export function yemaDebajo(rama: Rama, t: number) {
  return rama.yemas.filter((y) => y.t < t).sort((a, b) => b.t - a.t)[0];
}

export function evaluarCorte({ rama, t, normal, prioritariasPendientes, especie }: DatosCorte): Evaluacion {
  const L = largoDe(rama);
  const categoria = rama.categoria;
  const especial = categoria !== 'normal';
  const dCuello = distanciaAlCuello(rama, t);
  const tipoCorte: Evaluacion['tipoCorte'] = dCuello <= LIMITE_RALEO ? 'raleo' : 'despunte';
  const floral = especie.tipo === 'floral';
  const ornamental = especie.tipo === 'ornamental';
  const lider = !especial && !!rama.esLider;
  // Ramas principales: nacen del tronco o de la guía
  const estructura = !especial && !lider && !!rama.padre && (rama.padre.nivel === 0 || !!rama.padre.esLider);
  const criterios: Criterio[] = [];

  // 1. Rama correcta (30)
  {
    let puntos: number;
    let texto: string;
    if (categoria === 'sobresale') {
      puntos = tipoCorte === 'despunte' ? 30 : 15;
      texto =
        tipoCorte === 'despunte'
          ? 'Rama que se salía de la forma: bien elegida para recortar.'
          : 'Rama que se salía de la forma. Alcanzaba con recortarla al contorno, no hacía falta sacarla entera.';
    } else if (especial) {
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
    } else if (lider) {
      puntos = 0;
      texto = 'Es la guía principal del árbol. Cortarla es descopar: pierde su forma y rebrota con ramas débiles.';
    } else if (floral && rama.nivel === 1) {
      puntos = tipoCorte === 'despunte' ? 30 : 8;
      texto =
        tipoCorte === 'despunte'
          ? 'Tallo sano: en el rosal se acortan los tallos fuertes para que rebroten con más flores.'
          : 'Es un tallo sano y fuerte. Conviene dejar entre 3 y 5 tallos así y solo acortarlos.';
    } else if (floral) {
      puntos = tipoCorte === 'despunte' ? 22 : 18;
      texto = 'Brote lateral: acortarlo a 2 o 3 yemas es correcto en el rosal.';
    } else if (estructura) {
      puntos = ornamental ? (tipoCorte === 'raleo' ? 8 : 5) : 0;
      texto = ornamental
        ? 'Es una rama principal. En un ornamental solo se saca si molesta: cambia la forma natural del árbol.'
        : 'Es una rama principal, parte de la estructura del árbol. Cortarla desequilibra la copa y quita mucha producción.';
    } else if (ornamental) {
      puntos = tipoCorte === 'raleo' ? 15 : 12;
      texto = 'Rama sana. En los ornamentales se poda poco y respetando la forma natural: no era una prioridad.';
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

  // 5. Reglas de la especie (10)
  {
    let puntos: number;
    let texto: string;
    const regla = especie.reglas[categoria];
    if (categoria === 'sobresale' && especie.forma && tipoCorte === 'despunte') {
      const d = puntoEn(rama, t).distanceTo(especie.forma.centro) - especie.forma.radio;
      const cm = Math.round(Math.abs(d) * 100);
      if (Math.abs(d) <= 0.05) {
        puntos = 10;
        texto = `Cortaste justo en el contorno de la bola. ${regla ?? ''}`;
      } else if (d > 0) {
        puntos = 4;
        texto = `Quedó sobresaliendo ${cm} cm de la bola. Recortá más cerca del contorno.`;
      } else {
        puntos = 5;
        texto = `Cortaste ${cm} cm adentro de la bola: va a quedar un hueco en la forma.`;
      }
    } else if (especial) {
      puntos = 10;
      texto = regla ?? DESCRIPCION[categoria] ?? '';
    } else if (lider) {
      puntos = 0;
      texto = 'Nunca se descopa un árbol: para bajar la altura se acortan ramas hasta una lateral.';
    } else if (floral && rama.nivel === 1 && tipoCorte === 'despunte') {
      const alto = Math.round(puntoEn(rama, t).y * 100);
      if (alto >= 25 && alto <= 55) {
        puntos = 10;
        texto = `El tallo quedó a ${alto} cm del suelo: ideal (entre 30 y 50 cm).`;
      } else {
        puntos = 4;
        texto =
          alto > 55
            ? `El tallo quedó a ${alto} cm: muy largo. En la poda de invierno se deja entre 30 y 50 cm.`
            : `El tallo quedó a ${alto} cm: muy corto, le va a costar rebrotar.`;
      }
    } else if (estructura) {
      puntos = 0;
      texto = ornamental
        ? 'Sacar ramas principales sin motivo cambia la forma natural del árbol.'
        : 'El limonero da fruta en toda la copa: cortar ramas principales es perder cosecha.';
    } else if (prioritariasPendientes > 0) {
      puntos = 3;
      texto = `Todavía quedan ${prioritariasPendientes} ramas prioritarias. Empezá por ellas (usá la pista si no las encontrás).`;
    } else {
      puntos = 7;
      texto = floral
        ? 'Ya sacaste lo prioritario. Ahora acortá los tallos sanos a 30–50 cm sobre una yema hacia afuera.'
        : `Ya sacaste lo prioritario. Recordá que ${especie.tipo === 'frutal' ? 'el limonero necesita' : 'los ornamentales necesitan'} poca poda.`;
    }
    criterios.push({ nombre: `Reglas ${especie.delNombre}`, puntos, max: 10, texto });
  }

  const total = criterios.reduce((s, c) => s + c.puntos, 0);
  const titulo =
    total >= 85 ? '¡Excelente corte!' : total >= 65 ? 'Buen corte' : total >= 40 ? 'Corte mejorable' : 'Mal corte';
  return { total, titulo, tipoCorte, criterios };
}
