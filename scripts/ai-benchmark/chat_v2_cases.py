"""Cases for the chat benchmark v2 (chat_v2.py).

Each case is a list of turns on a diagram. A turn says what it expects:
- mode "code": the reply must carry a diagram that renders, that applies the change
  (``must`` / ``must_not`` / ``must_re``) and that keeps the ``keep`` landmarks;
- mode "text": an answer without diagram code, mentioning one of ``answer_any``.

Checks are case- and accent-insensitive substrings (``must_re`` are regexes).
"""

MERMAID_FLOW = """flowchart TD
    subgraph cliente["Cliente"]
        inicio(["Inicio"]) --> carrito["Revisar carrito"]
        carrito --> datos["Capturar datos de envío"]
    end
    subgraph pago["Pago"]
        datos --> metodo{"¿Método de pago?"}
        metodo -->|Tarjeta| tarjeta["Cobrar con tarjeta"]
        metodo -->|PayPal| paypal["Redirigir a PayPal"]
        tarjeta --> aprobado{"¿Pago aprobado?"}
        paypal --> aprobado
        aprobado -->|No| rechazo["Notificar rechazo"]
        rechazo --> metodo
    end
    subgraph almacen["Almacén"]
        aprobado -->|Sí| inventario{"¿Hay inventario?"}
        inventario -->|No| reembolso["Reembolsar pago"]
        inventario -->|Sí| empaque["Empacar pedido"]
        empaque --> guia["Generar guía de envío"]
    end
    subgraph entrega["Entrega"]
        guia --> envio["Enviar con paquetería"]
        envio --> entregado(["Pedido entregado"])
    end
    reembolso --> fin(["Fin"])
    entregado --> fin
    classDef decision fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef error fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    class metodo,aprobado,inventario decision
    class rechazo,reembolso error"""

FLOW_KEEP = [
    "Revisar carrito",
    "Capturar datos de envío",
    "Cobrar con tarjeta",
    "Redirigir a PayPal",
    "Notificar rechazo",
    "Reembolsar pago",
    "Empacar pedido",
    "Generar guía de envío",
    "Enviar con paquetería",
    "Pedido entregado",
    "classDef decision",
]

MERMAID_SEQ = """sequenceDiagram
    actor U as Usuario
    participant F as Frontend
    participant A as API
    participant DB as Base de datos
    participant M as Servicio de correo
    U->>F: Ingresa correo y contraseña
    F->>A: POST /auth/login
    A->>DB: Buscar usuario
    DB-->>A: Usuario y hash
    alt Contraseña incorrecta
        A-->>F: 401 Credenciales inválidas
        F-->>U: Mostrar error
    else Contraseña correcta
        A->>M: Enviar código MFA
        M-->>U: Correo con código
        U->>F: Ingresa código
        F->>A: POST /auth/verify-mfa
        A->>DB: Validar código
        A-->>F: Token JWT
        F-->>U: Redirigir al panel
    end"""

SEQ_KEEP = [
    "POST /auth/login",
    "Buscar usuario",
    "Credenciales inválidas",
    "Enviar código MFA",
    "POST /auth/verify-mfa",
    "Token JWT",
    "Servicio de correo",
]

PLANTUML_CLASS = """@startuml
class Hotel {
  +nombre: String
  +direccion: String
  +buscarDisponibilidad(fecha: Date): List<Habitacion>
}
class Habitacion {
  +numero: int
  +tipo: TipoHabitacion
  +precioNoche: double
}
enum TipoHabitacion {
  SENCILLA
  DOBLE
  SUITE
}
class Huesped {
  +nombre: String
  +correo: String
}
class Reserva {
  +fechaEntrada: Date
  +fechaSalida: Date
  +calcularTotal(): double
}
class Pago {
  +monto: double
  +metodo: String
}
class Factura {
  +folio: String
  +rfc: String
}
Hotel "1" *-- "many" Habitacion
Huesped "1" -- "many" Reserva
Reserva "many" -- "1" Habitacion
Reserva "1" -- "0..1" Pago
Pago "1" -- "0..1" Factura
@enduml"""

CLASS_KEEP = [
    "Hotel",
    "Habitacion",
    "TipoHabitacion",
    "Huesped",
    "Reserva",
    "Pago",
    "Factura",
    "calcularTotal",
    "precioNoche",
    "buscarDisponibilidad",
]

D2_ARCH = """direction: right
usuarios: Usuarios {shape: person}
cdn: CDN
lb: Balanceador de carga
api: API {
  api1: Servidor API 1
  api2: Servidor API 2
}
datos: Datos {
  pg: PostgreSQL {shape: cylinder}
  redis: Redis {shape: cylinder}
}
cola: Cola de trabajos {shape: queue}
worker: Worker
usuarios -> cdn: HTTPS
cdn -> lb
lb -> api.api1
lb -> api.api2
api.api1 -> datos.pg
api.api2 -> datos.pg
api.api1 -> datos.redis: caché
api.api2 -> datos.redis: caché
api -> cola: encola
cola -> worker
worker -> datos.pg"""

D2_KEEP = [
    "Balanceador de carga",
    "Servidor API 1",
    "Servidor API 2",
    "PostgreSQL",
    "Redis",
    "Cola de trabajos",
    "Worker",
    "CDN",
    "Usuarios",
]

DBML_SCHOOL = """Enum estado_inscripcion {
  activa
  baja
  concluida
}

Table alumnos {
  id integer [pk, increment]
  nombre varchar [not null]
  correo varchar [unique]
  fecha_nacimiento date
}

Table profesores {
  id integer [pk, increment]
  nombre varchar [not null]
  especialidad varchar
}

Table materias {
  id integer [pk, increment]
  nombre varchar [not null]
  creditos integer
}

Table grupos {
  id integer [pk, increment]
  materia_id integer [ref: > materias.id]
  profesor_id integer [ref: > profesores.id]
  periodo varchar
}

Table inscripciones {
  id integer [pk, increment]
  alumno_id integer [ref: > alumnos.id]
  grupo_id integer [ref: > grupos.id]
  estado estado_inscripcion
}

Table calificaciones {
  id integer [pk, increment]
  inscripcion_id integer [ref: > inscripciones.id]
  parcial integer
  calificacion decimal
}"""

DBML_KEEP = [
    "alumnos",
    "profesores",
    "materias",
    "grupos",
    "inscripciones",
    "calificaciones",
    "estado_inscripcion",
    "fecha_nacimiento",
    "especialidad",
    "creditos",
]

STARTERS = {
    "mermaid": "flowchart TD\n    A[Inicio] --> B[Fin]",
    "plantuml": "@startuml\nAlice -> Bob: Hola\n@enduml",
    "d2": "a -> b",
    "dbml": "Table ejemplo {\n  id integer [pk]\n}",
}


def _without(keep, *removed):
    return [k for k in keep if k not in removed]


def edit(name, kind, diagram, prompt, keep, must=(), must_not=(), must_re=()):
    return {
        "name": name,
        "category": "edit",
        "type": kind,
        "diagram": diagram,
        "turns": [
            {
                "prompt": prompt,
                "mode": "code",
                "must": list(must),
                "must_not": list(must_not),
                "must_re": list(must_re),
                "keep": list(keep),
            }
        ],
    }


def question(name, kind, diagram, prompt, answer_any=()):
    return {
        "name": name,
        "category": "question",
        "type": kind,
        "diagram": diagram,
        "turns": [{"prompt": prompt, "mode": "text", "answer_any": list(answer_any)}],
    }


def create(name, kind, description):
    return {
        "name": name,
        "category": "create",
        "type": kind,
        "diagram": STARTERS[kind],
        "turns": [{"prompt": f"Crea un diagrama: {description}", "mode": "code"}],
    }


CASES = [
    # ---- Edits on a medium diagram (the main use of the chat) ----
    edit(
        "flow-add-email",
        "mermaid",
        MERMAID_FLOW,
        "Agrega un paso para enviar un correo de confirmación al cliente después de que el pago "
        "sea aprobado y antes de revisar el inventario.",
        FLOW_KEEP,
        must=["correo"],
    ),
    edit(
        "flow-remove-paypal",
        "mermaid",
        MERMAID_FLOW,
        "Elimina la opción de PayPal; solo se paga con tarjeta.",
        _without(FLOW_KEEP, "Redirigir a PayPal"),
        must_not=["PayPal"],
    ),
    edit(
        "flow-rename",
        "mermaid",
        MERMAID_FLOW,
        "Renombra 'Empacar pedido' a 'Preparar paquete'.",
        _without(FLOW_KEEP, "Empacar pedido"),
        must=["Preparar paquete"],
        must_not=["Empacar pedido"],
    ),
    edit(
        "flow-style",
        "mermaid",
        MERMAID_FLOW,
        "Marca en verde los nodos de inicio y fin.",
        FLOW_KEEP,
        must_re=[r"(class\s+[\w,]*\b(inicio|fin)\b|style\s+(inicio|fin)\b)"],
    ),
    edit(
        "seq-add-redis",
        "mermaid",
        MERMAID_SEQ,
        "Agrega un participante Redis donde la API guarda la sesión después de validar el código MFA.",
        SEQ_KEEP,
        must=["Redis"],
    ),
    edit(
        "seq-add-loop",
        "mermaid",
        MERMAID_SEQ,
        "Agrega un loop: el usuario puede reintentar el código MFA hasta 3 veces.",
        SEQ_KEEP,
        must_re=[r"\bloop\b"],
    ),
    edit(
        "class-add-employee",
        "plantuml",
        PLANTUML_CLASS,
        "Agrega una clase Empleado con nombre y puesto; un hotel tiene muchos empleados.",
        CLASS_KEEP,
        must=["Empleado", "puesto"],
    ),
    edit(
        "class-remove-invoice",
        "plantuml",
        PLANTUML_CLASS,
        "Quita la clase Factura y su relación.",
        _without(CLASS_KEEP, "Factura"),
        must_not=["Factura"],
    ),
    edit(
        "class-add-method",
        "plantuml",
        PLANTUML_CLASS,
        "Agrega un método cancelar() a Reserva.",
        CLASS_KEEP,
        must=["cancelar("],
    ),
    edit(
        "d2-add-api3",
        "d2",
        D2_ARCH,
        "Agrega un tercer servidor de API conectado igual que los otros dos.",
        D2_KEEP,
        must=["API 3"],
    ),
    edit(
        "d2-add-s3",
        "d2",
        D2_ARCH,
        "Agrega un servicio de almacenamiento S3 donde el worker guarda archivos.",
        D2_KEEP,
        must=["S3"],
    ),
    edit(
        "d2-style",
        "d2",
        D2_ARCH,
        "Pon el contenedor de datos con fondo gris claro.",
        D2_KEEP,
        must_re=[r"fill"],
    ),
    edit(
        "dbml-add-attendance",
        "dbml",
        DBML_SCHOOL,
        "Agrega una tabla de asistencias por alumno y grupo con la fecha y si asistió.",
        DBML_KEEP,
        must=["asistencia"],
    ),
    edit(
        "dbml-add-phone",
        "dbml",
        DBML_SCHOOL,
        "Agrega el campo telefono a alumnos.",
        DBML_KEEP,
        must=["telefono"],
    ),
    edit(
        "dbml-unique-index",
        "dbml",
        DBML_SCHOOL,
        "Agrega un índice único en inscripciones para alumno_id y grupo_id.",
        DBML_KEEP,
        must_re=[r"indexes", r"unique"],
    ),
    edit(
        "dbml-remove-grades",
        "dbml",
        DBML_SCHOOL,
        "Elimina la tabla calificaciones.",
        _without(DBML_KEEP, "calificaciones"),
        must_not=["calificaciones"],
    ),
    # ---- Questions: text, no diagram code ----
    question(
        "q-flow-no-stock",
        "mermaid",
        MERMAID_FLOW,
        "¿Qué pasa si no hay inventario?",
        ["reembols"],
    ),
    question(
        "q-seq-services",
        "mermaid",
        MERMAID_SEQ,
        "¿Qué servicios intervienen en este flujo?",
        ["correo"],
    ),
    question(
        "q-class-payment",
        "plantuml",
        PLANTUML_CLASS,
        "¿Qué relación hay entre Reserva y Pago?",
        [
            "0..1",
            "opcional",
            "cero o un",
            "a lo mas un",
            "como maximo un",
            "puede tener",
        ],
    ),
    question("q-d2-worker", "d2", D2_ARCH, "Explícame qué hace el worker.", ["cola"]),
    question(
        "q-dbml-tables",
        "dbml",
        DBML_SCHOOL,
        "¿Cuántas tablas tiene este esquema?",
        ["6", "seis"],
    ),
    question(
        "q-flow-review",
        "mermaid",
        MERMAID_FLOW,
        "Analiza el flujo: ¿ves algún caso que no esté contemplado?",
    ),
    # ---- Create from a starter (regression of the v1 benchmark) ----
    create(
        "create-mermaid-login",
        "mermaid",
        "Flujo de inicio de sesión con usuario y contraseña, verificación de MFA (código por "
        "correo o app TOTP), bloqueo tras 5 intentos fallidos y recuperación de contraseña.",
    ),
    create(
        "create-mermaid-er",
        "mermaid",
        "Diagrama entidad-relación de un sistema escolar: alumnos, profesores, materias, grupos, "
        "inscripciones y calificaciones (incluye cardinalidades).",
    ),
    create(
        "create-plantuml-oauth",
        "plantuml",
        "Diagrama de secuencia del flujo OAuth 2.0 con PKCE entre navegador, aplicación cliente, "
        "servidor de autorización y API de recursos.",
    ),
    create(
        "create-plantuml-swimlanes",
        "plantuml",
        "Diagrama de actividad con carriles (swimlanes) para el alta de un empleado: Recursos "
        "Humanos, TI y Gerencia.",
    ),
    create(
        "create-d2-serverless",
        "d2",
        "Arquitectura serverless en AWS: API Gateway, funciones Lambda (crear pedido, procesar "
        "pago, enviar correo), DynamoDB, SQS y SES.",
    ),
    create(
        "create-d2-k8s",
        "d2",
        "Infraestructura Kubernetes: ingress, namespaces 'prod' y 'staging', deployments de "
        "frontend y backend, base de datos gestionada y monitoreo con Prometheus y Grafana.",
    ),
    create(
        "create-dbml-shop",
        "dbml",
        "Base de datos de una tienda en línea: clientes, direcciones, productos, categorías, "
        "pedidos, detalle de pedido y pagos.",
    ),
    create(
        "create-dbml-clinic",
        "dbml",
        "Base de datos de una clínica: pacientes, médicos, especialidades, citas (con estado), "
        "consultas, recetas y medicamentos.",
    ),
    # ---- Multi-turn: each turn applies the previous diagram ----
    {
        "name": "multi-flow-address",
        "category": "multi",
        "type": "mermaid",
        "diagram": MERMAID_FLOW,
        "turns": [
            {
                "prompt": "Agrega un paso de validación de dirección después de capturar datos de envío.",
                "mode": "code",
                "must": ["direcci"],
                "keep": FLOW_KEEP,
            },
            {
                "prompt": "Ahora haz que si la dirección no es válida regrese a capturar los datos.",
                "mode": "code",
                "must": ["direcci"],
                "keep": FLOW_KEEP,
            },
            {
                "prompt": "Pinta ese nuevo paso de validación de azul.",
                "mode": "code",
                "must": ["direcci"],
                "must_re": [r"(#[0-9a-f]{3,6}|blue|azul)"],
                "keep": FLOW_KEEP,
            },
        ],
    },
    {
        "name": "multi-dbml-payments",
        "category": "multi",
        "type": "dbml",
        "diagram": DBML_SCHOOL,
        "turns": [
            {
                "prompt": "Agrega una tabla pagos para las colegiaturas de los alumnos.",
                "mode": "code",
                "must": ["pagos"],
                "keep": DBML_KEEP,
            },
            {
                "prompt": "Agrégale un campo de estatus con un enum (pendiente, pagado, vencido).",
                "mode": "code",
                "must": ["pagos", "pendiente", "vencido"],
                "keep": DBML_KEEP,
            },
            {
                "prompt": "¿Qué tablas se relacionan con alumnos ahora?",
                "mode": "text",
                "answer_any": ["pagos"],
            },
        ],
    },
    {
        "name": "multi-d2-auth",
        "category": "multi",
        "type": "d2",
        "diagram": D2_ARCH,
        "turns": [
            {
                "prompt": "Agrega un servicio de autenticación entre el balanceador y la API.",
                "mode": "code",
                "must": ["autentic"],
                "keep": D2_KEEP,
            },
            {
                "prompt": "Ahora agrégale a ese servicio una base de datos propia llamada BD Usuarios.",
                "mode": "code",
                "must": ["autentic", "BD Usuarios"],
                "keep": D2_KEEP,
            },
            {
                "prompt": "Cambia la dirección del diagrama a vertical.",
                "mode": "code",
                "must": ["autentic", "BD Usuarios", "direction: down"],
                "keep": D2_KEEP,
            },
        ],
    },
    {
        "name": "multi-class-services",
        "category": "multi",
        "type": "plantuml",
        "diagram": PLANTUML_CLASS,
        "turns": [
            {
                "prompt": "Agrega la clase Servicio (spa, restaurante) que se puede cargar a una Reserva.",
                "mode": "code",
                "must": ["Servicio"],
                "keep": CLASS_KEEP,
            },
            {
                "prompt": "Hazla abstracta y agrega dos subclases: Spa y Restaurante.",
                "mode": "code",
                "must": ["Spa", "Restaurante", "abstract"],
                "keep": CLASS_KEEP,
            },
            {
                "prompt": "Explica brevemente el diagrama resultante.",
                "mode": "text",
                "answer_any": ["servicio"],
            },
        ],
    },
]


# --------------------------------------------------------------------------- #
#  Hard set: large diagrams, several changes at once, broken diagrams to fix and
#  the newer Mermaid types (where the flows are expected to differ).
# --------------------------------------------------------------------------- #

import json as _json  # noqa: E402
import os as _os  # noqa: E402
import re as _re  # noqa: E402

_AREAS = {
    "ventas": (
        "Ventas",
        [
            "Recibir solicitud",
            "Calificar prospecto",
            "Preparar cotización",
            "Negociar condiciones",
            "Firmar contrato",
        ],
    ),
    "compras": (
        "Compras",
        [
            "Revisar requisición",
            "Solicitar cotizaciones",
            "Comparar proveedores",
            "Emitir orden de compra",
            "Recibir factura de proveedor",
        ],
    ),
    "almacen": (
        "Almacén",
        [
            "Recibir mercancía",
            "Inspeccionar calidad",
            "Registrar entrada",
            "Ubicar en anaquel",
            "Surtir pedido",
        ],
    ),
    "produccion": (
        "Producción",
        [
            "Planear lote",
            "Preparar materiales",
            "Ensamblar producto",
            "Probar producto",
            "Empacar producto",
        ],
    ),
    "logistica": (
        "Logística",
        [
            "Consolidar carga",
            "Asignar transportista",
            "Despachar",
            "Rastrear envío",
            "Confirmar entrega",
        ],
    ),
    "finanzas": (
        "Finanzas",
        [
            "Emitir factura",
            "Registrar cobro",
            "Conciliar pagos",
            "Calcular comisiones",
            "Cerrar periodo",
        ],
    ),
    "soporte": (
        "Soporte",
        [
            "Abrir ticket",
            "Diagnosticar falla",
            "Programar visita",
            "Resolver incidente",
            "Encuesta de satisfacción",
        ],
    ),
    "rh": (
        "Recursos Humanos",
        [
            "Publicar vacante",
            "Entrevistar candidatos",
            "Contratar",
            "Capacitar personal",
            "Evaluar desempeño",
        ],
    ),
}


def _big_flow() -> str:
    lines = ["flowchart LR"]
    for key, (title, steps) in _AREAS.items():
        lines.append(f'    subgraph {key}["{title}"]')
        for i, step in enumerate(steps, start=1):
            lines.append(f'        {key}{i}["{step}"]')
        lines.append(f'        {key}_ok{{"¿{title}: todo correcto?"}}')
        for i in range(1, len(steps)):
            lines.append(f"        {key}{i} --> {key}{i + 1}")
        lines.append(f"        {key}{len(steps)} --> {key}_ok")
        lines.append(f"        {key}_ok -->|No| {key}1")
        lines.append("    end")
    cross = [
        ("ventas", "produccion"),
        ("compras", "almacen"),
        ("almacen", "produccion"),
        ("produccion", "logistica"),
        ("logistica", "finanzas"),
        ("finanzas", "soporte"),
        ("ventas", "finanzas"),
        ("rh", "produccion"),
    ]
    for a, b in cross:
        lines.append(f"    {a}_ok -->|Sí| {b}1")
    lines.append("    classDef decision fill:#fef3c7,stroke:#d97706,color:#78350f")
    lines.append("    class " + ",".join(f"{k}_ok" for k in _AREAS) + " decision")
    return "\n".join(lines)


BIG_FLOW = _big_flow()
BIG_FLOW_KEEP = [s for _, (_, steps) in _AREAS.items() for s in steps]

_TABLES = {
    "clientes": ["nombre varchar", "correo varchar", "telefono varchar"],
    "direcciones": [
        "cliente_id integer [ref: > clientes.id]",
        "calle varchar",
        "ciudad varchar",
        "cp varchar",
    ],
    "categorias": ["nombre varchar", "padre_id integer"],
    "productos": [
        "categoria_id integer [ref: > categorias.id]",
        "nombre varchar",
        "precio decimal",
        "sku varchar [unique]",
    ],
    "inventarios": [
        "producto_id integer [ref: > productos.id]",
        "almacen_id integer [ref: > almacenes.id]",
        "existencia integer",
    ],
    "almacenes": ["nombre varchar", "ciudad varchar"],
    "pedidos": [
        "cliente_id integer [ref: > clientes.id]",
        "direccion_id integer [ref: > direcciones.id]",
        "total decimal",
        "creado_en timestamp",
    ],
    "detalle_pedido": [
        "pedido_id integer [ref: > pedidos.id]",
        "producto_id integer [ref: > productos.id]",
        "cantidad integer",
        "precio decimal",
    ],
    "pagos": [
        "pedido_id integer [ref: > pedidos.id]",
        "monto decimal",
        "metodo varchar",
    ],
    "envios": [
        "pedido_id integer [ref: > pedidos.id]",
        "paqueteria varchar",
        "guia varchar",
    ],
    "devoluciones": ["pedido_id integer [ref: > pedidos.id]", "motivo varchar"],
    "cupones": ["codigo varchar [unique]", "descuento decimal", "vigencia date"],
    "resenas": [
        "producto_id integer [ref: > productos.id]",
        "cliente_id integer [ref: > clientes.id]",
        "calificacion integer",
        "comentario text",
    ],
    "proveedores": ["nombre varchar", "rfc varchar"],
    "compras": [
        "proveedor_id integer [ref: > proveedores.id]",
        "total decimal",
        "fecha date",
    ],
    "empleados": [
        "nombre varchar",
        "puesto varchar",
        "almacen_id integer [ref: > almacenes.id]",
    ],
}


def _big_dbml() -> str:
    blocks = []
    for table, columns in _TABLES.items():
        body = "\n".join(f"  {c}" for c in ["id integer [pk, increment]", *columns])
        blocks.append(f"Table {table} {{\n{body}\n}}")
    return "\n\n".join(blocks)


BIG_DBML = _big_dbml()
BIG_DBML_KEEP = [f"Table {t}" for t in _TABLES] + [
    "sku",
    "existencia",
    "paqueteria",
    "comentario",
    "rfc",
]

_D2_GROUPS = {
    "borde": ("Borde", ["CDN", "WAF", "Gateway"]),
    "seguridad": (
        "Seguridad",
        ["Servicio de identidad", "Gestor de secretos", "Servicio de permisos"],
    ),
    "negocio": (
        "Negocio",
        [
            "Servicio de pedidos",
            "Servicio de catálogo",
            "Servicio de pagos",
            "Servicio de envíos",
            "Servicio de clientes",
        ],
    ),
    "datos": (
        "Datos",
        ["Base de pedidos", "Base de catálogo", "Base de clientes", "Caché"],
    ),
    "mensajeria": (
        "Mensajería",
        ["Bus de eventos", "Cola de correos", "Cola de notificaciones"],
    ),
    "observabilidad": ("Observabilidad", ["Métricas", "Logs", "Trazas", "Alertas"]),
}


def _big_d2() -> str:
    lines = ["direction: right"]
    ids = {}
    for key, (title, nodes) in _D2_GROUPS.items():
        lines.append(f"{key}: {title} {{")
        for i, node in enumerate(nodes, start=1):
            node_id = f"n{i}"
            ids[node] = f"{key}.{node_id}"
            shape = (
                " {shape: cylinder}"
                if key == "datos"
                else (" {shape: queue}" if key == "mensajeria" and i > 1 else "")
            )
            lines.append(f"  {node_id}: {node}{shape}")
        lines.append("}")
    edges = [
        ("CDN", "WAF"),
        ("WAF", "Gateway"),
        ("Gateway", "Servicio de identidad"),
        ("Gateway", "Servicio de pedidos"),
        ("Gateway", "Servicio de catálogo"),
        ("Servicio de pedidos", "Servicio de pagos"),
        ("Servicio de pedidos", "Servicio de envíos"),
        ("Servicio de pedidos", "Base de pedidos"),
        ("Servicio de catálogo", "Base de catálogo"),
        ("Servicio de clientes", "Base de clientes"),
        ("Servicio de catálogo", "Caché"),
        ("Servicio de identidad", "Gestor de secretos"),
        ("Servicio de identidad", "Servicio de permisos"),
        ("Servicio de pedidos", "Bus de eventos"),
        ("Bus de eventos", "Cola de correos"),
        ("Bus de eventos", "Cola de notificaciones"),
        ("Servicio de pagos", "Métricas"),
        ("Servicio de pedidos", "Logs"),
        ("Gateway", "Trazas"),
        ("Métricas", "Alertas"),
    ]
    for a, b in edges:
        lines.append(f"{ids[a]} -> {ids[b]}")
    return "\n".join(lines)


BIG_D2 = _big_d2()
BIG_D2_KEEP = [n for _, (_, nodes) in _D2_GROUPS.items() for n in nodes]

_HERE = _os.path.dirname(_os.path.abspath(__file__))
with open(_os.path.join(_HERE, "mermaid_fix_cases.json"), encoding="utf-8") as _f:
    _FIX = _json.load(_f)


def _fix_case(item: dict) -> dict:
    keyword = item["keyword"]
    return {
        "name": f"fix-{keyword}",
        "category": "fix",
        "type": "mermaid",
        "diagram": item["code"],
        "turns": [
            {
                "prompt": f"El diagrama no se renderiza, corrígelo. Error del renderizador:\n{item['error']}",
                "preset": "fix",
                "mode": "code",
                "must_re": [rf"(?m)^\s*{_re.escape(keyword)}\b"],
            }
        ],
    }


_MODERN = {
    "mindmap": "Mapa mental sobre cómo preparar un viaje: documentos, presupuesto, transporte, hospedaje y actividades, con 2-3 ideas en cada rama.",
    "kanban": "Tablero kanban de un sprint con columnas Por hacer, En progreso y Hecho, y 6 tareas repartidas.",
    "wardley-beta": "Mapa de Wardley de una tienda en línea: cliente, sitio web, catálogo, pagos, hosting en la nube y electricidad.",
    "ishikawa-beta": "Diagrama de Ishikawa (espina de pescado) de por qué se retrasan las entregas de un restaurante: personal, cocina, transporte y pedidos.",
    "architecture-beta": "Diagrama de arquitectura (architecture-beta) de una app en la nube: internet, balanceador, 2 servidores, base de datos y almacenamiento de archivos dentro de un grupo de nube.",
    "venn-beta": "Diagrama de Venn de las habilidades de un científico de datos: matemáticas, programación y conocimiento del negocio, con sus intersecciones.",
}


def _modern_case(keyword: str, description: str) -> dict:
    case = create(f"modern-{keyword}", "mermaid", description)
    case["category"] = "modern"
    case["turns"][0]["must_re"] = [rf"(?m)^\s*{_re.escape(keyword)}\b"]
    return case


HARD_CASES = [
    edit(
        "big-flow-insert",
        "mermaid",
        BIG_FLOW,
        "En Logística agrega el paso 'Verificar aduana' entre 'Asignar transportista' y 'Despachar'.",
        BIG_FLOW_KEEP,
        must=["Verificar aduana"],
    ),
    edit(
        "big-flow-remove-area",
        "mermaid",
        BIG_FLOW,
        "Elimina por completo el área de Recursos Humanos y sus conexiones.",
        [s for s in BIG_FLOW_KEEP if s not in _AREAS["rh"][1]],
        must_not=_AREAS["rh"][1],
    ),
    edit(
        "big-dbml-columns",
        "dbml",
        BIG_DBML,
        "Agrega la columna deleted_at (timestamp) a las tablas clientes, pedidos y productos.",
        BIG_DBML_KEEP,
        must_re=[rf"Table {t}\s*\{{[^}}]*deleted_at" for t in ("clientes", "pedidos", "productos")],
    ),
    edit(
        "big-d2-audit",
        "d2",
        BIG_D2,
        "Agrega un nodo 'Auditoría' dentro del contenedor de Seguridad y conéctalo desde el Gateway.",
        BIG_D2_KEEP,
        must=["Auditoría"],
    ),
    edit(
        "several-flow",
        "mermaid",
        MERMAID_FLOW,
        "Haz estos cambios: agrega un paso para enviar un correo de confirmación después de que "
        "el pago sea aprobado, elimina la opción de PayPal, renombra 'Empacar pedido' a "
        "'Preparar paquete' y marca en verde los nodos de inicio y fin.",
        _without(FLOW_KEEP, "Redirigir a PayPal", "Empacar pedido"),
        must=["correo", "Preparar paquete"],
        must_not=["PayPal", "Empacar pedido"],
        must_re=[r"(class\s+[\w,]*\b(inicio|fin)\b|style\s+(inicio|fin)\b)"],
    ),
    edit(
        "several-dbml",
        "dbml",
        DBML_SCHOOL,
        "Agrega el campo telefono a alumnos, elimina la tabla calificaciones y agrega un índice "
        "único en inscripciones para alumno_id y grupo_id.",
        _without(DBML_KEEP, "calificaciones"),
        must=["telefono"],
        must_not=["calificaciones"],
        must_re=[r"indexes", r"unique"],
    ),
    *[_fix_case(item) for item in _FIX],
    *[_modern_case(k, d) for k, d in _MODERN.items()],
]
