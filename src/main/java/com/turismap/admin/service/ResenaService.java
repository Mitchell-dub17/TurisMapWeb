package com.turismap.admin.service;

import com.google.cloud.Timestamp;
import com.google.cloud.firestore.Firestore;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.UserRecord;
import com.google.firebase.cloud.FirestoreClient;
import com.turismap.admin.model.Resena;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

@Slf4j
@Service
@RequiredArgsConstructor
public class ResenaService {

    private final FirestoreRepository firestoreRepository;
    private static final String COLLECTION = "resenas";
    private static final String COMERCIOS_COLLECTION = "comercios";
    private static final String USUARIOS_COLLECTION = "usuarios";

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

        return firestoreRepository.create(COLLECTION, resenaId, resena)
                .thenCompose(creada -> recalcularSiEsComercio(creada.getTipoDestino(), creada.getDestinoId())
                        .thenApply(ignored -> creada));
    }

    public CompletableFuture<Resena> actualizarResena(String id, Resena resena) {
        return firestoreRepository.findById(COLLECTION, id, Resena.class)
                .thenCompose(existente -> {
                    if (existente == null) {
                        return CompletableFuture.failedFuture(
                                new NoSuchElementException("Reseña no encontrada: " + id));
                    }

                    resena.setId(id);
                    if (resena.getCreadoEn() == null) {
                        resena.setCreadoEn(existente.getCreadoEn());
                    }
                    resena.setActualizadoEn(Timestamp.now());

                    return firestoreRepository.update(COLLECTION, id, resena)
                            .thenCompose(actualizada -> {
                                Set<String> comerciosAfectados = new LinkedHashSet<>();
                                if (esDestinoComercio(existente.getTipoDestino(), existente.getDestinoId())) {
                                    comerciosAfectados.add(existente.getDestinoId().trim());
                                }
                                if (esDestinoComercio(actualizada.getTipoDestino(), actualizada.getDestinoId())) {
                                    comerciosAfectados.add(actualizada.getDestinoId().trim());
                                }

                                CompletableFuture<Void> recalculo = CompletableFuture.completedFuture(null);
                                for (String comercioId : comerciosAfectados) {
                                    recalculo = recalculo.thenCompose(v -> recalcularEstadisticasComercio(comercioId));
                                }
                                return recalculo.thenApply(ignored -> actualizada);
                            });
                });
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
        return obtenerResenaPorId(id)
                .thenCompose(existente -> firestoreRepository.delete(COLLECTION, id)
                        .thenCompose(ignored -> {
                            if (existente != null && esDestinoComercio(existente.getTipoDestino(), existente.getDestinoId())) {
                                return recalcularEstadisticasComercio(existente.getDestinoId().trim());
                            }
                            return CompletableFuture.completedFuture(null);
                        }));
    }

    private boolean esDestinoComercio(String tipoDestino, String destinoId) {
        return "comercio".equalsIgnoreCase(tipoDestino != null ? tipoDestino.trim() : "")
                && destinoId != null && !destinoId.isBlank();
    }

    private CompletableFuture<Void> recalcularSiEsComercio(String tipoDestino, String destinoId) {
        if (!esDestinoComercio(tipoDestino, destinoId)) {
            return CompletableFuture.completedFuture(null);
        }
        return recalcularEstadisticasComercio(destinoId.trim());
    }

    private CompletableFuture<Void> recalcularEstadisticasComercio(String comercioId) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                Firestore firestore = FirestoreClient.getFirestore();
                var comercioRef = firestore.collection(COMERCIOS_COLLECTION).document(comercioId);
                var comercioSnap = comercioRef.get().get();
                if (!comercioSnap.exists()) {
                    log.warn("No se recalcularon estadísticas de reseñas porque el comercio {} no existe.", comercioId);
                    return null;
                }

                var querySnapshot = firestore.collection(COLLECTION)
                        .whereEqualTo("destinoId", comercioId)
                        .get().get();

                int cantidad = 0;
                double suma = 0.0;
                for (var doc : querySnapshot.getDocuments()) {
                    Resena r = doc.toObject(Resena.class);
                    if (r != null
                            && r.getCalificacion() != null
                            && "comercio".equalsIgnoreCase(r.getTipoDestino() != null ? r.getTipoDestino().trim() : "")) {
                        suma += r.getCalificacion();
                        cantidad++;
                    }
                }

                double promedio = cantidad == 0
                        ? 0.0
                        : Math.round((suma / cantidad) * 100.0) / 100.0;

                comercioRef.update(
                        "calificacionPromedio", promedio,
                        "cantidadResenas", cantidad,
                        "actualizadoEn", Timestamp.now()
                ).get();

                log.info("Estadísticas de reseñas actualizadas para comercio {}: promedio={}, cantidad={}",
                        comercioId, promedio, cantidad);
                return null;
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al recalcular estadísticas de reseñas para comercio {}", comercioId, e);
                throw new CompletionException(e);
            }
        });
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

                Map<String, String> nombresCache = new HashMap<>();

                return querySnapshot.getDocuments().stream().map(doc -> {
                    Resena r = doc.toObject(Resena.class);
                    if (r != null) {
                        r.setId(doc.getId());
                        if (r.getUsuarioNombre() == null || r.getUsuarioNombre().isBlank()) {
                            r.setUsuarioNombre(resolverNombreUsuario(firestore, r.getUsuarioUid(), nombresCache));
                        }
                    }
                    return r;
                }).filter(Objects::nonNull).toList();
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al obtener reseñas por destino: {} / {}", tipoDestino, destinoId, e);
                throw new CompletionException(e);
            }
        });
    }

    public CompletableFuture<List<Resena>> obtenerResenasPorUsuario(String usuarioUid) {
        return firestoreRepository.findByField(COLLECTION, "usuarioUid", usuarioUid, Resena.class);
    }

    private String resolverNombreUsuario(Firestore firestore, String usuarioUid, Map<String, String> cache) {
        if (usuarioUid == null || usuarioUid.isBlank()) {
            return "Visitante";
        }
        String uid = usuarioUid.trim();
        if (cache.containsKey(uid)) {
            return cache.get(uid);
        }

        String nombreResuelto = null;
        try {
            var userDoc = firestore.collection(USUARIOS_COLLECTION).document(uid).get().get();
            if (userDoc.exists()) {
                nombreResuelto = primerTextoNoVacio(
                        userDoc.getString("nombre"),
                        userDoc.getString("nombreCompleto"),
                        userDoc.getString("displayName"),
                        userDoc.getString("name")
                );
            }
        } catch (Exception e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            log.warn("No se pudo obtener el nombre en Firestore para el usuario {}", uid);
        }

        if (nombreResuelto == null) {
            try {
                UserRecord record = FirebaseAuth.getInstance().getUser(uid);
                nombreResuelto = primerTextoNoVacio(record.getDisplayName());
            } catch (Exception e) {
                log.warn("No se pudo obtener el nombre en FirebaseAuth para el usuario {}", uid);
            }
        }

        String resultado = (nombreResuelto != null) ? nombreResuelto : "Visitante";
        cache.put(uid, resultado);
        return resultado;
    }

    private String primerTextoNoVacio(String... valores) {
        if (valores == null) return null;
        for (String valor : valores) {
            if (valor != null && !valor.isBlank()) {
                return valor.trim();
            }
        }
        return null;
    }

    private String generateResenaId(String tipoDestino, String destinoId, String usuarioUid) {
        return String.format("%s_%s_%s", tipoDestino, destinoId, usuarioUid);
    }
}