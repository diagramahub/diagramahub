/**
 * Starter templates offered by the "New diagram" dialog. The first template of
 * each type is the minimal example new diagrams always started with, so
 * picking nothing keeps the previous behavior. Names come from i18n
 * (`editor.templates.<id>`); the code itself is not translated.
 */
import type { DiagramTypeId } from './diagramTypes';

export type TemplateDiagramType = Exclude<DiagramTypeId, 'freehand'>;

export interface DiagramTemplate {
  /** Stable id, also the i18n key under editor.templates. */
  id: string;
  code: string;
}

export const DIAGRAM_TEMPLATES: Record<TemplateDiagramType, readonly DiagramTemplate[]> = {
  mermaid: [
    { id: 'basic', code: 'graph TD\n  A[Start] --> B[End]' },
    {
      id: 'flowchart',
      code: [
        'flowchart TD',
        '  start([Order received]) --> check{In stock?}',
        '  check -- Yes --> pack[Pack the order]',
        '  check -- No --> restock[Request restock]',
        '  restock --> pack',
        '  pack --> ship[Ship]',
        '  ship --> done([Delivered])',
      ].join('\n'),
    },
    {
      id: 'sequence',
      code: [
        'sequenceDiagram',
        '  actor User',
        '  participant App',
        '  participant API',
        '  participant DB as Database',
        '  User->>App: Sign in',
        '  App->>API: POST /auth/login',
        '  API->>DB: Find user',
        '  DB-->>API: User',
        '  alt Valid password',
        '    API-->>App: 200 + token',
        '    App-->>User: Dashboard',
        '  else Wrong password',
        '    API-->>App: 401',
        '    App-->>User: Error message',
        '  end',
      ].join('\n'),
    },
    {
      id: 'class',
      code: [
        'classDiagram',
        '  class Customer {',
        '    +String name',
        '    +String email',
        '    +placeOrder() Order',
        '  }',
        '  class Order {',
        '    +Date createdAt',
        '    +total() Decimal',
        '  }',
        '  class OrderLine {',
        '    +int quantity',
        '    +Decimal price',
        '  }',
        '  Customer "1" --> "*" Order : places',
        '  Order "1" *-- "1..*" OrderLine : contains',
      ].join('\n'),
    },
    {
      id: 'er',
      code: [
        'erDiagram',
        '  CUSTOMER ||--o{ ORDER : places',
        '  ORDER ||--|{ ORDER_LINE : contains',
        '  PRODUCT ||--o{ ORDER_LINE : "appears in"',
        '  CUSTOMER {',
        '    int id PK',
        '    string name',
        '    string email',
        '  }',
        '  ORDER {',
        '    int id PK',
        '    int customer_id FK',
        '    date created_at',
        '  }',
        '  ORDER_LINE {',
        '    int order_id FK',
        '    int product_id FK',
        '    int quantity',
        '  }',
        '  PRODUCT {',
        '    int id PK',
        '    string name',
        '    decimal price',
        '  }',
      ].join('\n'),
    },
    {
      id: 'state',
      code: [
        'stateDiagram-v2',
        '  [*] --> Draft',
        '  Draft --> InReview : submit',
        '  InReview --> Draft : request changes',
        '  InReview --> Approved : approve',
        '  Approved --> Published : publish',
        '  Published --> [*]',
      ].join('\n'),
    },
    {
      id: 'gantt',
      code: [
        'gantt',
        '  title Project plan',
        '  dateFormat YYYY-MM-DD',
        '  section Design',
        '    Requirements :done, req, 2027-01-04, 5d',
        '    Mockups :active, mock, after req, 5d',
        '  section Build',
        '    Backend :be, after mock, 10d',
        '    Frontend :fe, after mock, 10d',
        '  section Release',
        '    Testing :test, after be, 5d',
        '    Launch :milestone, after test, 0d',
      ].join('\n'),
    },
  ],
  plantuml: [
    { id: 'basic', code: '@startuml\nAlice -> Bob: Hello\nBob -> Alice: Hi!\n@enduml' },
    {
      id: 'usecase',
      code: [
        '@startuml',
        'left to right direction',
        'actor Customer',
        'actor Admin',
        'rectangle Store {',
        '  usecase "Browse products" as UC1',
        '  usecase "Place order" as UC2',
        '  usecase "Pay" as UC3',
        '  usecase "Manage catalog" as UC4',
        '}',
        'Customer --> UC1',
        'Customer --> UC2',
        'UC2 ..> UC3 : <<include>>',
        'Admin --> UC4',
        '@enduml',
      ].join('\n'),
    },
    {
      id: 'component',
      code: [
        '@startuml',
        'package "Frontend" {',
        '  [Web app] as web',
        '}',
        'package "Backend" {',
        '  [API] as api',
        '  [Worker] as worker',
        '}',
        'database "PostgreSQL" as db',
        'queue "Jobs" as jobs',
        'web --> api : HTTPS',
        'api --> db',
        'api --> jobs',
        'jobs --> worker',
        'worker --> db',
        '@enduml',
      ].join('\n'),
    },
    {
      id: 'activity',
      code: [
        '@startuml',
        'start',
        ':Receive request;',
        'if (Authorized?) then (yes)',
        '  :Process request;',
        '  :Send response;',
        'else (no)',
        '  :Return 403;',
        'endif',
        'stop',
        '@enduml',
      ].join('\n'),
    },
  ],
  d2: [
    { id: 'basic', code: 'x -> y: hello world' },
    {
      id: 'architecture',
      code: [
        'direction: right',
        'user: User {shape: person}',
        'cdn: CDN',
        'app: Application {',
        '  web: Web server',
        '  api: API',
        '  web -> api',
        '}',
        'db: Database {shape: cylinder}',
        'cache: Cache {shape: cylinder}',
        'user -> cdn: HTTPS',
        'cdn -> app.web',
        'app.api -> db: SQL',
        'app.api -> cache',
      ].join('\n'),
    },
  ],
  dbml: [
    {
      id: 'basic',
      code:
        'Table users {\n  id integer [primary key]\n  username varchar\n  email varchar\n  created_at timestamp\n}\n\nTable posts {\n  id integer [primary key]\n  title varchar\n  body text\n  user_id integer\n  created_at timestamp\n}\n\nRef: posts.user_id > users.id',
    },
    {
      id: 'store',
      code: [
        'Table customers {',
        '  id integer [primary key]',
        '  name varchar',
        '  email varchar [unique]',
        '}',
        '',
        'Table products {',
        '  id integer [primary key]',
        '  name varchar',
        '  price decimal',
        '  stock integer',
        '}',
        '',
        'Table orders {',
        '  id integer [primary key]',
        '  customer_id integer [ref: > customers.id]',
        '  status varchar',
        '  created_at timestamp',
        '}',
        '',
        'Table order_items {',
        '  order_id integer [ref: > orders.id]',
        '  product_id integer [ref: > products.id]',
        '  quantity integer',
        '  indexes {',
        '    (order_id, product_id) [pk]',
        '  }',
        '}',
      ].join('\n'),
    },
  ],
};

/** Templates of a type; freehand sketches have none. */
export function templatesFor(type: DiagramTypeId): readonly DiagramTemplate[] {
  return type === 'freehand' ? [] : DIAGRAM_TEMPLATES[type];
}

/** The code a new diagram starts with: the chosen template, or the type's basic one. */
export function templateCode(type: TemplateDiagramType, templateId: string | null): string {
  const templates = DIAGRAM_TEMPLATES[type];
  return (templates.find((template) => template.id === templateId) ?? templates[0]).code;
}
