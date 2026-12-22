# PRISMA Risk CHN: avance y decisiones

Requerimiento: `PRISMA_Prompt_Tecnico_TI_Actualizado.txt` (GAR). El documento parte de las migraciones 0000–0018; se trabaja sobre la versión instalada (0035) y las migraciones nuevas inician en la 0036.

## Avance

| RF | Contenido | Estado |
|---|---|---|
| RF-01 | Períodos y alcance del reporte mensual | Hecho (migración 0038) |
| RF-02 | Borradores y declaración OC / PT | Hecho (0038) |
| RF-03 | Revisión, devolución y cierre | Hecho (0038) |
| RF-04 | Base de datos de eventos (BDD RO) | Hecho: pantalla BDD RO con filtros, totales por moneda, detalle y evidencia |
| RF-05 | Correlativos | Hecho (0038) |
| RF-06 | Diccionario de datos | Hecho: validaciones y fotografía (0038); 31 columnas en R1 y 16 en R2 |
| RF-07 | Catálogos y equivalencias | Hecho (migración 0036) |
| RF-08 | Planes, controles y conteos | Hecho: planes con varios riesgos, avance mensual, contadores en cero ocultos, regreso a la vista de origen |
| RF-09 | Vínculo con eventos y alertas | Hecho (0038) |
| RF-10 | Evidencias documentales (Storage) | Hecho (0037 y 0038). Faltan las aprobaciones de abajo |
| RF-11 | Exportaciones y panel | Hecho: Excel R1 y R2, PDF del reporte mensual y del panel, filtro por tipo de matriz |
| RF-12 | Identidad visual | Hecho en pantallas y PDF. Falta la aprobación de Comunicación o Imagen Institucional |

## Gestión de Terceros (Excel «EVALUACIÓN DE CRITICIDAD»)

Módulo «Gestión de Terceros» (migraciones 0039 y 0040), aparte de los RF de PRISMA. Reglas en `src/components/outsourcing/AGENTS.md`.

Decidido por TI del banco (22 de diciembre de 2026):

- Solo administradores y analistas elaboran evaluaciones. Los dueños de proceso únicamente consultan las **finalizadas de su gerencia**, incluidos montos y proveedores.
- Criterios, filtro y medidas se tratan como definitivos; se quitó el aviso «pendiente de validación por GAR». El Excel de origen sí lo traía (beta 0.1).

Por confirmar con GAR:

- «Validado por» es un nombre escrito, como en el Excel; no hay un paso de aprobación con usuario.
- Finalizar no exige justificar cada calificación; avisa cuántas faltan.
- Una medida cuenta como pendiente si su requisito no es «No previsto» y nadie la marcó cumplida o no aplica. Los estados, responsables y fechas límite de las medidas no existen en el Excel.
- No se envían alertas cuando vence una reevaluación; se ven en el resumen.

## Decisiones (22 de diciembre de 2026)

1. **Repositorio.** El desarrollo continúa en este repositorio, no en Lovable.
2. **Reporte mensual.** El reporte nuevo y el actual conviven en un solo envío: al reportar se despliega el resumen de los riesgos de la matriz; el dueño del proceso indica si hubo un evento relacionado con alguno, llena los campos de la base de eventos y modifica el registro del riesgo. El analista recibe todo el paquete y valida si la modificación y los datos son correctos o si falta completar algo.
3. **Catálogos.** Los textos del Excel se cargan tal como vienen. Los grupos de municipios 1102 ("ALTA VERAPAZ") y 1303 ("SANTA") se corregirán a mano en Administración → Catálogos → Catálogos BDD RO.
4. **Evento reportado y ficha del riesgo.** El dueño no está obligado a evaluar si el riesgo necesita cambios, pero sí a **confirmar de forma explícita** que no los hay. El analista **está obligado** a verificar si el riesgo los necesita antes de validar.

5. **Dos envíos distintos.** «Reporte mensual» es el nuevo (eventos, propuesta y avances). El anterior sigue en la matriz con el nombre «Actualizar matriz».

## Por acordar con GAR

- La recepción se abre y se cierra a mano por Riesgos; no hay cierre automático.
- Quien no tiene riesgos validados no puede enviar un reporte.
- No hay corrección de reportes ya validados ni alta de planes nuevos desde un evento.
- «Área que reporta» usa la gerencia y, si no hay, el departamento.
- Estructura exacta de R1 y R2 si se usarán como archivos regulatorios. Hoy son una salida de gestión; los nombres de columna están en `src/lib/ro-records.ts`.
- Las exportaciones aplican también el texto buscado y no aplican el filtro de clase: R1 lleva solo OC y R2 solo PT.
- Si un riesgo tiene varios procedimientos, el registro los guarda todos separados por «|».

## Antes de usar evidencias en producción (Seguridad, GAR y TI)

**Decidido por TI del banco (22 de diciembre de 2026):** producción sigue por HTTP y sin antivirus (`EVIDENCE_SCAN=off`). Los archivos se marcan «sin análisis». Los puntos de abajo quedan como referencia.

- Antivirus: ClamAV incluido (perfil `antivirus`), un ClamAV del banco (`CLAMAV_ADDRESS`), o aprobación formal de Seguridad para operar sin análisis (`EVIDENCE_SCAN=off`). Sin ninguno, los archivos quedan en cuarentena.
- HTTPS en la dirección de la aplicación.
- Respaldo con `deploy/bin/backup` y una restauración probada en un clon.
- Conservación de documentos: no hay eliminación automática. Falta la política del banco; tampoco se limpian solos los archivos de borradores abandonados.
- Movimientos que exigen evidencia: por defecto ninguno; se activan en Administración → Evidencias por tipo de movimiento, no control por control.
- La revisión de contenido detecta macros, contraseñas y elementos activos comunes, pero no sustituye al antivirus.
