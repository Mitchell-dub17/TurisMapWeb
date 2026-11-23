package com.turismap.admin.controller;

import com.turismap.admin.model.DashboardAdminResumen;
import com.turismap.admin.service.DashboardAdminService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@Slf4j
@RestController
@RequestMapping("/api/admin/dashboard")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
@PreAuthorize("hasRole('ADMIN')")
public class DashboardAdminController {

    private final DashboardAdminService dashboardAdminService;

    @GetMapping("/resumen")
    public ResponseEntity<?> obtenerResumen(
            @RequestParam(name = "departamento", defaultValue = "comercial") String departamento
    ) {
        try {
            DashboardAdminResumen resumen = dashboardAdminService.obtenerResumen(departamento);
            return ResponseEntity.ok(resumen);
        } catch (Exception ex) {
            log.error("Error al generar resumen del dashboard admin (departamento={})", departamento, ex);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of(
                            "error", "No se pudo cargar el resumen estratégico desde Firestore.",
                            "detalle", ex.getMessage() != null ? ex.getMessage() : "Error interno del servidor"
                    ));
        }
    }
}
