package com.turismap.admin.controller;

import com.turismap.admin.model.UsuarioFirestore;
import com.turismap.admin.security.JwtUtil;
import com.turismap.admin.service.UsuarioFirestoreService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

@Slf4j
@RestController
@RequestMapping("/api/usuarios")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class UsuarioController {

    private static final Set<String> ROLES_PERMITIDOS = Set.of("ADMIN", "CLIENTE", "VIAJERO");

    private final UsuarioFirestoreService usuarioFirestoreService;
    private final JwtUtil jwtUtil;

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> obtenerTodosUsuarios() {
        return usuarioFirestoreService.obtenerTodosUsuarios()
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error obteniendo usuarios: ", ex);
                    return ResponseEntity.status(500).build();
                });
    }

    @PutMapping("/{id}/rol")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> cambiarRolUsuario(
            @PathVariable String id,
            @RequestBody(required = false) Map<String, String> body,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {

        String nuevoRolRaw = body != null ? body.get("nuevoRol") : null;
        if (nuevoRolRaw == null || nuevoRolRaw.isBlank()) {
            return CompletableFuture.completedFuture(
                    ResponseEntity.badRequest().body(Map.of("error", "El campo nuevoRol es obligatorio.")));
        }

        String rolNormalizado = nuevoRolRaw.trim().toUpperCase(Locale.ROOT);
        if (!ROLES_PERMITIDOS.contains(rolNormalizado)) {
            return CompletableFuture.completedFuture(
                    ResponseEntity.badRequest().body(Map.of("error", "Rol inválido. Valores permitidos: ADMIN, CLIENTE, VIAJERO.")));
        }

        String uidAutenticado = extraerUidAutenticado(authorization);
        String emailAutenticado = authentication != null ? authentication.getName() : null;

        if (!"ADMIN".equals(rolNormalizado) && uidAutenticado != null && uidAutenticado.equals(id)) {
            return CompletableFuture.completedFuture(
                    ResponseEntity.status(409).body(Map.of("error", "No puedes degradar tu propio rol de administrador.")));
        }

        return usuarioFirestoreService.obtenerUsuarioPorId(id)
                .<ResponseEntity<?>>thenCompose(objetivo -> {
                    if (objetivo == null) {
                        return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.notFound().build());
                    }
                    if (!"ADMIN".equals(rolNormalizado) && esMismoUsuario(objetivo, id, uidAutenticado, emailAutenticado)) {
                        return CompletableFuture.<ResponseEntity<?>>completedFuture(
                                ResponseEntity.status(409).body(Map.of("error", "No puedes degradar tu propio rol de administrador.")));
                    }
                    return usuarioFirestoreService.cambiarRol(id, rolNormalizado)
                            .<ResponseEntity<?>>thenApply(u -> ResponseEntity.ok(Map.of("message", "Rol actualizado exitosamente")));
                })
                .exceptionally(ex -> {
                    log.error("Error actualizando rol: ", ex);
                    return ResponseEntity.status(500).build();
                });
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> eliminarUsuario(
            @PathVariable String id,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {

        String uidAutenticado = extraerUidAutenticado(authorization);
        String emailAutenticado = authentication != null ? authentication.getName() : null;

        if (uidAutenticado != null && uidAutenticado.equals(id)) {
            return CompletableFuture.completedFuture(
                    ResponseEntity.status(409).body(Map.of("error", "No puedes eliminar tu propia cuenta de administrador.")));
        }

        return usuarioFirestoreService.obtenerUsuarioPorId(id)
                .<ResponseEntity<?>>thenCompose(objetivo -> {
                    if (objetivo != null && esMismoUsuario(objetivo, id, uidAutenticado, emailAutenticado)) {
                        return CompletableFuture.<ResponseEntity<?>>completedFuture(
                                ResponseEntity.status(409).body(Map.of("error", "No puedes eliminar tu propia cuenta de administrador.")));
                    }
                    return usuarioFirestoreService.eliminarUsuario(id)
                            .<ResponseEntity<?>>thenApply(v -> ResponseEntity.ok(Map.of("message", "Usuario eliminado")));
                })
                .exceptionally(ex -> {
                    log.error("Error al eliminar usuario: ", ex);
                    return ResponseEntity.status(500).build();
                });
    }

    private boolean esMismoUsuario(UsuarioFirestore objetivo, String id, String uidAutenticado, String emailAutenticado) {
        if (uidAutenticado != null && (uidAutenticado.equals(id) || uidAutenticado.equals(objetivo.getId()))) {
            return true;
        }
        return emailAutenticado != null
                && !emailAutenticado.isBlank()
                && objetivo.getEmail() != null
                && emailAutenticado.trim().equalsIgnoreCase(objetivo.getEmail().trim());
    }

    private String extraerUidAutenticado(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            return null;
        }
        try {
            String uid = jwtUtil.extractClaim(
                    authorization.substring(7).trim(),
                    claims -> claims.get("firebaseUid", String.class)
            );
            return uid == null || uid.isBlank() ? null : uid;
        } catch (Exception ex) {
            log.warn("No se pudo extraer firebaseUid del token en UsuarioController");
            return null;
        }
    }
}
