package com.turismap.admin.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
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
public class SectorPublico {

    private String id;

    @NotBlank(message = "El nombre del sector público es obligatorio")
    private String nombre;

    @NotBlank(message = "La categoría es obligatoria")
    private String categoria; // mirador, montana, cerro, laguna, rio

    @NotBlank(message = "La descripción es obligatoria")
    private String descripcion;

    @NotBlank(message = "El municipio es obligatorio")
    private String municipio;

    private String lugarId; // ataco, apaneca, juayua, salcoatitan, nahuizalco

    @NotNull(message = "Las coordenadas GPS son obligatorias")
    private Coordenadas coordenadas;

    @Builder.Default
    private List<String> imagenes = new ArrayList<>();

    @Builder.Default
    private List<String> etiquetas = new ArrayList<>();

    @Builder.Default
    private Boolean activo = true;
}