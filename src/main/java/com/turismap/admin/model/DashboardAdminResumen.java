package com.turismap.admin.model;

import java.util.List;

public record DashboardAdminResumen(
        String departamento,
        String generadoEn,
        boolean tieneDatos,
        ContadoresSemaforo contadoresSemaforo,
        Kpis kpis,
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

    public record Kpis(
            KpiCard mrr,
            KpiCard comercios,
            KpiCard conversion,
            KpiCard riesgo
    ) {
    }

    public record KpiCard(
            Double valor,
            String valorFormateado,
            String semaforo,
            String etiquetaEstado,
            String detalle
    ) {
    }

    public record TendenciaMensual(
            String etiquetaMetrica,
            double metaMensual,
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
