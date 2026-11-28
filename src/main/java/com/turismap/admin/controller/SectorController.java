package com.turismap.admin.controller;

import com.turismap.admin.model.SectorPublico;
import com.turismap.admin.service.SectorService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.CompletableFuture;

@Slf4j
@RestController
@RequestMapping("/api/sectores")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class SectorController {

    private final SectorService sectorService;

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> crearSector(@Valid @RequestBody SectorPublico sector) {
        log.info("Creando sector público: {}", sector.getNombre());

        return sectorService.crearSector(sector)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al crear sector público: {}", ex.getMessage());
                    return ResponseEntity.status(500).body(Map.of("error", "Error al crear el sector público"));
                });
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> actualizarSector(
            @PathVariable String id,
            @RequestBody SectorPublico sector) {
        log.info("Actualizando sector público: {}", id);

        return sectorService.actualizarSector(id, sector)
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    Throwable cause = ex;
                    while (cause.getCause() != null && cause.getCause() != cause) {
                        cause = cause.getCause();
                    }
                    if (cause instanceof NoSuchElementException) {
                        return ResponseEntity.notFound().build();
                    }
                    log.error("Error al actualizar sector público: {}", cause.getMessage());
                    return ResponseEntity.status(500).body(Map.of("error", "Error al actualizar el sector público"));
                });
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> eliminarSector(@PathVariable String id) {
        log.info("Eliminando sector público: {}", id);

        return sectorService.eliminarSector(id)
                .<ResponseEntity<?>>thenApply(v -> ResponseEntity.ok(Map.of("mensaje", "Sector público eliminado")))
                .exceptionally(ex -> {
                    log.error("Error al eliminar sector público: {}", ex.getMessage());
                    return ResponseEntity.status(500).body(Map.of("error", "Error al eliminar el sector público"));
                });
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> obtenerSector(@PathVariable String id) {
        return sectorService.obtenerSectorPorId(id)
                .<ResponseEntity<?>>thenApply(sector -> {
                    if (sector == null) {
                        return ResponseEntity.notFound().build();
                    }
                    return ResponseEntity.ok(sector);
                })
                .exceptionally(ex -> {
                    log.error("Error al obtener sector público: {}", ex.getMessage());
                    return ResponseEntity.status(500).body(Map.of("error", "Error al obtener el sector público"));
                });
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public CompletableFuture<ResponseEntity<?>> obtenerTodosSectores() {
        return sectorService.obtenerTodosSectores()
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al listar sectores públicos: {}", ex.getMessage());
                    return ResponseEntity.status(500).body(Map.of("error", "Error al listar los sectores públicos"));
                });
    }
}