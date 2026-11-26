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
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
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

    private static final String UNIDAD_MONEDA = "moneda";
    private static final String UNIDAD_ENTERO = "entero";

    private static final String PLAN_BASICO_ID = "presencia_basica";
    private static final String PLAN_SOCIO_ID = "socio_turismap";
    private static final String PLAN_PREMIUM_ID = "socio_premium";

    private static final double META_MRR_ACTIVO = 150.0;
    private static final double META_TICKET_PROMEDIO = 15.0;
    private static final double META_PLANES_DESTACADOS_PCT = 50.0;
    private static final double META_TASA_APROBACION = 90.0;
    private static final int MAX_ESTANCADAS_SLA = 1;
    private static final double HORAS_SLA_OBSERVACION = 12.0;
    private static final double HORAS_SLA_CRITICO = 24.0;
    private static final double PRECIO_PLAN_DESTACADO = 15.0;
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

        boolean tieneDatos = !comercios.isEmpty() || !solicitudes.isEmpty() || !catalogoLugares.porId().isEmpty();

        ContextoVista contexto = construirContextoVista(departamento);
        List<KpiCard> kpis = calcularKpisPorDepartamento(departamento, comercios, solicitudes, catalogoLugares, ahora);
        TendenciaMensual tendencia = calcularTendenciaMensual(departamento, contexto, comercios, solicitudes, ahora);
        List<TopElemento> topElementos = calcularTopElementos(departamento, comercios, solicitudes, catalogoLugares);
        List<FilaTactica> filas = construirFilasTacticas(departamento, comercios, solicitudes, catalogoLugares);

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

        DesgloseTactico desgloseTactico = new DesgloseTactico(
                contexto.tituloTactico(),
                contexto.subtituloTactico(),
                estadoGeneral,
                filas.size(),
                filas
        );

        return new DashboardAdminResumen(
                departamento,
                contexto.etiquetaDepartamento(),
                contexto.subtituloEncabezado(),
                contexto.preguntaClave(),
                tendencia.titulo(),
                tendencia.subtitulo(),
                tendencia.unidad(),
                contexto.tituloTop(),
                contexto.subtituloTop(),
                contexto.etiquetaTopBadge(),
                contexto.reglaNegocio(),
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
    // CONTEXTO TEXTUAL POR DEPARTAMENTO
    // =========================================================================

    private ContextoVista construirContextoVista(String departamento) {
        if (DEPT_OPERACIONES.equals(departamento)) {
            return new ContextoVista(
                    "INTELIGENCIA DE NEGOCIOS · OPERACIONES & APROBACIONES",
                    "Control del embudo de solicitudes, tiempos de respuesta SLA (< 24h) y atención prioritaria Plan $25 (< 12h).",
                    "Pregunta clave: ¿Aprobamos las solicitudes dentro del SLA operativo sin estancar planes prioritarios?",
                    "Tendencia Temporal de Solicitudes",
                    "Solicitudes de comercios recibidas por mes frente a meta operativa (5/mes)",
                    "Estado de Solicitudes",
                    "Distribución del embudo de revisión y prioridad SLA",
                    "SLA",
                    "Priorizar revisión Plan $25 (< 12h) y resolver cola general (< 24h)",
                    "Desglose Táctico de Solicitudes y SLA",
                    "Cola de revisión ordenada por severidad de espera y prioridad comercial"
            );
        }

        if (DEPT_ADQUISICION.equals(departamento)) {
            return new ContextoVista(
                    "INTELIGENCIA DE NEGOCIOS · ADQUISICIÓN & MUNICIPIOS",
                    "Expansión territorial en municipios registrados, presencia activa en mapa y calidad de coordenadas GPS.",
                    "Pregunta clave: ¿Cubrimos todos los municipios del catálogo con comercios activos y georreferenciados?",
                    "Tendencia Temporal de Altas de Comercios",
                    "Comercios incorporados al directorio por mes frente a meta de captación (4/mes)",
                    "Top Municipios",
                    "Concentración territorial de comercios activos en la ruta",
                    "TOP 4",
                    "Garantizar coordenadas GPS válidas en el 100% de comercios publicados",
                    "Desglose Táctico Territorial y Cobertura GPS",
                    "Estado de publicación en mapa, georreferenciación y cobertura municipal"
            );
        }

        return new ContextoVista(
                "INTELIGENCIA DE NEGOCIOS · DIRECCIÓN COMERCIAL & PLANES",
                "Monitoreo ejecutivo de ingresos recurrentes (MRR), ticket promedio, adopción de planes destacados y pipeline.",
                "Pregunta clave: ¿Alcanzamos la meta de ingresos recurrentes (MRR) e impulsamos los planes $15 y $25?",
                "Tendencia Temporal de Ingresos (MRR)",
                "Ingresos recurrentes estimados de comercios publicados por mes frente a meta ($100)",
                "Distribución por Plan",
                "Participación de planes $25, $15 y $5 y municipio comercial líder",
                "PLANES",
                "Impulsar migración a planes $15 y $25 y activar ingresos en revisión",
                "Desglose Táctico Comercial y Pipeline",
                "Suscripciones activas e ingresos potenciales pendientes de activación"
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
            Double planPrecioRaw = extraerPlanPrecioDeMapa(datos);
            PlanInfo plan = resolverPlan(planIdRaw, planNombreRaw, planPrecioRaw, catalogoPlanes);

            String lugarIdRaw = extraerTexto(datos.get("lugarId"));
            String municipioRaw = extraerTexto(datos.get("municipio"));
            String municipio = resolverMunicipio(lugarIdRaw, municipioRaw, catalogoLugares);

            Instant fechaRegistro = parsearInstant(datos.get("fechaRegistro"));
            if (fechaRegistro == null) {
                fechaRegistro = parsearInstant(datos.get("creadoEn"));
            }
            if (fechaRegistro == null) {
                fechaRegistro = parsearInstant(datos.get("actualizadoEn"));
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

            String nombre = primerTextoNoVacio(
                    extraerTexto(datos.get("nombre")),
                    extraerTexto(datos.get("nombreNegocio")),
                    "Comercio sin nombre"
            );
            String categoria = primerTextoNoVacio(extraerTexto(datos.get("categoria")), "Comercio");
            String estadoRaw = extraerTexto(datos.get("estado"));
            String estado = estadoRaw == null ? "pendiente" : estadoRaw.trim().toLowerCase(Locale.ROOT);
            boolean publicado = "publicado".equalsIgnoreCase(estado);

            String planIdRaw = extraerPlanIdDeMapa(datos);
            String planNombreRaw = extraerPlanNombreDeMapa(datos);
            Double planPrecioRaw = extraerPlanPrecioDeMapa(datos);
            PlanInfo plan = resolverPlan(planIdRaw, planNombreRaw, planPrecioRaw, catalogoPlanes);
            if (plan.id() == null && plan.precio() <= 0.0
                    && solicitudVinculada != null && solicitudVinculada.plan().precio() > 0.0) {
                plan = solicitudVinculada.plan();
            }

            String lugarIdRaw = extraerTexto(datos.get("lugarId"));
            String municipioRaw = extraerTexto(datos.get("municipio"));
            String municipio = resolverMunicipio(lugarIdRaw, municipioRaw, catalogoLugares);
            if ("Sin municipio".equals(municipio) && solicitudVinculada != null) {
                municipio = solicitudVinculada.municipio();
            }

            boolean tieneGps = tieneCoordenadasValidas(datos);

            Instant fechaRegistro = parsearInstant(datos.get("fechaRegistro"));
            if (fechaRegistro == null) {
                fechaRegistro = parsearInstant(datos.get("creadoEn"));
            }
            if (fechaRegistro == null && solicitudVinculada != null) {
                fechaRegistro = solicitudVinculada.fechaRegistro();
            }
            if (fechaRegistro == null) {
                fechaRegistro = parsearInstant(datos.get("actualizadoEn"));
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
                    fechaRegistro
            ));
        }
        return lista;
    }

    // =========================================================================
    // CÁLCULO DE 4 KPIS ADAPTADOS POR DEPARTAMENTO
    // =========================================================================

    private List<KpiCard> calcularKpisPorDepartamento(
            String departamento,
            List<ComercioInterno> comercios,
            List<SolicitudInterna> solicitudes,
            CatalogoLugares catalogoLugares,
            Instant ahora
    ) {
        if (DEPT_OPERACIONES.equals(departamento)) {
            return calcularKpisOperaciones(solicitudes);
        }
        if (DEPT_ADQUISICION.equals(departamento)) {
            return calcularKpisAdquisicion(comercios, catalogoLugares, ahora);
        }
        return calcularKpisComercial(comercios, solicitudes);
    }

    private List<KpiCard> calcularKpisComercial(
            List<ComercioInterno> comercios,
            List<SolicitudInterna> solicitudes
    ) {
        List<ComercioInterno> activos = comercios.stream().filter(ComercioInterno::publicado).toList();
        int totalActivos = activos.size();

        // 1. Ingresos Recurrentes (MRR)
        double mrr = 0.0;
        int activosConPlan = 0;
        int planesDestacados = 0;
        for (ComercioInterno c : activos) {
            double precio = c.plan().precio();
            if (precio > 0.0) {
                mrr += precio;
                activosConPlan++;
            }
            if (c.plan().esDestacado()) {
                planesDestacados++;
            }
        }
        mrr = redondear2(mrr);

        double pctMetaMrr = (mrr / META_MRR_ACTIVO) * 100.0;
        String semMrr = semaforoPorCumplimiento(pctMetaMrr);
        String subMrr = totalActivos == 0
                ? "0 comercios activos · Meta $" + (int) META_MRR_ACTIVO
                : activosConPlan + " activos con plan · Meta $" + (int) META_MRR_ACTIVO;
        KpiCard kpiMrr = new KpiCard(
                "comercial_mrr",
                "Ingresos Recurrentes (MRR)",
                mrr,
                formatearMoneda(mrr),
                subMrr,
                "MRR",
                semMrr,
                etiquetaSemaforo(semMrr),
                activosConPlan + " comercios publicados sumando planes activos"
        );

        // 2. Ticket Promedio por Comercio (MRR / comercios activos)
        double ticketPromedio = totalActivos > 0 ? redondear2(mrr / totalActivos) : 0.0;
        String semTicket;
        if (ticketPromedio >= META_TICKET_PROMEDIO) {
            semTicket = "ok";
        } else if (ticketPromedio >= 10.0) {
            semTicket = "warn";
        } else {
            semTicket = "risk";
        }
        String subTicket = totalActivos == 0
                ? "Sin comercios activos · Meta ≥ $15"
                : "En " + totalActivos + (totalActivos == 1 ? " comercio activo" : " comercios activos") + " · Meta ≥ $15";
        KpiCard kpiTicket = new KpiCard(
                "comercial_ticket",
                "Ticket Promedio por Comercio",
                ticketPromedio,
                formatearMoneda(ticketPromedio),
                subTicket,
                "Ticket",
                semTicket,
                etiquetaSemaforo(semTicket),
                totalActivos > 0
                        ? "MRR (" + formatearMoneda(mrr) + ") dividido entre " + totalActivos + " comercios activos"
                        : "Sin comercios publicados para promediar"
        );

        // 3. Comercios en Planes Destacados ($15 / $25)
        double pctDestacados = totalActivos > 0
                ? redondear1((planesDestacados * 100.0) / totalActivos)
                : 0.0;
        String semDestacados;
        if (totalActivos > 0 && pctDestacados >= META_PLANES_DESTACADOS_PCT) {
            semDestacados = "ok";
        } else if (totalActivos > 0 && pctDestacados >= 25.0) {
            semDestacados = "warn";
        } else {
            semDestacados = "risk";
        }
        String valorDestacados = planesDestacados + " (" + formatearPorcentajeCorto(pctDestacados) + "%)";
        String subDestacados = totalActivos == 0
                ? "Planes $15 y $25 · Meta ≥ 50%"
                : planesDestacados + " de " + totalActivos + " en planes $15 · $25";
        KpiCard kpiDestacados = new KpiCard(
                "comercial_destacados",
                "Comercios en Planes Destacados",
                pctDestacados,
                valorDestacados,
                subDestacados,
                "Planes",
                semDestacados,
                etiquetaSemaforo(semDestacados),
                planesDestacados + " comercios activos en Plan Socio ($15) o Socio Premium ($25)"
        );

        // 4. Ingreso Potencial en Revisión (suma de precios en solicitudes pendientes)
        double ingresoPotencial = 0.0;
        int pendientesCount = 0;
        int pendientesRiesgoSla = 0;
        for (SolicitudInterna s : solicitudes) {
            if (!"PENDIENTE".equals(s.estado())) {
                continue;
            }
            pendientesCount++;
            ingresoPotencial += s.plan().precio();
            Double h = s.horasPendiente();
            if (h != null && (h > HORAS_SLA_CRITICO || (s.plan().esPrioritario() && h > HORAS_SLA_OBSERVACION))) {
                pendientesRiesgoSla++;
            }
        }
        ingresoPotencial = redondear2(ingresoPotencial);

        String semPotencial;
        if (pendientesRiesgoSla > 0) {
            semPotencial = "risk";
        } else if (pendientesCount > 0) {
            semPotencial = "warn";
        } else {
            semPotencial = "ok";
        }
        String subPotencial = pendientesCount == 0
                ? "0 solicitudes pendientes en cola"
                : pendientesCount + (pendientesCount == 1 ? " solicitud pendiente por activar" : " solicitudes pendientes por activar");
        KpiCard kpiPotencial = new KpiCard(
                "comercial_potencial",
                "Ingreso Potencial en Revisión",
                ingresoPotencial,
                formatearMoneda(ingresoPotencial),
                subPotencial,
                "Pipeline",
                semPotencial,
                etiquetaSemaforo(semPotencial),
                pendientesCount + " solicitudes pendientes equivalentes a " + formatearMoneda(ingresoPotencial) + "/mes"
        );

        return List.of(kpiMrr, kpiTicket, kpiDestacados, kpiPotencial);
    }

    private List<KpiCard> calcularKpisOperaciones(List<SolicitudInterna> solicitudes) {
        int totalSolicitudes = solicitudes.size();
        int aprobadasOPublicadas = 0;
        int pendientesTotales = 0;
        int estancadas24h = 0;
        int observacion12a24 = 0;
        int prioritariasPendientes = 0;
        int prioritariasVencidas = 0;
        double sumaHorasPendientes = 0.0;
        int pendientesConFecha = 0;

        for (SolicitudInterna s : solicitudes) {
            if (esSolicitudAprobadaTotal(s.estado())) {
                aprobadasOPublicadas++;
            }
            if ("PENDIENTE".equals(s.estado())) {
                pendientesTotales++;
                boolean esPrio = s.plan().esPrioritario();
                if (esPrio) {
                    prioritariasPendientes++;
                }
                Double h = s.horasPendiente();
                if (h != null) {
                    sumaHorasPendientes += h;
                    pendientesConFecha++;
                    if (h > HORAS_SLA_CRITICO) {
                        estancadas24h++;
                    } else if (h >= HORAS_SLA_OBSERVACION) {
                        observacion12a24++;
                    }
                    if (esPrio && h > HORAS_SLA_OBSERVACION) {
                        prioritariasVencidas++;
                    }
                }
            }
        }

        // 1. Tasa de Aprobación (% aprobadas/publicadas sobre total de solicitudes)
        double tasaAprobacion = totalSolicitudes > 0
                ? redondear1((aprobadasOPublicadas * 100.0) / totalSolicitudes)
                : 0.0;
        String semTasa;
        if (totalSolicitudes == 0) {
            semTasa = "warn";
        } else if (tasaAprobacion >= META_TASA_APROBACION) {
            semTasa = "ok";
        } else if (tasaAprobacion >= 75.0) {
            semTasa = "warn";
        } else {
            semTasa = "risk";
        }
        String subTasa = totalSolicitudes == 0
                ? "0 solicitudes registradas · Meta ≥ 90%"
                : aprobadasOPublicadas + " de " + totalSolicitudes + " totales · Meta ≥ 90%";
        KpiCard kpiTasa = new KpiCard(
                "operaciones_aprobacion",
                "Tasa de Aprobación",
                tasaAprobacion,
                String.format(Locale.US, "%.1f%%", tasaAprobacion),
                subTasa,
                "Conversión",
                semTasa,
                etiquetaSemaforo(semTasa),
                aprobadasOPublicadas + " solicitudes aprobadas o publicadas sobre " + totalSolicitudes + " totales"
        );

        // 2. Solicitudes Estancadas (>24h)
        String semEstancadas;
        if (estancadas24h > MAX_ESTANCADAS_SLA) {
            semEstancadas = "risk";
        } else if (estancadas24h == MAX_ESTANCADAS_SLA || observacion12a24 > 0) {
            semEstancadas = "warn";
        } else {
            semEstancadas = "ok";
        }
        String subEstancadas = estancadas24h > 0
                ? estancadas24h + " fuera de SLA (>24h) · Máx: 1"
                : "Máximo permitido: 1 · Dentro de SLA";
        KpiCard kpiEstancadas = new KpiCard(
                "operaciones_estancadas",
                "Solicitudes Estancadas (>24h)",
                (double) estancadas24h,
                String.valueOf(estancadas24h),
                subEstancadas,
                "SLA",
                semEstancadas,
                etiquetaSemaforo(semEstancadas),
                estancadas24h + " solicitudes pendientes superan las 24 horas de espera"
        );

        // 3. Prioritarias en Espera (Plan $25)
        String semPrioritarias;
        if (prioritariasVencidas > 0) {
            semPrioritarias = "risk";
        } else if (prioritariasPendientes > 0) {
            semPrioritarias = "warn";
        } else {
            semPrioritarias = "ok";
        }
        String subPrioritarias;
        if (prioritariasPendientes == 0) {
            subPrioritarias = "Sin pendientes Plan $25 · SLA < 12h";
        } else if (prioritariasVencidas > 0) {
            subPrioritarias = prioritariasVencidas + " con >12h · SLA crítico < 12h";
        } else {
            subPrioritarias = "En tiempo · Meta atención < 12h";
        }
        KpiCard kpiPrioritarias = new KpiCard(
                "operaciones_prioritarias",
                "Prioritarias en Espera (Plan $25)",
                (double) prioritariasPendientes,
                String.valueOf(prioritariasPendientes),
                subPrioritarias,
                "Plan $25",
                semPrioritarias,
                etiquetaSemaforo(semPrioritarias),
                prioritariasPendientes + " solicitudes pendientes del Plan Socio Premium ($25)"
        );

        // 4. Solicitudes Pendientes Totales
        double esperaPromedio = pendientesConFecha > 0
                ? redondear1(sumaHorasPendientes / pendientesConFecha)
                : 0.0;
        String semPendientes;
        if (pendientesTotales == 0) {
            semPendientes = "ok";
        } else if (estancadas24h > 0 || prioritariasVencidas > 0
                || (pendientesConFecha > 0 && esperaPromedio > HORAS_SLA_CRITICO)) {
            semPendientes = "risk";
        } else if (pendientesTotales > 2
                || (pendientesConFecha > 0 && esperaPromedio >= HORAS_SLA_OBSERVACION)
                || pendientesConFecha < pendientesTotales) {
            semPendientes = "warn";
        } else {
            semPendientes = "ok";
        }
        String subPendientes;
        if (pendientesTotales == 0) {
            subPendientes = "Cola al día · Meta espera < 12h";
        } else if (pendientesConFecha > 0) {
            subPendientes = "Espera prom: " + formatearHoras(esperaPromedio) + " · Meta < 12h";
        } else {
            subPendientes = "Por revisar · Meta espera < 12h";
        }
        KpiCard kpiPendientes = new KpiCard(
                "operaciones_pendientes",
                "Solicitudes Pendientes Totales",
                (double) pendientesTotales,
                String.valueOf(pendientesTotales),
                subPendientes,
                "Cola",
                semPendientes,
                etiquetaSemaforo(semPendientes),
                pendientesTotales + " solicitudes abiertas pendientes de dictamen administrativo"
        );

        return List.of(kpiTasa, kpiEstancadas, kpiPrioritarias, kpiPendientes);
    }

    private List<KpiCard> calcularKpisAdquisicion(
            List<ComercioInterno> comercios,
            CatalogoLugares catalogoLugares,
            Instant ahora
    ) {
        List<ComercioInterno> activos = comercios.stream().filter(ComercioInterno::publicado).toList();
        int totalComercios = comercios.size();
        int totalActivos = activos.size();

        // 1. Comercios Activos en Mapa
        String semActivos;
        if (totalActivos == 0) {
            semActivos = "risk";
        } else {
            double pctPublicados = (totalActivos * 100.0) / Math.max(1, totalComercios);
            if (pctPublicados >= 90.0) {
                semActivos = "ok";
            } else if (pctPublicados >= 70.0) {
                semActivos = "warn";
            } else {
                semActivos = "risk";
            }
        }
        String subActivos = totalComercios == 0
                ? "Sin comercios registrados"
                : totalActivos + " publicados de " + totalComercios + " en directorio";
        KpiCard kpiActivos = new KpiCard(
                "adquisicion_activos",
                "Comercios Activos en Mapa",
                (double) totalActivos,
                String.valueOf(totalActivos),
                subActivos,
                "Directorio",
                semActivos,
                etiquetaSemaforo(semActivos),
                totalActivos + " comercios con estado publicado visibles para turistas"
        );

        // 2. Municipios Cubiertos (municipios con >=1 comercio activo vs total en lugares)
        Set<String> clavesMunicipiosActivos = new HashSet<>();
        for (ComercioInterno c : activos) {
            if (!"Sin municipio".equals(c.municipio())) {
                clavesMunicipiosActivos.add(normalizarClave(c.municipio()));
            }
        }

        int totalLugares = catalogoLugares.porId().size();
        int municipiosCubiertos;
        if (totalLugares > 0) {
            int coincidenciasCatalogo = 0;
            for (String nombreLugar : catalogoLugares.porId().values()) {
                if (clavesMunicipiosActivos.contains(normalizarClave(nombreLugar))) {
                    coincidenciasCatalogo++;
                }
            }
            municipiosCubiertos = coincidenciasCatalogo;
        } else {
            municipiosCubiertos = clavesMunicipiosActivos.size();
        }

        double pctMunicipios = totalLugares > 0
                ? redondear1((municipiosCubiertos * 100.0) / totalLugares)
                : 0.0;
        String semMunicipios;
        if (totalLugares == 0) {
            semMunicipios = municipiosCubiertos > 0 ? "warn" : "risk";
        } else if (pctMunicipios >= 80.0) {
            semMunicipios = "ok";
        } else if (pctMunicipios >= 40.0) {
            semMunicipios = "warn";
        } else {
            semMunicipios = "risk";
        }
        String valorMunicipios = totalLugares > 0
                ? municipiosCubiertos + " / " + totalLugares
                : String.valueOf(municipiosCubiertos);
        String subMunicipios = totalLugares > 0
                ? formatearPorcentajeCorto(pctMunicipios) + "% de " + totalLugares + " destinos en lugares"
                : "Colección lugares sin registros";
        KpiCard kpiMunicipios = new KpiCard(
                "adquisicion_municipios",
                "Municipios Cubiertos",
                (double) municipiosCubiertos,
                valorMunicipios,
                subMunicipios,
                "Territorio",
                semMunicipios,
                etiquetaSemaforo(semMunicipios),
                municipiosCubiertos + " de " + totalLugares + " municipios registrados cuentan con al menos 1 comercio activo"
        );

        // 3. Cobertura Georreferenciada (% de comercios activos con coordenadas válidas)
        int activosConGps = (int) activos.stream().filter(ComercioInterno::tieneGps).count();
        double pctGps = totalActivos > 0
                ? redondear1((activosConGps * 100.0) / totalActivos)
                : 0.0;
        String semGps;
        if (totalActivos == 0) {
            semGps = "risk";
        } else if (activosConGps == totalActivos) {
            semGps = "ok";
        } else if (pctGps >= 80.0) {
            semGps = "warn";
        } else {
            semGps = "risk";
        }
        String subGps = totalActivos == 0
                ? "Sin comercios activos · Meta 100%"
                : activosConGps + " de " + totalActivos + " activos con GPS válido";
        KpiCard kpiGps = new KpiCard(
                "adquisicion_gps",
                "Cobertura Georreferenciada",
                pctGps,
                String.format(Locale.US, "%.1f%%", pctGps),
                subGps,
                "GPS",
                semGps,
                etiquetaSemaforo(semGps),
                activosConGps + " comercios activos tienen latitud y longitud válidas en Firestore"
        );

        // 4. Nuevos Registros (últimos 30 días)
        Instant corte30Dias = ahora.minus(Duration.ofDays(30));
        int nuevos30Dias = 0;
        int sinFecha = 0;
        for (ComercioInterno c : comercios) {
            Instant fecha = c.fechaRegistro();
            if (fecha == null) {
                sinFecha++;
                continue;
            }
            if (!fecha.isBefore(corte30Dias) && !fecha.isAfter(ahora.plus(Duration.ofDays(1)))) {
                nuevos30Dias++;
            }
        }

        String semNuevos;
        if (nuevos30Dias >= META_MENSUAL_ADQUISICION) {
            semNuevos = "ok";
        } else if (nuevos30Dias >= 2) {
            semNuevos = "warn";
        } else {
            semNuevos = "risk";
        }
        String subNuevos;
        if (totalComercios == 0) {
            subNuevos = "Sin registros · Meta ≥ " + (int) META_MENSUAL_ADQUISICION + " / 30d";
        } else if (sinFecha > 0) {
            subNuevos = "Últimos 30d (" + sinFecha + " sin fecha) · Meta ≥ " + (int) META_MENSUAL_ADQUISICION;
        } else {
            subNuevos = "Altas últimos 30 días · Meta ≥ " + (int) META_MENSUAL_ADQUISICION;
        }
        KpiCard kpiNuevos = new KpiCard(
                "adquisicion_nuevos",
                "Nuevos Registros (últimos 30 días)",
                (double) nuevos30Dias,
                String.valueOf(nuevos30Dias),
                subNuevos,
                "Altas 30d",
                semNuevos,
                etiquetaSemaforo(semNuevos),
                nuevos30Dias + " comercios registrados durante los últimos 30 días"
        );

        return List.of(kpiActivos, kpiMunicipios, kpiGps, kpiNuevos);
    }

    // =========================================================================
    // TENDENCIA TEMPORAL (ÚLTIMOS 6 MESES REALES POR DEPARTAMENTO)
    // =========================================================================

    private TendenciaMensual calcularTendenciaMensual(
            String departamento,
            ContextoVista contexto,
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
        String unidad;
        double metaMensual;
        String metaFormateada;
        boolean esMoneda;

        if (DEPT_OPERACIONES.equals(departamento)) {
            etiquetaMetrica = "Solicitudes recibidas por mes";
            unidad = UNIDAD_ENTERO;
            metaMensual = META_MENSUAL_OPERACIONES;
            metaFormateada = String.valueOf((int) META_MENSUAL_OPERACIONES);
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
            etiquetaMetrica = "Comercios registrados por mes";
            unidad = UNIDAD_ENTERO;
            metaMensual = META_MENSUAL_ADQUISICION;
            metaFormateada = String.valueOf((int) META_MENSUAL_ADQUISICION);
            esMoneda = false;
            for (ComercioInterno c : comercios) {
                if (c.fechaRegistro() == null) {
                    continue;
                }
                YearMonth ym = YearMonth.from(c.fechaRegistro().atZone(ZONA_OPERATIVA));
                if (acumulador.containsKey(ym)) {
                    acumulador.put(ym, acumulador.get(ym) + 1.0);
                }
            }
        } else {
            etiquetaMetrica = "Ingresos estimados por mes (USD)";
            unidad = UNIDAD_MONEDA;
            metaMensual = META_MENSUAL_COMERCIAL;
            metaFormateada = formatearMonedaCorta(META_MENSUAL_COMERCIAL);
            esMoneda = true;
            for (ComercioInterno c : comercios) {
                if (!c.publicado() || c.fechaRegistro() == null) {
                    continue;
                }
                YearMonth ym = YearMonth.from(c.fechaRegistro().atZone(ZONA_OPERATIVA));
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
        double referenciaEscala = Math.max(maxValor, metaMensual);

        List<PuntoMensual> meses = new ArrayList<>(6);
        for (YearMonth ym : ventana) {
            double valor = redondear2(acumulador.getOrDefault(ym, 0.0));
            int porcentajeBarra;
            if (referenciaEscala <= 0.0 || valor <= 0.0) {
                porcentajeBarra = 8;
            } else {
                porcentajeBarra = Math.max(14, Math.min(100, (int) Math.round((valor / referenciaEscala) * 100.0)));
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

        return new TendenciaMensual(
                contexto.tituloTendencia(),
                contexto.subtituloTendencia(),
                etiquetaMetrica,
                unidad,
                metaMensual,
                metaFormateada,
                meses
        );
    }

    // =========================================================================
    // TARJETA DERECHA (TOP 4 ELEMENTOS POR DEPARTAMENTO)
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
            List<ComercioInterno> baseMapa = comercios.stream().filter(ComercioInterno::publicado).toList();
            if (baseMapa.isEmpty()) {
                baseMapa = comercios;
            }

            Map<String, Integer> conteoMunicipios = new LinkedHashMap<>();
            for (String nombreLugar : catalogoLugares.porId().values()) {
                conteoMunicipios.putIfAbsent(nombreLugar, 0);
            }
            for (ComercioInterno c : baseMapa) {
                String muni = c.municipio();
                if (!"Sin municipio".equals(muni)) {
                    conteoMunicipios.merge(muni, 1, Integer::sum);
                }
            }
            int total = baseMapa.size();
            List<Map.Entry<String, Integer>> ordenados = new ArrayList<>(conteoMunicipios.entrySet());
            ordenados.sort(Comparator.<Map.Entry<String, Integer>>comparingInt(Map.Entry::getValue).reversed()
                    .thenComparing(Map.Entry::getKey, String.CASE_INSENSITIVE_ORDER));

            List<TopElemento> top = new ArrayList<>(4);
            for (int i = 0; i < Math.min(4, ordenados.size()); i++) {
                Map.Entry<String, Integer> entry = ordenados.get(i);
                top.add(crearTopElemento(entry.getKey(), entry.getValue(), total));
            }
            while (top.size() < 4) {
                top.add(crearTopElemento("Sin municipios registrados", 0, total));
            }
            return top;
        }

        // Default: DEPT_COMERCIAL (distribución por plan + municipio líder)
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
        return new TopElemento(etiqueta, cantidad, pct, cantidad + " (" + formatearPorcentajeCorto(pct) + "%)");
    }

    // =========================================================================
    // DESGLOSE TÁCTICO Y SEMAFORIZACIÓN OPERATIVA POR DEPARTAMENTO
    // =========================================================================

    private List<FilaTactica> construirFilasTacticas(
            String departamento,
            List<ComercioInterno> comercios,
            List<SolicitudInterna> solicitudes,
            CatalogoLugares catalogoLugares
    ) {
        List<FilaTactica> filas = new ArrayList<>();

        if (DEPT_OPERACIONES.equals(departamento)) {
            for (SolicitudInterna s : solicitudes) {
                filas.add(construirFilaOperativaSolicitud(s));
            }
            if (filas.isEmpty()) {
                for (ComercioInterno c : comercios) {
                    filas.add(construirFilaTerritorialComercio(c));
                }
            }
            filas.sort(Comparator
                    .comparingInt((FilaTactica f) -> pesoSemaforo(f.semaforo()))
                    .thenComparing((FilaTactica f) -> !f.esPlanPrioritario())
                    .thenComparing(FilaTactica::horasPendiente, Comparator.nullsLast(Comparator.reverseOrder()))
                    .thenComparing(FilaTactica::titulo, String.CASE_INSENSITIVE_ORDER));
            return filas;
        }

        if (DEPT_ADQUISICION.equals(departamento)) {
            Set<String> municipiosConActivo = new HashSet<>();
            for (ComercioInterno c : comercios) {
                if (c.publicado() && !"Sin municipio".equals(c.municipio())) {
                    municipiosConActivo.add(normalizarClave(c.municipio()));
                }
                filas.add(construirFilaTerritorialComercio(c));
            }
            for (Map.Entry<String, String> entry : catalogoLugares.porId().entrySet()) {
                String nombreLugar = entry.getValue();
                if (!municipiosConActivo.contains(normalizarClave(nombreLugar))) {
                    filas.add(new FilaTactica(
                            entry.getKey(),
                            "LUGAR",
                            nombreLugar,
                            "Destino en catálogo · Sin comercios publicados",
                            nombreLugar,
                            "Cobertura territorial",
                            0.0,
                            false,
                            "0 comercios activos",
                            null,
                            "warn",
                            "Observación",
                            "Captar o publicar al menos 1 comercio en " + nombreLugar
                    ));
                }
            }
            filas.sort(Comparator
                    .comparingInt((FilaTactica f) -> pesoSemaforo(f.semaforo()))
                    .thenComparing((FilaTactica f) -> !"COMERCIO".equals(f.origen()))
                    .thenComparing(FilaTactica::municipio, String.CASE_INSENSITIVE_ORDER)
                    .thenComparing(FilaTactica::titulo, String.CASE_INSENSITIVE_ORDER));
            return filas;
        }

        // Default: DEPT_COMERCIAL (comercios monetizando + solicitudes con ingreso en revisión/aprobación)
        for (SolicitudInterna s : solicitudes) {
            if ("PENDIENTE".equals(s.estado())) {
                filas.add(construirFilaComercialSolicitudPendiente(s));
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
                        formatearMonedaCorta(s.plan().precio()) + "/mes · Sin registrar",
                        null,
                        "warn",
                        "Observación",
                        "Registrar y publicar comercio para activar " + formatearMonedaCorta(s.plan().precio()) + "/mes"
                ));
            }
        }

        for (ComercioInterno c : comercios) {
            String semaforo;
            String etiqueta;
            String metrica;
            String accion;
            String precioMes = formatearMonedaCorta(c.plan().precio()) + "/mes";

            if (!c.tieneGps()) {
                semaforo = "risk";
                etiqueta = "Riesgo SLA";
                metrica = precioMes + " · Sin GPS";
                accion = "Completar coordenadas GPS para sostener suscripción";
            } else if (!c.publicado()) {
                semaforo = "warn";
                etiqueta = "Observación";
                metrica = precioMes + " · Oculto";
                accion = "Publicar comercio para activar ingreso recurrente";
            } else {
                semaforo = "ok";
                etiqueta = "En Meta";
                metrica = precioMes + " · Activo";
                accion = c.plan().esDestacado()
                        ? "Plan destacado activo en meta comercial"
                        : "Suscripción activa (candidato a upgrade $15/$25)";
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
                    metrica,
                    null,
                    semaforo,
                    etiqueta,
                    accion
            ));
        }

        filas.sort(Comparator
                .comparingInt((FilaTactica f) -> pesoSemaforo(f.semaforo()))
                .thenComparing(Comparator.comparingDouble(FilaTactica::planPrecio).reversed())
                .thenComparing(FilaTactica::horasPendiente, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(FilaTactica::titulo, String.CASE_INSENSITIVE_ORDER));
        return filas;
    }

    private FilaTactica construirFilaOperativaSolicitud(SolicitudInterna s) {
        String estado = s.estado();
        if ("PENDIENTE".equals(estado)) {
            return construirFilaSolicitudPendiente(s);
        }
        if ("APROBADO".equals(estado)) {
            return new FilaTactica(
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
                    "Crear comercio en directorio desde solicitud aprobada"
            );
        }
        if ("COMERCIO_REGISTRADO".equals(estado)) {
            return new FilaTactica(
                    s.id(),
                    "SOLICITUD",
                    s.nombreNegocio(),
                    s.categoria() + " · REGISTRADO",
                    s.municipio(),
                    s.plan().nombre(),
                    s.plan().precio(),
                    s.plan().esPrioritario(),
                    "Comercio creado · sin publicar",
                    null,
                    "warn",
                    "Observación",
                    "Publicar comercio vinculado para cerrar el flujo"
            );
        }
        if ("COMERCIO_REGISTRADO_Y_PUBLICADO".equals(estado)) {
            return new FilaTactica(
                    s.id(),
                    "SOLICITUD",
                    s.nombreNegocio(),
                    s.categoria() + " · PUBLICADO",
                    s.municipio(),
                    s.plan().nombre(),
                    s.plan().precio(),
                    s.plan().esPrioritario(),
                    "Resuelta · comercio publicado",
                    null,
                    "ok",
                    "En Meta",
                    "Flujo de aprobación y publicación completado"
            );
        }
        if ("RECHAZADO".equals(estado)) {
            return new FilaTactica(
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
            );
        }
        return new FilaTactica(
                s.id(),
                "SOLICITUD",
                s.nombreNegocio(),
                s.categoria() + " · " + estado,
                s.municipio(),
                s.plan().nombre(),
                s.plan().precio(),
                s.plan().esPrioritario(),
                "Estado: " + estado,
                null,
                "warn",
                "Observación",
                "Verificar estado de solicitud en panel admin"
        );
    }

    private FilaTactica construirFilaTerritorialComercio(ComercioInterno c) {
        String semaforo;
        String etiqueta;
        String metricaSla;
        String accion;

        if (!c.tieneGps()) {
            semaforo = "risk";
            etiqueta = "Riesgo SLA";
            metricaSla = "Sin coordenadas GPS";
            accion = "Completar latitud y longitud GPS en " + c.municipio();
        } else if (!c.publicado()) {
            semaforo = "warn";
            etiqueta = "Observación";
            metricaSla = "Registrado · sin publicar";
            accion = "Publicar comercio en mapa de " + c.municipio();
        } else if ("Sin municipio".equals(c.municipio())) {
            semaforo = "warn";
            etiqueta = "Observación";
            metricaSla = "Publicado · sin municipio";
            accion = "Asociar comercio a un municipio del catálogo";
        } else {
            semaforo = "ok";
            etiqueta = "En Meta";
            metricaSla = "Publicado · GPS activo";
            accion = "Cobertura verificada en " + c.municipio();
        }

        return new FilaTactica(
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
        );
    }

    private FilaTactica construirFilaComercialSolicitudPendiente(SolicitudInterna s) {
        FilaTactica base = construirFilaSolicitudPendiente(s);
        String precioMes = formatearMonedaCorta(s.plan().precio()) + "/mes";
        return new FilaTactica(
                base.id(),
                base.origen(),
                base.titulo(),
                base.subtitulo(),
                base.municipio(),
                base.planNombre(),
                base.planPrecio(),
                base.esPlanPrioritario(),
                precioMes + " · " + base.metricaSla(),
                base.horasPendiente(),
                base.semaforo(),
                base.etiquetaSemaforo(),
                base.accionSugerida()
        );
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
            String key = entry.getKey();
            if ("coordenadas".equals(key) || "ubicacionCoordenadas".equals(key)
                    || "plan".equals(key) || "creadoEn".equals(key)
                    || "actualizadoEn".equals(key) || "fechaRegistro".equals(key)) {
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

    private Double extraerPlanPrecioDeMapa(Map<String, Object> datos) {
        Double directo = extraerDouble(datos.get("planPrecio"));
        if (directo != null && directo >= 0.0) {
            return directo;
        }
        Object planObj = datos.get("plan");
        if (planObj instanceof Map<?, ?> planMap) {
            Double anidado = extraerDouble(planMap.get("precio"));
            if (anidado != null && anidado >= 0.0) {
                return anidado;
            }
        }
        return null;
    }

    private PlanInfo resolverPlan(
            String planIdRaw,
            String planNombreRaw,
            Double planPrecioRaw,
            Map<String, PlanInfo> catalogo
    ) {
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
            double precioSeguro = (planPrecioRaw != null && Double.isFinite(planPrecioRaw) && planPrecioRaw >= 0.0)
                    ? planPrecioRaw
                    : 0.0;
            return new PlanInfo(null, planNombreRaw.trim(), precioSeguro);
        }

        if (planPrecioRaw != null && Double.isFinite(planPrecioRaw) && planPrecioRaw > 0.0) {
            return new PlanInfo(null, "Plan ($" + Math.round(planPrecioRaw) + ")", planPrecioRaw);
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
        if (!sonCoordenadasValidas(lat, lng)) {
            Object ubicacionObj = datos.get("ubicacionCoordenadas");
            if (ubicacionObj instanceof Map<?, ?> ubicacionMap) {
                lat = extraerDouble(ubicacionMap.get("latitud"));
                lng = extraerDouble(ubicacionMap.get("longitud"));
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
        if (valor instanceof Map<?, ?> mapaTs) {
            Object secObj = mapaTs.containsKey("seconds") ? mapaTs.get("seconds") : mapaTs.get("_seconds");
            Object nanoObj = mapaTs.containsKey("nanos") ? mapaTs.get("nanos") : mapaTs.get("_nanoseconds");
            Double sec = extraerDouble(secObj);
            Double nanos = extraerDouble(nanoObj);
            if (sec != null && sec > 0) {
                return Instant.ofEpochSecond(sec.longValue(), nanos != null ? nanos.longValue() : 0L);
            }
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
        String clave = normalizarClave(departamento);
        if (clave.isEmpty()) {
            return DEPT_COMERCIAL;
        }
        if (clave.startsWith("operacion")) {
            return DEPT_OPERACIONES;
        }
        if (clave.startsWith("adquisicion")) {
            return DEPT_ADQUISICION;
        }
        return DEPT_COMERCIAL;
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

    private String formatearPorcentajeCorto(double pct) {
        if (!Double.isFinite(pct) || pct == 0.0) {
            return "0";
        }
        return pct == Math.floor(pct)
                ? String.valueOf((int) pct)
                : String.format(Locale.US, "%.1f", pct);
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

    private record ContextoVista(
            String etiquetaDepartamento,
            String subtituloEncabezado,
            String preguntaClave,
            String tituloTendencia,
            String subtituloTendencia,
            String tituloTop,
            String subtituloTop,
            String etiquetaTopBadge,
            String reglaNegocio,
            String tituloTactico,
            String subtituloTactico
    ) {
    }

    private record PlanInfo(String id, String nombre, double precio) {
        boolean esPrioritario() {
            return precio >= PRECIO_PLAN_PRIORITARIO || PLAN_PREMIUM_ID.equalsIgnoreCase(id);
        }

        boolean esDestacado() {
            return precio >= PRECIO_PLAN_DESTACADO
                    || PLAN_SOCIO_ID.equalsIgnoreCase(id)
                    || PLAN_PREMIUM_ID.equalsIgnoreCase(id);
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
            Instant fechaRegistro
    ) {
    }
}
