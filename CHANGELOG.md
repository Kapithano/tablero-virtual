# Historial de versiones

El proyecto sigue [versionado semántico](https://semver.org/lang/es/) simplificado: `MAYOR.MENOR.PARCHE`.

- **MENOR** (0.1 → 0.2): una funcionalidad nueva.
- **PARCHE** (0.2.0 → 0.2.1): una corrección sin funcionalidad nueva.
- **MAYOR** (0.x → 1.0): cuando el proyecto se considere estable.

La versión se escribe **solo en `package.json`**; la app la muestra sola (barra superior y pantalla de inicio).

## 0.5.0 — Quitar cualquier token

- En **Tokens Activos**, todos los tokens (PNJ y jugadores) tienen un botón **Quitar** con un tacho de basura:
  saca el token del tablero y de la lista.
- Al quitar un jugador se pide confirmación. El jugador ve un aviso y puede volver a crear su token.
- **Base de datos:** no hace falta volver a ejecutar el SQL.

## 0.4.0 — PNJ múltiples, fondos y niebla de guerra

- **PNJ con varias copias:** en la sección PNJ, el botón **Agregar al tablero** crea una copia nueva cada vez
  (Goblin 1, Goblin 2…). Cada copia se maneja sola en **Tokens Activos**: se mueve, se marca **Muerto** y se **Quita** sin afectar a las demás.
  El PNJ de la lista queda como plantilla.
- **Fondos:** nueva sección **Fondos** en el panel del director para subir mapas (se reducen solos a 2400 px, JPEG).
  Se pueden tener varios y elegir cuál **Usar**.
- **Niebla de guerra:** al poner un fondo, los jugadores lo ven **tapado en negro**; el director lo ve con **60 % de transparencia**.
- **Goma de niebla:** herramienta del director (4 tamaños) que borra **solo la niebla**, nunca el dibujo ni el fondo.
  Los jugadores ven cómo se destapa en vivo. Tiene **Deshacer** y **Tapar todo**.
- Cada fondo recuerda su propia niebla; un fondo nuevo nace completamente tapado.
- La niebla tapa a los PNJ (los jugadores no los ven mientras estén en zona tapada); los tokens de los jugadores siempre se ven.
- La versión de la app ahora sale solo de `package.json` (como indicaba este documento).
- **Base de datos:** hay que volver a ejecutar `supabase/schema.sql` (no borra datos; los PNJ de la 0.3.0 pasan a ser plantillas
  y los que estaban en el tablero conservan una copia). También crea el almacenamiento `fondos` para las imágenes.

## 0.3.0 — PNJ y tokens muertos

- Sección **PNJ** debajo del tablero: el director crea personajes propios (nombre e imagen) que solo él maneja.
- **Tokens Activos** (antes "Jugadores"): lista de lo que hay en el tablero, con **Quitar** (PNJ) / **Ocultar** (jugadores) y **Muerto**, que tacha el token con una X roja.
- Pantalla del director reorganizada: Estado sube a la barra superior, Dibujo arriba y Acceso al final.

## 0.2.1 — Corrección del SQL

- `schema.sql` ya no falla con `column "board_id" does not exist` si en Supabase había quedado una tabla `players` de un intento anterior: la reemplaza.

## 0.2.0 — Tablero del jugador con tokens

- El tablero del jugador pasa a llamarse **Tablero Jugador** (antes "Mi tablero").
- Panel izquierdo: el jugador escribe su **nombre** y sube una **imagen de avatar**.
- El avatar se reduce solo en el navegador (128 × 128 px, JPEG, ~5–20 KB como máximo).
- El avatar es un **token redondo** en el tablero (si no hay imagen, muestra la inicial).
- Jugador y administrador pueden **mover** el token y **ocultarlo / mostrarlo**.
  El jugador solo maneja el suyo; el administrador maneja todos.
- Al pasar el cursor sobre un token se muestra el **nombre** del jugador.
- Los tokens ocultos no se envían a los demás jugadores (ni siquiera al recargar).
- Nuevo en el panel del director: lista de **Jugadores** con botón Ocultar / Mostrar.
- Se muestra la versión de la app.
- **Base de datos:** hay que volver a ejecutar `supabase/schema.sql` (no borra datos).

## 0.1.0 — Tablero en blanco

- Tablero en blanco donde solo el administrador dibuja.
- Entrada de jugadores por enlace + código de acceso renovable.
- Activar / desactivar el tablero desde el panel del director.
