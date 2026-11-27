package com.turismap.admin.controller;

import com.turismap.admin.service.SuscripcionFirestoreService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/suscripciones")
public class SuscripcionRestController {

    private final SuscripcionFirestoreService suscripcionService;

    public SuscripcionRestController(SuscripcionFirestoreService suscripcionService) {
        this.suscripcionService = suscripcionService;
    }

    @GetMapping("/planes")
    public ResponseEntity<Object> obtenerPlanes() {
        try {
            return ResponseEntity.ok(suscripcionService.listarPlanes());
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping
    public ResponseEntity<Object> listarSuscripcionesAdmin() {
        try {
            return ResponseEntity.ok(suscripcionService.listarTodasSuscripciones());
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/cliente/{uid}")
    public ResponseEntity<Object> obtenerSuscripcionCliente(@PathVariable String uid) {
        try {
            return ResponseEntity.ok(suscripcionService.obtenerDetalleCliente(uid));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
        }
    }
    @GetMapping("/clientes-disponibles")
    public ResponseEntity<Object> listarClientesDisponibles() {
        try {
            return ResponseEntity.ok(suscripcionService.listarClientesDisponibles());
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/solicitar")
    public ResponseEntity<Object> solicitarSuscripcion(@RequestBody Map<String, Object> body) {
        try {
            return ResponseEntity.ok(suscripcionService.solicitarSuscripcion(body));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/asignar")
    public ResponseEntity<Object> asignarSuscripcionAdmin(@RequestBody Map<String, Object> body) {
        try {
            return ResponseEntity.ok(suscripcionService.asignarSuscripcionAdmin(body));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/{id}/aprobar")
    public ResponseEntity<Object> aprobarPago(@PathVariable String id) {
        try {
            suscripcionService.aprobarSuscripcion(id);
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/{id}/estado")
    public ResponseEntity<Object> cambiarEstado(@PathVariable String id, @RequestBody Map<String, String> body) {
        try {
            suscripcionService.actualizarEstado(id, body.get("estado"));
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
    @PutMapping("/comercios/{comercioId}/estado")
    public ResponseEntity<Object> cambiarEstadoComercio(
            @PathVariable String comercioId,
            @RequestBody Map<String, Object> body) {
        try {
            boolean activo = Boolean.TRUE.equals(body.get("activo"));
            suscripcionService.actualizarEstadoComercioIndividual(comercioId, activo);
            return ResponseEntity.ok(Map.of("ok", true, "activo", activo));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}