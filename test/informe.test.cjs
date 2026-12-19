'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { analizar, informe } = require('../tools/informe.cjs');

const raiz = path.resolve(__dirname, '..');
const programa = path.join(raiz, 'tools/informe.cjs');
const estructura = 'CREATE TABLE `muestra` (`id` int NOT NULL, `titulo` longtext, `anio` int, PRIMARY KEY (`id`));';
const insertar = 'INSERT INTO `muestra` VALUES ';

test('cuenta tuplas, no separadores aparentes dentro de textos', () => {
  const entrada = estructura + insertar + String.raw`
    (5,'Un libro, (otra nota); y un salto\nde línea',1999),
    (9,'L''histoire ),(3, NULL',2003),
    (31,'D\'Artagnan; -- DROP TABLE',NULL);`;
  const datos = analizar(entrada);
  assert.equal(datos.filas, 3);
  assert.equal(datos.columnas, 3);
  assert.deepEqual(datos.decadas, {1990: 1, 2000: 1});
  assert.equal(datos.sinDecada, 1);
  assert.equal(datos.eliminaciones, 0);
});

test('acepta tablas vacías e inserciones separadas sin contar dos veces las parejas', () => {
  assert.equal(analizar(estructura).filas, 0);
  const fila = analizar(estructura + insertar + "(1,'Azul',2000);" + insertar + "(2,'Azul',2000);");
  assert.equal(fila.filas, 2);
  assert.equal(fila.paresTituloAnio, 1);
});

test('rechaza errores de forma, identificadores repetidos y fragmentos truncados', () => {
  for (const filas of ["(1,'A');", "(1,'A',2000,1);", "(2,'A',1900),(2,'B',2010);",
    "('a','Nombre',1900);", "(1,'Sin cierre,2010);", "(1,'A',2000)", "(1,'A',funcion());"]) {
    assert.throws(() => analizar(estructura + insertar + filas));
  }
  assert.throws(() => analizar(estructura + 'INSERT INTO `otra` VALUES (1,NULL,NULL);'));
  assert.throws(() => analizar(estructura + 'DELETE FROM `muestra`;'));
  assert.throws(() => analizar(estructura + '/*!40000 DROP TABLE `muestra` */;'));
});

test('reconoce el formato de mysqldump y avisa si elimina una tabla', () => {
  const texto = [
    '-- Comentario',
    '/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;',
    'DROP TABLE IF EXISTS `muestra`;',
    estructura,
    'LOCK TABLES `muestra` WRITE;',
    '/*!40000 ALTER TABLE `muestra` DISABLE KEYS */;',
    insertar + "(1,'Azul',2000);",
    '/*!40000 ALTER TABLE `muestra` ENABLE KEYS */;',
    'UNLOCK TABLES;'
  ].join('\n');
  assert.equal(analizar(texto).eliminaciones, 1);
  assert.equal(analizar(texto).filas, 1);
  assert.throws(() => analizar(texto.replace('TABLE IF EXISTS `muestra`', 'TABLE IF EXISTS `otra`')));
});

test('el modo estricto devuelve 2 ante DROP y 1 si el archivo es inválido, sin exponer filas', t => {
  const directorio = fs.mkdtempSync(path.join(os.tmpdir(), 'informe-fotograma-'));
  const archivo = path.join(directorio, 'prueba.sql');
  t.after(() => {
    fs.unlinkSync(archivo);
    fs.rmdirSync(directorio);
  });
  const revisar = () => spawnSync(process.execPath, [programa, '--estricto', '--json', archivo], {encoding: 'utf8'});
  fs.writeFileSync(archivo, 'DROP TABLE `muestra`;' + estructura + insertar + "(1,'textoReservado',2000);");
  const riesgo = revisar();
  assert.equal(riesgo.status, 2);
  assert.equal(JSON.parse(riesgo.stdout).eliminaciones, 1);
  assert.match(riesgo.stderr, /DROP TABLE/);
  assert.doesNotMatch(riesgo.stdout + riesgo.stderr, /textoReservado/);
  fs.writeFileSync(archivo, estructura + insertar + "(1,'textoReservado");
  const roto = revisar();
  assert.equal(roto.status, 1);
  assert.doesNotMatch(roto.stdout + roto.stderr, /textoReservado/);
});

test('el informe de los once archivos revisados coincide con el inventario histórico', () => {
  const archivos = fs.readdirSync(raiz).filter(f => f.endsWith('.sql')).sort().map(f => path.join(raiz, f));
  const datos = informe(archivos);
  assert.equal(datos.tablas, 11);
  assert.equal(datos.filas, 2178);
  assert.equal(datos.eliminaciones, 0);
  assert.deepEqual(Object.fromEntries(datos.resultados.map(t => [t.tabla, t.filas])), {
    anime: 143, colecautor: 28, comic: 30, discografia: 76, emulador: 127,
    juegos: 161, libro: 73, manga: 198, pelis: 1203, pelis2: 139, serie: 0
  });
  const cine = datos.resultados.find(t => t.tabla === 'pelis');
  assert.equal(cine.paresTituloAnio, 707);
  assert.equal(cine.sinDecada, 4);
  assert.equal(cine.decadas[2010], 437);
  assert.equal(cine.decadas[2020], 450);
  assert.throws(() => informe([archivos[0], archivos[0]]), /repetida/);
});

test('los cuadernos originales se leen como JSON, sin salidas, claves ni rutas de usuario', () => {
  const carpeta = path.join(raiz, 'webscraping');
  const cuadernos = fs.readdirSync(carpeta, {recursive: true})
    .filter(f => f.endsWith('.ipynb') && !f.includes('.ipynb_checkpoints'));
  assert.equal(cuadernos.length, 16);
  for (const ruta of cuadernos) {
    const documento = JSON.parse(fs.readFileSync(path.join(carpeta, ruta), 'utf8'));
    for (const celda of documento.cells) {
      if (celda.cell_type !== 'code') continue;
      assert.equal(celda.outputs.length, 0);
      assert.equal(celda.execution_count, null);
      const fuente = celda.source.join('');
      assert.ok(!/(?:password|passwd|api_key)\s*=\s*['"]|[a-z]:\\\\|\/Users\/|\/home\//i.test(fuente));
      for (const linea of celda.source.filter(l => l.includes('pymysql.connect('))) {
        assert.ok(linea.includes('os.environ["DB_PASSWORD"]'));
      }
    }
  }
});
