# Especificación de Seguridad Firestore — Ajedrez Infinito

## 1. Invariantes de Datos y Relaciones

1. **Aislamiento PII (`/users/{userId}`):** Ningún usuario autenticado puede leer (`get` o `list`) el perfil o correo de otro usuario. Solo el propietario (`request.auth.uid == userId`) o un administrador verificado (`isAdmin()`) tiene acceso.
2. **Propiedad Estricta de Partidas (`/users/{userId}/games/{gameId}`):** Las partidas guardadas pertenecen al documento padre `/users/{userId}` y exigen `ownerId == userId == request.auth.uid`, con verificación `exists()` sobre el perfil padre al crear.
3. **Salas Multijugador (`/rooms/{roomId}`):**
   - Solo usuarios con correo verificado (`request.auth.token.email_verified == true`) pueden crear, unirse o mover piezas.
   - `hostUid`, `id`, `rows`, `cols`, `initialFen`, `timeInitialSec`, `timeIncrementSec`, `createdAt` son inmutables tras la creación.
   - Un jugador solo puede unirse a un asiento libre (`whiteUid == ''` o `blackUid == ''`) asignando únicamente su propio `request.auth.uid` y sin alterar el asiento del rival ni el estado del tablero.
   - Solo el jugador cuyo turno coincide con el color activo (`turn == 'w'` -> `whiteUid`, `turn == 'b'` -> `blackUid`) puede enviar una jugada en una partida no finalizada.
   - **Bloqueo de Estado Terminal:** Una vez que `status` alcanza un estado final (`checkmate`, `stalemate`, `draw_*`, `resigned`, `timeout`), las actualizaciones de la sala quedan bloqueadas (salvo intervención de administrador). Las revanchas crean una nueva sala independiente.
   - **Consultas Seguras (`list`):** `allow list` exige `resource.data.isPublic == true || resource.data.hostUid == request.auth.uid || resource.data.whiteUid == request.auth.uid || resource.data.blackUid == request.auth.uid || isAdmin()`, evitando la enumeración de salas privadas.
4. **Chat de Sala (`/rooms/{roomId}/messages/{messageId}`):** Aplica el patrón *Master Gate* verificando con `get()` que la sala padre existe y es pública o el usuario es participante/anfitrión. Los mensajes son inmutables (`allow update: if false`).

## 2. "Dirty Dozen" — 12 Cargas Maliciosas que Deben Ser Rechazadas (`PERMISSION_DENIED`)

1. **PII Leak (`GET /users/victimUid` como `attackerUid`):** Usuario A intenta leer el perfil (que contiene `email`) de Usuario B.
2. **Shadow Field en Perfil (`CREATE /users/attackerUid` con `role: "admin"` o `isAdmin: true`):** Usuario intenta autoadjudicarse privilegios mediante un campo fantasma no permitido en `hasOnly`.
3. **Identity Spoofing en Partida Guardada (`CREATE /users/attackerUid/games/g1` con `ownerId: "victimUid"`):** El `ownerId` no coincide con `request.auth.uid`.
4. **Payload Exhaustion (`CREATE /users/attackerUid/games/g1` con `pgn` de 50 KB):** Excede el límite estricto de `20000` caracteres.
5. **ID Poisoning (`CREATE /rooms/<1500 chars>`):** El ID del documento no cumple `isValidId` (`<= 128` y `^[A-Z0-9]{4,16}$` para salas).
6. **Enumeración de Salas Privadas (`LIST /rooms` sin filtro `isPublic == true` ni participación):** Debe fallar al evaluar `resource.data.isPublic == true`.
7. **Secuestro de Asiento Ocupado (`UPDATE /rooms/R1` reemplazando `whiteUid` ya ocupado por `"victimUid"`):** El asiento blanco no estaba vacío.
8. **Mover en Turno del Rival (`UPDATE /rooms/R1` cuando `turn == 'b'` enviado por `whiteUid`):** El turno no pertenece al solicitante.
9. **Mutación Post-Terminal (`UPDATE /rooms/R1` cambiando `winner` cuando `status == 'checkmate'`):** Bloqueado por *Terminal State Locking*.
10. **Timestamp Falsificado (`CREATE /rooms/R2` con `createdAt: "2020-01-01T00:00:00Z"`):** Rechazado porque `createdAt != request.time`.
11. **Email No Verificado (`CREATE /rooms/R2` con `email_verified: false`):** Bloqueado por exigencia de cuenta verificada.
12. **Chat en Sala Privada Ajena (`CREATE /rooms/PRIVATE1/messages/m1` por tercero no participante):** Rechazado por el *Master Gate* (`get()` del padre).
