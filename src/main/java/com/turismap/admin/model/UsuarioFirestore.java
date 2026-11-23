package com.turismap.admin.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UsuarioFirestore {

    private String id;
    private String nombre;
    private String email;
    @JsonIgnore
    private String password;
    private String telefono;
    private String rol;   // "ADMIN", "CLIENTE", "VIAJERO"
    private String plan;  // "NINGUNO", "BASICO", "SOCIO", "PREMIUM"
}