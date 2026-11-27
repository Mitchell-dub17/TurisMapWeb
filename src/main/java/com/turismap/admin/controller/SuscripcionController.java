package com.turismap.admin.controller; // Ajusta al paquete de tus otros controllers

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;

@Controller
@RequestMapping("/suscripciones")
public class SuscripcionController {

    @GetMapping("/cliente")
    public String vistaSuscripcionCliente() {
        return "suscripciones/cliente-suscripciones";
    }

    @GetMapping("/admin")
    public String vistaSuscripcionAdmin() {
        return "suscripciones/admin-suscripciones";
    }
}