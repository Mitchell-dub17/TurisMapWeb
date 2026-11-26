package com.turismap.admin.model;

import java.util.List;

public record DashboardAdminResumen(
        String departamento,
        String etiquetaDepartamento,
        String subtituloEncabezado,
        String preguntaClave,
        String tituloTendencia,
        String subtituloTendencia,
        String unidadTendencia,
        String tituloTop,
        String subtituloTop,
        String etiquetaTopBadge,
        String reglaNegocio,
        String generadoEn,
        boolean tieneDatos,
        ContadoresSemaforo contadoresSemaforo,
        List<KpiCard> kpis,
        TendenciaMensual tendenciaMensual,
        List<TopElemento> topElementos,
        DesgloseTactico desgloseTactico
) {

    public record ContadoresSemaforo(
            int total,
            int ok,
            int warn,
            int risk
    ) {
    }

    public record KpiCard(
            String clave,
            String titulo,
            Double valor,
            String valorFormateado,
            String subtitulo,
            String categoria,
            String semaforo,
            String etiquetaEstado,
            String detalle
    ) {
    }

    public record TendenciaMensual(
            String titulo,
            String subtitulo,
            String etiquetaMetrica,
            String unidad,
            double metaMensual,
            String metaFormateada,
            List<PuntoMensual> meses
    ) {
    }

    public record PuntoMensual(
            String claveMes,
            String etiqueta,
            double valor,
            String valorFormateado,
            int porcentajeBarra,
            boolean cumpleMeta
    ) {
    }

    public record TopElemento(
            String etiqueta,
            int cantidad,
            double porcentaje,
            String resumen
    ) {
    }

    public record DesgloseTactico(
            String titulo,
            String subtitulo,
            String estadoGeneral,
            int totalFilas,
            List<FilaTactica> filas
    ) {
    }

    public record FilaTactica(
            String id,
            String origen,
            String titulo,
            String subtitulo,
            String municipio,
            String planNombre,
            double planPrecio,
            boolean esPlanPrioritario,
            String metricaSla,
            Double horasPendiente,
            String semaforo,
            String etiquetaSemaforo,
            String accionSugerida
    ) {
    }
}
