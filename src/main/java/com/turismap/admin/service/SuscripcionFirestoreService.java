package com.turismap.admin.service;

import com.google.cloud.Timestamp;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.QuerySnapshot;
import com.google.firebase.cloud.FirestoreClient;
import com.turismap.admin.model.NegocioResumen;
import com.turismap.admin.model.PlanComercio;
import com.turismap.admin.model.Suscripcion;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutionException;

@Service
public class SuscripcionFirestoreService {

    private static final String COL_SUSCRIPCIONES = "suscripciones";
    private static final String COL_PLANES = "planes_comercio";
    private static final String COL_COMERCIOS = "comercios";
    private static final String COL_USUARIOS = "usuarios";
    private static final String COL_SOLICITUDES = "solicitudes_comercio";

    private Firestore getDb() {
        return FirestoreClient.getFirestore();
    }

    public List<PlanComercio> listarPlanes() throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        QuerySnapshot snap = db.collection(COL_PLANES).orderBy("orden").get().get();
        List<PlanComercio> planes = new ArrayList<>();

        for (QueryDocumentSnapshot doc : snap.getDocuments()) {
            List<String> listaBeneficios = new ArrayList<>();
            Object rawBeneficios = doc.get("beneficios");
            if (rawBeneficios instanceof List) {
                for (Object item : (List<?>) rawBeneficios) {
                    if (item != null) {
                        listaBeneficios.add(item.toString());
                    }
                }
            }

            Long orden = doc.getLong("orden");

            PlanComercio plan = PlanComercio.builder()
                    .id(doc.getId())
                    .nombre(doc.getString("nombre"))
                    .descripcion(doc.getString("descripcion"))
                    .beneficios(listaBeneficios)
                    .precio(leerDoubleSeguro(doc, "precio"))
                    .moneda(doc.getString("moneda"))
                    .periodicidad(doc.getString("periodicidad"))
                    .orden(orden != null ? orden.intValue() : 0)
                    .activo(Boolean.TRUE.equals(doc.getBoolean("activo")))
                    .accesoPanel(Boolean.TRUE.equals(doc.getBoolean("accesoPanel")))
                    .build();

            planes.add(plan);
        }
        return planes;
    }

    public List<Object> listarClientesDisponibles() throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        QuerySnapshot snap = db.collection(COL_USUARIOS).get().get();
        List<Object> usuarios = new ArrayList<>();

        for (QueryDocumentSnapshot doc : snap.getDocuments()) {
            Map<String, Object> u = new HashMap<>();
            u.put("uid", doc.getId());
            u.put("nombre", obtenerNombreUsuario(doc, doc.getId()));
            u.put("correo", obtenerCorreoUsuario(doc));
            u.put("rol", doc.getString("rol"));
            usuarios.add(u);
        }
        return usuarios;
    }

    public List<Suscripcion> listarTodasSuscripciones() throws ExecutionException, InterruptedException {
        Firestore db = getDb();

        Map<String, PlanComercio> planesMap = new HashMap<>();
        for (PlanComercio p : listarPlanes()) {
            planesMap.put(p.getId(), p);
        }

        Map<String, DocumentSnapshot> usuariosMap = new HashMap<>();
        for (QueryDocumentSnapshot u : db.collection(COL_USUARIOS).get().get().getDocuments()) {
            usuariosMap.put(u.getId(), u);
        }

        Map<String, DocumentSnapshot> solicitudesMap = new HashMap<>();
        for (QueryDocumentSnapshot sol : db.collection(COL_SOLICITUDES).get().get().getDocuments()) {
            String uidSol = extraerUidPropietario(sol);
            if (uidSol != null && !uidSol.isBlank()) {
                solicitudesMap.put(uidSol, sol);
            }
        }

        Map<String, List<QueryDocumentSnapshot>> comerciosPorOwner = new HashMap<>();
        for (QueryDocumentSnapshot c : db.collection(COL_COMERCIOS).get().get().getDocuments()) {
            String ownerKey = extraerUidPropietario(c);
            if (ownerKey == null || ownerKey.isBlank()) {
                ownerKey = "sin_propietario_" + c.getId();
            }
            comerciosPorOwner.computeIfAbsent(ownerKey, k -> new ArrayList<>()).add(c);
        }

        List<Suscripcion> resultado = new ArrayList<>();
        Set<String> ownersYaListados = new HashSet<>();

        for (QueryDocumentSnapshot doc : db.collection(COL_SUSCRIPCIONES).get().get().getDocuments()) {
            Suscripcion sub = mapearSuscripcion(doc);
            String uid = sub.getUidCliente();

            if (uid != null && !uid.isBlank()) {
                ownersYaListados.add(uid);

                DocumentSnapshot userDoc = usuariosMap.get(uid);
                if (userDoc != null) {
                    if (sub.getNombreCliente() == null || sub.getNombreCliente().isBlank() || sub.getNombreCliente().equals(uid)) {
                        sub.setNombreCliente(obtenerNombreUsuario(userDoc, uid));
                    }
                    if (sub.getCorreoCliente() == null || sub.getCorreoCliente().isBlank()) {
                        sub.setCorreoCliente(obtenerCorreoUsuario(userDoc));
                    }
                }

                List<QueryDocumentSnapshot> susComercios = comerciosPorOwner.getOrDefault(uid, new ArrayList<>());
                List<String> nombres = new ArrayList<>();
                List<NegocioResumen> detalles = new ArrayList<>();
                for (QueryDocumentSnapshot c : susComercios) {
                    String nom = c.getString("nombre");
                    nombres.add(nom != null && !nom.isBlank() ? nom : "Comercio");
                    detalles.add(mapearDetalleNegocio(c, sub.getFechaVencimientoTexto(), sub.getDiasRestantes()));
                }
                sub.setCantidadNegocios(nombres.size());
                sub.setNombresNegocios(nombres);
                sub.setDetallesNegocios(detalles);
            }
            resultado.add(sub);
        }

        for (Map.Entry<String, List<QueryDocumentSnapshot>> entry : comerciosPorOwner.entrySet()) {
            String ownerUid = entry.getKey();
            if (ownersYaListados.contains(ownerUid)) {
                continue;
            }
            Suscripcion autoSub = construirSuscripcionDetectada(
                    ownerUid,
                    entry.getValue(),
                    usuariosMap.get(ownerUid),
                    solicitudesMap.get(ownerUid),
                    planesMap
            );
            resultado.add(autoSub);
        }

        return resultado;
    }

    public Map<String, Object> obtenerDetalleCliente(String identificador) throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        Map<String, Object> respuesta = new HashMap<>();
        String uidReal = resolverUidUsuario(identificador);
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("dd/MM/yyyy").withZone(ZoneId.of("America/El_Salvador"));

        Map<String, PlanComercio> planesMap = new HashMap<>();
        Map<String, DocumentSnapshot> planesDocsMap = new HashMap<>();
        for (PlanComercio p : listarPlanes()) {
            planesMap.put(p.getId(), p);
        }
        for (QueryDocumentSnapshot pd : db.collection(COL_PLANES).get().get().getDocuments()) {
            planesDocsMap.put(pd.getId(), pd);
        }

        List<QueryDocumentSnapshot> docsComercios = buscarComerciosDePropietario(db, uidReal);
        List<QueryDocumentSnapshot> docsSolicitudes = buscarSolicitudesDePropietario(db, uidReal);

        // Indexar solicitudes por ID y por nombre normalizado de negocio para cruzar el plan exacto de cada local
        Map<String, QueryDocumentSnapshot> solicitudesPorId = new HashMap<>();
        Map<String, QueryDocumentSnapshot> solicitudesPorNombre = new HashMap<>();
        for (QueryDocumentSnapshot sol : docsSolicitudes) {
            solicitudesPorId.put(sol.getId(), sol);
            String nomSol = normalizarTexto(sol.getString("nombreNegocio"));
            if (!nomSol.isBlank()) {
                solicitudesPorNombre.putIfAbsent(nomSol, sol);
            }
        }

        QuerySnapshot subSnap = db.collection(COL_SUSCRIPCIONES)
                .whereEqualTo("uidCliente", uidReal)
                .limit(1)
                .get()
                .get();

        Suscripcion sub = !subSnap.isEmpty() ? mapearSuscripcion(subSnap.getDocuments().get(0)) : null;

        if (sub == null && !docsComercios.isEmpty()) {
            DocumentSnapshot userDoc = db.collection(COL_USUARIOS).document(uidReal).get().get();
            DocumentSnapshot primeraSol = docsSolicitudes.isEmpty() ? null : docsSolicitudes.get(0);
            sub = construirSuscripcionDetectada(uidReal, docsComercios, userDoc.exists() ? userDoc : null, primeraSol, planesMap);
        }

        String vencSub = sub != null ? sub.getFechaVencimientoTexto() : "Sin definir";
        long diasSub = sub != null && sub.getDiasRestantes() != null ? sub.getDiasRestantes() : 0L;

        List<Object> comercios = new ArrayList<>();
        List<String> nombresComercios = new ArrayList<>();
        List<NegocioResumen> detallesComercios = new ArrayList<>();
        List<Object> historialPorNegocio = new ArrayList<>();
        int comerciosActivos = 0;

        for (int i = 0; i < docsComercios.size(); i++) {
            QueryDocumentSnapshot doc = docsComercios.get(i);
            NegocioResumen resumen = mapearDetalleNegocio(doc, vencSub, diasSub);
            if (Boolean.TRUE.equals(resumen.getActivo())) {
                comerciosActivos++;
            }

            // Buscar solicitud vinculada a este negocio específico
            DocumentSnapshot solVinculada = null;
            String solicitudId = doc.getString("solicitudId");
            if (solicitudId != null && solicitudesPorId.containsKey(solicitudId)) {
                solVinculada = solicitudesPorId.get(solicitudId);
            } else {
                String nomClave = normalizarTexto(resumen.getNombre());
                if (solicitudesPorNombre.containsKey(nomClave)) {
                    solVinculada = solicitudesPorNombre.get(nomClave);
                } else if (i < docsSolicitudes.size()) {
                    solVinculada = docsSolicitudes.get(i);
                }
            }

            // Resolver plan y monto individual de este negocio
            String planNegocioId = extraerPlanId(doc);
            if (planNegocioId == null && solVinculada != null) {
                planNegocioId = extraerPlanId(solVinculada);
            }
            if (planNegocioId == null && sub != null) {
                planNegocioId = sub.getPlanId();
            }

            PlanComercio planObj = planNegocioId != null ? resolverPlanEnCatalogo(planNegocioId, planesMap) : null;
            String nombrePlanNegocio = planObj != null
                    ? planObj.getNombre()
                    : (solVinculada != null && solVinculada.getString("planNombre") != null
                       ? solVinculada.getString("planNombre")
                       : (sub != null && sub.getNombrePlan() != null ? sub.getNombrePlan() : "Plan Comercio"));

            double montoNegocio = planObj != null && planObj.getPrecio() != null
                    ? planObj.getPrecio()
                    : leerPrecioEnDocumento(doc, solVinculada, sub != null && sub.getPrecio() != null ? sub.getPrecio() : 0.0);

            Instant fechaNegocio = extraerFechaBase(doc);
            if (fechaNegocio == null && solVinculada != null) {
                fechaNegocio = extraerFechaBase(solVinculada);
            }
            String fechaTextoNegocio = fechaNegocio != null
                    ? fmt.format(fechaNegocio)
                    : (sub != null && sub.getFechaInicioTexto() != null ? sub.getFechaInicioTexto() : vencSub);

            String metodoNegocio = firstNonBlank(
                    doc.getString("metodoPago"),
                    solVinculada != null ? solVinculada.getString("metodoPago") : null,
                    sub != null ? sub.getMetodoPago() : null,
                    "Asignación de plan"
            );

            String refNegocio = firstNonBlank(
                    doc.getString("referenciaPago"),
                    solVinculada != null ? solVinculada.getString("referenciaPago") : null,
                    "NEG-" + doc.getId().substring(0, Math.min(6, doc.getId().length())).toUpperCase()
            );

            Map<String, Object> registroCobro = new LinkedHashMap<>();
            registroCobro.put("negocioId", doc.getId());
            registroCobro.put("negocioNombre", resumen.getNombre());
            registroCobro.put("fecha", fechaTextoNegocio);
            registroCobro.put("planId", planObj != null ? planObj.getId() : planNegocioId);
            registroCobro.put("planNombre", nombrePlanNegocio);
            registroCobro.put("metodoPago", metodoNegocio);
            registroCobro.put("referencia", refNegocio);
            registroCobro.put("monto", montoNegocio);
            registroCobro.put("estado", Boolean.TRUE.equals(resumen.getActivo()) ? "Aprobado" : "Pendiente");
            historialPorNegocio.add(registroCobro);

            Map<String, Object> c = new HashMap<>(doc.getData());
            c.put("id", doc.getId());
            c.put("nombre", resumen.getNombre());
            c.put("categoria", resumen.getCategoria());
            c.put("municipio", resumen.getMunicipio());
            c.put("direccion", resumen.getDireccion());
            c.put("telefono", resumen.getTelefono());
            c.put("activo", resumen.getActivo());
            c.put("fechaVencimientoTexto", resumen.getFechaVencimientoTexto());
            c.put("diasRestantes", resumen.getDiasRestantes());
            c.put("planId", planObj != null ? planObj.getId() : planNegocioId);
            c.put("planNombre", nombrePlanNegocio);
            c.put("precioPlan", montoNegocio);
            c.put("fechaCobroTexto", fechaTextoNegocio);

            Object imgs = doc.get("imagenUrls");
            if (imgs instanceof List && !((List<?>) imgs).isEmpty()) {
                c.put("imagenPortada", String.valueOf(((List<?>) imgs).get(0)));
            }

            comercios.add(c);
            nombresComercios.add(resumen.getNombre());
            detallesComercios.add(resumen);
        }

        int limiteNegocios = calcularLimiteNegocios(sub, planesDocsMap, comercios.size());

        if (sub != null) {
            sub.setCantidadNegocios(comercios.size());
            sub.setNombresNegocios(nombresComercios);
            sub.setDetallesNegocios(detallesComercios);

            // Combinar los cobros individuales por cada negocio con cualquier renovación extra en historialPagos
            List<Object> historialCombinado = new ArrayList<>(historialPorNegocio);
            if (sub.getHistorialPagos() != null) {
                for (Object item : sub.getHistorialPagos()) {
                    if (item instanceof Map) {
                        Map<?, ?> mapItem = (Map<?, ?>) item;
                        Object negName = mapItem.get("negocioNombre");
                        if (negName != null && !String.valueOf(negName).isBlank()) {
                            boolean yaExiste = historialCombinado.stream().anyMatch(h ->
                                    h instanceof Map
                                            && String.valueOf(negName).equalsIgnoreCase(String.valueOf(((Map<?, ?>) h).get("negocioNombre")))
                                            && String.valueOf(mapItem.get("fecha")).equals(String.valueOf(((Map<?, ?>) h).get("fecha"))));
                            if (!yaExiste) {
                                historialCombinado.add(item);
                            }
                        }
                    }
                }
            }
            if (!historialCombinado.isEmpty()) {
                sub.setHistorialPagos(historialCombinado);
            }
        }

        respuesta.put("suscripcion", sub);
        respuesta.put("uidResuelto", uidReal);
        respuesta.put("comercios", comercios);
        respuesta.put("totalComercios", comercios.size());
        respuesta.put("comerciosActivos", comerciosActivos);
        respuesta.put("limiteNegocios", limiteNegocios);
        return respuesta;
    }

    public void actualizarEstadoComercioIndividual(String comercioId, boolean activo)
            throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        DocumentReference docRef = db.collection(COL_COMERCIOS).document(comercioId);
        DocumentSnapshot snap = docRef.get().get();
        if (!snap.exists()) {
            throw new IllegalArgumentException("Comercio no encontrado: " + comercioId);
        }

        Map<String, Object> updates = new HashMap<>();
        updates.put("activo", activo);
        updates.put("visible", activo);

        if (snap.contains("publicado")) {
            updates.put("publicado", activo);
        }
        if (snap.contains("aprobado")) {
            updates.put("aprobado", activo);
        }

        String estadoActual = snap.getString("estado");
        if (estadoActual != null) {
            if (!activo) {
                if (!"PAUSADO".equalsIgnoreCase(estadoActual)) {
                    updates.put("estadoAnterior", estadoActual);
                }
                updates.put("estado", "PAUSADO");
            } else {
                String restaurar = snap.getString("estadoAnterior");
                if (restaurar == null || restaurar.isBlank() || "PAUSADO".equalsIgnoreCase(restaurar)) {
                    restaurar = detectarEstadoActivoEnColeccion(db);
                }
                updates.put("estado", restaurar);
                updates.put("estadoAnterior", FieldValue.delete());
            }
        }

        docRef.update(updates).get();
    }

    public Suscripcion solicitarSuscripcion(Map<String, Object> payload) throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        String identificador = String.valueOf(payload.get("uidCliente"));
        String uidCliente = resolverUidUsuario(identificador);
        String planId = String.valueOf(payload.get("planId"));

        DocumentSnapshot planDoc = db.collection(COL_PLANES).document(planId).get().get();
        if (!planDoc.exists()) {
            throw new IllegalArgumentException("El plan seleccionado no existe: " + planId);
        }

        QuerySnapshot existente = db.collection(COL_SUSCRIPCIONES)
                .whereEqualTo("uidCliente", uidCliente)
                .limit(1)
                .get()
                .get();

        if (!existente.isEmpty()) {
            DocumentSnapshot subActualDoc = existente.getDocuments().get(0);
            String estadoActual = subActualDoc.getString("estado");
            if ("PENDIENTE_PAGO".equalsIgnoreCase(estadoActual)) {
                throw new IllegalArgumentException("Ya tienes una solicitud de suscripción pendiente de validación.");
            }
            Timestamp vencActual = subActualDoc.getTimestamp("fechaVencimiento");
            if ("ACTIVA".equalsIgnoreCase(estadoActual) && vencActual != null
                    && vencActual.toDate().toInstant().isAfter(Instant.now())) {
                String fechaTxt = DateTimeFormatter.ofPattern("dd/MM/yyyy")
                        .withZone(ZoneId.of("America/El_Salvador"))
                        .format(vencActual.toDate().toInstant());
                throw new IllegalArgumentException("Tu plan actual está vigente hasta el " + fechaTxt
                        + ". Podrás renovarlo o cambiar de plan una vez que finalice su vigencia.");
            }
        }

        String nombreCliente = String.valueOf(payload.getOrDefault("nombreCliente", "Socio TurisMap"));
        String correoCliente = String.valueOf(payload.getOrDefault("correoCliente", ""));
        DocumentSnapshot userDoc = db.collection(COL_USUARIOS).document(uidCliente).get().get();
        if (userDoc.exists()) {
            nombreCliente = obtenerNombreUsuario(userDoc, uidCliente);
            String correoDb = obtenerCorreoUsuario(userDoc);
            if (!correoDb.isBlank()) correoCliente = correoDb;
        }

        String nombrePlan = planDoc.getString("nombre");
        double precio = leerDoubleSeguro(planDoc, "precio");
        if (payload.get("precioFinal") instanceof Number) {
            precio = ((Number) payload.get("precioFinal")).doubleValue();
        }
        boolean accesoPanel = Boolean.TRUE.equals(planDoc.getBoolean("accesoPanel"));

        Map<String, Object> datos = new HashMap<>();
        datos.put("uidCliente", uidCliente);
        datos.put("nombreCliente", nombreCliente);
        datos.put("correoCliente", correoCliente);
        datos.put("planId", planId);
        datos.put("nombrePlan", nombrePlan);
        datos.put("precio", precio);
        datos.put("accesoPanel", accesoPanel);
        datos.put("estado", "PENDIENTE_PAGO");
        datos.put("metodoPago", payload.getOrDefault("metodoPago", ""));
        datos.put("referenciaPago", payload.getOrDefault("referenciaPago", ""));
        datos.put("cicloFacturacion", payload.getOrDefault("ciclo", "mensual"));
        datos.put("fechaSolicitud", Timestamp.now());

        String docId;
        if (!existente.isEmpty()) {
            docId = existente.getDocuments().get(0).getId();
            db.collection(COL_SUSCRIPCIONES).document(docId).update(datos).get();
        } else {
            datos.put("historialPagos", new ArrayList<>());
            DocumentReference nuevaRef = db.collection(COL_SUSCRIPCIONES).add(datos).get();
            docId = nuevaRef.getId();
        }

        DocumentSnapshot guardado = db.collection(COL_SUSCRIPCIONES).document(docId).get().get();
        return mapearSuscripcion(guardado);
    }

    public Suscripcion asignarSuscripcionAdmin(Map<String, Object> payload) throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        String identificador = String.valueOf(payload.get("uidCliente")).trim();
        String uidCliente = resolverUidUsuario(identificador);
        String planId = String.valueOf(payload.get("planId"));
        String estado = String.valueOf(payload.getOrDefault("estado", "ACTIVA"));
        int dias = Integer.parseInt(String.valueOf(payload.getOrDefault("dias", 30)));

        DocumentSnapshot planDoc = db.collection(COL_PLANES).document(planId).get().get();
        if (!planDoc.exists()) {
            throw new IllegalArgumentException("Plan no encontrado: " + planId);
        }

        String nombreCliente = uidCliente;
        String correoCliente = "";
        DocumentSnapshot userDoc = db.collection(COL_USUARIOS).document(uidCliente).get().get();
        if (userDoc.exists()) {
            nombreCliente = obtenerNombreUsuario(userDoc, uidCliente);
            correoCliente = obtenerCorreoUsuario(userDoc);
        }

        String nombrePlan = planDoc.getString("nombre");
        double precio = leerDoubleSeguro(planDoc, "precio");
        boolean accesoPanel = Boolean.TRUE.equals(planDoc.getBoolean("accesoPanel"));

        Instant ahora = Instant.now();
        Instant vencimiento = ahora.plus(dias, ChronoUnit.DAYS);
        String fechaHoyTexto = DateTimeFormatter.ofPattern("dd/MM/yyyy")
                .withZone(ZoneId.of("America/El_Salvador"))
                .format(ahora);

        String metodoPago = String.valueOf(payload.getOrDefault("metodoPago", "Asignación administrativa"));
        String referenciaPago = String.valueOf(payload.getOrDefault("referenciaPago", "ADM-" + (ahora.getEpochSecond() % 1000000)));

        Map<String, Object> datos = new HashMap<>();
        datos.put("uidCliente", uidCliente);
        datos.put("nombreCliente", nombreCliente);
        datos.put("correoCliente", correoCliente);
        datos.put("planId", planId);
        datos.put("nombrePlan", nombrePlan);
        datos.put("precio", precio);
        datos.put("accesoPanel", accesoPanel);
        datos.put("estado", estado);
        datos.put("metodoPago", metodoPago);
        datos.put("referenciaPago", referenciaPago);
        datos.put("fechaInicio", Timestamp.ofTimeSecondsAndNanos(ahora.getEpochSecond(), 0));
        datos.put("fechaVencimiento", Timestamp.ofTimeSecondsAndNanos(vencimiento.getEpochSecond(), 0));

        Map<String, Object> registroPago = null;
        if ("ACTIVA".equalsIgnoreCase(estado)) {
            registroPago = new HashMap<>();
            registroPago.put("fecha", fechaHoyTexto);
            registroPago.put("planNombre", nombrePlan);
            registroPago.put("monto", precio);
            registroPago.put("metodoPago", metodoPago);
            registroPago.put("referencia", referenciaPago);
            registroPago.put("estado", "Aprobado");
        }

        QuerySnapshot existente = db.collection(COL_SUSCRIPCIONES)
                .whereEqualTo("uidCliente", uidCliente)
                .limit(1)
                .get()
                .get();

        String docId;
        if (!existente.isEmpty()) {
            docId = existente.getDocuments().get(0).getId();
            if (registroPago != null) {
                datos.put("historialPagos", FieldValue.arrayUnion(registroPago));
            }
            db.collection(COL_SUSCRIPCIONES).document(docId).update(datos).get();
        } else {
            List<Object> historialInicial = new ArrayList<>();
            if (registroPago != null) {
                historialInicial.add(registroPago);
            }
            datos.put("historialPagos", historialInicial);
            DocumentReference ref = db.collection(COL_SUSCRIPCIONES).add(datos).get();
            docId = ref.getId();
        }

        sincronizarPermisosYComercios(uidCliente, "ACTIVA".equals(estado), accesoPanel);

        DocumentSnapshot guardado = db.collection(COL_SUSCRIPCIONES).document(docId).get().get();
        return mapearSuscripcion(guardado);
    }

    public void aprobarSuscripcion(String suscripcionId) throws ExecutionException, InterruptedException {
        Firestore db = getDb();

        if (suscripcionId != null && suscripcionId.startsWith("auto_")) {
            String uidCliente = suscripcionId.substring("auto_".length());
            String planDetectado = detectarPlanDeCliente(db, uidCliente);
            Map<String, Object> payload = new HashMap<>();
            payload.put("uidCliente", uidCliente);
            payload.put("planId", planDetectado != null ? planDetectado : "socio_turismap");
            payload.put("estado", "ACTIVA");
            payload.put("dias", 30);
            asignarSuscripcionAdmin(payload);
            return;
        }

        DocumentReference docRef = db.collection(COL_SUSCRIPCIONES).document(suscripcionId);
        DocumentSnapshot snap = docRef.get().get();

        if (!snap.exists()) {
            throw new IllegalArgumentException("Suscripción no encontrada");
        }

        String ciclo = snap.getString("cicloFacturacion");
        int diasDuracion = "anual".equalsIgnoreCase(ciclo) ? 365 : 30;

        Instant ahora = Instant.now();
        Instant vencimiento = ahora.plus(diasDuracion, ChronoUnit.DAYS);
        String fechaHoyTexto = DateTimeFormatter.ofPattern("dd/MM/yyyy")
                .withZone(ZoneId.of("America/El_Salvador"))
                .format(ahora);

        String metodo = snap.getString("metodoPago");
        String referencia = snap.getString("referenciaPago");

        Map<String, Object> registroPago = new HashMap<>();
        registroPago.put("fecha", fechaHoyTexto);
        registroPago.put("planNombre", snap.getString("nombrePlan"));
        registroPago.put("monto", leerDoubleSeguro(snap, "precio"));
        registroPago.put("metodoPago", (metodo != null && !metodo.isBlank()) ? metodo : "Transferencia / Comprobante");
        registroPago.put("referencia", (referencia != null && !referencia.isBlank()) ? referencia : "N/A");
        registroPago.put("estado", "Aprobado");

        Map<String, Object> updates = new HashMap<>();
        updates.put("estado", "ACTIVA");
        updates.put("fechaInicio", Timestamp.ofTimeSecondsAndNanos(ahora.getEpochSecond(), 0));
        updates.put("fechaVencimiento", Timestamp.ofTimeSecondsAndNanos(vencimiento.getEpochSecond(), 0));
        updates.put("historialPagos", FieldValue.arrayUnion(registroPago));

        docRef.update(updates).get();

        String uidCliente = snap.getString("uidCliente");
        boolean accesoPanel = Boolean.TRUE.equals(snap.getBoolean("accesoPanel"));
        sincronizarPermisosYComercios(uidCliente, true, accesoPanel);
    }

    public void actualizarEstado(String suscripcionId, String nuevoEstado) throws ExecutionException, InterruptedException {
        Firestore db = getDb();

        if (suscripcionId != null && suscripcionId.startsWith("auto_")) {
            String uidCliente = suscripcionId.substring("auto_".length());
            String planDetectado = detectarPlanDeCliente(db, uidCliente);
            Map<String, Object> payload = new HashMap<>();
            payload.put("uidCliente", uidCliente);
            payload.put("planId", planDetectado != null ? planDetectado : "presencia_basica");
            payload.put("estado", nuevoEstado);
            payload.put("dias", 0);
            asignarSuscripcionAdmin(payload);
            return;
        }

        DocumentReference docRef = db.collection(COL_SUSCRIPCIONES).document(suscripcionId);
        DocumentSnapshot snap = docRef.get().get();
        if (!snap.exists()) {
            return;
        }

        docRef.update("estado", nuevoEstado).get();

        String uidCliente = snap.getString("uidCliente");
        boolean accesoPanel = Boolean.TRUE.equals(snap.getBoolean("accesoPanel"));
        boolean esActiva = "ACTIVA".equalsIgnoreCase(nuevoEstado);
        sincronizarPermisosYComercios(uidCliente, esActiva, esActiva && accesoPanel);
    }

    // =========================================================================
    // MÉTODOS AUXILIARES DE DETECCIÓN, LÍMITES Y NORMALIZACIÓN
    // =========================================================================

    private List<QueryDocumentSnapshot> buscarComerciosDePropietario(Firestore db, String uidReal)
            throws ExecutionException, InterruptedException {
        Map<String, QueryDocumentSnapshot> unicos = new LinkedHashMap<>();
        String[] camposOwner = {"uidPropietario", "propietarioUid", "uidUsuario", "usuarioId"};

        for (String campo : camposOwner) {
            QuerySnapshot snap = db.collection(COL_COMERCIOS)
                    .whereEqualTo(campo, uidReal)
                    .get()
                    .get();
            for (QueryDocumentSnapshot doc : snap.getDocuments()) {
                unicos.putIfAbsent(doc.getId(), doc);
            }
        }
        return new ArrayList<>(unicos.values());
    }

    private List<QueryDocumentSnapshot> buscarSolicitudesDePropietario(Firestore db, String uidReal)
            throws ExecutionException, InterruptedException {
        Map<String, QueryDocumentSnapshot> unicas = new LinkedHashMap<>();
        String[] camposOwner = {"propietarioUid", "uidPropietario", "uidUsuario", "uidCliente"};
        for (String campo : camposOwner) {
            QuerySnapshot snap = db.collection(COL_SOLICITUDES)
                    .whereEqualTo(campo, uidReal)
                    .get()
                    .get();
            for (QueryDocumentSnapshot doc : snap.getDocuments()) {
                unicas.putIfAbsent(doc.getId(), doc);
            }
        }
        return new ArrayList<>(unicas.values());
    }

    private PlanComercio resolverPlanEnCatalogo(String planIdOAlias, Map<String, PlanComercio> planesMap) {
        if (planIdOAlias == null || planIdOAlias.isBlank()) return null;
        if (planesMap.containsKey(planIdOAlias)) {
            return planesMap.get(planIdOAlias);
        }
        String norm = planIdOAlias.trim().toLowerCase(Locale.ROOT);
        for (PlanComercio p : planesMap.values()) {
            if (p.getId() != null && p.getId().toLowerCase(Locale.ROOT).equals(norm)) {
                return p;
            }
            if (p.getNombre() != null && p.getNombre().toLowerCase(Locale.ROOT).contains(norm)) {
                return p;
            }
        }
        if (norm.contains("basic") || norm.contains("básic")) {
            return planesMap.get("presencia_basica");
        }
        if (norm.contains("premium")) {
            return planesMap.get("socio_premium");
        }
        if (norm.contains("socio") || norm.contains("pro")) {
            return planesMap.get("socio_turismap");
        }
        return null;
    }

    private double leerPrecioEnDocumento(DocumentSnapshot doc, DocumentSnapshot sol, double fallback) {
        String[] camposPrecio = {"precio", "precioPlan", "monto", "tarifa"};
        for (String campo : camposPrecio) {
            double val = leerDoubleSeguro(doc, campo);
            if (val > 0) return val;
        }
        if (sol != null) {
            for (String campo : camposPrecio) {
                double val = leerDoubleSeguro(sol, campo);
                if (val > 0) return val;
            }
        }
        return fallback;
    }

    private String normalizarTexto(String texto) {
        return texto == null ? "" : texto.trim().toLowerCase(Locale.ROOT);
    }

    private String firstNonBlank(String... valores) {
        if (valores == null) return "";
        for (String v : valores) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return "";
    }

    private Suscripcion construirSuscripcionDetectada(
            String ownerUid,
            List<QueryDocumentSnapshot> negocios,
            DocumentSnapshot userDoc,
            DocumentSnapshot solDoc,
            Map<String, PlanComercio> planesMap
    ) {
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("dd/MM/yyyy").withZone(ZoneId.of("America/El_Salvador"));
        List<String> nombresNegocios = new ArrayList<>();
        boolean algunPublicado = false;
        String planDetectado = null;
        Instant fechaBaseNegocio = null;

        for (QueryDocumentSnapshot c : negocios) {
            String nom = c.getString("nombre");
            nombresNegocios.add(nom != null && !nom.isBlank() ? nom : "Comercio");

            if (estaDocumentoActivo(c)) {
                algunPublicado = true;
            }
            if (planDetectado == null) {
                planDetectado = extraerPlanId(c);
            }
            Instant fechaDoc = extraerFechaBase(c);
            if (fechaDoc != null && (fechaBaseNegocio == null || fechaDoc.isAfter(fechaBaseNegocio))) {
                fechaBaseNegocio = fechaDoc;
            }
        }

        if (userDoc != null) {
            if (planDetectado == null) {
                planDetectado = extraerPlanId(userDoc);
            }
            if (estaDocumentoActivo(userDoc) && Boolean.TRUE.equals(userDoc.getBoolean("accesoPanel"))) {
                algunPublicado = true;
            }
            if (fechaBaseNegocio == null) {
                fechaBaseNegocio = extraerFechaBase(userDoc);
            }
        }

        if (solDoc != null) {
            if (planDetectado == null) {
                planDetectado = extraerPlanId(solDoc);
            }
            if (fechaBaseNegocio == null) {
                fechaBaseNegocio = extraerFechaBase(solDoc);
            }
        }

        String nombreCliente = userDoc != null
                ? obtenerNombreUsuario(userDoc, ownerUid)
                : (nombresNegocios.isEmpty() ? "Propietario" : "Propietario de " + nombresNegocios.get(0));
        String correoCliente = userDoc != null ? obtenerCorreoUsuario(userDoc) : "";

        PlanComercio planInfo = planDetectado != null ? planesMap.get(planDetectado) : null;
        if (planInfo == null && negocios.size() >= 2) {
            planInfo = planesMap.get("socio_turismap");
            if (planInfo == null) planInfo = planesMap.get("pro");
        }

        String planIdFinal = planInfo != null ? planInfo.getId() : (planDetectado != null ? planDetectado : "sin_plan");
        String nombrePlanFinal = planInfo != null ? planInfo.getNombre() : "Plan Socio Activo";
        double precioFinal = planInfo != null && planInfo.getPrecio() != null ? planInfo.getPrecio() : 0.0;
        boolean accesoPanelFinal = planInfo != null ? Boolean.TRUE.equals(planInfo.getAccesoPanel()) : true;

        String estadoInicial = algunPublicado ? "ACTIVA" : "PENDIENTE_PAGO";
        String estadoVisual = estadoInicial;
        String inicioTexto = null;
        String vencimientoTexto = "Sin fecha";
        long diasRestantes = 0L;

        if (fechaBaseNegocio != null) {
            Instant vencimiento = fechaBaseNegocio.plus(30, ChronoUnit.DAYS);
            inicioTexto = fmt.format(fechaBaseNegocio);
            vencimientoTexto = fmt.format(vencimiento);
            diasRestantes = Math.max(0L, ChronoUnit.DAYS.between(Instant.now(), vencimiento));

            if ("ACTIVA".equals(estadoInicial)) {
                if (diasRestantes == 0) {
                    estadoVisual = "VENCIDA";
                } else if (diasRestantes <= 7) {
                    estadoVisual = "POR_VENCER";
                }
            }
        }

        List<NegocioResumen> detallesNegocios = new ArrayList<>();
        for (QueryDocumentSnapshot c : negocios) {
            detallesNegocios.add(mapearDetalleNegocio(c, vencimientoTexto, diasRestantes));
        }

        return Suscripcion.builder()
                .id("auto_" + ownerUid)
                .uidCliente(ownerUid)
                .nombreCliente(nombreCliente)
                .correoCliente(correoCliente)
                .planId(planIdFinal)
                .nombrePlan(nombrePlanFinal)
                .precio(precioFinal)
                .accesoPanel(accesoPanelFinal)
                .estado(estadoInicial)
                .estadoVisual(estadoVisual)
                .fechaInicioTexto(inicioTexto)
                .fechaVencimientoTexto(vencimientoTexto)
                .diasRestantes(diasRestantes)
                .cantidadNegocios(nombresNegocios.size())
                .nombresNegocios(nombresNegocios)
                .detallesNegocios(detallesNegocios)
                .historialPagos(new ArrayList<>())
                .build();
    }

    private int calcularLimiteNegocios(Suscripcion sub, Map<String, DocumentSnapshot> planesDocsMap, int cantidadActual) {
        if (sub == null) {
            return Math.max(1, cantidadActual);
        }
        String planId = sub.getPlanId() != null ? sub.getPlanId().toLowerCase() : "";
        DocumentSnapshot planDoc = planesDocsMap.get(sub.getPlanId());

        if (planDoc != null) {
            Long lim = planDoc.getLong("limiteNegocios");
            if (lim == null) lim = planDoc.getLong("maxNegocios");
            if (lim != null && lim > 0) {
                return lim.intValue();
            }
        }

        if (planId.contains("premium") || planId.contains("destacado")) {
            return 10;
        }
        if (planId.contains("pro") || planId.contains("socio_turismap")) {
            return Math.max(3, cantidadActual);
        }
        if (planId.contains("basica") || planId.contains("basico")) {
            return Math.max(1, cantidadActual);
        }
        return Math.max(3, cantidadActual);
    }

    private String detectarPlanDeCliente(Firestore db, String uidCliente) throws ExecutionException, InterruptedException {
        List<QueryDocumentSnapshot> comercios = buscarComerciosDePropietario(db, uidCliente);
        for (QueryDocumentSnapshot c : comercios) {
            String p = extraerPlanId(c);
            if (p != null) return p;
        }
        DocumentSnapshot userDoc = db.collection(COL_USUARIOS).document(uidCliente).get().get();
        if (userDoc.exists()) {
            String p = extraerPlanId(userDoc);
            if (p != null) return p;
        }
        return null;
    }

    private String detectarEstadoActivoEnColeccion(Firestore db) throws ExecutionException, InterruptedException {
        QuerySnapshot activos = db.collection(COL_COMERCIOS)
                .whereEqualTo("activo", true)
                .limit(5)
                .get()
                .get();
        for (QueryDocumentSnapshot doc : activos.getDocuments()) {
            String est = doc.getString("estado");
            if (est != null && !est.isBlank() && !"PAUSADO".equalsIgnoreCase(est)) {
                return est;
            }
        }
        return "ACTIVO";
    }

    private boolean estaDocumentoActivo(DocumentSnapshot doc) {
        if (Boolean.FALSE.equals(doc.getBoolean("activo"))
                || Boolean.FALSE.equals(doc.getBoolean("visible"))
                || Boolean.FALSE.equals(doc.getBoolean("publicado"))) {
            return false;
        }
        if (Boolean.TRUE.equals(doc.getBoolean("activo"))
                || Boolean.TRUE.equals(doc.getBoolean("visible"))
                || Boolean.TRUE.equals(doc.getBoolean("publicado"))) {
            return true;
        }
        String estado = doc.getString("estado");
        if (estado != null) {
            String upper = estado.trim().toUpperCase();
            return upper.equals("ACTIVO")
                    || upper.equals("ACTIVA")
                    || upper.equals("APROBADO")
                    || upper.equals("APROBADA")
                    || upper.equals("PUBLICADO");
        }
        return false;
    }

    private Instant extraerFechaBase(DocumentSnapshot doc) {
        String[] camposFecha = {
                "fechaInicio",
                "fechaAprobacion",
                "fechaPublicacion",
                "fechaCreacion",
                "createdAt",
                "fechaRegistro"
        };

        for (String campo : camposFecha) {
            Object val = doc.get(campo);
            if (val instanceof Timestamp) {
                return ((Timestamp) val).toDate().toInstant();
            }
            if (val instanceof Date) {
                return ((Date) val).toInstant();
            }
            if (val instanceof Number) {
                long ms = ((Number) val).longValue();
                if (ms > 0) {
                    return ms < 100000000000L ? Instant.ofEpochSecond(ms) : Instant.ofEpochMilli(ms);
                }
            }
        }

        if (doc.getCreateTime() != null) {
            return doc.getCreateTime().toDate().toInstant();
        }
        return null;
    }

    private String extraerUidPropietario(DocumentSnapshot doc) {
        String[] campos = {"uidPropietario", "propietarioUid", "uidUsuario", "uidCliente", "usuarioId"};
        for (String campo : campos) {
            String val = doc.getString(campo);
            if (val != null && !val.isBlank()) {
                return val.trim();
            }
        }
        return null;
    }

    private String extraerPlanId(DocumentSnapshot doc) {
        String[] campos = {"planId", "plan", "planSolicitado", "planNombre"};
        for (String campo : campos) {
            String val = doc.getString(campo);
            if (val != null && !val.isBlank()) {
                return val.trim();
            }
        }
        return null;
    }

    private String obtenerNombreUsuario(DocumentSnapshot doc, String fallback) {
        String[] campos = {"nombre", "displayName", "nombreCompleto", "usuario"};
        for (String campo : campos) {
            String val = doc.getString(campo);
            if (val != null && !val.isBlank()) {
                return val.trim();
            }
        }
        return fallback;
    }

    private String obtenerCorreoUsuario(DocumentSnapshot doc) {
        String[] campos = {"correo", "email"};
        for (String campo : campos) {
            String val = doc.getString(campo);
            if (val != null && !val.isBlank()) {
                return val.trim();
            }
        }
        return "";
    }

    private String resolverUidUsuario(String identificador) throws ExecutionException, InterruptedException {
        if (identificador == null || !identificador.contains("@")) {
            return identificador;
        }
        Firestore db = getDb();
        QuerySnapshot porCorreo = db.collection(COL_USUARIOS)
                .whereEqualTo("correo", identificador)
                .limit(1)
                .get()
                .get();
        if (!porCorreo.isEmpty()) {
            return porCorreo.getDocuments().get(0).getId();
        }
        QuerySnapshot porEmail = db.collection(COL_USUARIOS)
                .whereEqualTo("email", identificador)
                .limit(1)
                .get()
                .get();
        if (!porEmail.isEmpty()) {
            return porEmail.getDocuments().get(0).getId();
        }
        return identificador;
    }

    private void sincronizarPermisosYComercios(String uidCliente, boolean activa, boolean accesoPanel)
            throws ExecutionException, InterruptedException {
        if (uidCliente == null || uidCliente.isBlank()) {
            return;
        }
        Firestore db = getDb();

        List<QueryDocumentSnapshot> comercios = buscarComerciosDePropietario(db, uidCliente);
        for (QueryDocumentSnapshot c : comercios) {
            Map<String, Object> updates = new HashMap<>();
            updates.put("activo", activa);
            updates.put("visible", activa);
            c.getReference().update(updates).get();
        }

        DocumentReference userRef = db.collection(COL_USUARIOS).document(uidCliente);
        if (userRef.get().get().exists()) {
            userRef.update("accesoPanel", accesoPanel).get();
        }
    }

    private NegocioResumen mapearDetalleNegocio(QueryDocumentSnapshot doc, String vencimientoHeredado, long diasHeredados) {
        String nombre = doc.getString("nombre");
        String categoria = doc.getString("categoriaNombre");
        if (categoria == null || categoria.isBlank()) categoria = doc.getString("categoria");
        if (categoria == null || categoria.isBlank()) categoria = doc.getString("categoriaId");

        String municipio = doc.getString("municipioNombre");
        if (municipio == null || municipio.isBlank()) municipio = doc.getString("municipio");

        String direccion = doc.getString("direccion");
        String telefono = doc.getString("telefono");
        if (telefono == null || telefono.isBlank()) telefono = doc.getString("whatsapp");

        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("dd/MM/yyyy").withZone(ZoneId.of("America/El_Salvador"));
        String fechaVenc = vencimientoHeredado != null ? vencimientoHeredado : "Sin definir";
        long diasRest = diasHeredados;

        Timestamp vencDoc = doc.getTimestamp("fechaVencimiento");
        if (vencDoc != null) {
            Instant finInstant = vencDoc.toDate().toInstant();
            fechaVenc = fmt.format(finInstant);
            diasRest = Math.max(0L, ChronoUnit.DAYS.between(Instant.now(), finInstant));
        }

        return NegocioResumen.builder()
                .id(doc.getId())
                .nombre(nombre != null && !nombre.isBlank() ? nombre : "Comercio sin nombre")
                .categoria(categoria != null && !categoria.isBlank() ? categoria : "Comercio local")
                .municipio(municipio != null && !municipio.isBlank() ? municipio : "Ruta de las Flores")
                .direccion(direccion != null ? direccion : "")
                .telefono(telefono != null ? telefono : "")
                .activo(estaDocumentoActivo(doc))
                .fechaVencimientoTexto(fechaVenc)
                .diasRestantes(diasRest)
                .build();
    }

    private Suscripcion mapearSuscripcion(DocumentSnapshot doc) {
        String estadoActual = doc.getString("estado");
        if (estadoActual == null) {
            estadoActual = "VENCIDA";
        }

        Timestamp ini = doc.getTimestamp("fechaInicio");
        Timestamp venc = doc.getTimestamp("fechaVencimiento");
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("dd/MM/yyyy").withZone(ZoneId.of("America/El_Salvador"));

        String inicioTexto = ini != null ? fmt.format(ini.toDate().toInstant()) : null;
        String vencimientoTexto = "Sin definir";
        long dias = 0L;
        String estadoVisual = estadoActual;

        if (venc != null) {
            Instant finInstant = venc.toDate().toInstant();
            dias = Math.max(0L, ChronoUnit.DAYS.between(Instant.now(), finInstant));
            vencimientoTexto = fmt.format(finInstant);

            if ("ACTIVA".equals(estadoActual) && dias <= 7 && dias > 0) {
                estadoVisual = "POR_VENCER";
            } else if ("ACTIVA".equals(estadoActual) && dias == 0) {
                estadoVisual = "VENCIDA";
            }
        }

        List<Object> historial = new ArrayList<>();
        Object rawHistorial = doc.get("historialPagos");
        if (rawHistorial instanceof List) {
            historial.addAll((List<?>) rawHistorial);
        }

        return Suscripcion.builder()
                .id(doc.getId())
                .uidCliente(doc.getString("uidCliente"))
                .nombreCliente(doc.getString("nombreCliente"))
                .correoCliente(doc.getString("correoCliente"))
                .planId(doc.getString("planId"))
                .nombrePlan(doc.getString("nombrePlan"))
                .precio(leerDoubleSeguro(doc, "precio"))
                .accesoPanel(Boolean.TRUE.equals(doc.getBoolean("accesoPanel")))
                .estado(estadoActual)
                .estadoVisual(estadoVisual)
                .metodoPago(doc.getString("metodoPago"))
                .referenciaPago(doc.getString("referenciaPago"))
                .fechaInicioTexto(inicioTexto)
                .fechaVencimientoTexto(vencimientoTexto)
                .diasRestantes(dias)
                .cantidadNegocios(0)
                .nombresNegocios(new ArrayList<>())
                .detallesNegocios(new ArrayList<>())
                .historialPagos(historial)
                .build();
    }

    private double leerDoubleSeguro(DocumentSnapshot doc, String campo) {
        Object val = doc.get(campo);
        if (val instanceof Number) {
            return ((Number) val).doubleValue();
        }
        return 0.0;
    }
}