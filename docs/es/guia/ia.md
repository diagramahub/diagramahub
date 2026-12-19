# Asistente de IA

DiagramaHub usa un modelo **BYOL** (*Bring Your Own LLM*): tú conectas **tu propia clave API** de un proveedor de IA y DiagramaHub la usa para generar, mejorar, corregir y explicar diagramas. El uso del modelo se cobra en **tu cuenta del proveedor**, no en DiagramaHub.

## Proveedores compatibles

| Proveedor | Dónde obtener la clave API |
|---|---|
| **Google Gemini** | [Google AI Studio](https://aistudio.google.com/app/apikey) |
| **OpenAI GPT** | [OpenAI Platform](https://platform.openai.com/api-keys) |
| **Anthropic Claude** | [Anthropic Console](https://console.anthropic.com/settings/keys) |
| **DeepSeek** | [DeepSeek Platform](https://platform.deepseek.com/api_keys) |
| **Minimax** | [Minimax Platform](https://platform.minimax.io/user-center/basic-information) |

## Configurar un proveedor

1. Ve a **Ajustes → Integraciones de IA**.
2. Pulsa **Agregar proveedor** y elige el proveedor.
3. Pega tu **Clave API** y elige el **Modelo**. El modelo sugerido aparece marcado como **Recomendado**.
4. Opcionalmente, ponle un **Nombre personalizado** (por ejemplo, «Mi cuenta de Gemini»).
5. Usa **Probar conexión** para comprobar la clave antes de guardarla.

Si la prueba falla, el mensaje te dice la causa: clave inválida o sin permisos, cuenta sin créditos, límite de peticiones del proveedor o modelo no disponible para esa clave.

Puedes conectar varios proveedores; cada uno aparece como una tarjeta con su modelo (un icono de imagen si lee imágenes) y su clave enmascarada (por ejemplo `AIza...xyz`). Marca uno como predeterminado con la estrella de su tarjeta y desactiva temporalmente los que no quieras usar con **Activo**. El proveedor de una conexión no se puede cambiar: si quieres otro, crea una conexión nueva.

??? note "Modelos disponibles (0.9.x)"
    La lista sale del catálogo de modelos del servidor. Puede cambiar entre versiones.

    | Proveedor | Modelos | Recomendado | Leen imágenes |
    |---|---|---|---|
    | Google Gemini | `gemini-3.8-flash`, `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` | `gemini-3.8-flash` | Sí |
    | OpenAI GPT | `gpt-6-luna`, `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra` | `gpt-6-luna` | Sí |
    | Anthropic Claude | `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-2`, `claude-haiku-5-5` | `claude-sonnet-5-5` | Sí |
    | DeepSeek | `deepseek-flash`, `deepseek-v4-pro` | `deepseek-flash` | No |
    | Minimax | `MiniMax-M2.7`, `MiniMax-M3`, `MiniMax-M2.7-highspeed` | `MiniMax-M2.7` | No |

    Si un modelo que ya tenías configurado sale de la lista, se muestra como **retirado**. Sigue funcionando mientras el proveedor lo ofrezca, y puedes cambiarlo al editar la conexión.

!!! info "Tu clave está protegida"
    - La clave se guarda **cifrada** en la base de datos.
    - Nunca se devuelve completa: la interfaz solo muestra una versión enmascarada (por ejemplo, `AIza...xyz`).
    - Al editar una conexión, deja el campo vacío para conservar la clave actual.
    - El servidor de DiagramaHub es quien llama al proveedor. El código de tu diagrama y tus mensajes se envían al proveedor que elegiste, según sus propias políticas de privacidad.

## El chat con IA

En el editor, abre **Chat con IA**. El chat es la forma principal de crear y modificar diagramas con IA: describe lo que quieres en lenguaje natural y el asistente responde con el diagrama completo.

```mermaid
sequenceDiagram
    participant T as Tú
    participant D as DiagramaHub
    participant P as Proveedor de IA
    T->>D: «Agrega un paso de validación antes del pago»
    D->>P: Instrucciones + diagrama actual + historial
    P-->>D: Respuesta con el diagrama
    D->>D: Comprueba que se dibuje (y pide una corrección si falla)
    D-->>T: Diagrama propuesto, con sus cambios
    T->>D: Aplicar o Descartar
```

### Acciones rápidas

Con el chat vacío aparecen cuatro sugerencias, y debajo del cuadro de mensaje están siempre como botones:

| Acción | Qué le pide al modelo |
|---|---|
| **Explicar** | Que explique el diagrama de forma clara y breve. No cambia el diagrama. |
| **Mejorar diseño** | Que lo haga más claro, ordenado y legible. |
| **Mejorar proceso** | Que mejore el proceso que representa para hacerlo más eficiente. |
| **Reparar** | Que corrija errores de sintaxis, estructura o renderizado y devuelva el diagrama completo. |

### Mientras responde

El chat muestra el avance en tres pasos: **Pensando**, **Generando** y **Listo**, con los segundos transcurridos. Si el diagrama no se puede dibujar y el asistente lo está corrigiendo, el paso cambia a **Corrigiendo (1/2)**. **Detener** corta la respuesta.

Puedes ir escribiendo el siguiente mensaje mientras tanto y enviarlo cuando termine la respuesta actual. Si te desplazas hacia arriba, el chat deja de saltar al final y muestra **Ir al final**.

### Revisar los cambios

Cuando el asistente propone un diagrama, el chat lo muestra como **Diagrama propuesto**:

- Un resumen de cuántas líneas añade y elimina respecto al diagrama actual, con **Ver cambios** para revisar solo las líneas que cambian.
- La vista previa del diagrama, con **Ver en grande**.
- **Aplicar** lo pasa al editor y se guarda como cualquier otro cambio. Durante unos segundos aparece **Deshacer** por si te arrepientes.
- **Descartar** lo deja de lado.

Las propuestas aplicadas o descartadas quedan como una fila compacta con su estado, y desde ahí puedes **Volver a aplicar** esa versión. El asistente sabe cuáles aplicaste o descartaste, así que puedes pedirle «deshaz eso» o «inténtalo de otra forma».

### Sesiones de chat

Cada diagrama tiene sus propias **sesiones** de chat. Puedes crear una **Nueva sesión**, cambiar entre sesiones, renombrarlas o eliminarlas, y elegir el **Modelo** de cada sesión.

Cuando una conversación se acerca al límite de contexto del modelo, DiagramaHub la **resume automáticamente** y continúa en una sesión nueva a partir de ese resumen. La sesión anterior queda marcada como **Sesión finalizada (solo lectura)**: puedes consultarla, pero ya no enviarle mensajes.

### Idioma

El asistente responde en el idioma de la interfaz (español o inglés), incluidas las etiquetas de los diagramas que genera.

### Historial de prompts

**Historial**, en el pie del chat, lista los prompts que generaron un diagrama (no las acciones rápidas), del más reciente al más antiguo. Puedes buscarlos, hacer clic en uno para volver a ponerlo en el cuadro de texto o quitarlo.

### Diagrama desde una imagen

**Desde imagen**, en el pie del chat, convierte una foto de un pizarrón, una captura o un boceto a mano en código del tipo del diagrama actual:

1. Elige, arrastra o pega (++ctrl+v++ / ++cmd+v++) una imagen PNG, JPEG o WebP de hasta 4 MB.
2. Si quieres, agrega indicaciones («de izquierda a derecha», «agrupa por equipo»).
3. **Generar**, revisa la vista previa y **Aplicar al diagrama** (reemplaza el código actual).

Mientras convierte, el diálogo muestra cada paso (subir la imagen, la IA leyéndola y escribiendo el código, la vista previa) y los segundos transcurridos; suele tardar entre 5 y 30 segundos, y hasta 2 minutos con modelos que razonan. **Cancelar conversión** la detiene.

Usa el modelo elegido en el chat, que debe leer imágenes: los de **Gemini, OpenAI y Claude**, marcados con un ícono de imagen en el selector de modelos del chat (y con «lee imágenes» al configurar el proveedor). Con un modelo que no lee imágenes, como los de DeepSeek y MiniMax, el botón aparece desactivado y explica por qué. La imagen se envía a ese proveedor con tu API key y DiagramaHub no la guarda.

## Corrección automática

Con **Corregir automáticamente los diagramas generados** (en **Ajustes → Integraciones de IA**, activado por defecto), si el código que genera la IA no se puede dibujar, DiagramaHub le pide una corrección al modelo antes de mostrártelo. Le envía el error del motor con las líneas alrededor y le pide cambiar solo lo que falla.

- **PlantUML, D2 y DBML** se comprueban en el servidor con el mismo motor que los dibuja, con hasta **2** intentos de corrección.
- **Mermaid** se comprueba en tu navegador con el mismo motor que dibuja el diagrama. Si falla, el chat pide una corrección y la muestra como un aviso compacto, **Corrección automática: se detectó un error de sintaxis**, con **Ver detalles**.

!!! tip "Cada corrección automática usa una llamada extra de tu clave"
    Si prefieres controlar el consumo, desactiva esta opción y usa **Reparar** solo cuando lo necesites.

## Corregir con IA desde el editor

Si el diagrama tiene un error, el panel de código muestra el botón **Corregir con IA**. La propuesta se muestra como una comparación línea por línea con el código original, con números de línea y **Ver todo el código**, para que revises los cambios antes de aplicarlos.

## Respuestas demasiado largas

Si el diagrama que genera el modelo es tan grande que la respuesta se corta por el límite de salida, DiagramaHub **no aplica** ese código incompleto. En su lugar, el chat te avisa que la respuesta se cortó. Pide un diagrama más pequeño o constrúyelo por partes.

## Otras funciones con IA

- **Descripción con IA**: en la descripción del diagrama, **Generar con IA** propone un texto. Puedes **Refinar** con instrucciones («hazla más corta», «más detalle técnico») antes de **Aceptar**.
- **Convertir tipo de diagrama**: convierte el diagrama a otro formato (por ejemplo, de PlantUML a Mermaid). La conversión se muestra en una vista previa con advertencias de posibles incompatibilidades y solo se aplica al pulsar **Aplicar conversión**. Más en [El editor](editor.md).

## Sin proveedor configurado

Si intentas usar una función de IA sin un proveedor activo, verás **Configuración de IA Requerida** con un acceso a **Ir a Configuración**.
