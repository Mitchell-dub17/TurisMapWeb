package com.turismap.admin.service;

import com.google.cloud.Timestamp;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.firebase.cloud.FirestoreClient;
import com.turismap.admin.model.Comercio;
import com.turismap.admin.model.Coordenadas;
import com.turismap.admin.repository.FirestoreRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class ComercioService {

    private final FirestoreRepository firestoreRepository;
    private final NotificacionService notificacionService;
    private static final String COLLECTION = "comercios";
    private static final String SOLICITUDES_COLLECTION = "solicitudes_comercio";

    private String normalizarPlanId(String planId) {
        if (planId == null) return null;
        String limpio = planId.trim();
        if (limpio.isEmpty() || "null".equalsIgnoreCase(limpio) || "undefined".equalsIgnoreCase(limpio)) {
            return null;
        }
        return limpio;
    }

    public CompletableFuture<Comercio> crearComercio(Comercio comercio) {
        String planId = normalizarPlanId(comercio.getPlanId());
        if (planId == null || planId.isBlank()) {
            return CompletableFuture.failedFuture(
                    new IllegalArgumentException("Selecciona un plan válido para el comercio."));
        }
        comercio.setPlanId(planId);
        prepararComercio(comercio);
        return firestoreRepository.create(COLLECTION, comercio.getId(), comercio);
    }

    public CompletableFuture<Comercio> crearComercioDesdeSolicitud(Comercio comercio, String solicitudId) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                prepararComercio(comercio);
                comercio.setSolicitudId(solicitudId);

                Firestore firestore = FirestoreClient.getFirestore();
                DocumentReference solicitudRef = firestore.collection(SOLICITUDES_COLLECTION).document(solicitudId);
                DocumentReference comercioRef = firestore.collection(COLLECTION).document(comercio.getId());

                return firestore.runTransaction(transaction -> {
                    DocumentSnapshot solicitud = transaction.get(solicitudRef).get();
                    if (!solicitud.exists()) {
                        throw new IllegalArgumentException("La solicitud indicada no existe.");
                    }

                    String estado = solicitud.getString("estado");
                    String comercioIdExistente = solicitud.getString("comercioId");
                    String propietarioUid = solicitud.getString("propietarioUid");
                    String planId = solicitud.getString("planId");
                    String nombreSolicitud = solicitud.getString("nombreNegocio");
                    if (propietarioUid == null || propietarioUid.isBlank()
                            || planId == null || planId.isBlank()
                            || "null".equalsIgnoreCase(planId)
                            || "undefined".equalsIgnoreCase(planId)) {
                        throw new IllegalStateException(
                                "La solicitud no tiene un propietario o un plan válido; corrige la solicitud antes de registrarla.");
                    }

                    // Rescatar coordenadas y lugarId de la solicitud si no vienen en comercio
                    if (comercio.getLatitud() == null || comercio.getLongitud() == null
                            || comercio.getLatitud() == 0.0 || comercio.getLongitud() == 0.0) {
                        Double latSol = solicitud.getDouble("latitud");
                        Double lngSol = solicitud.getDouble("longitud");
                        if (latSol == null || lngSol == null) {
                            Object coordsObj = solicitud.get("coordenadas");
                            if (coordsObj instanceof Map<?, ?> coordsMap) {
                                latSol = valorDouble(coordsMap.get("latitud"));
                                lngSol = valorDouble(coordsMap.get("longitud"));
                            }
                        }
                        if (latSol != null && lngSol != null) {
                            comercio.setLatitud(latSol);
                            comercio.setLongitud(lngSol);
                            comercio.setCoordenadas(new Coordenadas(latSol, lngSol));
                        }
                    }

                    if (comercio.getLugarId() == null || comercio.getLugarId().isBlank()) {
                        String lugarIdSol = solicitud.getString("lugarId");
                        if (lugarIdSol != null && !lugarIdSol.isBlank()) {
                            comercio.setLugarId(lugarIdSol);
                        }
                    }

                    if (comercioIdExistente != null && !comercioIdExistente.isBlank()) {
                        DocumentReference existenteRef =
                                firestore.collection(COLLECTION).document(comercioIdExistente);
                        DocumentSnapshot comercioExistente = transaction.get(existenteRef).get();
                        if (!comercioExistente.exists()) {
                            throw new IllegalStateException(
                                    "La solicitud ya figura registrada, pero el comercio vinculado no existe.");
                        }
                        String estadoComercioExistente = comercioExistente.getString("estado");
                        transaction.update(solicitudRef, Map.of(
                                "estado", estadoSolicitud(estadoComercioExistente),
                                "comercioId", comercioExistente.getId()
                        ));
                        Comercio resultado = mapearComercio(comercioExistente);
                        if (resultado != null) {
                            resultado.setId(comercioExistente.getId());
                        }
                        if ("publicado".equalsIgnoreCase(estadoComercioExistente)
                                && !"COMERCIO_REGISTRADO_Y_PUBLICADO".equalsIgnoreCase(estado)) {
                            notificacionService.notificarComercioPublicado(
                                    transaction,
                                    propietarioUid,
                                    solicitudId,
                                    comercioExistente.getId(),
                                    resolverNombreNegocio(
                                            resultado != null ? resultado.getNombre() : null,
                                            nombreSolicitud,
                                            comercio.getNombre()
                                    )
                            );
                        }
                        return resultado;
                    }

                    if (!"APROBADO".equalsIgnoreCase(estado)
                            && !"COMERCIO_REGISTRADO".equalsIgnoreCase(estado)
                            && !"COMERCIO_REGISTRADO_Y_PUBLICADO".equalsIgnoreCase(estado)) {
                        throw new IllegalStateException("Solo se pueden registrar solicitudes aprobadas.");
                    }

                    var comerciosPropietario = firestore.collection(COLLECTION)
                            .whereEqualTo("propietarioUid", propietarioUid);
                    List<? extends DocumentSnapshot> coincidencias = transaction.get(comerciosPropietario).get().getDocuments()
                            .stream()
                            .filter(documento -> mismoNombre(
                                    encontrarCampo(documento.getData(), "nombre"),
                                    comercio.getNombre()))
                            .toList();
                    if (coincidencias.size() > 1) {
                        throw new IllegalStateException(
                                "Ya existen varios comercios con este nombre para el propietario. Resuelve los duplicados existentes antes de vincular la solicitud.");
                    }
                    if (coincidencias.size() == 1) {
                        DocumentSnapshot existente = coincidencias.get(0);
                        String solicitudVinculada = existente.getString("solicitudId");
                        if (solicitudVinculada != null && !solicitudVinculada.isBlank()
                                && !solicitudId.equals(solicitudVinculada)) {
                            throw new IllegalStateException(
                                    "Ya existe un comercio con este nombre vinculado a otra solicitud; no se creó un duplicado.");
                        }
                        DocumentReference existenteRef = existente.getReference();
                        String estadoExistente = existente.getString("estado");
                        transaction.update(existenteRef, Map.of(
                                "solicitudId", solicitudId,
                                "planId", planId
                        ));
                        transaction.update(solicitudRef, Map.of(
                                "estado", estadoSolicitud(estadoExistente),
                                "comercioId", existente.getId()
                        ));
                        Comercio resultado = mapearComercio(existente);
                        if (resultado != null) {
                            resultado.setId(existente.getId());
                            resultado.setSolicitudId(solicitudId);
                            resultado.setPlanId(planId);
                        }
                        if ("publicado".equalsIgnoreCase(estadoExistente)
                                && !"COMERCIO_REGISTRADO_Y_PUBLICADO".equalsIgnoreCase(estado)) {
                            notificacionService.notificarComercioPublicado(
                                    transaction,
                                    propietarioUid,
                                    solicitudId,
                                    existente.getId(),
                                    resolverNombreNegocio(
                                            resultado != null ? resultado.getNombre() : null,
                                            nombreSolicitud,
                                            comercio.getNombre()
                                    )
                            );
                        }
                        return resultado;
                    }
                    if ("COMERCIO_REGISTRADO".equalsIgnoreCase(estado)
                            || "COMERCIO_REGISTRADO_Y_PUBLICADO".equalsIgnoreCase(estado)) {
                        throw new IllegalStateException(
                                "La solicitud ya figura registrada, pero no se encontró un comercio único para vincular. Revisa los registros existentes antes de crear otro.");
                    }

                    comercio.setPropietarioUid(propietarioUid);
                    comercio.setPlanId(planId);
                    transaction.create(comercioRef, comercio);
                    transaction.update(solicitudRef, Map.of(
                            "estado", estadoSolicitud(comercio.getEstado()),
                            "comercioId", comercio.getId()
                    ));
                    if ("publicado".equalsIgnoreCase(comercio.getEstado())) {
                        notificacionService.notificarComercioPublicado(
                                transaction,
                                propietarioUid,
                                solicitudId,
                                comercio.getId(),
                                resolverNombreNegocio(comercio.getNombre(), nombreSolicitud)
                        );
                    }
                    return comercio;
                }).get();
            } catch (Exception e) {
                Throwable cause = e instanceof java.util.concurrent.ExecutionException && e.getCause() != null
                        ? e.getCause()
                        : e;
                if (cause instanceof RuntimeException runtimeException) {
                    throw runtimeException;
                }
                throw new CompletionException(cause);
            }
        });
    }

    private boolean mismoNombre(String nombreExistente, String nombreNuevo) {
        return nombreExistente != null && nombreNuevo != null
                && nombreExistente.trim().equalsIgnoreCase(nombreNuevo.trim());
    }

    private String estadoSolicitud(String estadoComercio) {
        return "publicado".equalsIgnoreCase(estadoComercio)
                ? "COMERCIO_REGISTRADO_Y_PUBLICADO"
                : "COMERCIO_REGISTRADO";
    }

    private String resolverNombreNegocio(String... candidatos) {
        if (candidatos == null) {
            return "";
        }
        for (String candidato : candidatos) {
            if (candidato != null && !candidato.isBlank()) {
                return candidato.trim();
            }
        }
        return "";
    }

    private void prepararComercio(Comercio comercio) {
        if (comercio.getId() == null || comercio.getId().isEmpty()) {
            comercio.setId(UUID.randomUUID().toString());
        }
        if (comercio.getEstado() == null || comercio.getEstado().isEmpty()) {
            comercio.setEstado("pendiente");
        }
        if (comercio.getCreadoEn() == null) {
            comercio.setCreadoEn(Timestamp.now());
        }
        if (comercio.getActualizadoEn() == null) {
            comercio.setActualizadoEn(Timestamp.now());
        }
        comercio.setPlanId(normalizarPlanId(comercio.getPlanId()));

        // Sincronización bidireccional entre coordenadas planas y el mapa anidado
        if (comercio.getLatitud() != null && comercio.getLongitud() != null
                && comercio.getLatitud() != 0.0 && comercio.getLongitud() != 0.0) {
            comercio.setCoordenadas(new Coordenadas(comercio.getLatitud(), comercio.getLongitud()));
        } else if (comercio.getCoordenadas() != null) {
            Double lat = valorDouble(comercio.getCoordenadas().getLatitud());
            Double lng = valorDouble(comercio.getCoordenadas().getLongitud());
            if (lat != null && lng != null) {
                comercio.setLatitud(lat);
                comercio.setLongitud(lng);
            }
        }
    }

    public CompletableFuture<Comercio> actualizarComercio(String id, Comercio comercio) {
        return firestoreRepository.findById(COLLECTION, id, Comercio.class)
                .thenCompose(existente -> {
                    if (existente == null) {
                        return CompletableFuture.failedFuture(
                                new NoSuchElementException("Comercio no encontrado: " + id));
                    }

                    comercio.setCreadoEn(existente.getCreadoEn());
                    if (comercio.getEstado() == null) {
                        comercio.setEstado(existente.getEstado());
                    }
                    if (comercio.getDestacado() == null) {
                        comercio.setDestacado(existente.getDestacado());
                    }
                    if (comercio.getSolicitudId() == null) {
                        comercio.setSolicitudId(existente.getSolicitudId());
                    }
                    if (comercio.getLugarId() == null || comercio.getLugarId().isBlank()) {
                        comercio.setLugarId(existente.getLugarId());
                    }

                    // Preservar coordenadas GPS si la petición no incluye valores nuevos
                    if (comercio.getLatitud() == null || comercio.getLongitud() == null
                            || comercio.getLatitud() == 0.0 || comercio.getLongitud() == 0.0) {
                        if (comercio.getCoordenadas() == null
                                || comercio.getCoordenadas().getLatitud() == null
                                || comercio.getCoordenadas().getLongitud() == null) {
                            comercio.setLatitud(existente.getLatitud());
                            comercio.setLongitud(existente.getLongitud());
                            comercio.setCoordenadas(existente.getCoordenadas());
                        }
                    }

                    String planNormalizado = normalizarPlanId(comercio.getPlanId());
                    if (planNormalizado == null) {
                        comercio.setPlanId(existente.getPlanId());
                    } else {
                        comercio.setPlanId(planNormalizado);
                    }

                    comercio.setId(id);
                    comercio.setActualizadoEn(Timestamp.now());
                    prepararComercio(comercio);
                    return firestoreRepository.update(COLLECTION, id, comercio);
                });
    }

    public CompletableFuture<Comercio> publicarComercio(String id) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                Firestore firestore = FirestoreClient.getFirestore();
                DocumentReference comercioRef = firestore.collection(COLLECTION).document(id);
                return firestore.runTransaction(transaction -> {
                    DocumentSnapshot documento = transaction.get(comercioRef).get();
                    if (!documento.exists()) {
                        throw new IllegalArgumentException("Comercio no encontrado");
                    }

                    Comercio comercio = mapearComercio(documento);
                    if (comercio == null) {
                        throw new IllegalStateException("No se pudieron leer los datos del comercio.");
                    }
                    String estadoAnterior = comercio.getEstado();
                    boolean yaEstabaPublicado = "publicado".equalsIgnoreCase(estadoAnterior);
                    comercio.setId(documento.getId());
                    comercio.setEstado("publicado");
                    comercio.setActualizadoEn(Timestamp.now());

                    String solicitudId = encontrarCampo(documento.getData(), "solicitudId");
                    List<? extends DocumentSnapshot> solicitudesVinculadas;
                    if (solicitudId != null && !solicitudId.isBlank()) {
                        DocumentReference solicitudRef =
                                firestore.collection(SOLICITUDES_COLLECTION).document(solicitudId);
                        DocumentSnapshot solicitud = transaction.get(solicitudRef).get();
                        solicitudesVinculadas = solicitud.exists()
                                ? List.of(solicitud)
                                : transaction.get(firestore.collection(SOLICITUDES_COLLECTION)
                                                  .whereEqualTo("comercioId", documento.getId())).get().getDocuments();
                    } else {
                        solicitudesVinculadas = transaction.get(firestore.collection(SOLICITUDES_COLLECTION)
                                .whereEqualTo("comercioId", documento.getId())).get().getDocuments();
                    }

                    transaction.update(comercioRef, Map.of(
                            "estado", "publicado",
                            "actualizadoEn", comercio.getActualizadoEn()
                    ));
                    for (DocumentSnapshot solicitud : solicitudesVinculadas) {
                        transaction.update(solicitud.getReference(), Map.of(
                                "estado", "COMERCIO_REGISTRADO_Y_PUBLICADO",
                                "comercioId", documento.getId()
                        ));
                    }
                    if (!yaEstabaPublicado) {
                        String propietarioUidNotificacion = comercio.getPropietarioUid();
                        if ((propietarioUidNotificacion == null || propietarioUidNotificacion.isBlank())
                                && !solicitudesVinculadas.isEmpty()) {
                            propietarioUidNotificacion = solicitudesVinculadas.get(0).getString("propietarioUid");
                        }
                        String solicitudIdNotificacion = solicitudId;
                        if ((solicitudIdNotificacion == null || solicitudIdNotificacion.isBlank())
                                && !solicitudesVinculadas.isEmpty()) {
                            solicitudIdNotificacion = solicitudesVinculadas.get(0).getId();
                        }
                        if (solicitudIdNotificacion == null || solicitudIdNotificacion.isBlank()) {
                            solicitudIdNotificacion = documento.getId();
                        }
                        String nombreComercio = resolverNombreNegocio(
                                comercio.getNombre(),
                                solicitudesVinculadas.isEmpty()
                                        ? null
                                        : solicitudesVinculadas.get(0).getString("nombreNegocio")
                        );
                        notificacionService.notificarComercioPublicado(
                                transaction,
                                propietarioUidNotificacion,
                                solicitudIdNotificacion,
                                documento.getId(),
                                nombreComercio
                        );
                    }
                    if (solicitudesVinculadas.isEmpty()) {
                        log.info("Comercio {} publicado sin solicitud vinculada; no se actualizó ninguna solicitud", id);
                    }
                    return comercio;
                }).get();
            } catch (Exception e) {
                Throwable cause = e instanceof java.util.concurrent.ExecutionException && e.getCause() != null
                        ? e.getCause()
                        : e;
                if (cause instanceof RuntimeException runtimeException) {
                    throw runtimeException;
                }
                throw new CompletionException(cause);
            }
        });
    }

    public CompletableFuture<Comercio> destacarComercio(String id, boolean destacado) {
        return firestoreRepository.findById(COLLECTION, id, Comercio.class)
                .thenCompose(comercio -> {
                    if (comercio == null) {
                        return CompletableFuture.failedFuture(new RuntimeException("Comercio no encontrado"));
                    }
                    comercio.setDestacado(destacado);
                    comercio.setActualizadoEn(Timestamp.now());
                    return firestoreRepository.update(COLLECTION, id, comercio);
                });
    }

    public CompletableFuture<Void> eliminarComercio(String id) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                Firestore firestore = FirestoreClient.getFirestore();
                DocumentReference comercioRef = firestore.collection(COLLECTION).document(id);

                firestore.runTransaction(transaction -> {
                    DocumentSnapshot comercioDoc = transaction.get(comercioRef).get();
                    if (!comercioDoc.exists()) {
                        return null;
                    }

                    String solicitudId = encontrarCampo(comercioDoc.getData(), "solicitudId");
                    List<DocumentReference> solicitudesADesvincular = new ArrayList<>();

                    if (solicitudId != null && !solicitudId.isBlank()) {
                        DocumentReference solicitudRef =
                                firestore.collection(SOLICITUDES_COLLECTION).document(solicitudId);
                        DocumentSnapshot solicitudDoc = transaction.get(solicitudRef).get();
                        if (solicitudDoc.exists()) {
                            solicitudesADesvincular.add(solicitudRef);
                        }
                    }

                    List<QueryDocumentSnapshot> vinculadasPorComercio = transaction.get(
                            firestore.collection(SOLICITUDES_COLLECTION).whereEqualTo("comercioId", id)
                    ).get().getDocuments();
                    for (DocumentSnapshot solDoc : vinculadasPorComercio) {
                        boolean yaAgregada = solicitudesADesvincular.stream()
                                .anyMatch(ref -> ref.getId().equals(solDoc.getId()));
                        if (!yaAgregada) {
                            solicitudesADesvincular.add(solDoc.getReference());
                        }
                    }

                    for (DocumentReference solRef : solicitudesADesvincular) {
                        Map<String, Object> updates = new LinkedHashMap<>();
                        updates.put("comercioId", FieldValue.delete());
                        updates.put("estado", "APROBADO");
                        transaction.update(solRef, updates);
                    }

                    transaction.delete(comercioRef);
                    return null;
                }).get();

                log.info("Comercio {} eliminado y solicitudes vinculadas actualizadas", id);
                return null;
            } catch (Exception e) {
                if (e instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                Throwable cause = e instanceof java.util.concurrent.ExecutionException && e.getCause() != null
                        ? e.getCause()
                        : e;
                if (cause instanceof RuntimeException runtimeException) {
                    throw runtimeException;
                }
                throw new CompletionException(cause);
            }
        });
    }

    public CompletableFuture<Comercio> obtenerComercioPorId(String id) {
        return firestoreRepository.findById(COLLECTION, id, Comercio.class);
    }

    public CompletableFuture<List<Comercio>> obtenerTodosComercios() {
        return firestoreRepository.findAll(COLLECTION, Comercio.class);
    }

    public CompletableFuture<List<Comercio>> obtenerComerciosPorEstado(String estado) {
        return firestoreRepository.findByField(COLLECTION, "estado", estado, Comercio.class);
    }

    public CompletableFuture<List<Comercio>> obtenerComerciosPorPropietario(String propietarioUid) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                var coleccion = FirestoreClient.getFirestore().collection(COLLECTION);
                var documentosRaiz = coleccion.whereEqualTo("propietarioUid", propietarioUid).get().get();

                Map<String, Comercio> comerciosPorId = new LinkedHashMap<>();
                documentosRaiz.getDocuments().forEach(documento -> {
                    Comercio mapeado = mapearComercio(documento);
                    if (mapeado != null) {
                        comerciosPorId.put(documento.getId(), mapeado);
                    }
                });

                int coincidenciasLegadas = 0;
                try {
                    var solicitudes = FirestoreClient.getFirestore()
                            .collection(SOLICITUDES_COLLECTION)
                            .whereEqualTo("propietarioUid", propietarioUid)
                            .get()
                            .get();
                    for (QueryDocumentSnapshot solicitud : solicitudes.getDocuments()) {
                        String comercioId = solicitud.getString("comercioId");
                        if (comercioId == null || comercioId.isBlank() || comerciosPorId.containsKey(comercioId)) {
                            continue;
                        }
                        var documentoComercio = coleccion.document(comercioId).get().get();
                        if (documentoComercio.exists()) {
                            Comercio comercio = mapearComercio(documentoComercio);
                            if (comercio != null) {
                                // La solicitud se consultó por el UID autenticado y es la relación propietaria.
                                comercio.setPropietarioUid(propietarioUid);
                                comerciosPorId.put(comercioId, comercio);
                                coincidenciasLegadas++;
                            }
                        }
                    }
                } catch (Exception e) {
                    log.warn("No se pudieron resolver comercios desde las solicitudes del propietario", e);
                }

                if (comerciosPorId.isEmpty()) {
                    var documentos = coleccion.get().get();
                    documentos.getDocuments().stream()
                            .filter(documento -> propietarioUid.equals(encontrarPropietarioUid(documento.getData())))
                            .forEach(documento -> {
                                Comercio mapeado = mapearComercio(documento);
                                if (mapeado != null) {
                                    comerciosPorId.put(documento.getId(), mapeado);
                                }
                            });
                    log.info("Consulta compatible de comercios: se encontraron {} documentos asociados",
                            comerciosPorId.size());
                }

                List<Comercio> comercios = new ArrayList<>(comerciosPorId.values());
                log.info("Portal de cliente: {} comercios asociados ({} en raíz, {} en mapa legado)",
                        comercios.size(), documentosRaiz.size(), coincidenciasLegadas);
                return comercios;
            } catch (Exception e) {
                log.error("Error al consultar comercios asociados al propietario autenticado", e);
                throw new CompletionException(e);
            }
        });
    }

    private Comercio mapearComercio(DocumentSnapshot documento) {
        if (documento == null || !documento.exists()) {
            return null;
        }
        Map<String, Object> rawData = documento.getData();
        if (rawData == null) {
            return null;
        }
        Map<String, Object> datos = new LinkedHashMap<>(rawData);
        for (Object valor : new ArrayList<>(datos.values())) {
            if (valor instanceof Map<?, ?> mapaAnidado) {
                mapaAnidado.forEach((clave, valorAnidado) -> {
                    if (clave instanceof String nombreCampo) {
                        datos.putIfAbsent(nombreCampo, valorAnidado);
                    }
                });
            }
        }

        Comercio comercio = new Comercio();
        comercio.setId(documento.getId());
        comercio.setSolicitudId(valorString(datos.get("solicitudId")));
        comercio.setPropietarioUid(valorString(datos.get("propietarioUid")));
        comercio.setPlanId(valorString(datos.get("planId")));
        comercio.setLugarId(valorString(datos.get("lugarId")));
        comercio.setNombre(valorString(datos.get("nombre")));
        comercio.setDescripcion(valorString(datos.get("descripcion")));
        comercio.setCategoria(valorString(datos.get("categoria")));
        comercio.setDireccion(valorString(datos.get("direccion")));
        comercio.setTelefono(valorString(datos.get("telefono")));
        comercio.setSitioWeb(valorString(datos.get("sitioWeb")));
        comercio.setHorario(valorString(datos.get("horario")));
        comercio.setEstado(valorString(datos.get("estado")));
        comercio.setPrecioDesde(valorDouble(datos.get("precioDesde")));
        comercio.setCalificacionPromedio(valorDouble(datos.get("calificacionPromedio")));
        comercio.setCantidadResenas(valorInteger(datos.get("cantidadResenas")));
        comercio.setDestacado(datos.get("destacado") instanceof Boolean destacado ? destacado : null);
        comercio.setCreadoEn(datos.get("creadoEn") instanceof Timestamp timestamp ? timestamp : null);
        comercio.setActualizadoEn(datos.get("actualizadoEn") instanceof Timestamp timestamp ? timestamp : null);
        comercio.setServicios(listaStrings(datos.get("servicios")));
        comercio.setImagenUrls(listaStrings(datos.get("imagenUrls")));

        // Mapear coordenadas soportando formato anidado (coordenadas.{latitud, longitud}) y plano (latitud/longitud)
        Double latitudPlana = valorDouble(datos.get("latitud"));
        Double longitudPlana = valorDouble(datos.get("longitud"));
        Double latitudAnidada = null;
        Double longitudAnidada = null;

        Object coordenadasObj = datos.get("coordenadas");
        if (coordenadasObj instanceof Map<?, ?> mapaCoordenadas) {
            latitudAnidada = valorDouble(mapaCoordenadas.get("latitud"));
            longitudAnidada = valorDouble(mapaCoordenadas.get("longitud"));
        }

        Double latitudFinal = latitudAnidada != null ? latitudAnidada : latitudPlana;
        Double longitudFinal = longitudAnidada != null ? longitudAnidada : longitudPlana;
        if (latitudFinal != null || longitudFinal != null) {
            comercio.setLatitud(latitudFinal);
            comercio.setLongitud(longitudFinal);
            comercio.setCoordenadas(Coordenadas.builder()
                    .latitud(latitudFinal)
                    .longitud(longitudFinal)
                    .build());
        }

        return comercio;
    }

    private String encontrarPropietarioUid(Object valor) {
        if (!(valor instanceof Map<?, ?> mapa)) {
            return null;
        }
        Object propietarioUid = mapa.get("propietarioUid");
        if (propietarioUid instanceof String uid && !uid.isBlank()) {
            return uid;
        }
        for (Object valorAnidado : mapa.values()) {
            String uidAnidado = encontrarPropietarioUid(valorAnidado);
            if (uidAnidado != null) {
                return uidAnidado;
            }
        }
        return null;
    }

    private String encontrarPropietarioUid(Map<String, Object> datos) {
        if (datos == null) {
            return null;
        }
        Object propietarioUid = datos.get("propietarioUid");
        if (propietarioUid instanceof String uid && !uid.isBlank()) {
            return uid;
        }
        return encontrarPropietarioUid((Object) datos);
    }

    private String encontrarCampo(Map<String, Object> datos, String campo) {
        if (datos == null) {
            return null;
        }
        Object valor = datos.get(campo);
        if (valor instanceof String texto && !texto.isBlank()) {
            return texto;
        }
        for (Object valorAnidado : datos.values()) {
            if (valorAnidado instanceof Map<?, ?> mapa) {
                Map<String, Object> mapaTexto = new LinkedHashMap<>();
                mapa.forEach((clave, item) -> {
                    if (clave instanceof String nombre) {
                        mapaTexto.put(nombre, item);
                    }
                });
                String encontrado = encontrarCampo(mapaTexto, campo);
                if (encontrado != null) {
                    return encontrado;
                }
            }
        }
        return null;
    }

    private String valorString(Object valor) {
        return valor instanceof String texto ? texto : null;
    }

    private Double valorDouble(Object valor) {
        return valor instanceof Number numero ? numero.doubleValue() : null;
    }

    private Integer valorInteger(Object valor) {
        return valor instanceof Number numero ? numero.intValue() : null;
    }

    private List<String> listaStrings(Object valor) {
        if (!(valor instanceof List<?> elementos)) {
            return List.of();
        }
        return elementos.stream()
                .filter(String.class::isInstance)
                .map(String.class::cast)
                .collect(java.util.stream.Collectors.toList());
    }
    public CompletableFuture<List<Comercio>> obtenerComerciosPorLugar(String lugarId) {
        return firestoreRepository.findByField(COLLECTION, "lugarId", lugarId, Comercio.class);
    }

    public CompletableFuture<List<Comercio>> obtenerComerciosPublicados() {
        return firestoreRepository.findByField(COLLECTION, "estado", "publicado", Comercio.class);
    }

    public CompletableFuture<List<Comercio>> obtenerComerciosDestacados() {
        return firestoreRepository.findByField(COLLECTION, "destacado", true, Comercio.class);
    }
}