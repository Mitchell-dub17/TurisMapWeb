package com.turismap.admin.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class WebController {

    @Value("${turismap.app.deep-link-url}")
    private String appDeepLinkUrl;

    @Value("${turismap.app.android-download-url}")
    private String androidDownloadUrl;

    @Value("${turismap.app.ios-download-url}")
    private String iosDownloadUrl;

    // Permite acceder a la landing tanto desde la raíz como desde /inicio
    @GetMapping({"/", "/inicio"})
    public String inicio(Model model) {
        model.addAttribute("appDeepLinkUrl", appDeepLinkUrl);
        model.addAttribute("androidDownloadUrl", androidDownloadUrl);
        model.addAttribute("iosDownloadUrl", iosDownloadUrl);
        return "inicio";
    }

    // Sirve la vista unificada de autenticación (Login y Crear Cuenta)
    @GetMapping("/login")
    public String login() {
        return "login";
    }

    // Redirección amigable si alguien navega directamente a /registro
    @GetMapping("/registro")
    public String registro() {
        return "redirect:/login?tab=register";
    }

    // =========================================================================
    // VISTAS MODULARES DEL PANEL DE ADMINISTRACIÓN
    // =========================================================================
    @GetMapping("/admin")
    public String admin() {
        return "redirect:/admin/negocios/nuevo";
    }

    @GetMapping("/admin/negocios/nuevo")
    public String vistaAgregarNegocio() {
        return "admin/negocios-nuevo";
    }

    @GetMapping("/admin/negocios")
    public String vistaListaNegocios() {
        return "admin/negocios-lista";
    }

    @GetMapping("/admin/pueblos")
    public String vistaPueblos() {
        return "admin/pueblos";
    }

    @GetMapping("/admin/usuarios")
    public String vistaUsuarios() {
        return "admin/usuarios";
    }

    @GetMapping("/admin/solicitudes")
    public String vistaSolicitudes() {
        return "admin/solicitudes";
    }

    @GetMapping("/admin/dashboard")
    public String verDashboardAdmin() {
        return "dashboard-admin";
    }
    @GetMapping("/admin/sectores")
    public String vistaSectoresPublicos() {
        return "admin/sectores-lista";
    }

    @GetMapping("/admin/sectores/nuevo")
    public String vistaNuevoSectorPublico() {
        return "admin/sectores-nuevo";
    }

    // =========================================================================
    // PORTAL DE CLIENTES
    // =========================================================================
    @GetMapping("/portal-cliente")
    public String portalCliente() {
        return "portal-cliente";
    }

    @GetMapping("/portal-cliente/dashboard")
    public String verDashboardCliente() {
        return "dashboard-cliente";
    }

    @GetMapping("/google-play")
    public String verFichaGooglePlay() {
        return "google-play";
    }
}
