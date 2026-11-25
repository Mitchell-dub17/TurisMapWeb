package com.turismap.admin.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NegocioResumen {
    private String id;
    private String nombre;
    private String categoria;
    private String municipio;
    private String direccion;
    private String telefono;
    private Boolean activo;
    private String fechaVencimientoTexto;
    private Long diasRestantes;
}