package com.turismap.admin.service;

import com.turismap.admin.model.PlanComercio;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

@Slf4j
@Service
@RequiredArgsConstructor
public class PlanComercioService {

    private final FirestoreRepository firestoreRepository;
    private static final String COLLECTION = "planes_comercio";

    public CompletableFuture<PlanComercio> crearPlan(String id, PlanComercio plan) {
        return firestoreRepository.create(COLLECTION, id, plan);
    }

    public CompletableFuture<Void> establecerPrecioPlan(String id, double precio) {
        return firestoreRepository.update(COLLECTION, id, Map.of(
                        "precio", precio,
                        "moneda", "USD",
                        "periodicidad", "MES"
                ))
                .thenApply(ignored -> null);
    }

    public CompletableFuture<PlanComercio> obtenerPlanPorId(String id) {
        return firestoreRepository.findById(COLLECTION, id, PlanComercio.class);
    }

    public CompletableFuture<List<PlanComercio>> obtenerTodosLosPlanes() {
        return firestoreRepository.findAll(COLLECTION, PlanComercio.class)
                .thenApply(planes -> {
                    if (planes != null) {
                        planes.forEach(plan -> {
                            if (plan.getId() == null || plan.getId().isBlank() || "null".equalsIgnoreCase(plan.getId())) {
                                String nom = plan.getNombre() != null ? plan.getNombre().toLowerCase() : "";
                                if (nom.contains("premium")) plan.setId("socio_premium");
                                else if (nom.contains("socio") || nom.contains("turismap")) plan.setId("socio_turismap");
                                else if (nom.contains("basic") || nom.contains("básic")) plan.setId("presencia_basica");
                            }
                        });
                    }
                    return planes;
                });
    }

    public CompletableFuture<PlanComercio> actualizarPlan(String id, PlanComercio plan) {
        return firestoreRepository.update(COLLECTION, id, plan);
    }

    public CompletableFuture<Void> eliminarPlan(String id) {
        return firestoreRepository.delete(COLLECTION, id);
    }
}