package com.turismap.admin.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SolicitudRegistroComercio {

    private String id;

    // Información Personal del Solicitante
    private String nombreCompleto;
    private String email;
    private String telefono;

    // Información del Negocio / Establecimiento
    private String nombreNegocio;
    private String municipio;
    private String lugarId;
    private String categoria;
    private String direccion;
    private String descripcion;
    private String horario;
    private String sitioWeb;
    private Coordenadas coordenadas;

    // Control de la Solicitud
    private String planId;        // ID del plan: "presencia_basica", "socio_turismap", "socio_premium"
    private String planNombre;    // Nombre del plan para referencia
    private String propietarioUid;
    private String comercioId;
    private String estado;        // PENDIENTE, APROBADO, RECHAZADO, COMERCIO_REGISTRADO, COMERCIO_REGISTRADO_Y_PUBLICADO
    private String motivoRechazo; // Motivo opcional cuando la solicitud es rechazada
    private String fechaRegistro; // Fecha ISO-8601

    public String getLugarId() {
        return lugarId;
    }

    public void setLugarId(String lugarId) {
        this.lugarId = lugarId;
    }

    public String getComercioId() {
        return comercioId;
    }

    public void setComercioId(String comercioId) {
        this.comercioId = comercioId;
    }
}