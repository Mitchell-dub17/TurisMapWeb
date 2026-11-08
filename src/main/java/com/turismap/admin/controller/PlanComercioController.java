package com.turismap.admin.controller;

import com.turismap.admin.model.PlanComercio;
import com.turismap.admin.service.PlanComercioService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.concurrent.CompletableFuture;

@Slf4j
@RestController
@RequestMapping("/api/planes")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class PlanComercioController {

    private final PlanComercioService planComercioService;

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerTodosLosPlanes() {
        return planComercioService.obtenerTodosLosPlanes()
                .<ResponseEntity<?>>thenApply(ResponseEntity::ok)
                .exceptionally(ex -> {
                    log.error("Error al obtener planes: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener planes");
                });
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENTE')")
    public CompletableFuture<ResponseEntity<?>> obtenerPlanPorId(@PathVariable String id) {
        return planComercioService.obtenerPlanPorId(id)
                .<ResponseEntity<?>>thenApply(plan -> {
                    if (plan == null) {
                        return ResponseEntity.notFound().build();
                    }
                    return ResponseEntity.ok(plan);
                })
                .exceptionally(ex -> {
                    log.error("Error al obtener plan: {}", ex.getMessage());
                    return ResponseEntity.status(500).body("Error al obtener plan");
                });
    }
}
