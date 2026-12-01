# Especificación de Seguridad Firestore (Phase 0)

## 1. Invariantes de Datos
1. Todo documento en `perfiles_institucionales` pertenece estrictamente a `ownerId == request.auth.uid` y exige correo verificado (`email_verified == true`).
2. Todo documento en `historial_ats` pertenece estrictamente a `ownerId == request.auth.uid`, referencia un `perfilId` existente cuyo propietario es el mismo usuario (`get(...).data.ownerId == request.auth.uid`), y nunca permite cambiar `ownerId`, `perfilId` o `createdAt` tras la creación.
3. Una vez que un registro de `historial_ats` alcanza el estado terminal `estado == "aprobado"`, queda bloqueado ante futuras ediciones (`update`) para preservar la integridad legal del documento firmado; para realizar cambios se debe crear un nuevo borrador.
4. Todas las marcas temporales (`createdAt`, `updatedAt`) deben coincidir exactamente con `request.time`.
5. Toda colección y consulta `list` evalúa `resource.data.ownerId == request.auth.uid` directamente en las reglas sin depender de filtros del cliente.

## 2. "Dirty Dozen" — 12 Payloads Maliciosos que Deben Recibir PERMISSION_DENIED
1. **Identity Spoofing en Perfil**: Crear perfil con `ownerId: "otro_usuario_uid"` distinto de `request.auth.uid`.
2. **Unverified Email Write**: Crear perfil o ATS con token donde `request.auth.token.email_verified == false`.
3. **Ghost Field / Shadow Write**: Crear o actualizar perfil incluyendo un campo no declarado como `isAdmin: true` o `role: "superadmin"`.
4. **ID Poisoning**: Intentar escribir en `/perfiles_institucionales/abc$../../malicioso` o un ID mayor a 128 caracteres.
5. **Orphan ATS Creation**: Crear un ATS en `historial_ats` con un `perfilId` inexistente o perteneciente a otro usuario.
6. **Client Timestamp Forgery**: Crear o actualizar enviando `createdAt` o `updatedAt` falsificados en el pasado/futuro distintos a `request.time`.
7. **Immutable Field Tampering**: Intentar actualizar `ownerId` o `createdAt` en un documento existente.
8. **Terminal State Bypass**: Intentar actualizar `matriz_ats` o revertir `estado` a `"borrador"` en un ATS que ya tiene `estado == "aprobado"`.
9. **Blanket List Scraping**: Ejecutar `list` sobre `perfiles_institucionales` o `historial_ats` sin filtro `where("ownerId", "==", uid)`.
10. **Cross-Tenant Read**: Intentar `get` sobre `/historial_ats/{atsId}` perteneciente a otro usuario.
11. **Array Exhaustion (Denial of Wallet)**: Enviar `firmantesFrecuentes` con 50 elementos (>12) o `matriz_ats` con 100 pasos (>15).
12. **Type/Size Poisoning**: Enviar `nombrePerfil` como booleano o cadena de 10,000 caracteres (>120) en un `update`.
