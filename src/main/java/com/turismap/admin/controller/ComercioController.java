package com.turismap.admin.controller;

import com.turismap.admin.model.Comercio;
import com.turismap.admin.security.JwtUtil;
import com.turismap.admin.service.ComercioService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.CompletableFuture;

@Slf4j
@RestController
@RequestMapping("/api/comercios")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class ComercioController {

    private final ComercioService comercioService;
    private final JwtUtil jwtUtil;

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> crearComercio(
            @Valid @RequestBody Comercio comercio,
            @RequestParam(required = false) String solicitudId,
            Authentication authentication) {
        log.info("Creando comercio: {}", comercio.getNombre());

        CompletableFuture<Comercio> creacion = solicitudId == null || solicitudId.isBlank()
                ? comercioService.crearComercio(comercio)
                : comercioService.crearComercioDesdeSolicitud(comercio, solicitudId);

        return creacion
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    Throwable cause = ex;
                    while (cause.getCause() != null && cause.getCause() != cause) {
                        cause = cause.getCause();
                    }
                    if (cause instanceof IllegalArgumentException) {
                        return ResponseEntity.badRequest().body(cause.getMessage());
                    }
                    if (cause instanceof IllegalStateException) {
                        return ResponseEntity.status(409).body(cause.getMessage());
                    }
                    log.error("Error al crear comercio", ex);
                    return ResponseEntity.status(500).body("Error al crear comercio");
                });
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> actualizarComercio(
            @PathVariable String id,
            @Valid @RequestBody Comercio comercio,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        log.info("Actualizando comercio: {}", id);

        if (esCliente(authentication) && !esAdmin(authentication)) {
            String propietarioUid = extraerPropietarioUid(authorization);
            if (propietarioUid == null) {
                return CompletableFuture.completedFuture(ResponseEntity.status(403)
                        .body("La sesión no contiene la identidad necesaria para actualizar el comercio."));
            }
            return comercioService.obtenerComercioPorId(id)
                    .thenCompose(existente -> {
                        if (existente == null) {
                            return CompletableFuture.completedFuture(ResponseEntity.notFound().build());
                        }
                        if (!propietarioUid.equals(existente.getPropietarioUid())) {
                            return CompletableFuture.completedFuture(ResponseEntity.status(403).build());
                        }

                        // Protección estricta de campos privilegiados desde el registro existente
                        comercio.setPropietarioUid(existente.getPropietarioUid());
                        comercio.setPlanId(existente.getPlanId());
                        comercio.setEstado(existente.getEstado());
                        comercio.setDestacado(existente.getDestacado());
                        comercio.setSolicitudId(existente.getSolicitudId());
                        comercio.setCalificacionPromedio(existente.getCalificacionPromedio());
                        comercio.setCantidadResenas(existente.getCantidadResenas());
                        comercio.setLugarId(existente.getLugarId());

                        // Preservar coordenadas GPS si no se enviaron en la petición
                        if (comercio.getLatitud() == null || comercio.getLongitud() == null ||
                                comercio.getLatitud() == 0.0 || comercio.getLongitud() == 0.0) {
                            comercio.setLatitud(existente.getLatitud());
                            comercio.setLongitud(existente.getLongitud());
                            comercio.setCoordenadas(existente.getCoordenadas());
                        }

                        // Preservar galería si la petición no incluye URLs de fotos
                        if (comercio.getImagenUrls() == null || comercio.getImagenUrls().isEmpty()) {
                            comercio.setImagenUrls(existente.getImagenUrls());
                        }

                        return comercioService.actualizarComercio(id, comercio)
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
                        log.error("Error al actualizar comercio del cliente: {}", id, cause);
                        return ResponseEntity.status(500).body(Map.of("error", "Error al actualizar comercio"));
                    });
        }

        return comercioService.actualizarComercio(id, comercio)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    Throwable cause = ex;
                    while (cause.getCause() != null && cause.getCause() != cause) {
                        cause = cause.getCause();
                    }
                    if (cause instanceof NoSuchElementException) {
                        return ResponseEntity.notFound().build();
                    }
                    log.error("Error al actualizar comercio: {}", cause.getMessage());
                    if (cause instanceof IllegalArgumentException || cause instanceof IllegalStateException) {
                        return ResponseEntity.badRequest().body(Map.of("error", cause.getMessage()));
                    }
                    return ResponseEntity.status(500).body(Map.of("error", "Error al actualizar comercio"));
                });
    }

    @GetMapping("/mios")
    @PreAuthorize("hasRole('CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerMisComercios(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String propietarioUid = extraerPropietarioUid(authorization);
        if (propietarioUid == null) {
            return CompletableFuture.completedFuture(ResponseEntity.status(403)
                    .body("La sesión no contiene la identidad necesaria para consultar comercios."));
        }
        return comercioService.obtenerComerciosPorPropietario(propietarioUid)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al consultar comercios del cliente", ex);
                    return ResponseEntity.status(500).body("Error al obtener tus comercios");
                });
    }

    @PutMapping("/{id}/publicar")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> publicarComercio(@PathVariable String id) {
        log.info("Publicando comercio: {}", id);

        return comercioService.publicarComercio(id)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al publicar comercio: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al publicar comercio");
                });
    }

    @PutMapping("/{id}/destacar")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> destacarComercio(
            @PathVariable String id,
            @RequestParam boolean destacado) {
        log.info("Destacando comercio: {}, destacado: {}", id, destacado);

        return comercioService.destacarComercio(id, destacado)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al destacar comercio: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al destacar comercio");
                });
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> eliminarComercio(@PathVariable String id) {
        log.info("Eliminando comercio: {}", id);

        return comercioService.eliminarComercio(id)
                .<ResponseEntity<?>>thenApply(v -> ResponseEntity.ok("Comercio eliminado"))
                .exceptionally(ex -> {
                    log.error("Error al eliminar comercio: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al eliminar comercio");
                });
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerComercio(
            @PathVariable String id,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return comercioService.obtenerComercioPorId(id)
                .<ResponseEntity<?>>thenApply(comercio -> {
                    if (comercio == null) {
                        return ResponseEntity.notFound().build();
                    }
                    if (esCliente(authentication) && !esAdmin(authentication)) {
                        String uidAutenticado = extraerPropietarioUid(authorization);
                        boolean esPropio = uidAutenticado != null && uidAutenticado.equals(comercio.getPropietarioUid());
                        boolean estaPublicado = "publicado".equalsIgnoreCase(comercio.getEstado());
                        if (!esPropio && !estaPublicado) {
                            return ResponseEntity.status(403)
                                    .body("No tienes permiso para acceder a este comercio.");
                        }
                    }
                    return ResponseEntity.ok(comercio);
                })
                .exceptionally(ex -> {
                    log.error("Error al obtener comercio: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener comercio");
                });
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> obtenerTodosComercios() {
        return comercioService.obtenerTodosComercios()
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener comercios: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener comercios");
                });
    }

    @GetMapping("/estado/{estado}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> obtenerComerciosPorEstado(@PathVariable String estado) {
        return comercioService.obtenerComerciosPorEstado(estado)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener comercios por estado: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener comercios");
                });
    }

    @GetMapping("/propietario/{propietarioUid}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerComerciosPorPropietario(
            @PathVariable String propietarioUid,
            Authentication authentication,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        if (esCliente(authentication) && !esAdmin(authentication)) {
            String uidAutenticado = extraerPropietarioUid(authorization);
            if (uidAutenticado == null || !uidAutenticado.equals(propietarioUid)) {
                return CompletableFuture.completedFuture(ResponseEntity.status(403)
                        .body("No tienes permiso para consultar comercios de otro propietario."));
            }
        }
        return comercioService.obtenerComerciosPorPropietario(propietarioUid)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener comercios por propietario: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener comercios");
                });
    }

    @GetMapping("/lugar/{lugarId}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerComerciosPorLugar(@PathVariable String lugarId) {
        return comercioService.obtenerComerciosPorLugar(lugarId)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener comercios por lugar: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener comercios");
                });
    }

    @GetMapping("/publicados")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerComerciosPublicados() {
        return comercioService.obtenerComerciosPublicados()
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener comercios publicados: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener comercios");
                });
    }

    @GetMapping("/destacados")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerComerciosDestacados() {
        return comercioService.obtenerComerciosDestacados()
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener comercios destacados: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener comercios");
                });
    }

    private boolean esAdmin(Authentication authentication) {
        return authentication != null && authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_ADMIN"::equals);
    }

    private boolean esCliente(Authentication authentication) {
        return authentication != null && authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_CLIENTE"::equals);
    }

    private String extraerPropietarioUid(String authorization) {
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
            log.warn("No se pudo identificar al propietario para consultar o actualizar un comercio");
            return null;
        }
    }
}