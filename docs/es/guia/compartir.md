# Compartir diagramas

Puedes compartir un diagrama con cualquier persona mediante un **enlace**. Quien lo abra no necesita una cuenta de DiagramaHub: ve el diagrama en modo de solo lectura.

## Crear un enlace

1. Abre el diagrama en el editor. Si es nuevo, guárdalo primero: no se puede compartir un diagrama sin guardar.
2. Usa **Compartir diagrama**.
3. Configura el enlace:

| Opción | Valores |
|---|---|
| **Tipo de acceso** | **Público**: cualquiera con el enlace lo ve. **Protegido con código**: el visitante debe escribir un código de acceso. |
| **Código de acceso** | Solo para enlaces protegidos. Entre 4 y 20 caracteres. Escribe uno o usa **Generar**. Si lo dejas vacío, se genera uno automáticamente. |
| **Vigencia del enlace** | 5, 10 o 30 días, o **Ilimitado**. El valor predeterminado es 30 días. |
| **Permitir copiar código del diagrama** | Si lo activas, el visitante puede ver y copiar el código fuente. |
| **Permitir incrustar** | Si lo activas, otros sitios pueden mostrar el diagrama en un `<iframe>` (ver [Insertar en un sitio web](#insertar-en-un-sitio-web)). Desactivado por defecto. |

4. Pulsa **Generar enlace** y usa **Copiar enlace**.

!!! warning "Guarda el código de acceso al crearlo"
    El código se muestra **solo cuando creas el enlace**. DiagramaHub guarda únicamente una versión cifrada (hash) del código, así que después no lo puede mostrar de nuevo. Si lo pierdes, crea un enlace nuevo.

## Un enlace activo por diagrama

Cada diagrama tiene como máximo **un enlace activo**. Si generas uno nuevo, el anterior deja de funcionar. Mientras haya un enlace activo, el editor lo indica con «Este diagrama tiene un enlace compartido activo».

El enlace muestra siempre la **versión actual** del diagrama: si lo editas, el visitante verá los cambios la próxima vez que abra el enlace.

## Insertar en un sitio web

Con **Permitir incrustar** activo (también puedes cambiarlo en un enlace existente), **Compartir diagrama** muestra un **Código para insertar**: un `<iframe>` que pegas en un blog, una wiki o cualquier página. Carga una vista mínima del diagrama, con su título y un enlace **Abrir en DiagramaHub**. Un enlace protegido pide el código de acceso dentro del marco.

Si desactivas la opción, el marco muestra un aviso en lugar del diagrama. Revocar el enlace o dejar que venza también detiene la inserción.

## Código QR

En un enlace existente, **Mostrar QR** muestra un código QR del enlace y **Descargar PNG** lo guarda, para diapositivas, carteles o para abrir el diagrama desde un teléfono.

## Revocar un enlace

En **Compartir diagrama**, usa **Revocar enlace**. El enlace deja de funcionar de inmediato. Si eliminas el diagrama, su enlace también se revoca.

## Qué ve el visitante

```mermaid
flowchart TD
    A[El visitante abre el enlace] --> B{¿Existe y está vigente?}
    B -- No --> X[Enlace expirado o diagrama no disponible]
    B -- Sí --> C{¿Protegido con código?}
    C -- No --> V[Vista compartida del diagrama]
    C -- Sí --> D[Escribe el código de acceso]
    D -- Correcto --> V
    D -- Incorrecto --> E[Le quedan menos intentos]
    E -- 5 fallos en 15 min --> L[Bloqueado temporalmente]
```

En la **Vista compartida**, el visitante puede:

- ver el título, el tipo de diagrama y el nombre de quien lo compartió;
- mover y acercar el diagrama con el ratón, la rueda, el pellizco del trackpad o de la pantalla táctil, los botones flotantes (alejar, **tamaño real**, acercar y **Ajustar a pantalla**) o el teclado (`+` y `−`, `0` para ajustar, `1` para el tamaño real, flechas para moverlo). El diagrama se ajusta a la pantalla al abrir;
- leer la **Descripción** en un panel junto al diagrama, con el tiempo de lectura y un índice **En esta página** cuando tiene tres títulos o más. En pantallas anchas el panel abre solo; se puede cambiar de ancho arrastrando su borde o con las flechas del teclado. En el teléfono aparece como una hoja desde abajo;
- ver el **Código** en el mismo panel, con números de línea y colores, ajustar las líneas largas, cambiar el tamaño del texto, copiarlo o descargarlo, solo si activaste **Permitir copiar código del diagrama**;
- **Copiar enlace** y ver la página en **Pantalla completa**.

El lienzo del diagrama se mantiene claro también en modo oscuro, como en el editor.

El visitante no puede editar el diagrama ni ver el resto de tu proyecto.

!!! note "Copiar código no es un mecanismo de confidencialidad"
    Desactivar **Permitir copiar código del diagrama** oculta la vista del código en la página compartida. Aun así, el navegador del visitante recibe el diagrama para dibujarlo. No compartas por enlace información que no deba ver quien tenga acceso al enlace.

## Protección contra abuso

- **Intentos de código**: después de 5 códigos incorrectos en 15 minutos desde la misma conexión, el enlace se bloquea temporalmente para esa conexión.
- **Límite de peticiones**: las páginas públicas aceptan un número limitado de peticiones por minuto por IP.
- **Registro de accesos**: cada acceso queda registrado con la IP **anonimizada** (se guarda un hash, no la dirección).
- **Tokens impredecibles**: la URL de cada enlace usa un token aleatorio criptográficamente seguro, así que no se puede adivinar.

Más detalles en [Protecciones](../seguridad/protecciones.md).
