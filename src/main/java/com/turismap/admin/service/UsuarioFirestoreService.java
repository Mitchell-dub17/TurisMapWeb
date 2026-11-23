package com.turismap.admin.service;

import com.google.api.core.ApiFuture;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.QuerySnapshot;
import com.turismap.admin.model.UsuarioFirestore;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;

@Slf4j
@Service
@RequiredArgsConstructor
public class UsuarioFirestoreService {

    private final FirestoreRepository firestoreRepository;
    private static final String COLLECTION = "usuarios";

    public String resolverRolEfectivo(UsuarioFirestore usuario) {
        if (usuario == null) {
            return null;
        }

        String rol = (usuario.getRol() != null && !usuario.getRol().isBlank())
                ? usuario.getRol().trim().toUpperCase(Locale.ROOT)
                : "VIAJERO";

        if ("ADMIN".equals(rol)) {
            return "ADMIN";
        }

        String plan = (usuario.getPlan() != null)
                ? usuario.getPlan().trim().toUpperCase(Locale.ROOT)
                : "NINGUNO";

        if (plan.contains("SOCIO") || plan.contains("PREMIUM")) {
            return "CLIENTE";
        }

        return rol;
    }

    public CompletableFuture<UsuarioFirestore> crearUsuario(String uid, UsuarioFirestore usuario) {
        return firestoreRepository.create(COLLECTION, uid, usuario);
    }

    public CompletableFuture<UsuarioFirestore> actualizarUsuario(String uid, UsuarioFirestore usuario) {
        return firestoreRepository.update(COLLECTION, uid, usuario);
    }

    public CompletableFuture<Void> eliminarUsuario(String id) {
        return firestoreRepository.delete(COLLECTION, id);
    }

    public CompletableFuture<UsuarioFirestore> obtenerUsuarioPorId(String id) {
        return firestoreRepository.findById(COLLECTION, id, UsuarioFirestore.class);
    }

    public CompletableFuture<UsuarioFirestore> obtenerUsuarioPorEmail(String email) {
        return firestoreRepository.findByField(COLLECTION, "email", email, UsuarioFirestore.class)
                .thenApply(usuarios -> {
                    if (usuarios == null || usuarios.isEmpty()) {
                        return null;
                    }
                    if (usuarios.size() > 1) {
                        log.warn("Email duplicado en Firestore ('{}'): se encontraron {} documentos para '{}'. Aplicando selección determinista por prioridad de rol.",
                                COLLECTION, usuarios.size(), email);
                    }
                    return usuarios.stream()
                            .filter(Objects::nonNull)
                            .min(Comparator
                                    .comparingInt((UsuarioFirestore u) -> prioridadRol(resolverRolEfectivo(u)))
                                    .thenComparing(u -> u.getId() != null ? u.getId() : ""))
                            .orElse(null);
                });
    }

    private int prioridadRol(String rolEfectivo) {
        if ("ADMIN".equals(rolEfectivo)) {
            return 0;
        }
        if ("CLIENTE".equals(rolEfectivo)) {
            return 1;
        }
        if ("VIAJERO".equals(rolEfectivo)) {
            return 2;
        }
        return 3;
    }

    public CompletableFuture<List<UsuarioFirestore>> obtenerTodosUsuarios() {
        CompletableFuture<List<UsuarioFirestore>> future = new CompletableFuture<>();
        ApiFuture<QuerySnapshot> apiFuture = firestoreRepository.getCollection(COLLECTION).get();
        apiFuture.addListener(() -> {
            try {
                QuerySnapshot snapshot = apiFuture.get();
                List<UsuarioFirestore> results = new ArrayList<>();
                for (DocumentSnapshot doc : snapshot.getDocuments()) {
                    UsuarioFirestore user = doc.toObject(UsuarioFirestore.class);
                    if (user != null) {
                        user.setId(doc.getId());
                        results.add(user);
                    }
                }
                future.complete(results);
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                log.error("Error al listar usuarios en '{}': {}", COLLECTION, e.getMessage());
                future.completeExceptionally(e);
            }
        }, Runnable::run);
        return future;
    }

    public CompletableFuture<UsuarioFirestore> cambiarRol(String id, String nuevoRol) {
        return firestoreRepository.findById(COLLECTION, id, UsuarioFirestore.class)
                .thenCompose(usuario -> {
                    if (usuario == null) {
                        return CompletableFuture.failedFuture(new RuntimeException("Usuario no encontrado"));
                    }
                    usuario.setRol(nuevoRol);
                    return firestoreRepository.update(COLLECTION, id, usuario);
                });
    }

    public CompletableFuture<List<UsuarioFirestore>> obtenerUsuariosPorRol(String rol) {
        return firestoreRepository.findByField(COLLECTION, "rol", rol, UsuarioFirestore.class);
    }
}
