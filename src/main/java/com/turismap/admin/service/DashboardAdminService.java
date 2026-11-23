package com.turismap.admin.service;

import com.google.api.core.ApiFuture;
import com.google.cloud.Timestamp;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.QuerySnapshot;
import com.turismap.admin.model.DashboardAdminResumen;
import com.turismap.admin.model.DashboardAdminResumen.ContadoresSemaforo;
import com.turismap.admin.model.DashboardAdminResumen.DesgloseTactico;
import com.turismap.admin.model.DashboardAdminResumen.FilaTactica;
import com.turismap.admin.model.DashboardAdminResumen.KpiCard;
import com.turismap.admin.model.DashboardAdminResumen.Kpis;
import com.turismap.admin.model.DashboardAdminResumen.PuntoMensual;
import com.turismap.admin.model.DashboardAdminResumen.TendenciaMensual;
import com.turismap.admin.model.DashboardAdminResumen.TopElemento;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutionException;

@Slf4j
@Service
@RequiredArgsConstructor
public class DashboardAdminService {

    private static final String COL_COMERCIOS = "comercios";
    private static final String COL_SOLICITUDES = "solicitudes_comercio";
    private static final String COL_PLANES = "planes_comercio";
    private static final String COL_LUGARES = "lugares";

    private static final String DEPT_COMERCIAL = "comercial";
    private static final String DEPT_OPERACIONES = "operaciones";
    private static final String DEPT_ADQUISICION = "adquisicion";

    private static final String PLAN_BASICO_ID = "presencia_basica";
    private static final String PLAN_SOCIO_ID = "socio_turismap";
    private static final String PLAN_PREMIUM_ID = "socio_premium";

    private static final double META_MRR_ACTIVO = 150.0;
    private static final double META_TASA_APROBACION = 90.0;
    private static final int MAX_ESTANCADAS_SLA = 1;
    private static final double HORAS_SLA_OBSERVACION = 12.0;
    private static final double HORAS_SLA_CRITICO = 24.0;
    private static final double PRECIO_PLAN_PRIORITARIO = 25.0;

    private static final double META_MENSUAL_COMERCIAL = 100.0;
    private static final double META_MENSUAL_OPERACIONES = 5.0;
    private static final double META_MENSUAL_ADQUISICION = 4.0;

    private static final ZoneId ZONA_OPERATIVA = ZoneId.of("America/El_Salvador");

    private static final String[] MESES_CORTOS = {
            "Ene", "Feb", "Mar", "Abr", "May", "Jun",
            "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"
    };

    private static final Map<String, PlanInfo> PLANES_FALLBACK = Map.of(
            PLAN_BASICO_ID, new PlanInfo(PLAN_BASICO_ID, "Presencia Básica", 5.0),
            PLAN_SOCIO_ID, new PlanInfo(PLAN_SOCIO_ID, "Socio TurisMap", 15.0),
            PLAN_PREMIUM_ID, new PlanInfo(PLAN_PREMIUM_ID, "Socio Premium", 25.0)
    );

    private final Firestore firestore;

    public DashboardAdminResumen obtenerResumen(String departamentoParam) {
        String departamento = normalizarDepartamento(departamentoParam);
        Instant ahora = Instant.now();

        QuerySnapshot comerciosSnap;
        QuerySnapshot solicitudesSnap;
        QuerySnapshot planesSnap;
        QuerySnapshot lugaresSnap;

        try {
            // 4 lecturas en paralelo (una única llamada .get() por colección)
            ApiFuture<QuerySnapshot> comerciosFuture = firestore.collection(COL_COMERCIOS).get();
            ApiFuture<QuerySnapshot> solicitudesFuture = firestore.collection(COL_SOLICITUDES).get();
            ApiFuture<QuerySnapshot> planesFuture = firestore.collection(COL_PLANES).get();
            ApiFuture<QuerySnapshot> lugaresFuture = firestore.collection(COL_LUGARES).get();

            comerciosSnap = comerciosFuture.get();
            solicitudesSnap = solicitudesFuture.get();
            planesSnap = planesFuture.get();
            lugaresSnap = lugaresFuture.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.error("Consulta paralela del dashboard interrumpida", e);
            throw new IllegalStateException("La consulta a Firestore fue interrumpida.", e);
        } catch (ExecutionException e) {
            Throwable causa = e.getCause() != null ? e.getCause() : e;
            log.error("Error al consultar colecciones de Firestore para el dashboard admin", causa);
            throw new IllegalStateException("No se pudieron consultar los datos del dashboard en Firestore.", causa);
        }

        Map<String, PlanInfo> catalogoPlanes = construirCatalogoPlanes(planesSnap);
        CatalogoLugares catalogoLugares = construirCatalogoLugares(lugaresSnap);

        List<SolicitudInterna> solicitudes = mapearSolicitudes(solicitudesSnap, catalogoPlanes, catalogoLugares, ahora);
        Map<String, SolicitudInterna> solicitudesPorId = new HashMap<>();
        for (SolicitudInterna s : solicitudes) {
            solicitudesPorId.put(s.id(), s);
        }

        List<ComercioInterno> comercios = mapearComercios(comerciosSnap, catalogoPlanes, catalogoLugares, solicitudesPorId);

        boolean tieneDatos = !comercios.isEmpty() || !solicitudes.isEmpty();

        Kpis kpis = calcularKpis(comercios, solicitudes, tieneDatos);
        TendenciaMensual tendencia = calcularTendenciaMensual(departamento, comercios, solicitudes, ahora);
        List<TopElemento> topElementos = calcularTopElementos(departamento, comercios, solicitudes, catalogoLugares);
        List<FilaTactica> filas = construirFilasTacticas(departamento, comercios, solicitudes);

        int ok = 0;
        int warn = 0;
        int risk = 0;
        for (FilaTactica fila : filas) {
            switch (fila.semaforo()) {
                case "ok" -> ok++;
                case "warn" -> warn++;
                case "risk" -> risk++;
                default -> {
                    // Sin incremento para estados no semafóricos
                }
            }
        }

        ContadoresSemaforo contadores = new ContadoresSemaforo(filas.size(), ok, warn, risk);
        String estadoGeneral;
        if (filas.isEmpty()) {
            estadoGeneral = "SIN REGISTROS";
        } else if (risk > 0) {
            estadoGeneral = "RIESGO SLA";
        } else if (warn > 0) {
            estadoGeneral = "EN OBSERVACIÓN";
        } else {
            estadoGeneral = "EN META";
        }

        DesgloseTactico desgloseTactico = new DesgloseTactico(estadoGeneral, filas.size(), filas);

        return new DashboardAdminResumen(
                departamento,
                ahora.toString(),
                tieneDatos,
                contadores,
                kpis,
                tendencia,
                topElementos,
                desgloseTactico
        );
    }

    // =========================================================================
    // CONSTRUCCIÓN DE CATÁLOGOS (PLANES Y LUGARES)
    // =========================================================================

    private Map<String, PlanInfo> construirCatalogoPlanes(QuerySnapshot planesSnap) {
        Map<String, PlanInfo> mapa = new LinkedHashMap<>(PLANES_FALLBACK);
        if (planesSnap == null) {
            return mapa;
        }

        for (QueryDocumentSnapshot doc : planesSnap.getDocuments()) {
            String id = normalizarId(doc.getId());
            if (id == null) {
                continue;
            }
            PlanInfo fallback = PLANES_FALLBACK.get(id);
            String nombre = primerTextoNoVacio(doc.getString("nombre"), fallback != null ? fallback.nombre() : doc.getId());
            Double precioDoc = extraerDouble(doc.get("precio"));
            double precio = (precioDoc != null && Double.isFinite(precioDoc) && precioDoc >= 0.0)
                    ? precioDoc
                    : (fallback != null ? fallback.precio() : 0.0);

            mapa.put(id, new PlanInfo(id, nombre, precio));
        }
        return mapa;
    }

    private CatalogoLugares construirCatalogoLugares(QuerySnapshot lugaresSnap) {
        Map<String, String> porId = new LinkedHashMap<>();
        Map<String, String> porClaveNombre = new LinkedHashMap<>();

        if (lugaresSnap != null) {
            for (QueryDocumentSnapshot doc : lugaresSnap.getDocuments()) {
                String id = normalizarId(doc.getId());
                String nombre = limpiarTexto(doc.getString("nombre"));
                if (id != null && nombre != null) {
                    porId.put(id, nombre);
                    porClaveNombre.put(normalizarClave(nombre), nombre);
                }
            }
        }
        return new CatalogoLugares(porId, porClaveNombre);
    }

    // =========================================================================
    // MAPEO DEFENSIVO DE DOCUMENTOS FIRESTORE
    // =========================================================================

    private List<SolicitudInterna> mapearSolicitudes(
            QuerySnapshot snap,
            Map<String, PlanInfo> catalogoPlanes,
            CatalogoLugares catalogoLugares,
            Instant ahora
    ) {
        if (snap == null || snap.isEmpty()) {
            return List.of();
        }
        List<SolicitudInterna> lista = new ArrayList<>();
        for (QueryDocumentSnapshot doc : snap.getDocuments()) {
            Map<String, Object> datos = aplanarDatos(doc);
            String id = doc.getId();
            String nombreNegocio = primerTextoNoVacio(
                    extraerTexto(datos.get("nombreNegocio")),
                    extraerTexto(datos.get("nombre")),
                    "Solicitud sin nombre"
            );
            String categoria = primerTextoNoVacio(extraerTexto(datos.get("categoria")), "Comercio");
            String estadoRaw = extraerTexto(datos.get("estado"));
            String estado = estadoRaw == null ? "PENDIENTE" : estadoRaw.trim().toUpperCase(Locale.ROOT);

            String planIdRaw = extraerPlanIdDeMapa(datos);
            String planNombreRaw = extraerPlanNombreDeMapa(datos);
            PlanInfo plan = resolverPlan(planIdRaw, planNombreRaw, catalogoPlanes);

            String lugarIdRaw = extraerTexto(datos.get("lugarId"));
            String municipioRaw = extraerTexto(datos.get("municipio"));
            String municipio = resolverMunicipio(lugarIdRaw, municipioRaw, catalogoLugares);

            Instant fechaRegistro = parsearInstant(datos.get("fechaRegistro"));
            if (fechaRegistro == null) {
                fechaRegistro = parsearInstant(datos.get("creadoEn"));
            }

            Double horasPendiente = null;
            if ("PENDIENTE".equals(estado) && fechaRegistro != null) {
                long minutos = Duration.between(fechaRegistro, ahora).toMinutes();
                horasPendiente = Math.max(0.0, Math.round((minutos / 60.0) * 10.0) / 10.0);
            }

            lista.add(new SolicitudInterna(
                    id,
                    nombreNegocio,
                    categoria,
                    estado,
                    municipio,
                    plan,
                    fechaRegistro,
                    horasPendiente
            ));
        }
        return lista;
    }

    private List<ComercioInterno> mapearComercios(
            QuerySnapshot snap,
            Map<String, PlanInfo> catalogoPlanes,
            CatalogoLugares catalogoLugares,
            Map<String, SolicitudInterna> solicitudesPorId
    ) {
        if (snap == null || snap.isEmpty()) {
            return List.of();
        }
        List<ComercioInterno> lista = new ArrayList<>();
        for (QueryDocumentSnapshot doc : snap.getDocuments()) {
            Map<String, Object> datos = aplanarDatos(doc);
            String id = doc.getId();
            String solicitudId = extraerTexto(datos.get("solicitudId"));
            SolicitudInterna solicitudVinculada = solicitudId != null ? solicitudesPorId.get(solicitudId) : null;

            String nombre = primerTextoNoVacio(extraerTexto(datos.get("nombre")), "Comercio sin nombre");
            String categoria = primerTextoNoVacio(extraerTexto(datos.get("categoria")), "Comercio");
            String estadoRaw = extraerTexto(datos.get("estado"));
            String estado = estadoRaw == null ? "pendiente" : estadoRaw.trim().toLowerCase(Locale.ROOT);
            boolean publicado = "publicado".equalsIgnoreCase(estado);

            String planIdRaw = extraerPlanIdDeMapa(datos);
            String planNombreRaw = extraerPlanNombreDeMapa(datos);
            PlanInfo plan = resolverPlan(planIdRaw, planNombreRaw, catalogoPlanes);
            if (plan.id() == null && solicitudVinculada != null && solicitudVinculada.plan().id() != null) {
                plan = solicitudVinculada.plan();
            }

            String lugarIdRaw = extraerTexto(datos.get("lugarId"));
            String municipioRaw = extraerTexto(datos.get("municipio"));
            String municipio = resolverMunicipio(lugarIdRaw, municipioRaw, catalogoLugares);
            if ("Sin municipio".equals(municipio) && solicitudVinculada != null) {
                municipio = solicitudVinculada.municipio();
            }

            boolean tieneGps = tieneCoordenadasValidas(datos);
            Instant creadoEn = parsearInstant(datos.get("creadoEn"));
            if (creadoEn == null) {
                creadoEn = parsearInstant(datos.get("actualizadoEn"));
            }

            lista.add(new ComercioInterno(
                    id,
                    nombre,
                    categoria,
                    estado,
                    publicado,
                    municipio,
                    plan,
                    tieneGps,
                    creadoEn
            ));
        }
        return lista;
    }

    // =========================================================================
    // CÁLCULO DE KPIS CENTRALES
    // =========================================================================

    private Kpis calcularKpis(List<ComercioInterno> comercios, List<SolicitudInterna> solicitudes, boolean tieneDatos) {
        // 1. MRR estimado activo (comercios publicados)
        List<ComercioInterno> publicados = comercios.stream().filter(ComercioInterno::publicado).toList();
        double mrr = 0.0;
        int publicadosConPlan = 0;
        for (ComercioInterno c : publicados) {
            if (c.plan().precio() > 0.0) {
                mrr += c.plan().precio();
                publicadosConPlan++;
            }
        }
        mrr = redondear2(mrr);

        KpiCard kpiMrr;
        if (!tieneDatos || publicados.isEmpty()) {
            kpiMrr = new KpiCard(0.0, "$0.00", "empty", "Sin datos", "Sin comercios publicados");
        } else {
            double pctMetaMrr = (mrr / META_MRR_ACTIVO) * 100.0;
            String sem = semaforoPorCumplimiento(pctMetaMrr);
            kpiMrr = new KpiCard(
                    mrr,
                    formatearMoneda(mrr),
                    sem,
                    etiquetaSemaforo(sem),
                    publicadosConPlan + " comercios publicados con plan"
            );
        }

        // 2. Comercios activos en mapa
        int totalComercios = comercios.size();
        int totalPublicados = publicados.size();
        int publicadosSinGps = (int) publicados.stream().filter(c -> !c.tieneGps()).count();

        KpiCard kpiComercios;
        if (totalComercios == 0) {
            kpiComercios = new KpiCard(0.0, "0", "empty", "Sin datos", "Sin comercios registrados");
        } else {
            String sem;
            String etiqueta;
            if (publicadosSinGps > 0) {
                sem = "risk";
                etiqueta = "Sin GPS";
            } else {
                double pctPublicados = (totalPublicados * 100.0) / totalComercios;
                sem = semaforoPorCumplimiento(pctPublicados);
                etiqueta = etiquetaSemaforo(sem);
            }
            String detalle = publicadosSinGps > 0
                    ? totalPublicados + " publicados · " + publicadosSinGps + " sin GPS"
                    : totalPublicados + " publicados de " + totalComercios + " totales";
            kpiComercios = new KpiCard((double) totalPublicados, String.valueOf(totalPublicados), sem, etiqueta, detalle);
        }

        // 3. Tasa de aprobación (Meta operativa >= 90%)
        int aprobadasTotales = 0;
        int rechazadas = 0;
        for (SolicitudInterna s : solicitudes) {
            if (esSolicitudAprobadaTotal(s.estado())) {
                aprobadasTotales++;
            } else if ("RECHAZADO".equals(s.estado())) {
                rechazadas++;
            }
        }
        int resueltas = aprobadasTotales + rechazadas;

        KpiCard kpiConversion;
        if (resueltas == 0) {
            kpiConversion = new KpiCard(null, "—", "empty", "Sin datos", "Sin solicitudes resueltas");
        } else {
            double tasa = redondear1((aprobadasTotales * 100.0) / resueltas);
            String sem;
            if (tasa >= META_TASA_APROBACION) {
                sem = "ok";
            } else if (tasa >= 80.0) {
                sem = "warn";
            } else {
                sem = "risk";
            }
            kpiConversion = new KpiCard(
                    tasa,
                    String.format(Locale.US, "%.1f%%", tasa),
                    sem,
                    etiquetaSemaforo(sem),
                    aprobadasTotales + " aprobadas de " + resueltas + " resueltas"
            );
        }

        // 4. Solicitudes estancadas (>24h) — Máximo permitido: 1
        int estancadas = 0;
        int enObservacion = 0;
        int premiumVencidas = 0;
        for (SolicitudInterna s : solicitudes) {
            if (!"PENDIENTE".equals(s.estado()) || s.horasPendiente() == null) {
                continue;
            }
            double h = s.horasPendiente();
            if (h > HORAS_SLA_CRITICO) {
                estancadas++;
            } else if (s.plan().esPrioritario() && h > HORAS_SLA_OBSERVACION) {
                premiumVencidas++;
            } else if (h >= HORAS_SLA_OBSERVACION) {
                enObservacion++;
            }
        }

        KpiCard kpiRiesgo;
        if (solicitudes.isEmpty()) {
            kpiRiesgo = new KpiCard(0.0, "0", "empty", "Sin datos", "Sin solicitudes registradas");
        } else {
            String sem;
            if (estancadas > MAX_ESTANCADAS_SLA) {
                sem = "risk";
            } else if (estancadas == MAX_ESTANCADAS_SLA || enObservacion > 0 || premiumVencidas > 0) {
                sem = "warn";
            } else {
                sem = "ok";
            }
            String detalle = estancadas > 0
                    ? estancadas + " pendientes con >24h"
                    : (premiumVencidas > 0 ? premiumVencidas + " Plan $25 con >12h" : "Sin solicitudes vencidas");
            kpiRiesgo = new KpiCard((double) estancadas, String.valueOf(estancadas), sem, etiquetaSemaforo(sem), detalle);
        }

        return new Kpis(kpiMrr, kpiComercios, kpiConversion, kpiRiesgo);
    }

    // =========================================================================
    // TENDENCIA TEMPORAL (ÚLTIMOS 6 MESES REALES)
    // =========================================================================

    private TendenciaMensual calcularTendenciaMensual(
            String departamento,
            List<ComercioInterno> comercios,
            List<SolicitudInterna> solicitudes,
            Instant ahora
    ) {
        YearMonth mesActual = YearMonth.from(ahora.atZone(ZONA_OPERATIVA));
        List<YearMonth> ventana = new ArrayList<>(6);
        Map<YearMonth, Double> acumulador = new LinkedHashMap<>();
        for (int i = 5; i >= 0; i--) {
            YearMonth ym = mesActual.minusMonths(i);
            ventana.add(ym);
            acumulador.put(ym, 0.0);
        }

        String etiquetaMetrica;
        double metaMensual;
        boolean esMoneda;

        if (DEPT_OPERACIONES.equals(departamento)) {
            etiquetaMetrica = "Solicitudes recibidas por mes";
            metaMensual = META_MENSUAL_OPERACIONES;
            esMoneda = false;
            for (SolicitudInterna s : solicitudes) {
                if (s.fechaRegistro() == null) {
                    continue;
                }
                YearMonth ym = YearMonth.from(s.fechaRegistro().atZone(ZONA_OPERATIVA));
                if (acumulador.containsKey(ym)) {
                    acumulador.put(ym, acumulador.get(ym) + 1.0);
                }
            }
        } else if (DEPT_ADQUISICION.equals(departamento)) {
            etiquetaMetrica = "Comercios nuevos registrados por mes";
            metaMensual = META_MENSUAL_ADQUISICION;
            esMoneda = false;
            for (ComercioInterno c : comercios) {
                if (c.creadoEn() == null) {
                    continue;
                }
                YearMonth ym = YearMonth.from(c.creadoEn().atZone(ZONA_OPERATIVA));
                if (acumulador.containsKey(ym)) {
                    acumulador.put(ym, acumulador.get(ym) + 1.0);
                }
            }
        } else {
            etiquetaMetrica = "Ingresos nuevos por mes (USD)";
            metaMensual = META_MENSUAL_COMERCIAL;
            esMoneda = true;
            for (ComercioInterno c : comercios) {
                if (!c.publicado() || c.creadoEn() == null) {
                    continue;
                }
                YearMonth ym = YearMonth.from(c.creadoEn().atZone(ZONA_OPERATIVA));
                if (acumulador.containsKey(ym)) {
                    acumulador.put(ym, acumulador.get(ym) + c.plan().precio());
                }
            }
        }

        double maxValor = 0.0;
        for (Double val : acumulador.values()) {
            if (val != null && val > maxValor) {
                maxValor = val;
            }
        }

        List<PuntoMensual> meses = new ArrayList<>(6);
        for (YearMonth ym : ventana) {
            double valor = redondear2(acumulador.getOrDefault(ym, 0.0));
            int porcentajeBarra;
            if (maxValor <= 0.0 || valor <= 0.0) {
                porcentajeBarra = 8;
            } else {
                porcentajeBarra = Math.max(14, Math.min(100, (int) Math.round((valor / maxValor) * 100.0)));
            }
            String valorFormateado = esMoneda
                    ? formatearMonedaCorta(valor)
                    : String.valueOf((int) Math.round(valor));
            String etiquetaMes = MESES_CORTOS[ym.getMonthValue() - 1];

            meses.add(new PuntoMensual(
                    ym.toString(),
                    etiquetaMes,
                    valor,
                    valorFormateado,
                    porcentajeBarra,
                    valor >= metaMensual
            ));
        }

        return new TendenciaMensual(etiquetaMetrica, metaMensual, meses);
    }

    // =========================================================================
    // TOP 4 PLANES Y MUNICIPIOS
    // =========================================================================

    private List<TopElemento> calcularTopElementos(
            String departamento,
            List<ComercioInterno> comercios,
            List<SolicitudInterna> solicitudes,
            CatalogoLugares catalogoLugares
    ) {
        if (DEPT_OPERACIONES.equals(departamento)) {
            int total = solicitudes.size();
            int prioridad25 = (int) solicitudes.stream().filter(s -> s.plan().esPrioritario()).count();
            int aprobadas = (int) solicitudes.stream().filter(s -> esSolicitudAprobadaTotal(s.estado())).count();
            int pendientes = (int) solicitudes.stream().filter(s -> "PENDIENTE".equals(s.estado())).count();
            int rechazadas = (int) solicitudes.stream().filter(s -> "RECHAZADO".equals(s.estado())).count();

            return List.of(
                    crearTopElemento("Solicitudes Plan $25 (Prioridad <12h)", prioridad25, total),
                    crearTopElemento("Solicitudes Aprobadas / Publicadas", aprobadas, total),
                    crearTopElemento("Solicitudes Pendientes de Revisión", pendientes, total),
                    crearTopElemento("Solicitudes Rechazadas", rechazadas, total)
            );
        }

        if (DEPT_ADQUISICION.equals(departamento)) {
            Map<String, Integer> conteoMunicipios = new LinkedHashMap<>();
            for (String nombreLugar : catalogoLugares.porId().values()) {
                conteoMunicipios.putIfAbsent(nombreLugar, 0);
            }
            for (ComercioInterno c : comercios) {
                String muni = c.municipio();
                if (!"Sin municipio".equals(muni)) {
                    conteoMunicipios.merge(muni, 1, Integer::sum);
                }
            }
            int total = comercios.size();
            List<Map.Entry<String, Integer>> ordenados = new ArrayList<>(conteoMunicipios.entrySet());
            ordenados.sort(Comparator.<Map.Entry<String, Integer>>comparingInt(Map.Entry::getValue).reversed()
                    .thenComparing(Map.Entry::getKey, String.CASE_INSENSITIVE_ORDER));

            List<TopElemento> top = new ArrayList<>(4);
            for (int i = 0; i < Math.min(4, ordenados.size()); i++) {
                Map.Entry<String, Integer> entry = ordenados.get(i);
                top.add(crearTopElemento(entry.getKey(), entry.getValue(), total));
            }
            while (top.size() < 4) {
                top.add(crearTopElemento("Municipio en Ruta", 0, total));
            }
            return top;
        }

        // Default: DEPT_COMERCIAL (3 planes + municipio líder)
        List<ComercioInterno> baseComercios = comercios.stream().filter(ComercioInterno::publicado).toList();
        if (baseComercios.isEmpty()) {
            baseComercios = comercios;
        }
        int totalBase = baseComercios.size();

        int countPremium = 0;
        int countSocio = 0;
        int countBasico = 0;
        Map<String, Integer> porMunicipio = new HashMap<>();

        for (ComercioInterno c : baseComercios) {
            String planId = c.plan().id();
            if (PLAN_PREMIUM_ID.equals(planId) || c.plan().precio() >= 25.0) {
                countPremium++;
            } else if (PLAN_SOCIO_ID.equals(planId) || c.plan().precio() >= 15.0) {
                countSocio++;
            } else if (PLAN_BASICO_ID.equals(planId) || c.plan().precio() > 0.0) {
                countBasico++;
            }
            if (!"Sin municipio".equals(c.municipio())) {
                porMunicipio.merge(c.municipio(), 1, Integer::sum);
            }
        }

        String municipioLider = "Municipio Líder en Ruta";
        int cantidadLider = 0;
        if (!porMunicipio.isEmpty()) {
            Map.Entry<String, Integer> lider = porMunicipio.entrySet().stream()
                    .sorted(Comparator.<Map.Entry<String, Integer>>comparingInt(Map.Entry::getValue).reversed()
                            .thenComparing(Map.Entry::getKey, String.CASE_INSENSITIVE_ORDER)
                            .thenComparing(Map.Entry::getKey))
                    .findFirst()
                    .orElse(null);
            if (lider != null && lider.getValue() > 0) {
                cantidadLider = lider.getValue();
                municipioLider = "Municipio Líder: " + lider.getKey();
            }
        }

        return List.of(
                crearTopElemento("Plan Socio Premium ($25)", countPremium, totalBase),
                crearTopElemento("Plan Socio TurisMap ($15)", countSocio, totalBase),
                crearTopElemento("Plan Presencia Básica ($5)", countBasico, totalBase),
                crearTopElemento(municipioLider, cantidadLider, totalBase)
        );
    }

    private TopElemento crearTopElemento(String etiqueta, int cantidad, int total) {
        double pct = total > 0 ? redondear1((cantidad * 100.0) / total) : 0.0;
        String pctTexto = pct == Math.floor(pct)
                ? String.valueOf((int) pct)
                : String.format(Locale.US, "%.1f", pct);
        return new TopElemento(etiqueta, cantidad, pct, cantidad + " (" + pctTexto + "%)");
    }

    // =========================================================================
    // DESGLOSE TÁCTICO Y SEMAFORIZACIÓN OPERATIVA
    // =========================================================================

    private List<FilaTactica> construirFilasTacticas(
            String departamento,
            List<ComercioInterno> comercios,
            List<SolicitudInterna> solicitudes
    ) {
        List<FilaTactica> filas = new ArrayList<>();

        // 1. Solicitudes accionables (PENDIENTE y APROBADO sin registrar; y RECHAZADO solo en vista operaciones)
        for (SolicitudInterna s : solicitudes) {
            if ("PENDIENTE".equals(s.estado())) {
                filas.add(construirFilaSolicitudPendiente(s));
            } else if ("APROBADO".equals(s.estado())) {
                filas.add(new FilaTactica(
                        s.id(),
                        "SOLICITUD",
                        s.nombreNegocio(),
                        s.categoria() + " · APROBADO",
                        s.municipio(),
                        s.plan().nombre(),
                        s.plan().precio(),
                        s.plan().esPrioritario(),
                        "Aprobada · pendiente de registro",
                        null,
                        "warn",
                        "Observación",
                        "Registrar comercio desde solicitud aprobada"
                ));
            } else if (DEPT_OPERACIONES.equals(departamento) && "RECHAZADO".equals(s.estado())) {
                filas.add(new FilaTactica(
                        s.id(),
                        "SOLICITUD",
                        s.nombreNegocio(),
                        s.categoria() + " · RECHAZADO",
                        s.municipio(),
                        s.plan().nombre(),
                        s.plan().precio(),
                        s.plan().esPrioritario(),
                        "Resuelta · rechazada",
                        null,
                        "ok",
                        "En Meta",
                        "Solicitud cerrada (sin acción pendiente)"
                ));
            }
        }

        // 2. Comercios (visibilidad en mapa, GPS y estado de publicación)
        for (ComercioInterno c : comercios) {
            String semaforo;
            String etiqueta;
            String metricaSla;
            String accion;

            if (!c.tieneGps()) {
                semaforo = "risk";
                etiqueta = "Riesgo SLA";
                metricaSla = "Sin coordenadas GPS";
                accion = "Completar latitud y longitud GPS";
            } else if (!c.publicado()) {
                semaforo = "warn";
                etiqueta = "Observación";
                metricaSla = "Registrado · sin publicar";
                accion = "Publicar comercio en el directorio";
            } else {
                semaforo = "ok";
                etiqueta = "En Meta";
                metricaSla = "Publicado · GPS activo";
                accion = "Operación en meta";
            }

            filas.add(new FilaTactica(
                    c.id(),
                    "COMERCIO",
                    c.nombre(),
                    c.categoria() + " · " + c.estado().toUpperCase(Locale.ROOT),
                    c.municipio(),
                    c.plan().nombre(),
                    c.plan().precio(),
                    c.plan().esPrioritario(),
                    metricaSla,
                    null,
                    semaforo,
                    etiqueta,
                    accion
            ));
        }

        // Ordenar por severidad semafórica (risk -> warn -> ok) y prioridad por departamento
        Comparator<FilaTactica> comparador = Comparator
                .comparingInt((FilaTactica f) -> pesoSemaforo(f.semaforo()))
                .thenComparing((FilaTactica f) -> !f.esPlanPrioritario());

        if (DEPT_OPERACIONES.equals(departamento)) {
            comparador = comparador
                    .thenComparing((FilaTactica f) -> !"SOLICITUD".equals(f.origen()))
                    .thenComparing(
                            FilaTactica::horasPendiente,
                            Comparator.nullsLast(Comparator.reverseOrder())
                    );
        } else if (DEPT_ADQUISICION.equals(departamento)) {
            comparador = comparador
                    .thenComparing((FilaTactica f) -> !"COMERCIO".equals(f.origen()))
                    .thenComparing(FilaTactica::municipio, String.CASE_INSENSITIVE_ORDER)
                    .thenComparing(Comparator.comparingDouble(FilaTactica::planPrecio).reversed());
        } else {
            comparador = comparador
                    .thenComparing(Comparator.comparingDouble(FilaTactica::planPrecio).reversed())
                    .thenComparing(
                            FilaTactica::horasPendiente,
                            Comparator.nullsLast(Comparator.reverseOrder())
                    );
        }

        comparador = comparador.thenComparing(FilaTactica::titulo, String.CASE_INSENSITIVE_ORDER);
        filas.sort(comparador);
        return filas;
    }

    private FilaTactica construirFilaSolicitudPendiente(SolicitudInterna s) {
        Double horas = s.horasPendiente();
        boolean prioritario = s.plan().esPrioritario();

        String semaforo;
        String etiqueta;
        String metricaSla;
        String accion;

        if (horas == null) {
            semaforo = "warn";
            etiqueta = "Observación";
            metricaSla = "Sin fecha";
            accion = prioritario
                    ? "Revisar Plan $25 (solicitud sin fecha de registro)"
                    : "Revisar solicitud (sin fecha de registro)";
        } else if (horas > HORAS_SLA_CRITICO) {
            semaforo = "risk";
            etiqueta = "Riesgo SLA";
            metricaSla = formatearHoras(horas) + " pendiente";
            accion = prioritario
                    ? "Atender urgente · Plan $25 (<12h vencido)"
                    : "Resolver solicitud estancada (>24h)";
        } else if (prioritario && horas > HORAS_SLA_OBSERVACION) {
            semaforo = "risk";
            etiqueta = "Riesgo SLA";
            metricaSla = formatearHoras(horas) + " · Plan $25";
            accion = "Priorizar revisión Plan $25 (<12h vencido)";
        } else if (horas >= HORAS_SLA_OBSERVACION) {
            semaforo = "warn";
            etiqueta = "Observación";
            metricaSla = formatearHoras(horas) + " pendiente";
            accion = "Aprobar o rechazar antes de 24h";
        } else {
            semaforo = "ok";
            etiqueta = "En Meta";
            metricaSla = formatearHoras(horas) + " pendiente";
            accion = prioritario
                    ? "En tiempo · Prioridad Plan $25 (<12h)"
                    : "Dentro de SLA (<12h)";
        }

        return new FilaTactica(
                s.id(),
                "SOLICITUD",
                s.nombreNegocio(),
                s.categoria() + " · PENDIENTE",
                s.municipio(),
                s.plan().nombre(),
                s.plan().precio(),
                prioritario,
                metricaSla,
                horas,
                semaforo,
                etiqueta,
                accion
        );
    }

    // =========================================================================
    // HELPERS DEFENSIVOS (PLANES, MUNICIPIOS, GPS, FECHAS, FORMATO)
    // =========================================================================

    private Map<String, Object> aplanarDatos(DocumentSnapshot doc) {
        Map<String, Object> raw = doc.getData();
        if (raw == null || raw.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<String, Object> plano = new LinkedHashMap<>(raw);
        for (Map.Entry<String, Object> entry : raw.entrySet()) {
            if ("coordenadas".equals(entry.getKey()) || "plan".equals(entry.getKey())) {
                continue;
            }
            if (entry.getValue() instanceof Map<?, ?> mapaAnidado) {
                mapaAnidado.forEach((k, v) -> {
                    if (k instanceof String clave) {
                        plano.putIfAbsent(clave, v);
                    }
                });
            }
        }
        return plano;
    }

    private String extraerPlanIdDeMapa(Map<String, Object> datos) {
        String directo = normalizarId(extraerTexto(datos.get("planId")));
        if (directo != null) {
            return directo;
        }
        Object planObj = datos.get("plan");
        if (planObj instanceof Map<?, ?> planMap) {
            return normalizarId(extraerTexto(planMap.get("id")));
        }
        return null;
    }

    private String extraerPlanNombreDeMapa(Map<String, Object> datos) {
        String directo = extraerTexto(datos.get("planNombre"));
        if (directo != null) {
            return directo;
        }
        Object planObj = datos.get("plan");
        if (planObj instanceof Map<?, ?> planMap) {
            return extraerTexto(planMap.get("nombre"));
        }
        return null;
    }

    private PlanInfo resolverPlan(String planIdRaw, String planNombreRaw, Map<String, PlanInfo> catalogo) {
        String planId = normalizarId(planIdRaw);
        if (planId != null) {
            PlanInfo encontrado = catalogo.get(planId);
            if (encontrado != null) {
                return encontrado;
            }
            PlanInfo porHeuristica = inferirPlanPorTexto(planId, catalogo);
            if (porHeuristica != null) {
                return porHeuristica;
            }
        }

        if (planNombreRaw != null) {
            String claveBuscada = normalizarClave(planNombreRaw);
            for (PlanInfo plan : catalogo.values()) {
                if (normalizarClave(plan.nombre()).equals(claveBuscada)) {
                    return plan;
                }
            }
            PlanInfo porHeuristica = inferirPlanPorTexto(planNombreRaw, catalogo);
            if (porHeuristica != null) {
                return porHeuristica;
            }
            return new PlanInfo(null, planNombreRaw.trim(), 0.0);
        }

        return new PlanInfo(null, "Sin plan", 0.0);
    }

    private PlanInfo inferirPlanPorTexto(String texto, Map<String, PlanInfo> catalogo) {
        String clave = normalizarClave(texto);
        if (clave.contains("premium")) {
            return catalogo.getOrDefault(PLAN_PREMIUM_ID, PLANES_FALLBACK.get(PLAN_PREMIUM_ID));
        }
        if (clave.contains("socio")) {
            return catalogo.getOrDefault(PLAN_SOCIO_ID, PLANES_FALLBACK.get(PLAN_SOCIO_ID));
        }
        if (clave.contains("basica") || clave.contains("basico") || clave.contains("presencia")) {
            return catalogo.getOrDefault(PLAN_BASICO_ID, PLANES_FALLBACK.get(PLAN_BASICO_ID));
        }
        return null;
    }

    private String resolverMunicipio(String lugarIdRaw, String municipioRaw, CatalogoLugares catalogo) {
        String lugarId = normalizarId(lugarIdRaw);
        if (lugarId != null) {
            String nombre = catalogo.porId().get(lugarId);
            if (nombre != null) {
                return nombre;
            }
            String porNombre = catalogo.porClaveNombre().get(normalizarClave(lugarIdRaw));
            if (porNombre != null) {
                return porNombre;
            }
        }

        String muniLimpio = limpiarTexto(municipioRaw);
        if (muniLimpio != null) {
            String porNombre = catalogo.porClaveNombre().get(normalizarClave(muniLimpio));
            return porNombre != null ? porNombre : muniLimpio;
        }

        return "Sin municipio";
    }

    private boolean tieneCoordenadasValidas(Map<String, Object> datos) {
        Double lat = extraerDouble(datos.get("latitud"));
        Double lng = extraerDouble(datos.get("longitud"));

        if (!sonCoordenadasValidas(lat, lng)) {
            Object coordsObj = datos.get("coordenadas");
            if (coordsObj instanceof Map<?, ?> coordsMap) {
                lat = extraerDouble(coordsMap.get("latitud"));
                lng = extraerDouble(coordsMap.get("longitud"));
            }
        }
        return sonCoordenadasValidas(lat, lng);
    }

    private boolean sonCoordenadasValidas(Double lat, Double lng) {
        return lat != null
                && lng != null
                && Double.isFinite(lat)
                && Double.isFinite(lng)
                && lat >= -90.0 && lat <= 90.0
                && lng >= -180.0 && lng <= 180.0
                && lat != 0.0
                && lng != 0.0;
    }

    private Instant parsearInstant(Object valor) {
        if (valor == null) {
            return null;
        }
        if (valor instanceof Timestamp ts) {
            return Instant.ofEpochSecond(ts.getSeconds(), ts.getNanos());
        }
        if (valor instanceof Instant inst) {
            return inst;
        }
        if (valor instanceof Date date) {
            return date.toInstant();
        }
        if (valor instanceof Number num) {
            long epoch = num.longValue();
            if (epoch <= 0L) {
                return null;
            }
            return Math.abs(epoch) > 1_000_000_000_000L
                    ? Instant.ofEpochMilli(epoch)
                    : Instant.ofEpochSecond(epoch);
        }
        if (valor instanceof String texto) {
            String limpio = texto.trim();
            if (limpio.isEmpty()) {
                return null;
            }
            try {
                return Instant.parse(limpio);
            } catch (DateTimeParseException ignored) {
                // Intentar siguiente formato ISO
            }
            try {
                return OffsetDateTime.parse(limpio).toInstant();
            } catch (DateTimeParseException ignored) {
                // Intentar siguiente formato ISO
            }
            try {
                return LocalDateTime.parse(limpio).atZone(ZONA_OPERATIVA).toInstant();
            } catch (DateTimeParseException ignored) {
                // Intentar fecha sin hora
            }
            try {
                return LocalDate.parse(limpio).atStartOfDay(ZONA_OPERATIVA).toInstant();
            } catch (DateTimeParseException ignored) {
                return null;
            }
        }
        return null;
    }

    private String normalizarDepartamento(String departamento) {
        if (departamento == null || departamento.isBlank()) {
            return DEPT_COMERCIAL;
        }
        return switch (departamento.trim().toLowerCase(Locale.ROOT)) {
            case DEPT_OPERACIONES -> DEPT_OPERACIONES;
            case DEPT_ADQUISICION -> DEPT_ADQUISICION;
            default -> DEPT_COMERCIAL;
        };
    }

    private boolean esSolicitudAprobadaTotal(String estado) {
        return "APROBADO".equals(estado)
                || "COMERCIO_REGISTRADO".equals(estado)
                || "COMERCIO_REGISTRADO_Y_PUBLICADO".equals(estado);
    }

    private String semaforoPorCumplimiento(double porcentaje) {
        if (porcentaje >= 95.0) {
            return "ok";
        }
        if (porcentaje >= 80.0) {
            return "warn";
        }
        return "risk";
    }

    private String etiquetaSemaforo(String semaforo) {
        return switch (semaforo) {
            case "ok" -> "En Meta";
            case "warn" -> "Observación";
            case "risk" -> "Riesgo SLA";
            default -> "Sin datos";
        };
    }

    private int pesoSemaforo(String semaforo) {
        return switch (semaforo) {
            case "risk" -> 0;
            case "warn" -> 1;
            case "ok" -> 2;
            default -> 3;
        };
    }

    private String normalizarId(String valor) {
        String limpio = limpiarTexto(valor);
        if (limpio == null || "null".equalsIgnoreCase(limpio) || "undefined".equalsIgnoreCase(limpio)) {
            return null;
        }
        return limpio.toLowerCase(Locale.ROOT);
    }

    private String limpiarTexto(String valor) {
        if (valor == null) {
            return null;
        }
        String limpio = valor.trim();
        return limpio.isEmpty() ? null : limpio;
    }

    private String extraerTexto(Object valor) {
        return valor instanceof String s ? limpiarTexto(s) : null;
    }

    private Double extraerDouble(Object valor) {
        if (valor instanceof Number num) {
            double d = num.doubleValue();
            return Double.isFinite(d) ? d : null;
        }
        if (valor instanceof String s) {
            String limpio = s.trim();
            if (limpio.isEmpty()) {
                return null;
            }
            try {
                double d = Double.parseDouble(limpio);
                return Double.isFinite(d) ? d : null;
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private String primerTextoNoVacio(String... candidatos) {
        for (String c : candidatos) {
            String limpio = limpiarTexto(c);
            if (limpio != null) {
                return limpio;
            }
        }
        return "";
    }

    private String normalizarClave(String texto) {
        if (texto == null) {
            return "";
        }
        String sinTildes = Normalizer.normalize(texto.trim(), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "");
        return sinTildes.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }

    private double redondear1(double v) {
        return Double.isFinite(v) ? Math.round(v * 10.0) / 10.0 : 0.0;
    }

    private double redondear2(double v) {
        return Double.isFinite(v) ? Math.round(v * 100.0) / 100.0 : 0.0;
    }

    private String formatearMoneda(double valor) {
        return String.format(Locale.US, "$%.2f", Double.isFinite(valor) ? valor : 0.0);
    }

    private String formatearMonedaCorta(double valor) {
        if (!Double.isFinite(valor) || valor == 0.0) {
            return "$0";
        }
        if (valor == Math.floor(valor)) {
            return String.format(Locale.US, "$%.0f", valor);
        }
        return String.format(Locale.US, "$%.2f", valor);
    }

    private String formatearHoras(double horas) {
        if (horas < 1.0) {
            return "<1h";
        }
        return String.format(Locale.US, "%.1fh", horas);
    }

    // =========================================================================
    // ESTRUCTURAS INTERNAS
    // =========================================================================

    private record PlanInfo(String id, String nombre, double precio) {
        boolean esPrioritario() {
            return precio >= PRECIO_PLAN_PRIORITARIO || PLAN_PREMIUM_ID.equalsIgnoreCase(id);
        }
    }

    private record CatalogoLugares(Map<String, String> porId, Map<String, String> porClaveNombre) {
    }

    private record SolicitudInterna(
            String id,
            String nombreNegocio,
            String categoria,
            String estado,
            String municipio,
            PlanInfo plan,
            Instant fechaRegistro,
            Double horasPendiente
    ) {
    }

    private record ComercioInterno(
            String id,
            String nombre,
            String categoria,
            String estado,
            boolean publicado,
            String municipio,
            PlanInfo plan,
            boolean tieneGps,
            Instant creadoEn
    ) {
    }
}
