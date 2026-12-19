# Extras de Fotograma

Este repositorio reúne 11 volcados de MySQL del 7 de julio de 2024 y 16 cuadernos históricos de recopilación de datos. Complementa la [API de Fotograma](https://github.com/JorgePallolTrigueros/Back_Estadisticas_bbbd). Para revisar el inventario basta con Node.js. Puedes hacerlo sin instalar dependencias, abrir los cuadernos, acceder a Internet ni configurar MySQL.

## Obtener el informe

Desde la raíz, usa Node.js 22 o posterior. Las comprobaciones de esta revisión se hicieron con Node.js 26.

```sh
node tools/informe.cjs --estricto
node tools/informe.cjs --json --estricto
node tools/informe.cjs pelis_pelis.sql pelis_pelis2.sql
node --test test/informe.test.cjs
```

El [analizador](tools/informe.cjs) lee los archivos como texto UTF-8 y genera un resumen por tabla. Por defecto recorre solo los archivos `.sql` de la raíz. Puedes indicar archivos individuales de hasta 16 MiB. La salida JSON añade el número de registros por década, los registros sin década computable y, donde corresponde, las parejas literales de título y año.

| Código de salida | Interpretación |
| --- | --- |
| `0` | El formato se reconoce. En modo normal un `DROP TABLE` reconocido genera un aviso. |
| `1` | Hay un error de lectura, una estructura inesperada, una referencia a otra tabla, una clave repetida o una fila incorrecta. |
| `2` | Con `--estricto`, se detectó una orden de eliminación de tabla. |

Se comprueba el subconjunto de MySQL presente aquí. El lector espera una tabla por archivo, identificadores entre acentos graves, primera columna `id` entera, tipos `int`, `varchar` o `longtext`, y filas de valores en el orden de las columnas. Distingue comas, paréntesis y comillas escapadas dentro del texto. No ejecuta sentencias ni muestra el contenido de las filas. El informe verifica la estructura y los recuentos. **No certifica que un SQL desconocido sea seguro para importarlo.**

## Inventario verificado

| Tabla | Columnas | Filas |
| --- | ---: | ---: |
| `anime` | 14 | 143 |
| `colecautor` | 6 | 28 |
| `comic` | 5 | 30 |
| `discografia` | 2 | 76 |
| `emulador` | 7 | 127 |
| `juegos` | 6 | 161 |
| `libro` | 5 | 73 |
| `manga` | 6 | 198 |
| `pelis` | 14 | 1.203 |
| `pelis2` | 14 | 139 |
| `serie` | 5 | 0 |
| **11 tablas** | | **2.178** |

El total cuenta registros. En `pelis` hay 707 combinaciones literales de título y año entre las 1.203 filas. De esas filas, 437 corresponden a la década de 2010, 450 a la de 2020 hasta la fecha de la muestra y cuatro carecen de año. El cálculo admite años enteros entre 1880 y 2099. La tabla `anime` guarda el año como texto y se excluye del reparto por décadas.

`pelis2` contiene coincidencias con `pelis`. Sumar ambas tablas duplicaría algunos títulos. La tabla `serie` conserva la estructura vacía del volcado. Si completas o sustituyes los archivos, revisa los recuentos y actualiza la prueba de inventario.

## Si necesitas una importación manual

**Usa exclusivamente una base MySQL 8 nueva y vacía, con una cuenta limitada a esa base.** El informe funciona sin importar nada. Los archivos revisados conservan los `CREATE TABLE` e `INSERT INTO` originales. Se retiraron los 11 `DROP TABLE`, los bloqueos y las directivas de sesión y de índices. Las inserciones aún modifican la base elegida.

1. Revisa el archivo que necesites y ejecuta el informe en modo estricto.
2. En un cliente MySQL de pruebas iniciado en la raíz, crea una base con un nombre libre. Si el nombre ya existe, detente y elige otro. Ejecuta las instrucciones una a una y comprueba la base seleccionada.

```sql
CREATE DATABASE fotograma_revision CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE fotograma_revision;
SELECT DATABASE();
SHOW TABLES;
```

3. Solo si la base es la que acabas de crear y la lista está vacía, importa el archivo revisado desde un cliente configurado para UTF-8. Para la tabla de películas puedes usar `SOURCE pelis_pelis.sql`. Comprueba el resultado con `SELECT COUNT(*) FROM pelis;`.
4. Detente ante el primer error. Evita `--force`, repetir un archivo sobre una tabla ya creada y apuntar a la base activa de la aplicación. La importación en MySQL real queda sin probar en esta revisión.

## Cuadernos y privacidad

Los [cuadernos históricos](webscraping) incluyen consultas a sitios externos, automatización del navegador y escrituras en MySQL. Revísalos como código antes de cualquier uso. Se retiraron las salidas guardadas, la configuración privada de conexión y las rutas locales del controlador de Chrome. Los pasos que lo requieren consultan `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` y `CHROMEDRIVER_PATH` en el entorno. Los cuadernos y sus dependencias externas quedan sin ejecutar ni validar.

Los datos conservan puntuaciones, indicadores de colección, descripciones y enlaces de terceros. Para compartir estadísticas utiliza los agregados del informe. Revisa la procedencia y la privacidad de cualquier fila antes de publicarla.

Las copias de recuperación de Jupyter y el directorio `resguardo-local/` están ignorados. La copia de trabajo revisada conserva allí los archivos previos. Los originales también siguen en el historial de Git y pueden contener claves o rutas privadas. Mantén las copias fuera de cualquier publicación y **rota las credenciales antiguas**, aunque ya no aparezcan en las versiones actuales.
