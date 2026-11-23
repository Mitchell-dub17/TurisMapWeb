package com.turismap.admin.repository;

import com.google.api.core.ApiFuture;
import com.google.cloud.firestore.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Repository;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;

@Slf4j
@Repository
@RequiredArgsConstructor
public class FirestoreRepository {

    private final Firestore firestore;

    public CollectionReference getCollection(String collectionName) {
        return firestore.collection(collectionName);
    }

    public <T> CompletableFuture<T> create(String collection, String id, T data) {
        CompletableFuture<T> future = new CompletableFuture<>();
        ApiFuture<WriteResult> apiFuture = getCollection(collection).document(id).set(data);

        apiFuture.addListener(() -> {
            try {
                apiFuture.get();
                log.info("Documento creado exitosamente en {} con ID: {}", collection, id);
                future.complete(data);
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al crear documento en {} con ID {}: {}", collection, id, e.getMessage());
                future.completeExceptionally(e);
            }
        }, Runnable::run);

        return future;
    }

    public <T> CompletableFuture<T> update(String collection, String id, T data) {
        CompletableFuture<T> future = new CompletableFuture<>();
        ApiFuture<WriteResult> apiFuture = getCollection(collection).document(id).set(data, SetOptions.merge());

        apiFuture.addListener(() -> {
            try {
                apiFuture.get();
                log.info("Documento actualizado exitosamente en {} con ID: {}", collection, id);
                future.complete(data);
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al actualizar documento en {} con ID {}: {}", collection, id, e.getMessage());
                future.completeExceptionally(e);
            }
        }, Runnable::run);

        return future;
    }

    public CompletableFuture<Void> delete(String collection, String id) {
        CompletableFuture<Void> future = new CompletableFuture<>();
        ApiFuture<WriteResult> apiFuture = getCollection(collection).document(id).delete();

        apiFuture.addListener(() -> {
            try {
                apiFuture.get();
                log.info("Documento eliminado exitosamente en {} con ID: {}", collection, id);
                future.complete(null);
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al eliminar documento en {} con ID {}: {}", collection, id, e.getMessage());
                future.completeExceptionally(e);
            }
        }, Runnable::run);

        return future;
    }

    public <T> CompletableFuture<T> findById(String collection, String id, Class<T> clazz) {
        CompletableFuture<T> future = new CompletableFuture<>();
        ApiFuture<DocumentSnapshot> apiFuture = getCollection(collection).document(id).get();

        apiFuture.addListener(() -> {
            try {
                DocumentSnapshot snapshot = apiFuture.get();
                if (snapshot.exists()) {
                    T item = snapshot.toObject(clazz);
                    asignarIdSiFalta(item, snapshot.getId());
                    future.complete(item);
                } else {
                    future.complete(null);
                }
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al buscar documento en {}: {}", collection, e.getMessage());
                future.completeExceptionally(e);
            }
        }, Runnable::run);

        return future;
    }

    public <T> CompletableFuture<List<T>> findAll(String collection, Class<T> clazz) {
        CompletableFuture<List<T>> future = new CompletableFuture<>();
        ApiFuture<QuerySnapshot> apiFuture = getCollection(collection).get();

        apiFuture.addListener(() -> {
            try {
                QuerySnapshot snapshot = apiFuture.get();
                List<T> results = new ArrayList<>();
                for (DocumentSnapshot doc : snapshot.getDocuments()) {
                    T item = doc.toObject(clazz);
                    if (item != null) {
                        asignarIdSiFalta(item, doc.getId());
                        results.add(item);
                    }
                }
                future.complete(results);
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al listar documentos en {}: {}", collection, e.getMessage());
                future.completeExceptionally(e);
            }
        }, Runnable::run);

        return future;
    }

    public <T> CompletableFuture<List<T>> findByField(String collection, String field, Object value, Class<T> clazz) {
        CompletableFuture<List<T>> future = new CompletableFuture<>();
        ApiFuture<QuerySnapshot> apiFuture = getCollection(collection).whereEqualTo(field, value).get();

        apiFuture.addListener(() -> {
            try {
                QuerySnapshot snapshot = apiFuture.get();
                List<T> results = new ArrayList<>();
                for (DocumentSnapshot doc : snapshot.getDocuments()) {
                    T item = doc.toObject(clazz);
                    if (item != null) {
                        asignarIdSiFalta(item, doc.getId());
                        results.add(item);
                    }
                }
                future.complete(results);
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al buscar por campo {} en {}: {}", field, collection, e.getMessage());
                future.completeExceptionally(e);
            }
        }, Runnable::run);

        return future;
    }

    private void asignarIdSiFalta(Object item, String docId) {
        if (item == null || docId == null || docId.isBlank()) {
            return;
        }
        try {
            Method setId = item.getClass().getMethod("setId", String.class);
            try {
                Method getId = item.getClass().getMethod("getId");
                Object currentId = getId.invoke(item);
                if (currentId instanceof String idTexto && !idTexto.isBlank()) {
                    return;
                }
            } catch (NoSuchMethodException ignored) {
                // Si el modelo no expone getId(), asigna el ID del documento directamente
            }
            setId.invoke(item, docId);
        } catch (NoSuchMethodException ignored) {
            // El modelo no expone setId(String)
        } catch (Exception e) {
            log.debug("No se pudo asignar el ID de documento {} a {}: {}",
                    docId, item.getClass().getSimpleName(), e.getMessage());
        }
    }
}