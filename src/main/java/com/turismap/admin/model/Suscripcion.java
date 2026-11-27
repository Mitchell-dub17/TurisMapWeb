package com.turismap.admin.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Suscripcion {
    private String id;
    private String uidCliente;
    private String nombreCliente;
    private String correoCliente;
    private String planId;
    private String nombrePlan;
    private Double precio;
    private Boolean accesoPanel;
    private String estado;
    private String estadoVisual;
    private String metodoPago;
    private String referenciaPago;
    private String fechaInicioTexto;
    private String fechaVencimientoTexto;
    private Long diasRestantes;
    private Integer cantidadNegocios;

    @Builder.Default
    private List<String> nombresNegocios = new ArrayList<>();

    @Builder.Default
    private List<NegocioResumen> detallesNegocios = new ArrayList<>();

    @Builder.Default
    private List<Object> historialPagos = new ArrayList<>();
}