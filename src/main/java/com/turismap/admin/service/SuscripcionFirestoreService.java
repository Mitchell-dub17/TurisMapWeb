package com.turismap.admin.service;

import com.google.cloud.Timestamp;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.QuerySnapshot;
import com.google.firebase.cloud.FirestoreClient;
import com.turismap.admin.model.PlanComercio;
import com.turismap.admin.model.Suscripcion;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;

@Service
public class SuscripcionFirestoreService {

    private static final String COL_SUSCRIPCIONES = "suscripciones";
    private static final String COL_PLANES = "planes_comercio";
    private static final String COL_COMERCIOS = "comercios";
    private static final String COL_USUARIOS = "usuarios";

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

    public List<Suscripcion> listarTodasSuscripciones() throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        QuerySnapshot snap = db.collection(COL_SUSCRIPCIONES).get().get();
        List<Suscripcion> lista = new ArrayList<>();
        for (QueryDocumentSnapshot doc : snap.getDocuments()) {
            lista.add(mapearSuscripcion(doc));
        }
        return lista;
    }

    public Map<String, Object> obtenerDetalleCliente(String uidCliente) throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        Map<String, Object> respuesta = new HashMap<>();

        QuerySnapshot subSnap = db.collection(COL_SUSCRIPCIONES)
                .whereEqualTo("uidCliente", uidCliente)
                .limit(1)
                .get()
                .get();

        if (!subSnap.isEmpty()) {
            respuesta.put("suscripcion", mapearSuscripcion(subSnap.getDocuments().get(0)));
        } else {
            respuesta.put("suscripcion", null);
        }

        QuerySnapshot comSnap = db.collection(COL_COMERCIOS)
                .whereEqualTo("uidPropietario", uidCliente)
                .get()
                .get();

        List<Object> comercios = new ArrayList<>();
        for (QueryDocumentSnapshot doc : comSnap.getDocuments()) {
            Map<String, Object> c = new HashMap<>(doc.getData());
            c.put("id", doc.getId());
            comercios.add(c);
        }
        respuesta.put("comercios", comercios);

        return respuesta;
    }

    public Suscripcion solicitarSuscripcion(Map<String, Object> payload) throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        String uidCliente = String.valueOf(payload.get("uidCliente"));
        String planId = String.valueOf(payload.get("planId"));

        DocumentSnapshot planDoc = db.collection(COL_PLANES).document(planId).get().get();
        if (!planDoc.exists()) {
            throw new IllegalArgumentException("El plan seleccionado no existe: " + planId);
        }

        String nombrePlan = planDoc.getString("nombre");
        double precio = leerDoubleSeguro(planDoc, "precio");
        boolean accesoPanel = Boolean.TRUE.equals(planDoc.getBoolean("accesoPanel"));

        QuerySnapshot existente = db.collection(COL_SUSCRIPCIONES)
                .whereEqualTo("uidCliente", uidCliente)
                .limit(1)
                .get()
                .get();

        Map<String, Object> datos = new HashMap<>();
        datos.put("uidCliente", uidCliente);
        datos.put("nombreCliente", payload.getOrDefault("nombreCliente", "Socio TurisMap"));
        datos.put("correoCliente", payload.getOrDefault("correoCliente", ""));
        datos.put("planId", planId);
        datos.put("nombrePlan", nombrePlan);
        datos.put("precio", precio);
        datos.put("accesoPanel", accesoPanel);
        datos.put("estado", "PENDIENTE_PAGO");
        datos.put("metodoPago", payload.getOrDefault("metodoPago", ""));
        datos.put("referenciaPago", payload.getOrDefault("referenciaPago", ""));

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
        String uidCliente = String.valueOf(payload.get("uidCliente"));
        String planId = String.valueOf(payload.get("planId"));
        String estado = String.valueOf(payload.getOrDefault("estado", "ACTIVA"));
        int dias = Integer.parseInt(String.valueOf(payload.getOrDefault("dias", 30)));

        DocumentSnapshot planDoc = db.collection(COL_PLANES).document(planId).get().get();
        if (!planDoc.exists()) {
            throw new IllegalArgumentException("Plan no encontrado: " + planId);
        }

        double precio = leerDoubleSeguro(planDoc, "precio");
        boolean accesoPanel = Boolean.TRUE.equals(planDoc.getBoolean("accesoPanel"));

        Instant ahora = Instant.now();
        Instant vencimiento = ahora.plus(dias, ChronoUnit.DAYS);

        Map<String, Object> datos = new HashMap<>();
        datos.put("uidCliente", uidCliente);
        datos.put("nombreCliente", payload.getOrDefault("nombreCliente", uidCliente));
        datos.put("correoCliente", payload.getOrDefault("correoCliente", ""));
        datos.put("planId", planId);
        datos.put("nombrePlan", planDoc.getString("nombre"));
        datos.put("precio", precio);
        datos.put("accesoPanel", accesoPanel);
        datos.put("estado", estado);
        datos.put("fechaInicio", Timestamp.ofTimeSecondsAndNanos(ahora.getEpochSecond(), 0));
        datos.put("fechaVencimiento", Timestamp.ofTimeSecondsAndNanos(vencimiento.getEpochSecond(), 0));
        datos.put("historialPagos", new ArrayList<>());

        DocumentReference ref = db.collection(COL_SUSCRIPCIONES).add(datos).get();
        sincronizarPermisosYComercios(uidCliente, "ACTIVA".equals(estado), accesoPanel);

        DocumentSnapshot guardado = ref.get().get();
        return mapearSuscripcion(guardado);
    }

    public void aprobarSuscripcion(String suscripcionId) throws ExecutionException, InterruptedException {
        Firestore db = getDb();
        DocumentReference docRef = db.collection(COL_SUSCRIPCIONES).document(suscripcionId);
        DocumentSnapshot snap = docRef.get().get();

        if (!snap.exists()) {
            throw new IllegalArgumentException("Suscripción no encontrada");
        }

        Instant ahora = Instant.now();
        Instant vencimiento = ahora.plus(30, ChronoUnit.DAYS);
        String fechaHoyTexto = DateTimeFormatter.ofPattern("dd/MM/yyyy")
                .withZone(ZoneId.of("America/El_Salvador"))
                .format(ahora);

        Map<String, Object> registroPago = new HashMap<>();
        registroPago.put("fecha", fechaHoyTexto);
        registroPago.put("planNombre", snap.getString("nombrePlan"));
        registroPago.put("monto", leerDoubleSeguro(snap, "precio"));
        registroPago.put("metodoPago", snap.getString("metodoPago"));
        registroPago.put("referencia", snap.getString("referenciaPago"));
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

    private void sincronizarPermisosYComercios(String uidCliente, boolean activa, boolean accesoPanel)
            throws ExecutionException, InterruptedException {
        if (uidCliente == null || uidCliente.isBlank()) {
            return;
        }
        Firestore db = getDb();

        QuerySnapshot comercios = db.collection(COL_COMERCIOS)
                .whereEqualTo("uidPropietario", uidCliente)
                .get()
                .get();

        for (QueryDocumentSnapshot c : comercios.getDocuments()) {
            c.getReference().update("activo", activa).get();
        }

        DocumentReference userRef = db.collection(COL_USUARIOS).document(uidCliente);
        if (userRef.get().get().exists()) {
            userRef.update("accesoPanel", accesoPanel).get();
        }
    }

    private Suscripcion mapearSuscripcion(DocumentSnapshot doc) {
        String estadoActual = doc.getString("estado");
        if (estadoActual == null) {
            estadoActual = "VENCIDA";
        }

        List<Object> historial = new ArrayList<>();
        Object rawHistorial = doc.get("historialPagos");
        if (rawHistorial instanceof List) {
            historial.addAll((List<?>) rawHistorial);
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