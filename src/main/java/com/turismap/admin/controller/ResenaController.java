package com.turismap.admin.controller;

import com.turismap.admin.model.Resena;
import com.turismap.admin.security.JwtUtil;
import com.turismap.admin.service.ComercioService;
import com.turismap.admin.service.ResenaService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.CompletableFuture;

@Slf4j
@RestController
@RequestMapping("/api/resenas")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class ResenaController {

    private final ResenaService resenaService;
    private final ComercioService comercioService;
    private final JwtUtil jwtUtil;

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> crearResena(@Valid @RequestBody Resena resena) {
        log.info("Creando reseña para destino: {}", resena.getDestinoId());

        return resenaService.crearResena(resena)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al crear reseña: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al crear reseña");
                });
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> actualizarResena(
            @PathVariable String id,
            @Valid @RequestBody Resena resena,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        log.info("Actualizando reseña: {}", id);

        if (!esAdmin(authentication)) {
            String uidAutenticado = extraerUidAutenticado(authorization);
            if (uidAutenticado == null) {
                return CompletableFuture.completedFuture(ResponseEntity.status(403)
                        .body("La sesión no contiene la identidad necesaria para actualizar esta reseña."));
            }
            return resenaService.obtenerResenaPorId(id)
                    .<ResponseEntity<?>>thenCompose(existente -> {
                        if (existente == null) {
                            return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.notFound().build());
                        }
                        if (!uidAutenticado.equals(existente.getUsuarioUid())) {
                            return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.status(403)
                                    .body("No tienes permiso para editar una reseña de otro usuario."));
                        }
                        resena.setUsuarioUid(existente.getUsuarioUid());
                        resena.setTipoDestino(existente.getTipoDestino());
                        resena.setDestinoId(existente.getDestinoId());
                        resena.setCreadoEn(existente.getCreadoEn());
                        resena.setRespuesta(existente.getRespuesta());
                        resena.setRespuestaFecha(existente.getRespuestaFecha());
                        return resenaService.actualizarResena(id, resena)
                                .<ResponseEntity<?>>thenApply(ResponseEntity::ok);
                    })
                    .exceptionally(ex -> {
                        Throwable cause = ex;
                        while (cause.getCause() != null && cause.getCause() != cause) {
                            cause = cause.getCause();
                        }
                        if (cause instanceof NoSuchElementException) {
                            return ResponseEntity.notFound().build();
                        }
                        log.error("Error al actualizar reseña: {}", cause.getMessage());
                        return ResponseEntity.status(500).body("Error al actualizar reseña");
                    });
        }

        return resenaService.actualizarResena(id, resena)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    Throwable cause = ex;
                    while (cause.getCause() != null && cause.getCause() != cause) {
                        cause = cause.getCause();
                    }
                    if (cause instanceof NoSuchElementException) {
                        return ResponseEntity.notFound().build();
                    }
                    log.error("Error al actualizar reseña: {}", cause.getMessage());
                    return ResponseEntity.status(500).body("Error al actualizar reseña");
                });
    }

    @PutMapping("/{id}/respuesta")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> responderResena(
            @PathVariable String id,
            @RequestBody Map<String, String> body,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String respuesta = body.getOrDefault("respuesta", "").trim();
        log.info("Respondiendo reseña {}: {}", id, respuesta);

        if (!esAdmin(authentication)) {
            String uidAutenticado = extraerUidAutenticado(authorization);
            if (uidAutenticado == null) {
                return CompletableFuture.completedFuture(ResponseEntity.status(403)
                        .body("La sesión no contiene la identidad necesaria para responder esta reseña."));
            }
            return resenaService.obtenerResenaPorId(id)
                    .<ResponseEntity<?>>thenCompose(resena -> {
                        if (resena == null) {
                            return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.notFound().build());
                        }
                        if (!"comercio".equalsIgnoreCase(resena.getTipoDestino())
                                || resena.getDestinoId() == null || resena.getDestinoId().isBlank()) {
                            return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.status(403)
                                    .body("Solo puedes responder reseñas pertenecientes a tus propios comercios."));
                        }
                        return comercioService.obtenerComercioPorId(resena.getDestinoId())
                                .<ResponseEntity<?>>thenCompose(comercio -> {
                                    if (comercio == null || !uidAutenticado.equals(comercio.getPropietarioUid())) {
                                        return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.status(403)
                                                .body("No tienes permiso para responder reseñas de un comercio que no te pertenece."));
                                    }
                                    return resenaService.responderResena(id, respuesta)
                                            .<ResponseEntity<?>>thenApply(ResponseEntity::ok);
                                });
                    })
                    .exceptionally(ex -> {
                        log.error("Error al responder reseña: {}", ex.getMessage());
                        return ResponseEntity.badRequest().body("No se pudo guardar la respuesta.");
                    });
        }

        return resenaService.responderResena(id, respuesta)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al responder reseña: {}", ex.getMessage());
                    return ResponseEntity.badRequest().body("No se pudo guardar la respuesta.");
                });
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> eliminarResena(
            @PathVariable String id,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        log.info("Eliminando reseña: {}", id);

        if (!esAdmin(authentication)) {
            String uidAutenticado = extraerUidAutenticado(authorization);
            if (uidAutenticado == null) {
                return CompletableFuture.completedFuture(ResponseEntity.status(403)
                        .body("La sesión no contiene la identidad necesaria para eliminar esta reseña."));
            }
            return resenaService.obtenerResenaPorId(id)
                    .<ResponseEntity<?>>thenCompose(existente -> {
                        if (existente == null) {
                            return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.notFound().build());
                        }
                        if (!uidAutenticado.equals(existente.getUsuarioUid())) {
                            return CompletableFuture.<ResponseEntity<?>>completedFuture(ResponseEntity.status(403)
                                    .body("Solo un administrador o el autor puede eliminar esta reseña."));
                        }
                        return resenaService.eliminarResena(id)
                                .<ResponseEntity<?>>thenApply(v -> ResponseEntity.ok("Reseña eliminada"));
                    })
                    .exceptionally(ex -> {
                        log.error("Error al eliminar reseña: {}", ex.getMessage());
                        return ResponseEntity.status(500).body("Error al eliminar reseña");
                    });
        }

        return resenaService.eliminarResena(id)
                .<ResponseEntity<?>>thenApply(v -> ResponseEntity.ok("Reseña eliminada"))
                .exceptionally(ex -> {
                    log.error("Error al eliminar reseña: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al eliminar reseña");
                });
    }

    @GetMapping("/{id}")
    @PreAuthorize("permitAll()")
    public CompletableFuture<ResponseEntity<?>> obtenerResena(@PathVariable String id) {
        return resenaService.obtenerResenaPorId(id)
                .<ResponseEntity<?>>thenApply(resena -> {
                    if (resena == null) {
                        return ResponseEntity.notFound().build();
                    }
                    return ResponseEntity.ok(resena);
                })
                .exceptionally(ex -> {
                    log.error("Error al obtener reseña: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener reseña");
                });
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> obtenerTodasResenas() {
        return resenaService.obtenerTodasResenas()
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener reseñas: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener reseñas");
                });
    }

    @GetMapping("/destino/{tipoDestino}/{destinoId}")
    @PreAuthorize("permitAll()")
    public CompletableFuture<ResponseEntity<?>> obtenerResenasPorDestino(
            @PathVariable String tipoDestino,
            @PathVariable String destinoId) {
        return resenaService.obtenerResenasPorDestino(tipoDestino, destinoId)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener reseñas por destino: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener reseñas");
                });
    }

    @GetMapping("/usuario/{usuarioUid}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerResenasPorUsuario(@PathVariable String usuarioUid) {
        return resenaService.obtenerResenasPorUsuario(usuarioUid)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener reseñas por usuario: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener reseñas");
                });
    }

    private boolean esAdmin(Authentication authentication) {
        return authentication != null && authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_ADMIN"::equals);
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
            log.warn("No se pudo extraer firebaseUid del token en ResenaController");
            return null;
        }
    }
}