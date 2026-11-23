package com.turismap.admin.service;

import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.Transaction;
import com.google.firebase.cloud.FirestoreClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;

@Slf4j
@Service
public class NotificacionService {

    private static final String COLECCION_USUARIOS = "usuarios";
    private static final String SUBCOLECCION_NOTIFICACIONES = "notificaciones";

    private static final String TIPO_SOLICITUD_APROBADA = "solicitud_aprobada";
    private static final String TIPO_SOLICITUD_RECHAZADA = "solicitud_rechazada";

    private static final int MAX_TITULO = 120;
    private static final int MAX_MENSAJE = 500;
    private static final int MAX_ID = 100;
    private static final int MAX_NOMBRE_NEGOCIO = 120;

    private static final String NOMBRE_NEGOCIO_POR_DEFECTO = "Tu negocio";

    private Firestore getFirestore() {
        return FirestoreClient.getFirestore();
    }

    public void notificarSolicitudAprobada(
            Transaction transaction,
            String propietarioUid,
            String solicitudId,
            String nombreNegocio
    ) {
        String nombreLimpio = sanitizarRequerido(nombreNegocio, MAX_NOMBRE_NEGOCIO, NOMBRE_NEGOCIO_POR_DEFECTO);
        String mensaje = "Tu solicitud para " + nombreLimpio + " fue aprobada y está en proceso de publicación.";

        crearNotificacionEnTransaccion(
                transaction,
                propietarioUid,
                TIPO_SOLICITUD_APROBADA,
                "Solicitud aprobada",
                mensaje,
                solicitudId,
                "",
                nombreLimpio
        );
    }

    public void notificarComercioPublicado(
            Transaction transaction,
            String propietarioUid,
            String solicitudId,
            String comercioId,
            String nombreNegocio
    ) {
        String comercioIdLimpio = sanitizar(comercioId, MAX_ID);
        String solicitudIdEfectivo = sanitizar(solicitudId, MAX_ID);
        if (solicitudIdEfectivo.isEmpty()) {
            solicitudIdEfectivo = comercioIdLimpio;
        }
        String nombreLimpio = sanitizarRequerido(nombreNegocio, MAX_NOMBRE_NEGOCIO, NOMBRE_NEGOCIO_POR_DEFECTO);
        String titulo = "Comercio publicado";
        String mensaje = "Tu comercio " + nombreLimpio + " ya fue publicado y es visible en TurisMap.";

        crearNotificacionEnTransaccion(
                transaction,
                propietarioUid,
                TIPO_SOLICITUD_APROBADA,
                titulo,
                mensaje,
                solicitudIdEfectivo,
                comercioIdLimpio,
                nombreLimpio
        );
    }

    public void notificarSolicitudRechazada(
            Transaction transaction,
            String propietarioUid,
            String solicitudId,
            String nombreNegocio,
            String motivoOpcional
    ) {
        String nombreLimpio = sanitizarRequerido(nombreNegocio, MAX_NOMBRE_NEGOCIO, NOMBRE_NEGOCIO_POR_DEFECTO);
        String motivoLimpio = sanitizar(motivoOpcional, MAX_MENSAJE);
        String titulo = "Solicitud rechazada";
        String mensaje = motivoLimpio.isEmpty()
                ? "Tu solicitud para " + nombreLimpio + " fue rechazada."
                : "Tu solicitud para " + nombreLimpio + " fue rechazada. Motivo: " + motivoLimpio;

        crearNotificacionEnTransaccion(
                transaction,
                propietarioUid,
                TIPO_SOLICITUD_RECHAZADA,
                titulo,
                mensaje,
                solicitudId,
                "",
                nombreLimpio
        );
    }

    private void crearNotificacionEnTransaccion(
            Transaction transaction,
            String propietarioUid,
            String tipo,
            String titulo,
            String mensaje,
            String solicitudId,
            String comercioId,
            String nombreNegocio
    ) {
        if (transaction == null) {
            log.warn("Se omitió la notificación ({}) porque la transacción de Firestore es nula.", tipo);
            return;
        }

        String uidLimpio = propietarioUid == null ? "" : propietarioUid.trim();
        if (uidLimpio.isEmpty()) {
            log.warn("Se omitió la notificación ({}) para solicitud {}: propietarioUid nulo o en blanco.",
                    tipo, solicitudId);
            return;
        }

        String solicitudIdLimpio = sanitizar(solicitudId, MAX_ID);
        if (solicitudIdLimpio.isEmpty()) {
            log.warn("Se omitió la notificación ({}) para usuario {}: solicitudId nulo o en blanco.",
                    tipo, uidLimpio);
            return;
        }

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("tipo", tipo);
        data.put("titulo", sanitizar(titulo, MAX_TITULO));
        data.put("mensaje", sanitizar(mensaje, MAX_MENSAJE));
        data.put("solicitudId", solicitudIdLimpio);
        data.put("comercioId", sanitizar(comercioId, MAX_ID));
        data.put("nombreNegocio", sanitizarRequerido(nombreNegocio, MAX_NOMBRE_NEGOCIO, NOMBRE_NEGOCIO_POR_DEFECTO));
        data.put("leida", false);
        data.put("creadaEn", FieldValue.serverTimestamp());

        DocumentReference notifRef = getFirestore()
                .collection(COLECCION_USUARIOS)
                .document(uidLimpio)
                .collection(SUBCOLECCION_NOTIFICACIONES)
                .document();

        transaction.create(notifRef, data);
        log.info("Notificación ({}) encolada en transacción para usuario {} (solicitudId={}, comercioId={})",
                tipo, uidLimpio, solicitudIdLimpio, data.get("comercioId"));
    }

    public String sanitizarMotivo(String motivo) {
        return sanitizar(motivo, MAX_MENSAJE);
    }

    private String sanitizarRequerido(String valor, int maxLongitud, String porDefecto) {
        String limpio = sanitizar(valor, maxLongitud);
        return limpio.isEmpty() ? porDefecto : limpio;
    }

    private String sanitizar(String valor, int maxLongitud) {
        if (valor == null) {
            return "";
        }
        String limpio = valor.trim();
        if (limpio.length() <= maxLongitud) {
            return limpio;
        }
        int corte = maxLongitud;
        if (corte > 0 && Character.isHighSurrogate(limpio.charAt(corte - 1))) {
            corte--;
        }
        return limpio.substring(0, corte);
    }
}
