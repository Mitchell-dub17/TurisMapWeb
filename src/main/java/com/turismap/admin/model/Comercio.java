package com.turismap.admin.model;

import com.google.cloud.Timestamp;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Comercio {
    private String id;
    private String solicitudId;
    private String propietarioUid;
    private String planId;
    private String lugarId;

    @NotBlank(message = "El nombre es obligatorio")
    private String nombre;

    private String descripcion;

    @NotBlank(message = "La categoría es obligatoria")
    private String categoria;

    private String direccion;
    private String telefono;
    private String sitioWeb;
    private String horario;

    // Coordenadas GPS directas para la app móvil y Firestore
    private Double latitud;
    private Double longitud;

    // Mapa auxiliar para compatibilidad con documentos anidados en Firestore
    private Map<String, Object> coordenadas;

    private String estado;

    private Double precioDesde;
    private Double calificacionPromedio;
    private Integer cantidadResenas;

    private List<String> servicios;
    private List<String> imagenUrls;

    private Boolean destacado;

    private Timestamp creadoEn;
    private Timestamp actualizadoEn;

    public String getSolicitudId() {
        return solicitudId;
    }

    public void setSolicitudId(String solicitudId) {
        this.solicitudId = solicitudId;
    }
}