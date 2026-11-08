package com.turismap.admin.service;

import com.turismap.admin.model.PlanComercio;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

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
        return CompletableFuture.supplyAsync(() -> {
            try {
                var documentos = firestoreRepository.getCollection(COLLECTION).get().get();
                List<PlanComercio> planes = new ArrayList<>();
                documentos.getDocuments().forEach(documento -> {
                    PlanComercio plan = documento.toObject(PlanComercio.class);
                    if (plan != null) {
                        plan.setId(documento.getId());
                        planes.add(plan);
                    }
                });
                return planes;
            } catch (Exception e) {
                log.error("Error al obtener planes con sus IDs de Firestore", e);
                throw new CompletionException(e);
            }
        });
    }

    public CompletableFuture<PlanComercio> actualizarPlan(String id, PlanComercio plan) {
        return firestoreRepository.update(COLLECTION, id, plan);
    }

    public CompletableFuture<Void> eliminarPlan(String id) {
        return firestoreRepository.delete(COLLECTION, id);
    }
}
