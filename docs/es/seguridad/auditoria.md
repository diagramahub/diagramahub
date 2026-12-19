# Registro de auditoría

DiagramaHub guarda los eventos de seguridad de cada cuenta en un registro de auditoría dentro de MongoDB. Sirve para investigar incidentes (intentos de acceso, cambios de contraseña, uso de códigos de recuperación) y para cumplir controles de monitoreo como SOC 2 CC7.2.

## Almacenamiento y retención

| Aspecto | Valor |
|---|---|
| Colección | `audit_log` |
| Retención | **90 días**: un índice TTL sobre `timestamp` borra las entradas automáticamente |
| Índices | `user_email`, `event`, `timestamp` (TTL) |
| Escritura | Solo el backend agrega entradas; ninguna API las modifica ni las borra |

Si una escritura del registro falla, el error se anota en los logs del servidor y la operación del usuario continúa: el registro nunca bloquea un inicio de sesión.

### Campos de cada entrada

| Campo | Descripción |
|---|---|
| `timestamp` | Fecha y hora UTC del evento |
| `event` | Tipo de evento (ver tabla siguiente) |
| `user_email` | Correo de la cuenta involucrada |
| `user_id` | ID del usuario, si se conoce |
| `ip_address` | IP de origen, en los eventos de login con contraseña |
| `details` | Contexto adicional (por ejemplo, el método MFA o el proveedor OAuth) |

## Eventos registrados

| Evento | Cuándo se registra |
|---|---|
| `login_success` | Correo y contraseña correctos (si la cuenta tiene MFA, se registra antes del segundo factor) |
| `login_failed` | Contraseña incorrecta o usuario inexistente; también se registra (con `details: mfa_max_attempts`) cuando se agotan los códigos MFA de un inicio de sesión |
| `login_locked` | La cuenta se bloqueó por fallos consecutivos |
| `login_mfa_verified` | Segundo factor verificado (`details` incluye el método) |
| `mfa_recovery_used` | Se completó el login con un código de recuperación |
| `mfa_enabled` | El usuario activó TOTP o email como factor |
| `mfa_disabled` | El usuario desactivó un método MFA |
| `admin_mfa_reset` | Un administrador restableció el MFA de un usuario |
| `admin_user_blocked` | Un administrador bloqueó una cuenta (con el motivo, si lo dio) |
| `admin_user_unblocked` | Un administrador desbloqueó una cuenta |
| `admin_user_deleted` | Un administrador eliminó una cuenta (y la suscripción que canceló, si había) |
| `password_changed` | El usuario cambió su contraseña desde el perfil |
| `password_reset_requested` | Se solicitó un correo de restablecimiento |
| `password_reset_confirmed` | Se restableció la contraseña con el enlace del correo |
| `oauth_login_success` | Login correcto con un proveedor OAuth |
| `oauth_login_failed` | Falló un login OAuth (por ejemplo, correo no verificado o validación del token) |
| `oauth_account_linked` | Una cuenta existente se vinculó a un proveedor OAuth (`details` indica si se revocaron los accesos anteriores) |
| `account_deleted` | El usuario eliminó su cuenta |
| `ai_provider_added` / `ai_provider_updated` / `ai_provider_removed` | El usuario agregó, cambió o quitó un proveedor de IA (`details`: proveedor, o índice y nombres de los campos cambiados; nunca la llave) |
| `shared_link_created` / `shared_link_updated` / `shared_link_revoked` | Se creó, cambió o revocó un enlace compartido (`details`: id del diagrama o del enlace, tipo de acceso, campos cambiados) |
| `integration_created` / `integration_updated` / `integration_deleted` / `integration_set_default` | Un administrador cambió una integración de email, pago u OAuth (`details`: id del proveedor y nombres de los campos cambiados; nunca las credenciales) |
| `plan_created` / `plan_updated` / `plan_deleted` / `plan_price_added` | Un administrador cambió un plan o agregó un precio en otra moneda |
| `community_published` / `community_unpublished` / `community_moderated` | Se publicó o retiró un diagrama de la Comunidad, o un administrador destacó/ocultó/restauró una publicación o comentario |
| `api_token_created` / `api_token_revoked` | El usuario creó (`details`: id, permisos por área, vigencia) o revocó una API key |
| `api_token_renamed` / `api_token_rotated` | El usuario cambió el nombre de una API key, o la rotó (`details`: id y nuevo vencimiento) |

## Consultar el registro

La aplicación todavía **no tiene una vista** del registro de auditoría: lo consulta quien opera la instancia, con acceso directo a MongoDB.

```bash
docker exec -it diagramahub-mongodb mongosh diagramahub
```

```javascript
// Últimos 20 eventos de una cuenta
db.audit_log.find({ user_email: "persona@ejemplo.com" })
  .sort({ timestamp: -1 }).limit(20)

// Bloqueos de cuenta de las últimas 24 horas
db.audit_log.find({
  event: "login_locked",
  timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
})

// Conteo por tipo de evento
db.audit_log.aggregate([{ $group: { _id: "$event", total: { $sum: 1 } } }])
```

!!! warning "Datos personales"
    El registro contiene correos e IPs. Limita el acceso a MongoDB a quien opera la instancia y trata sus exportaciones como información sensible.

Si necesitas conservar eventos más de 90 días (por ejemplo, por una política de cumplimiento), expórtalos periódicamente a tu sistema de logs antes de que venzan.
