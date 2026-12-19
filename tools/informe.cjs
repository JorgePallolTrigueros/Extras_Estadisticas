'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { TextDecoder } = require('node:util');

const limiteBytes = 16 * 1024 * 1024;

class Formato extends Error {}

// Lector del subconjunto de MySQL exportado aquí. No se envía texto a un motor SQL.
function analizar(sql) {
  let pos = 0;
  let eliminaciones = 0;
  let tabla;
  const columnas = [];
  const ids = new Set();
  const decadas = {};
  const pares = new Set();
  const espacio = /(?:\s+|--(?=\s|$)[^\r\n]*|#[^\r\n]*)/y;
  const palabra = /[a-zA-Z_]\w*|\d+|[(),;=]/y;
  const comillas = /\x60([a-zA-Z_]\w{0,63})\x60/y;

  function error(motivo) {
    // Solo se comunica la posición. La entrada puede contener información personal.
    const linea = 1 + (sql.slice(0, pos).match(/\n/g) || []).length;
    throw new Formato('Línea ' + linea + '. ' + motivo);
  }

  function consumir(patron) {
    patron.lastIndex = pos;
    const match = patron.exec(sql);
    if (match) pos = patron.lastIndex;
    return match;
  }

  function siguiente() {
    // MySQL ejecuta ciertos comentarios versionados. Solo se reconocen los del volcado.
    const ajuste = /\/\*!\d{5} SET (?:NAMES utf8(?:mb4)?|@*\w+\s*=\s*(?:@*\w+|'\+00:00'|'NO_AUTO_VALUE_ON_ZERO'|'0')(?:, \w+=(?:0|'NO_AUTO_VALUE_ON_ZERO'))?) \*\/;/iy;
    const claves = /\/\*!\d{5} ALTER TABLE \x60(\w+)\x60 (?:DISABLE|ENABLE) KEYS \*\/;/iy;
    for (;;) {
      if (consumir(espacio) || consumir(ajuste)) continue;
      const directiva = consumir(claves);
      if (!directiva) break;
      if (directiva[1] !== tabla) error('Directiva de claves para otra tabla.');
    }
    if (pos >= sql.length) return null;
    if (sql[pos] === "'") {
      const inicio = ++pos;
      while (pos < sql.length) {
        if (sql[pos] === '\\' || sql.startsWith("''", pos)) {
          pos += 2;
        } else if (sql[pos] === "'") {
          return { tipo: 'texto', valor: sql.slice(inicio, pos++) };
        } else {
          pos++;
        }
      }
      error('Cadena sin cerrar.');
    }
    const nombre = consumir(comillas);
    if (nombre) return { tipo: 'nombre', valor: nombre[1] };
    const token = consumir(palabra);
    if (!token) error('Carácter o comentario no admitido.');
    return { tipo: 'literal', valor: token[0].toUpperCase() };
  }

  let actual = siguiente();
  function tomar() {
    if (!actual) error('Final inesperado.');
    const previo = actual;
    actual = siguiente();
    return previo;
  }

  function aceptar(literal) {
    if (actual?.tipo !== 'literal' || actual.valor !== literal) return false;
    tomar();
    return true;
  }

  function exigir(literal) {
    if (!aceptar(literal)) error('Se esperaba ' + literal + '.');
  }

  function nombre() {
    const dato = tomar();
    if (dato.tipo !== 'nombre') error('Se esperaba un identificador entre acentos graves.');
    return dato.valor;
  }

  function numero(dato) {
    if (dato.tipo !== 'literal' || !/^\d+$/.test(dato.valor) || !Number.isSafeInteger(Number(dato.valor))) {
      error('Se esperaba un entero no negativo.');
    }
    return Number(dato.valor);
  }

  function estructura() {
    exigir('TABLE');
    const destino = nombre();
    if (tabla && tabla !== destino) error('El DROP no coincide con la tabla creada.');
    tabla = destino;
    exigir('(');
    do {
      if (aceptar('PRIMARY')) {
        exigir('KEY');
        exigir('(');
        if (nombre() !== 'id') error('Se esperaba una clave primaria id.');
        exigir(')');
        break;
      }
      const campo = nombre();
      if (columnas.some(c => c.nombre === campo)) error('Columna repetida.');
      const entero = aceptar('INT');
      if (!entero && !aceptar('LONGTEXT')) {
        exigir('VARCHAR');
        exigir('(');
        numero(tomar());
        exigir(')');
      }
      if (aceptar('NOT')) exigir('NULL');
      if (aceptar('DEFAULT')) exigir('NULL');
      aceptar('AUTO_INCREMENT');
      columnas.push({ nombre: campo, entero });
    } while (aceptar(','));
    exigir(')');
    if (columnas[0]?.nombre !== 'id' || !columnas[0].entero) error('La primera columna debe ser id de tipo int.');
    if (aceptar('ENGINE')) {
      exigir('=');
      exigir('INNODB');
      if (aceptar('AUTO_INCREMENT')) {
        exigir('=');
        numero(tomar());
      }
      exigir('DEFAULT');
      exigir('CHARSET');
      exigir('=');
      exigir('UTF8MB4');
      exigir('COLLATE');
      exigir('=');
      exigir('UTF8MB4_0900_AI_CI');
      if (aceptar('COMMENT')) {
        exigir('=');
        if (tomar().tipo !== 'texto') error('Comentario de tabla no válido.');
      }
    }
    exigir(';');
  }

  function fila() {
    exigir('(');
    let titulo;
    let anio = null;
    for (const [indice, columna] of columnas.entries()) {
      if (indice) exigir(',');
      if (indice && aceptar('NULL')) continue;
      const dato = tomar();
      if (columna.entero) {
        const valor = numero(dato);
        if (indice === 0) {
          if (ids.has(valor)) error('Identificador repetido.');
          ids.add(valor);
        } else if (columna.nombre === 'anio' && valor >= 1880 && valor <= 2099) {
          anio = valor;
          const decada = Math.floor(valor / 10) * 10;
          decadas[decada] = (decadas[decada] || 0) + 1;
        }
      } else if (dato.tipo !== 'texto') {
        error('Se esperaba texto entre comillas o NULL.');
      } else if (columna.nombre === 'titulo') {
        titulo = dato.valor;
      }
    }
    exigir(')');
    if (titulo !== undefined) pares.add(JSON.stringify([titulo, anio]));
  }

  if (aceptar('DROP')) {
    exigir('TABLE');
    if (aceptar('IF')) exigir('EXISTS');
    tabla = nombre();
    eliminaciones++;
    exigir(';');
  }
  exigir('CREATE');
  estructura();
  const bloqueo = aceptar('LOCK');
  if (bloqueo) {
    exigir('TABLES');
    if (nombre() !== tabla) error('Bloqueo de otra tabla.');
    exigir('WRITE');
    exigir(';');
  }
  while (aceptar('INSERT')) {
    exigir('INTO');
    if (nombre() !== tabla) error('El INSERT pertenece a otra tabla.');
    exigir('VALUES');
    do { fila(); } while (aceptar(','));
    exigir(';');
  }
  if (bloqueo) {
    exigir('UNLOCK');
    exigir('TABLES');
    exigir(';');
  }
  if (actual) error('Sentencia no admitida después de los datos.');
  const resultado = { tabla, columnas: columnas.length, filas: ids.size, eliminaciones };
  if (columnas.some(c => c.nombre === 'anio' && c.entero)) {
    resultado.decadas = decadas;
    resultado.sinDecada = ids.size - Object.values(decadas).reduce((a, b) => a + b, 0);
    if (pares.size) resultado.paresTituloAnio = pares.size;
  }
  return resultado;
}

function informe(archivos) {
  const tablas = new Set();
  const resultados = archivos.map((archivo, indice) => {
    try {
      if (!archivo.endsWith('.sql') || archivo.startsWith('\\\\') || archivo.startsWith('//')) {
        throw new Formato('Usa un archivo SQL local.');
      }
      const datos = fs.lstatSync(archivo);
      if (!datos.isFile() || datos.size > limiteBytes) throw new Formato('Se requiere un archivo regular de hasta 16 MiB.');
      const sql = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(archivo));
      const resultado = analizar(sql);
      if (tablas.has(resultado.tabla)) throw new Formato('Tabla repetida en el lote.');
      tablas.add(resultado.tabla);
      return resultado;
    } catch (e) {
      const motivo = e instanceof Formato ? e.message : 'Comprueba el archivo y la codificación UTF-8.';
      throw new Formato('Archivo ' + (indice + 1) + '. ' + motivo);
    }
  });
  if (!resultados.length) throw new Formato('No hay archivos SQL.');
  return {
    tablas: resultados.length,
    filas: resultados.reduce((total, t) => total + t.filas, 0),
    eliminaciones: resultados.reduce((total, t) => total + t.eliminaciones, 0),
    resultados
  };
}

function main(args) {
  const json = args.includes('--json');
  const estricto = args.includes('--estricto');
  let archivos = args.filter(a => a !== '--json' && a !== '--estricto');
  if (archivos.some(a => a.startsWith('-'))) throw new Formato('Uso: node tools/informe.cjs [--json] [--estricto] [archivo.sql ...]');
  if (!archivos.length) {
    const carpeta = path.resolve(__dirname, '..');
    archivos = fs.readdirSync(carpeta).filter(f => f.endsWith('.sql')).sort().map(f => path.join(carpeta, f));
  }
  const datos = informe(archivos);
  if (json) {
    console.log(JSON.stringify(datos, null, 2));
  } else {
    console.log('Tabla'.padEnd(20) + 'Columnas     Filas');
    for (const t of datos.resultados) {
      console.log(t.tabla.padEnd(20) + String(t.columnas).padStart(8) + String(t.filas).padStart(10));
    }
    console.log(datos.tablas + ' tablas · ' + datos.filas + ' filas · ' + datos.eliminaciones + ' DROP TABLE');
  }
  if (datos.eliminaciones) {
    console.error('Aviso. Se ha detectado DROP TABLE en los archivos.');
    if (estricto) process.exitCode = 2;
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Formato ? e.message : 'No se pudo completar el informe.');
    process.exitCode = 1;
  }
}
module.exports = { analizar, informe };
