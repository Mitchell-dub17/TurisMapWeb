package com.turismap.admin.service;

import com.google.cloud.Timestamp;
import com.google.cloud.firestore.Firestore;
import com.google.firebase.cloud.FirestoreClient;
import com.turismap.admin.model.Resena;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.concurrent.CompletableFuture;

@Slf4j
@Service
@RequiredArgsConstructor
public class ResenaService {

    private final FirestoreRepository firestoreRepository;
    private static final String COLLECTION = "resenas";

    public CompletableFuture<Resena> crearResena(Resena resena) {
        String resenaId = resena.getId() != null && !resena.getId().isBlank()
                ? resena.getId()
                : generateResenaId(resena.getTipoDestino(), resena.getDestinoId(), resena.getUsuarioUid());
        resena.setId(resenaId);

        if (resena.getCreadoEn() == null) {
            resena.setCreadoEn(Timestamp.now());
        }
        if (resena.getActualizadoEn() == null) {
            resena.setActualizadoEn(Timestamp.now());
        }

        return firestoreRepository.create(COLLECTION, resenaId, resena);
    }

    public CompletableFuture<Resena> actualizarResena(String id, Resena resena) {
        resena.setId(id);
        resena.setActualizadoEn(Timestamp.now());
        return firestoreRepository.update(COLLECTION, id, resena);
    }

    public CompletableFuture<Resena> responderResena(String id, String respuesta) {
        return firestoreRepository.findById(COLLECTION, id, Resena.class)
                .thenCompose(resena -> {
                    if (resena == null) {
                        return CompletableFuture.failedFuture(new IllegalArgumentException("Reseña no encontrada: " + id));
                    }
                    resena.setId(id);
                    resena.setRespuesta(respuesta);
                    resena.setRespuestaFecha(Timestamp.now());
                    resena.setActualizadoEn(Timestamp.now());
                    return firestoreRepository.update(COLLECTION, id, resena);
                });
    }

    public CompletableFuture<Void> eliminarResena(String id) {
        return firestoreRepository.delete(COLLECTION, id);
    }

    public CompletableFuture<Resena> obtenerResenaPorId(String id) {
        return firestoreRepository.findById(COLLECTION, id, Resena.class)
                .thenApply(resena -> {
                    if (resena != null && (resena.getId() == null || resena.getId().isBlank())) {
                        resena.setId(id);
                    }
                    return resena;
                });
    }

    public CompletableFuture<List<Resena>> obtenerTodasResenas() {
        return firestoreRepository.findAll(COLLECTION, Resena.class);
    }

    public CompletableFuture<List<Resena>> obtenerResenasPorDestino(String tipoDestino, String destinoId) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                Firestore firestore = FirestoreClient.getFirestore();
                var querySnapshot = firestore.collection(COLLECTION)
                        .whereEqualTo("tipoDestino", tipoDestino)
                        .whereEqualTo("destinoId", destinoId)
                        .get().get();

                return querySnapshot.getDocuments().stream().map(doc -> {
                    Resena r = doc.toObject(Resena.class);
                    if (r != null) {
                        r.setId(doc.getId());
                    }
                    return r;
                }).filter(java.util.Objects::nonNull).toList();
            } catch (Exception e) {
                log.error("Error al obtener reseñas por destino: {} / {}", tipoDestino, destinoId, e);
                throw new java.util.concurrent.CompletionException(e);
            }
        });
    }

    public CompletableFuture<List<Resena>> obtenerResenasPorUsuario(String usuarioUid) {
        return firestoreRepository.findByField(COLLECTION, "usuarioUid", usuarioUid, Resena.class);
    }

    private String generateResenaId(String tipoDestino, String destinoId, String usuarioUid) {
        return String.format("%s_%s_%s", tipoDestino, destinoId, usuarioUid);
    }
}