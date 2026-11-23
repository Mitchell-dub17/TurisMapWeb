package com.turismap.admin.service;

import com.turismap.admin.model.CategoriaComercio;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.concurrent.CompletableFuture;

@Service
@RequiredArgsConstructor
public class CategoriaComercioService {

    private final FirestoreRepository firestoreRepository;
    private static final String COLLECTION = "categorias_comercio";

    public CompletableFuture<CategoriaComercio> crearCategoria(String id, CategoriaComercio categoria) {
        return firestoreRepository.create(COLLECTION, id, categoria);
    }

    public CompletableFuture<CategoriaComercio> obtenerCategoriaPorId(String id) {
        return firestoreRepository.findById(COLLECTION, id, CategoriaComercio.class);
    }
}
