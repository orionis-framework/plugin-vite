<p align="center">
  <a href="https://orionis-framework.com/">
    <img src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/orionis.jpg" width="100%" alt="Orionis Framework — Cosmo intenta alcanzar una estrella fugaz" />
  </a>
</p>

<p align="center">
  <strong>Orionis Vite Plugin</strong><br />
  Compila los recursos de tus plantillas Jinja y aplicaciones Inertia con React, Vue o Svelte.
</p>

<p align="center">
  <a href="#instalación"><strong>Instalación</strong></a> &nbsp;&nbsp;
  <a href="#typescript"><strong>TypeScript</strong></a> &nbsp;&nbsp;
  <a href="#inertia-nativo"><strong>Inertia</strong></a> &nbsp;&nbsp;
  <a href="#plantillas-jinja"><strong>Jinja</strong></a> &nbsp;&nbsp;
  <a href="https://docs.orionis-framework.com/es/views/vite/"><strong>Documentación</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/plugin-vite/blob/master/README.md"><strong>In English</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/framework"><strong>Framework</strong></a>
</p>

<p align="center">
  <a href="https://github.com/orionis-framework/plugin-vite/releases"><img src="https://img.shields.io/github/package-json/v/orionis-framework/plugin-vite?label=Plugin&amp;style=flat-square&amp;labelColor=152746&amp;color=007b91" alt="Versión del plugin" /></a>
  <a href="#typescript"><img src="https://img.shields.io/badge/TypeScript-TS%20%2F%20TSX-26659a?style=flat-square&amp;labelColor=152746&amp;logo=typescript&amp;logoColor=white" alt="Tipos de TypeScript incluidos" /></a>
  <a href="https://github.com/orionis-framework/plugin-vite/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/orionis-framework/plugin-vite/test.yml?branch=master&amp;label=Pruebas&amp;style=flat-square&amp;labelColor=152746" alt="Pruebas en master" /></a>
  <a href="https://github.com/orionis-framework/plugin-vite/blob/master/LICENSE"><img src="https://img.shields.io/badge/Licencia-MIT-ffce54?style=flat-square&amp;labelColor=152746" alt="Licencia MIT" /></a>
</p>

## Instalación

Instala el plugin y Vite desde npm en la carpeta que contiene el `package.json` de tu frontend.

```sh
npm install --save-dev vite@^8.4.1 @orionis-framework/vite-plugin@1.0.0
npm ls @orionis-framework/vite-plugin
```

El plugin utiliza módulos ES y admite Node.js `^20.19.0 || >=22.12.0`. La plantilla de Inertia nativo requiere Node.js 22.12 o posterior. Las pruebas cubren [Orionis Framework 1.24.0](https://github.com/orionis-framework/framework/tree/v1.24.0) con Vite 8.4.1 y 8.4.6.

[Vite con Jinja](https://docs.orionis-framework.com/es/views/vite/) · [Inertia nativo](https://docs.orionis-framework.com/es/inertia/)

## TypeScript

El paquete incluye tipos para todas sus exportaciones públicas. Usa las mismas importaciones en JavaScript y en archivos `.ts` y `.tsx`. TypeScript puede resolverlas con `Bundler` o `NodeNext`.

Para una página Jinja, crea `resources/js/app.ts` y configura `vite.config.ts` en la raíz de la aplicación Orionis. Con `satisfies`, TypeScript detecta opciones incorrectas y `as const` conserva la lista de entradas como solo lectura.

```ts
import { defineConfig } from 'vite'
import orionis, { type OrionisOptions } from '@orionis-framework/vite-plugin'

const options = {
  input: ['resources/js/app.ts'],
  refresh: true,
} as const satisfies OrionisOptions

export default defineConfig({ plugins: [orionis(options)] })
```

Usa la misma entrada con `{{ vite('resources/js/app.ts') }}` en tu plantilla. Ejecuta `npx vite` en desarrollo y `npx vite build` para producción. Comprueba los tipos por separado con `tsc --noEmit` en tu proyecto TypeScript.

Para usar React con Jinja, instala `react` y `react-dom`, añade `@vitejs/plugin-react` a las dependencias de desarrollo e incluye `react()` junto a `orionis(options)`. Configura `input` con `resources/js/app.tsx` y coloca `{{ vite.react_refresh() }}` antes de `{{ vite('resources/js/app.tsx') }}` en la plantilla.

Para [Inertia nativo](#inertia-nativo), usa la exportación `/inertia` y el tipo `InertiaOptions`. El [componente React](#traducir-páginas-de-inertia) muestra cómo comprobar las claves de traducción en TSX.

## Elegir una integración

| Importación | Cuándo usarla |
| --- | --- |
| `@orionis-framework/vite-plugin/inertia` | La aplicación usa rutas nativas de Inertia con Vue, React o Svelte. Admite renderizado en el servidor (SSR). |
| `@orionis-framework/vite-plugin` | Orionis renderiza las plantillas Jinja y estas incluyen los recursos con `vite()`. |
| `@orionis-framework/vite-plugin/inertia-vue` | Una plantilla Jinja entrega los datos de Inertia y Vue renderiza la página en el navegador. Se añade al plugin principal. |
| `@orionis-framework/vite-plugin/i18n` | El cliente obtiene el catálogo de traducciones de la página mediante una función propia. |
| `@orionis-framework/vite-plugin/i18n/{react,vue,svelte}` | El componente lee las traducciones de la página actual a través de su adaptador de Inertia. |

Usa un solo modo de integración por proyecto de Vite. En desarrollo, el
plugin guarda por defecto un archivo privado en `storage/framework/vite.hot`.
El JSON identifica la versión del formato, la instancia de Vite, la URL base
del navegador y las entradas. Cada cinco segundos Vite actualiza la fecha de
modificación. Al cerrarse retira el archivo solo si le pertenece. Exclúyelo
del disco público y de los despliegues.

## Inertia nativo

Las plantillas de Orionis ya incluyen las dependencias y los scripts. Si
preparas un cliente propio, añade `@inertiajs/vite` y el plugin de Vite de
tu adaptador a las dependencias de desarrollo. Las integraciones `/inertia`
y `/inertia-vue` requieren `@inertiajs/vite` `^3.11.0`. Las pruebas usan
`3.12.0` tanto para ese paquete como para los adaptadores de Inertia.

| Cliente | Importación en Vite | Dependencias de ejecución | Entrada desde la raíz de Vite |
| --- | --- | --- | --- |
| Vue | `import vue from '@vitejs/plugin-vue'` | `vue`, `@inertiajs/vue3` | `resources/js/app.ts` |
| React | `import react from '@vitejs/plugin-react'` | `react`, `react-dom`, `@inertiajs/react` | `resources/js/app.tsx` |
| Svelte | `import { svelte } from '@sveltejs/vite-plugin-svelte'` | `svelte`, `@inertiajs/svelte` | `resources/js/app.ts` |

### Configurar el cliente

Para Vue, usa este `vite.config.ts`.

```ts
import { defineConfig } from 'vite'
import orionis from '@orionis-framework/vite-plugin/inertia'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [orionis(), vue()],
})
```

Para Svelte, cambia la importación de Vue por la de Svelte y usa
`plugins: [orionis(), svelte()]`. Para React, importa el plugin de React,
usa `plugins: [orionis({ entry: 'resources/js/app.tsx' }), react()]` y
configura `INERTIA_ENTRY=resources/js/app.tsx` en Orionis.

El plugin ya registra las transformaciones oficiales de Inertia. Llama una
sola vez a `createInertiaApp` en el punto de entrada del cliente. La aplicación
define las páginas y los diseños. Conserva las mayúsculas del directorio
real de las páginas, por ejemplo `pages: './Pages'` para `resources/js/Pages/`.

| Opción | Valor predeterminado | Cómo usarla |
| --- | --- | --- |
| `entry` | `resources/js/app.ts` | Ruta relativa a la raíz de Vite. Debe coincidir con `INERTIA_ENTRY`. |
| `appRoot` | `.` | Ruta desde la raíz de Vite hasta la de Orionis. Debe apuntar al mismo directorio o a uno de sus antecesores. |
| `languagePath` | `resources/lang` | Directorio de catálogos JSON relativo a la aplicación. Usa `false` para desactivar la recarga de traducciones. |
| `python` | Automático | Intérprete que ejecuta Reactor. El plugin busca primero en `.venv`, luego en el entorno virtual activo y por último en el sistema. |

Si el cliente está en `frontend/`, configura `INERTIA_CLIENT_PATH=frontend` en
Orionis y pasa `appRoot: '..'` a `orionis` en `frontend/vite.config.ts`.
Ejecuta los comandos de npm desde `frontend/` y los de Orionis desde la raíz
de la aplicación. El disco público, el manifiesto del cliente y `vite.hot`
pertenecen a la aplicación. El servidor de SSR se genera dentro de
`frontend/storage/inertia/ssr/` para que Node.js encuentre sus dependencias.

### Traducir páginas de Inertia

Orionis 1.24.0 permite compartir grupos de traducciones con el navegador.
Activa la función y selecciona explícitamente los grupos públicos. Esta
configuración comparte únicamente el grupo `ui`.

```dotenv
INERTIA_TRANSLATIONS=True
INERTIA_TRANSLATION_GROUPS=list:["ui"]
APP_LOCALE=es
APP_FALLBACK_LOCALE=en
```

Guarda el siguiente contenido en `resources/lang/es/ui.json`. Define las
mismas claves en `resources/lang/en/ui.json` con los textos de respaldo.

```json
{
  "greeting": "Hola, :name",
  "files": "{0} Sin archivos|{1} Un archivo|[2,*] :count archivos"
}
```

Importa `useTranslations` desde el adaptador que utilices. En React, llama
a la función dentro del componente.

```tsx
import { useTranslations } from '@orionis-framework/vite-plugin/i18n/react'

type MessageKey = 'ui.greeting' | 'ui.files'

export function Summary({ name, count }: { name: string, count: number }) {
  const { __, choice } = useTranslations<MessageKey>()
  return <p>{__('ui.greeting', { name })} · {choice('ui.files', count)}</p>
}
```

TypeScript comprueba las claves de `trans`, `__` y `choice` según `MessageKey`. Por ejemplo, detecta `ui.greetng` antes del renderizado. El mismo parámetro de tipo funciona con `createTranslator<MessageKey>(() => page.props.i18n)` y los adaptadores de Vue y Svelte. Omítelo para catálogos dinámicos.

En Vue, importa `useTranslations` desde
`@orionis-framework/vite-plugin/i18n/vue` en `<script setup>`. En Svelte 5,
usa `@orionis-framework/vite-plugin/i18n/svelte` dentro del script del
componente. Traduce durante el renderizado, en un `computed` de Vue o en
una expresión `$derived` de Svelte para actualizar los textos al navegar.

- `__` y `trans` son equivalentes. Si falta una clave, devuelven la clave
  o el texto opcional de respaldo, como en `__('ui.greeting', { name }, 'Hola')`.
- Los marcadores `:name`, `:Name` y `:NAME` respetan la capitalización.
  El plugin reconoce nombres completos con letras, números y guiones bajos.
  Si solo pasas `name`, el marcador `:name_full` queda intacto. El plugin
  sustituye los valores una sola vez. Muestra el resultado como texto.
- `choice` evalúa primero las cantidades exactas y los intervalos inclusivos
  en el orden escrito. Si ninguno coincide, elige la primera forma para
  uno y la segunda para las demás cantidades. `:count` contiene la cantidad.
- `locale()` devuelve el idioma activo y `locales()` los idiomas con
  catálogos públicos. Si la página carece de catálogo devuelven `''` y `[]`.
- Para un adaptador propio, importa `createTranslator` desde
  `@orionis-framework/vite-plugin/i18n`. Con
  `createTranslator(() => page.props.i18n)` las funciones leen la página
  actual en cada llamada. Crea el traductor dentro del contexto de cada
  solicitud de SSR.

Orionis envía el catálogo con los textos de respaldo ya resueltos en
`props.i18n`, tanto en la primera visita como en las siguientes y en las
recargas parciales. Todo el contenido de los grupos habilitados es público.
Mantén las credenciales, los mensajes internos y las plantillas de correo
en otros archivos. Evita importar los catálogos directamente en el cliente.

En desarrollo, guardar un JSON de grupo recarga la página para que Orionis
resuelva las traducciones de nuevo. Si usas `APP_LANGUAGE_PATH`, ajusta
`languagePath` al mismo directorio relativo a la aplicación.

### Iniciar el servidor de desarrollo

En un proyecto de confianza con rutas de Inertia, `APP_ENV=development`
y `APP_DEBUG=True`, ejecuta `uv run orionis serve`. Con la compilación
automática habilitada, Orionis puede preparar el cliente antes de iniciar
los procesos HTTP. El script `build` debe ser exactamente `vite build`.
Declara `vite`, `@inertiajs/vite` y `@orionis-framework/vite-plugin` como
dependencias directas. Cada una debe tener datos de integridad en
`package-lock.json` y quedar instalada sin enlaces locales. Si usas otro
gestor de paquetes o scripts personalizados, configura
`INERTIA_AUTO_BUILD=False` y compila el cliente antes de arrancar Orionis.

Para activar la actualización de módulos en caliente (HMR), deja
`INERTIA_DEV_ORIGIN` sin definir y ejecuta desde la raíz de la aplicación
el siguiente comando.

```sh
uv run orionis serve --hot
```

Abre la URL de Orionis que aparece en la terminal. Si prefieres dos
terminales, inicia `uv run orionis serve` en una y `npm run dev` en la otra
desde el directorio del cliente. Vite publica su origen HTTP en
`storage/framework/vite.hot` al escuchar en `127.0.0.1`. Orionis verifica
`/@vite/client` antes de usarlo. Por eso, en desarrollo, Inertia nativo
requiere `base: '/'`. En producción, el valor predeterminado es `'/build/'`.
Deja que el plugin seleccione cada valor según el modo. Si desactivaste
la recarga automática, reinicia Orionis al cambiar de modo.

Al iniciar Vite por separado, define estas variables en el entorno del
proceso antes de ejecutarlo.

| Variable | Valor predeterminado | Uso |
| --- | --- | --- |
| `VITE_PORT` | `5173` | Puerto del servidor de desarrollo. |
| `BACKEND_ORIGIN` | `http://127.0.0.1:8000` | Origen de Orionis que puede solicitar módulos de Vite mediante CORS. |
| `SSR_PORT` | `13714` | Puerto privado del servidor de SSR al compilarlo. |

Las opciones explícitas `server.port`, `server.origin` y `server.cors` tienen
prioridad. Si usas HTTPS local, configura `INERTIA_DEV_ORIGIN` en Orionis
con un origen local y un puerto explícito, por ejemplo
`https://127.0.0.1:5173`. Elimina esa variable en producción. Mantén las
credenciales fuera de las variables `VITE_*`. Vite ejecuta la configuración
y los plugins con acceso a archivos locales.

### Compilar y desplegar

Ejecuta `uv sync` en la raíz de Orionis para preparar Python. Instala las
dependencias del cliente con `npm ci --ignore-scripts`. Las plantillas
incluyen los siguientes scripts. El de SSR para React usa la entrada
`resources/js/app.tsx`.

| Script | Comando para Vue y Svelte | Resultado |
| --- | --- | --- |
| `npm run dev` | `vite` | Módulos locales y HMR |
| `npm run build` | `vite build` | Recursos en `storage/app/public/build/assets/` por defecto y manifiesto privado en `storage/inertia/client/manifest.json` |
| `npm run build:ssr` | `vite build --ssr resources/js/app.ts` | Servidor privado en `storage/inertia/ssr/server.mjs` dentro del proyecto de Vite |

Cuando la raíz de la aplicación contiene `reactor`, el plugin ejecuta
`python reactor vite:paths --json` para consultar el disco público y el
directorio de compilación. Una configuración inválida o inaccesible detiene
el proceso. Si solo dispones del cliente y el proyecto carece de `reactor`,
el plugin usa `storage/app/public/build/`. Mantén el disco público dentro
de la aplicación y separado del almacenamiento privado.

Conserva la URL base `/build/` en producción incluso si cambias el directorio
de compilación en el disco. Sirve `/build/assets/` desde el directorio
`assets/` compilado. Despliega junto con la aplicación el manifiesto que
corresponde a esos archivos. El plugin lo escribe mediante un cambio de
nombre atómico después de generar los recursos. Conserva los archivos de
versiones anteriores mientras los clientes sigan usando sus URL. Mantén
todo `storage/inertia/` fuera de las rutas públicas.

Si necesitas SSR, compila el servidor con las mismas dependencias del
cliente y despliega también sus dependencias de ejecución. Configura el
origen privado en Orionis y conserva los demás destinos ya autorizados en
`HTTP_CLIENT_ALLOWED_ORIGINS`.

```dotenv
INERTIA_SSR_URL="http://127.0.0.1:13714"
HTTP_CLIENT_ALLOWED_ORIGINS=list:["http://127.0.0.1:13714"]
```

Inicia el supervisor con `uv run orionis inertia:start-ssr`. Este proceso
funciona en primer plano. Vite sirve los módulos del navegador y el servidor
de SSR recibe los datos de las páginas en su propio puerto privado.

## Plantillas Jinja

Orionis 1.24.0 registra automáticamente las funciones de Jinja. Configura
el plugin principal en `vite.config.js` en la raíz de la aplicación.

```js
import { defineConfig } from 'vite'
import orionis from '@orionis-framework/vite-plugin'

export default defineConfig({
  plugins: [
    orionis({
      input: ['resources/css/app.css', 'resources/js/app.js'],
      assets: ['resources/images/**', 'resources/fonts/**/*.woff2'],
      refresh: true,
    }),
  ],
})
```

Usa las mismas rutas de origen en la plantilla.

```jinja
{{ vite(['resources/css/app.css', 'resources/js/app.js']) }}
<img src="{{ vite.asset('resources/images/logo.svg') }}" alt="Logo">
```

Ejecuta `npx vite` en desarrollo y `npx vite build` para producción. Ambos
comandos requieren la aplicación de Orionis y su entorno de Python. Sirve
el disco público en la URL configurada y bloquea el acceso directo al
manifiesto.

El plugin admite una ruta de entrada, una lista de rutas o un objeto de
opciones. Usa barras `/` en las rutas relativas a la aplicación.

| Opción | Valor predeterminado | Uso |
| --- | --- | --- |
| `input` | `resources/js/app.js` | Define uno o varios puntos de entrada del cliente. |
| `assets` | Sin archivos adicionales | Indica una ruta o una lista de patrones para los recursos que las plantillas referencian directamente. |
| `refresh` | `false` | Activa la recarga completa con `true` o una lista de patrones. |
| `ssr` | Sin entrada propia | Define una entrada del servidor para `vite build --ssr`. |
| `python` | Automático | Selecciona el ejecutable de Python para consultar Reactor. |

### Resolver rutas y URL públicas

Al cargar la configuración, el plugin busca Python en la carpeta `.venv` del
proyecto, luego en `VIRTUAL_ENV` y por último en el `PATH` del sistema.
Ejecuta `python reactor vite:paths --json` en la raíz de la aplicación
para consultar la configuración con tu intérprete activo.

Orionis resuelve la ruta del disco público y su URL. Por defecto, los
archivos del navegador se generan en `storage/app/public/build/` y el
manifiesto en `.vite/manifest.json` dentro de esa carpeta. Si necesitas
cambiar las rutas en `config/vite.py`, usa estas opciones.

| Opción | Variable de entorno | Ubicación predeterminada |
| --- | --- | --- |
| `build_directory` | `ORIONIS_VITE_BUILD_DIRECTORY` | `build` dentro del disco público |
| `manifest_filename` | `ORIONIS_VITE_MANIFEST_FILENAME` | `.vite/manifest.json` dentro del directorio de compilación |
| `hot_file` | `ORIONIS_VITE_HOT_FILE` | `storage/framework/vite.hot` dentro de la aplicación |

Usa archivos y directorios normales, sin enlaces simbólicos ni enlaces
físicos. Separa el archivo de desarrollo del disco público.

La detección automática requiere `APP_ENV=development` y `APP_DEBUG=True`.
Si usas un proxy de desarrollo, configura su origen HTTP o HTTPS en
`server.origin` de Vite y en `ORIONIS_VITE_DEV_ORIGIN` de Orionis. Limita
`server.cors.origin` al origen de la aplicación. Deja
`ORIONIS_VITE_DEV_ORIGIN` sin definir en producción.

El alias `@` apunta a `resources/js`. Los alias existentes en `resolve.alias`
tienen prioridad. El servidor permite el acceso a las carpetas de las
entradas, `resources/js`, `resources/css` y las dependencias. Amplía
`server.fs.allow` solo para los demás directorios de código que necesites.

### Recargar plantillas e incluir recursos

Con `refresh: true`, añadir, editar o eliminar un archivo que coincida
con los patrones recarga la página completa. Por defecto se observan
`resources/views/**/*.{html,htm,j2,jinja,jinja2}`, `resources/lang/**/*.json`
y `routes/**/*.py`. Los componentes y estilos conservan su HMR habitual.

Una lista sustituye los patrones predeterminados. Por ejemplo,
`refresh: ['resources/views/**', 'routes/**/*.py', '!routes/generated/**']`
excluye las rutas generadas. Usa `assets` para las imágenes y fuentes que
necesitan las plantillas. Vite sirve estos archivos en desarrollo y
registra sus rutas de origen en el manifiesto de producción. Incluye
únicamente archivos destinados al acceso público.

### Compilar una entrada de servidor propia

Configura `ssr: 'resources/js/ssr.js'` en el plugin principal. Ejecuta
`vite build` para el navegador y `vite build --ssr` para el servidor. Una
entrada explícita en la terminal, como
`vite build --ssr resources/js/another-server.js`, tiene prioridad. La salida
queda en `bootstrap/ssr/`. Mantén ese directorio separado del disco público
y prepara un proceso que ejecute el código compilado.

### Inicializar Vue desde una plantilla Jinja

Para servir una página de Inertia desde Jinja y renderizarla con Vue en el
navegador, añade `/inertia-vue` al plugin principal. Instala las dependencias
de Vue e Inertia de la tabla anterior, incluido `@inertiajs/vite`.

```js
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import orionis from '@orionis-framework/vite-plugin'
import inertiaVue from '@orionis-framework/vite-plugin/inertia-vue'

export default defineConfig({
  plugins: [orionis(), inertiaVue(), vue()],
})
```

Importa el módulo virtual en `resources/js/app.js`.

```js
import 'virtual:orionis-inertia-vue'
```

Si el navegador y la configuración de Vite usan proyectos TypeScript distintos, añade `import type {} from '@orionis-framework/vite-plugin/inertia-vue'` al archivo `vite-env.d.ts` del navegador para que reconozca el módulo virtual.

Esta integración llama a `createInertiaApp` y registra el plugin oficial
de Inertia con SSR desactivado. Las páginas se cargan bajo demanda desde
`resources/js/Pages/` o `resources/js/pages/`. Elige una sola carpeta y
respeta sus mayúsculas. Por ejemplo, si usas `Pages`, `Admin/Users` se
resuelve en `resources/js/Pages/Admin/Users.vue`. El título de la página
lleva como sufijo el valor de `VITE_APP_NAME` o, por defecto, `Orionis`.

## Actualizar una aplicación existente

Si la plantilla de Inertia usa la versión 0.4.0, ejecuta el [comando de instalación de npm](#instalación) en la carpeta del frontend. Guarda `package.json` y `package-lock.json` en el mismo commit. Comprueba `INERTIA_ENTRY` y ejecuta `npm run build`. Si usas SSR, ejecuta también `npm run build:ssr`.

Para migrar desde el paquete de Python `orionis-vite`, actualiza primero
Orionis a 1.24.0. Retira la dependencia antigua y el registro explícito de
`ViteServiceProvider`. Cambia las importaciones de `orionis_vite` por las
equivalentes de `orionis.vite`. Las llamadas de Jinja a `vite`, `vite.asset`
y `vite.react_refresh` conservan sus firmas. Reinicia Orionis y Vite al
terminar.

## Verificar el paquete

Desde el repositorio del plugin, prepara el entorno de Python para la
integración y ejecuta la verificación completa.

```sh
npm ci --ignore-scripts
npm run check:release
```

Por defecto, las pruebas de integración usan el repositorio vecino
`../framework` y su entorno `.venv`. Para probar una instalación de PyPI,
define `ORIONIS_PYTHON` con la ruta absoluta al intérprete de Python 3.14 que tiene instalado
`orionis==1.24.0` y deja `ORIONIS_FRAMEWORK_PATH` sin definir. Para probar
otra copia del código, usa `ORIONIS_FRAMEWORK_PATH` con la carpeta que
contiene `orionis/` y selecciona el intérprete correspondiente.
`ORIONIS_FRAMEWORK_VERSION` especifica la versión esperada y vale `1.24.0`
por defecto.

La verificación ejecuta estas tres etapas.

1. `npm test` compila los clientes y los servidores de SSR de Vue, React y
   Svelte con los plugins y adaptadores oficiales. Cada aplicación necesita
   únicamente las dependencias del cliente elegido.
2. `npm run test:integration` arranca Vite y comprueba con Orionis las
   plantillas Jinja, las páginas de Inertia, los manifiestos y las traducciones.
3. `npm run test:package` comprueba el contenido y la integridad del paquete. Primero verifica un proyecto TypeScript sin Inertia y después compila y renderiza una página React en TSX con Inertia. Valida los tipos instalados con resolución de módulos NodeNext y Bundler.

Ejecuta `npm run test:package -- dist` para guardar el paquete verificado y `SHA256SUMS.txt` en `dist/`. Los mantenedores publican en npm de forma manual.

Los pushes y las solicitudes de cambios a `master` ejecutan cinco comprobaciones obligatorias en Ubuntu y Windows. Para incluir macOS, abre el [flujo de Vite](https://github.com/orionis-framework/plugin-vite/actions/workflows/test.yml), elige **Run workflow** en `master` y marca **Also test on macOS with Node.js 24**. Esta prueba opcional no bloquea las fusiones.

## Cómo contribuir

<a href="https://orionis-framework.com/es/cosmo/"><img align="right" width="78" src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/cosmo-wave.webp" alt="Conoce a Cosmo, la mascota de Orionis" /></a>

Comparte tu idea en [Discussions](https://github.com/orgs/orionis-framework/discussions) o [informa de un error](https://github.com/orionis-framework/plugin-vite/issues) con un ejemplo mínimo, la integración que utilizas y las versiones de Orionis, Vite y Node.js.

[Historial de cambios](https://github.com/orionis-framework/plugin-vite/blob/master/CHANGELOG.md) · [Framework](https://github.com/orionis-framework/framework) · [Documentación](https://docs.orionis-framework.com/es/views/vite/) · [Patrocina Orionis](https://github.com/sponsors/rmunate)

---

<p align="center">
  Creado y mantenido por <a href="https://github.com/rmunate">Raúl Mauricio Uñate Castro</a><br />
  Distribuido bajo la <a href="https://github.com/orionis-framework/plugin-vite/blob/master/LICENSE">licencia MIT</a>.
</p>
