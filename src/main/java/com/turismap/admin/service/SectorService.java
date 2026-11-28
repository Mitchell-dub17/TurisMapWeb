package com.turismap.admin.service;

import com.turismap.admin.model.SectorPublico;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

@Slf4j
@Service
@RequiredArgsConstructor
public class SectorService {

    private final FirestoreRepository firestoreRepository;
    private static final String COLLECTION = "atractivos_publicos";

    private static final Set<String> CATEGORIAS_VALIDAS = Set.of(
            "mirador", "montana", "cerro", "laguna", "rio"
    );

    private static final Map<String, String> MUNICIPIO_A_LUGAR_ID = Map.of(
            "concepción de ataco", "ataco",
            "concepcion de ataco", "ataco",
            "apaneca", "apaneca",
            "juayúa", "juayua",
            "juayua", "juayua",
            "salcoatitán", "salcoatitan",
            "salcoatitan", "salcoatitan",
            "nahuizalco", "nahuizalco"
    );

    public CompletableFuture<SectorPublico> crearSector(SectorPublico sector) {
        if (sector.getId() == null || sector.getId().isBlank()) {
            sector.setId(UUID.randomUUID().toString());
        }
        normalizarCampos(sector);
        if (sector.getActivo() == null) {
            sector.setActivo(true);
        }
        return firestoreRepository.create(COLLECTION, sector.getId(), sector);
    }

    public CompletableFuture<SectorPublico> actualizarSector(String id, SectorPublico datosNuevos) {
        return firestoreRepository.findById(COLLECTION, id, SectorPublico.class)
                .thenCompose(existente -> {
                    if (existente == null) {
                        return CompletableFuture.failedFuture(
                                new NoSuchElementException("Sector público no encontrado: " + id));
                    }
                    datosNuevos.setId(id);

                    // Si no se envió municipio o coordenadas en edición rápida, conservar los actuales
                    if (datosNuevos.getMunicipio() == null || datosNuevos.getMunicipio().isBlank()) {
                        datosNuevos.setMunicipio(existente.getMunicipio());
                    }
                    if (datosNuevos.getCoordenadas() == null) {
                        datosNuevos.setCoordenadas(existente.getCoordenadas());
                    }
                    if (datosNuevos.getActivo() == null) {
                        datosNuevos.setActivo(existente.getActivo() != null ? existente.getActivo() : true);
                    }
                    if (datosNuevos.getEtiquetas() == null) {
                        datosNuevos.setEtiquetas(existente.getEtiquetas() != null ? existente.getEtiquetas() : new ArrayList<>());
                    }

                    normalizarCampos(datosNuevos);
                    return firestoreRepository.update(COLLECTION, id, datosNuevos);
                });
    }

    public CompletableFuture<Void> eliminarSector(String id) {
        return firestoreRepository.delete(COLLECTION, id);
    }

    public CompletableFuture<SectorPublico> obtenerSectorPorId(String id) {
        return firestoreRepository.findById(COLLECTION, id, SectorPublico.class);
    }

    public CompletableFuture<List<SectorPublico>> obtenerTodosSectores() {
        return firestoreRepository.findAll(COLLECTION, SectorPublico.class);
    }

    private void normalizarCampos(SectorPublico sector) {
        String cat = sector.getCategoria() == null
                ? "mirador"
                : sector.getCategoria().trim().toLowerCase(Locale.ROOT);
        sector.setCategoria(CATEGORIAS_VALIDAS.contains(cat) ? cat : "mirador");

        if (sector.getMunicipio() != null) {
            String keyMun = sector.getMunicipio().trim().toLowerCase(Locale.ROOT);
            String lugarId = MUNICIPIO_A_LUGAR_ID.getOrDefault(keyMun, normalizarTexto(keyMun));
            sector.setLugarId(lugarId);
        }

        if (sector.getImagenes() == null) {
            sector.setImagenes(new ArrayList<>());
        }
        if (sector.getEtiquetas() == null) {
            sector.setEtiquetas(new ArrayList<>());
        }
    }

    private String normalizarTexto(String texto) {
        String normalized = Normalizer.normalize(texto, Normalizer.Form.NFD);
        return normalized.replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]", "");
    }
}