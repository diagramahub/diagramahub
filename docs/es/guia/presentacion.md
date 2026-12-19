# Modo presentación

El modo presentación oculta la barra de herramientas del editor y la barra lateral de la aplicación para que el diagrama ocupe la ventana, ideal para revisarlo en una reunión o proyectarlo.

## Entrar y salir

- Pulsa **Presentar** en la barra superior del editor.
- Para salir, pulsa ++esc++ o el botón de cerrar (**Salir de pantalla completa (Esc)**) en la esquina.

Al entrar, la barra lateral de la aplicación se oculta automáticamente y vuelve a aparecer al salir. Un indicador **Modo Presentación · Presiona Esc para salir** te recuerda cómo volver.

## Controles

Durante la presentación tienes controles flotantes de zoom:

| Control | Acción |
|---|---|
| **Reducir zoom** / **Aumentar zoom** | Aleja o acerca el diagrama; el porcentaje actual se muestra entre ambos |
| **Ajustar a pantalla** | Encaja el diagrama completo en la ventana |

También puedes usar la rueda del ratón para el zoom y arrastrar el diagrama para moverlo.

!!! tip "Prepara la vista antes de presentar"
    Cierra los paneles que no necesites (código, descripción, chat) antes de entrar. El zoom y la posición se guardan con cada diagrama. Deja el diagrama encuadrado como quieras mostrarlo y así se abrirá la próxima vez. Para un fondo limpio en pantalla, elige el color y el patrón en **Apariencia** (ver [El editor](editor.md#apariencia)).

## Presentar una carpeta o el proyecto completo

Para recorrer varios diagramas como diapositivas, abre el explorador y elige desde dónde empezar:

- **Presentar proyecto**, en el encabezado del explorador.
- **Presentar carpeta**, en el menú de una carpeta (aparece desactivado si la carpeta no tiene diagramas).
- **Presentar desde aquí**, en el menú de un diagrama.

Las diapositivas siguen el orden del explorador: primero las carpetas y después los diagramas de la raíz. La presentación abre con una portada y cada carpeta tiene su diapositiva de título. Con el selector del encabezado puedes cambiar entre **Todo el proyecto** y cualquier carpeta con diagramas. El PDF del proyecto o de una carpeta usa el mismo orden.

La diapositiva actual queda en la dirección de la página: si recargas o compartes el enlace, se abre en esa misma diapositiva.

### Barra de herramientas

Una barra flotante en la parte inferior reúne la navegación (anterior, vista general y siguiente), las herramientas de dibujo, la descripción y el zoom. Al pasar el puntero por cada botón se muestra su atajo. En pantalla completa, la barra y el puntero se ocultan cuando no los mueves.

### Dibujar sobre las diapositivas

Elige la **pluma** (7 colores y 3 grosores), el **resaltador**, el **puntero láser** o el **borrador**, que quita trazos completos. Los trazos quedan anclados al diagrama, así que siguen sobre las mismas figuras al hacer zoom, al entrar en pantalla completa o al abrir la descripción. Se conservan mientras la pestaña del navegador siga abierta. Mientras una herramienta está activa, arrastrar dibuja en lugar de mover el diagrama o cambiar de diapositiva.

### Descripción

La descripción del diagrama se muestra u oculta con ++d++ o con su botón; un punto en el botón indica que la diapositiva tiene una. Puede ir al lado o debajo del diagrama, con texto más grande o más pequeño, y la presentación recuerda tu elección. En pantallas pequeñas aparece como un panel inferior.

### Atajos de teclado

Pulsa ++question++ durante la presentación para ver la lista completa.

| Tecla | Acción |
|---|---|
| ++right++ / ++space++ / ++page-down++ | Diapositiva siguiente |
| ++left++ / ++shift+space++ / ++backspace++ / ++page-up++ | Diapositiva anterior |
| ++home++ / ++end++ | Primera / última diapositiva |
| ++g++ | Vista general con todas las diapositivas |
| ++p++ / ++h++ / ++l++ / ++e++ | Pluma / resaltador / puntero láser / borrador |
| ++ctrl+z++ (++cmd+z++ en Mac) | Deshacer el último trazo |
| ++c++ | Borrar los dibujos de la diapositiva |
| ++d++ | Mostrar u ocultar la descripción |
| ++plus++ / ++minus++ / ++0++ | Acercar / alejar / ajustar el zoom |
| ++t++ | Mostrar u ocultar el cronómetro |
| ++b++ / ++period++ | Pantalla en negro |
| ++f++ | Pantalla completa del navegador |
| ++esc++ | Dejar la herramienta de dibujo, quitar el zoom o salir, en ese orden |

En pantallas táctiles, desliza a la izquierda o a la derecha para cambiar de diapositiva. La primera vez que presentas, un aviso explica las teclas básicas (o el gesto, en pantallas táctiles).

Al salir vuelves al editor, en el último diagrama mostrado.

## Presentar sin abrir el editor

Si quieres mostrar un diagrama a personas sin cuenta, crea un enlace con **Compartir diagrama**: la vista compartida es de solo lectura. Consulta [Compartir diagramas](compartir.md).
