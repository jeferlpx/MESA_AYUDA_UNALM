# Changelog — Mesa de Ayuda UNALM

Todos los cambios relevantes de este proyecto se documentan en este archivo.
El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y este proyecto sigue [Versionado Semántico](https://semver.org/lang/es/).

---

## [2.8.0] — 2026-12-30

### Resumen
Versión mayor de madurez operativa, trazabilidad, analítica ejecutiva y preparación para el ciclo anual **2027**. Incluye el nuevo rol de solo lectura **`ESTADISTICA`**, derivación con bitácora y retorno automático a **`REPORTADO`** cuando el destino es Mesa de Ayuda, nueva **Línea de Vida legible (`TicketAuditTimeline`)**, filtros de fecha en **Calificaciones Pendientes**, **Dashboard Directivo** renovado y mejoras de UX/UI con la skill `ui-ux-pro-max`.

### Agregado
- **Rol `ESTADISTICA` (solo lectura):**
  - Acceso controlado exclusivamente por `GET` a: Dashboard Directivo, Cola de Tickets (todas las pestañas), Historial de Atendidos, Bienes Institucionales, Facultades y Dependencias, Solicitudes AD, Catálogo de Servicios, Inventario de Materiales SG e Inspecciones SIGI.
  - Ocultación de todos los botones de creación, edición, asignación o eliminación en los módulos habilitados.
  - Todos los endpoints de escritura (`POST`/`PUT`/`DELETE`) permanecen bloqueados con `403`.
- **Derivación entre especialistas con bitácora obligatoria (`deriveTicket`):**
  - Permite que cualquier especialista asignado registre su avance y derive el ticket a otro especialista activo dentro del mismo ticket.
  - Reinicia automáticamente `fecha_revision_tecnico = NULL` y actualiza `fecha_asignacion = NOW()` para el nuevo técnico derivado.
  - Nuevo paso en la línea de progreso (`TicketTimeline`): *Reportado → Asignado → Revisado por Técnico → Solución Aplicada*.
- **Retorno automático a `REPORTADO` en derivaciones hacia Mesa de Ayuda:**
  - Si un técnico deriva un ticket a un usuario que también posee el rol `MESA_AYUDA` o `MESA_AYUDA_SG` (ejemplo: técnico + mesa de ayuda), el ticket regresa automáticamente a la bandeja **`REPORTADO`** (`tecnico_id = NULL`, `fecha_asignacion = NULL`, `fecha_revision_tecnico = NULL`) para nueva asignación.
  - Aviso visual ámbar en el modal de derivación cuando se selecciona un usuario de Mesa de Ayuda.
- **Nueva Trazabilidad & Línea de Vida (`TicketAuditTimeline.tsx`):**
  - Tarjetas independientes y numeradas (`#1`, `#2`, …) con icono circular por tipo de evento y alto contraste en modo claro y oscuro.
  - Ordenamiento lógico estable: cuando la creación y el adjunto inicial comparten la misma hora, **`Requerimiento registrado`** aparece siempre primero.
  - Cálculo de tiempo transcurrido entre pasos (`+31 min`, `+1 h 03 min`, etc.).
  - Parseo legible de cadenas técnicas: ruta visual *Origen → Destino*, badge **`Vuelve a Reportado`**, bloques dedicados para **Bitácora / Nota de pase**, **Motivo de reapertura** e **Informe técnico**.
- **Filtros por periodo en Seguimiento de Calificaciones Pendientes:**
  - Filtros rápidos: **Todos**, **Hoy**, **Últ. 7 días**, **Este mes** y **Rango de fechas (`Desde` / `Hasta`)** en hora `America/Lima`.
  - Contadores dinámicos de pendientes y usuarios + indicador `X de Y` + botón **Limpiar filtros**.
- **Dashboard Directivo renovado (`AdminDashboardPage.tsx`):**
  - Nuevas métricas en backend (`getDashboardMetrics`): `observados`, `totalEncuestas`, `tendenciaMensual` (últimos 6 meses), `topDependencias` y `distribucionCsat` (1★–5★).
  - Gráfico interactivo de **Evolución Mensual (Creados vs. Resueltos)** con tooltip al pasar el cursor.
  - **Donut SVG** de distribución por estado actual.
  - Tabla de **Carga de Trabajo por Técnico** con columna y barra de **Efectividad (%)**, soporte de modo oscuro y paginación 10 en 10.
  - Bloques de **Volumen por Servicio** (con *Ver todos / Ver menos*), **Volumen por Urgencia** con tarjetas semánticas, **Distribución de Calificaciones (5★→1★)** y **Top Dependencias & Facultades**.
- **FileServer mejorado & Lectores multi-formato:**
  - Integración de `mammoth` para vista previa de archivos **DOCX**, además de visores para PDF, imágenes, CSV, texto/código, audio y video, con paginación y filtros.
- **Cruce inteligente de Solicitudes AD & validación `409` de correo:**
  - Comparación lado a lado entre solicitud registrada y cuenta encontrada en AD + reenvío urgente.
  - Detección y mensaje claro en tiempo real cuando un correo ya está en uso por otro usuario (`409 Conflict`).
- **Módulo EE.TT. / TDR, CSAT y seguridad:**
  - Generador de Especificaciones Técnicas (EE.TT./TDR) con control granular de permisos por rol y usuario, verificación QR pública, encuestas CSAT desde correo y endurecimiento de seguridad con trazabilidad de incidentes.
- **Skill `ui-ux-pro-max`:**
  - Instalada en `.agent/skills/ui-ux-pro-max/` para estandarizar contraste WCAG AA, tipografía `tabular-nums`, consistencia en iconos Lucide SVG y modo claro/oscuro.

### Corregido / Cambiado
- **Preparación de correlativos para 2027 (`America/Lima`):**
  - Verificado [ticketCode.ts](server/src/utils/ticketCode.ts): el primer ticket del 1 de enero de 2027 (hora Perú UTC-5) iniciará automáticamente en **`OTIC-2027-00001`** (y **`SG-2027-00001`** en Servicios Generales).
  - Corregido [eett.model.ts](server/src/models/eett.model.ts) para usar también `America/Lima` en el cálculo del año del correlativo EE.TT.
- **Corrección de ticket `OTIC-2026-00100`:** devuelto a estado `REPORTADO` sin técnico asignado tras su derivación hacia Mesa de Ayuda.
- **Vista Ver Detalle (`TicketDetailPage.tsx`):** espaciado superior compacto bajo la barra de navegación, reemplazo de emojis por iconos Lucide SVG y mejora de contraste en ambos temas.

### Commits incluidos
- `584ae5f` — `feat(ui-ux,eett,security,sla): dark mode overhaul, modern ticket drawer/detail/dropdowns, EE.TT. module, CSAT, file server & SLA improvements`
- `a2ab969` — `feat(ui-ux,ad-sync,fileserver,tracking): DOCX reader & pagination, tech review timeline step, AD request comparison & resend, 409 email conflict UX, pending surveys analytics & dark mode polish`
- `4b9d303` — `feat(auth,rbac): add read-only ESTADISTICA role and hide mutation controls across modules`
- `7669fe4` — `feat(tickets): bitacora handoff, return to REPORTADO for Mesa de Ayuda targets, America/Lima 2027 rollover, and readable audit timeline`
- `5f5c0ce` — `feat(dashboard,surveys): date filters for pending ratings and interactive executive analytics in Dashboard Directivo`
- `31bf260` — `chore(skills): add ui-ux-pro-max design intelligence skill`
- `ee0e39e` — `release(v2.8.0): rol ESTADISTICA, derivación con bitácora y retorno a REPORTADO, nueva línea de vida, filtros CSAT, Dashboard Directivo y 2027`

[Comparar cambios: v2.7.0...v2.8.0](https://github.com/jeferlpx/MESA_AYUDA_UNALM/compare/v2.7.0...v2.8.0)

---

## [2.7.0] — 2026-11-26
### Agregado / Cambiado
- Endurecimiento de seguridad, overhaul de experiencia de usuario, persistencia de tema claro/oscuro y documentación actualizada.
- Filtro estricto de técnicos por especialidad en triage, catálogo responsivo ampliado, sidebar retráctil claro/oscuro, corrección de flicker al presionar F5 y nuevos iconos OTIC.

[Comparar cambios: v2.6.0...v2.7.0](https://github.com/jeferlpx/MESA_AYUDA_UNALM/compare/v2.6.0...v2.7.0)

---

## [2.6.0] — 2026-11-09
### Agregado
- Documentación integral de arquitectura y guía de portabilidad white-label.
- Módulo de control de solicitudes de cuenta AD y unificación/anidación de tickets duplicados.
- Módulo de bienes institucionales con historial por N° de inventario y enriquecimiento LDAP.
- Módulo de tickets de emergencia/regularización y depuración controlada con PIN maestro.
- Multi-roles RBAC, modo oscuro/claro, integración WhatsApp, visor PDF/video en login y diseño full responsivo móvil.

### Corregido
- Eliminación permanente de usuarios en CRUD (`ticket_id` en auditoría).
- Corrección de nombre de tabla `comentarios_ticket` en fusión de tickets.
- Autenticación directa con credenciales AD y limpieza de estado al cerrar/iniciar sesión.
- Modales montados mediante `createPortal` en `body` con `z-index` máximo y compresor de imágenes móvil.

---

## [2.5.1] — 2026-10-16
### Agregado / Corregido
- Nuevos roles `ESPECIALISTA_REDES` y `ESPECIALISTA_DESARROLLO`, mejora del botón Directorio Activo y corrección de `z-index` en desplegable de dependencias.

---

## [2.5.0] — 2026-10-15
### Agregado
- Integración de autenticación centralizada con Directorio Activo (LDAP UNALM).

---

## [2.4.1] / [2.4.0]
### Cambiado
- Estabilización de notificaciones SMTP en tiempo real y compatibilidad con Docker Compose.
