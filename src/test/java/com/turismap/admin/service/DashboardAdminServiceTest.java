package com.turismap.admin.service;

import com.google.api.core.ApiFutures;
import com.google.cloud.Timestamp;
import com.google.cloud.firestore.CollectionReference;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.QuerySnapshot;
import com.turismap.admin.model.DashboardAdminResumen;
import com.turismap.admin.model.DashboardAdminResumen.KpiCard;
import com.turismap.admin.model.DashboardAdminResumen.PuntoMensual;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DashboardAdminServiceTest {

    private Firestore firestore;
    private CollectionReference colComercios;
    private CollectionReference colSolicitudes;
    private CollectionReference colPlanes;
    private CollectionReference colLugares;
    private DashboardAdminService service;

    @BeforeEach
    void setUp() {
        firestore = mock(Firestore.class);
        colComercios = mock(CollectionReference.class);
        colSolicitudes = mock(CollectionReference.class);
        colPlanes = mock(CollectionReference.class);
        colLugares = mock(CollectionReference.class);

        when(firestore.collection("comercios")).thenReturn(colComercios);
        when(firestore.collection("solicitudes_comercio")).thenReturn(colSolicitudes);
        when(firestore.collection("planes_comercio")).thenReturn(colPlanes);
        when(firestore.collection("lugares")).thenReturn(colLugares);

        service = new DashboardAdminService(firestore);
    }

    @Test
    void transformaKpisTendenciaYTextosEnLosTresDepartamentos() {
        Instant ahora = Instant.now();

        // 3 planes reales
        QuerySnapshot planesSnap = snapshot(List.of(
                doc("presencia_basica", Map.of("nombre", "Presencia Básica", "precio", 5.0)),
                doc("socio_turismap", Map.of("nombre", "Socio TurisMap", "precio", 15.0)),
                doc("socio_premium", Map.of("nombre", "Socio Premium", "precio", 25.0))
        ));

        // 5 lugares reales (municipios)
        QuerySnapshot lugaresSnap = snapshot(List.of(
                doc("ataco", Map.of("nombre", "Concepción de Ataco")),
                doc("juayua", Map.of("nombre", "Juayúa")),
                doc("apaneca", Map.of("nombre", "Apaneca")),
                doc("salcoatitan", Map.of("nombre", "Salcoatitán")),
                doc("nahuizalco", Map.of("nombre", "Nahuizalco"))
        ));

        // Comercios: 3 publicados que suman $75 ($25 + $25 + $25) y 1 pendiente sin GPS ni fecha
        Timestamp tsReciente = Timestamp.ofTimeSecondsAndNanos(ahora.minus(Duration.ofDays(3)).getEpochSecond(), 0);
        Map<String, Object> com1 = new LinkedHashMap<>();
        com1.put("nombre", "Café Ataco");
        com1.put("categoria", "Cafetería");
        com1.put("estado", "publicado");
        com1.put("planId", "socio_premium");
        com1.put("lugarId", "ataco");
        com1.put("latitud", 13.87);
        com1.put("longitud", -89.85);
        com1.put("creadoEn", tsReciente);

        Map<String, Object> com2 = new LinkedHashMap<>();
        com2.put("nombre", "Hotel Juayúa");
        com2.put("categoria", "Hotel");
        com2.put("estado", "publicado");
        com2.put("planId", "socio_premium");
        com2.put("lugarId", "juayua");
        com2.put("coordenadas", Map.of("latitud", 13.84, "longitud", -89.75));
        com2.put("creadoEn", tsReciente);

        Map<String, Object> com3 = new LinkedHashMap<>();
        com3.put("nombre", "Artesanías Ataco");
        com3.put("categoria", "Artesanías");
        com3.put("estado", "publicado");
        com3.put("planId", "socio_premium");
        com3.put("lugarId", "ataco");
        // Sin coordenadas válidas para probar cobertura georreferenciada parcial
        com3.put("creadoEn", tsReciente);

        Map<String, Object> com4SinFecha = new LinkedHashMap<>();
        com4SinFecha.put("nombre", "Mirador Borrador");
        com4SinFecha.put("estado", "pendiente");
        com4SinFecha.put("planId", "presencia_basica");
        com4SinFecha.put("lugarId", "apaneca");

        QuerySnapshot comerciosSnap = snapshot(List.of(
                doc("c1", com1),
                doc("c2", com2),
                doc("c3", com3),
                doc("c4", com4SinFecha)
        ));

        // Solicitudes: 2 pendientes (una Plan $25 >30h estancada, una Plan $15 <4h), 2 publicadas, 1 rechazada
        Map<String, Object> sol1 = Map.of(
                "nombreNegocio", "Tour Cascadas",
                "categoria", "Tours",
                "estado", "PENDIENTE",
                "planId", "socio_premium",
                "lugarId", "juayua",
                "fechaRegistro", ahora.minus(Duration.ofHours(30)).toString()
        );
        Map<String, Object> sol2 = Map.of(
                "nombreNegocio", "Pupusería El Sol",
                "categoria", "Restaurante",
                "estado", "PENDIENTE",
                "planId", "socio_turismap",
                "lugarId", "apaneca",
                "fechaRegistro", ahora.minus(Duration.ofHours(4)).toString()
        );
        Map<String, Object> sol3 = Map.of(
                "nombreNegocio", "Café Ataco",
                "estado", "COMERCIO_REGISTRADO_Y_PUBLICADO",
                "planId", "socio_premium",
                "lugarId", "ataco",
                "fechaRegistro", ahora.minus(Duration.ofDays(3)).toString()
        );
        Map<String, Object> sol4 = Map.of(
                "nombreNegocio", "Hotel Juayúa",
                "estado", "APROBADO",
                "planId", "socio_premium",
                "lugarId", "juayua",
                "fechaRegistro", ahora.minus(Duration.ofDays(2)).toString()
        );
        Map<String, Object> sol5 = Map.of(
                "nombreNegocio", "Kiosco Cerrado",
                "estado", "RECHAZADO",
                "planId", "presencia_basica",
                "lugarId", "nahuizalco",
                "fechaRegistro", ahora.minus(Duration.ofDays(1)).toString()
        );

        QuerySnapshot solicitudesSnap = snapshot(List.of(
                doc("s1", sol1),
                doc("s2", sol2),
                doc("s3", sol3),
                doc("s4", sol4),
                doc("s5", sol5)
        ));

        when(colPlanes.get()).thenReturn(ApiFutures.immediateFuture(planesSnap));
        when(colLugares.get()).thenReturn(ApiFutures.immediateFuture(lugaresSnap));
        when(colComercios.get()).thenReturn(ApiFutures.immediateFuture(comerciosSnap));
        when(colSolicitudes.get()).thenReturn(ApiFutures.immediateFuture(solicitudesSnap));

        DashboardAdminResumen comercial = service.obtenerResumen("comercial");
        DashboardAdminResumen operaciones = service.obtenerResumen("operaciones");
        DashboardAdminResumen adquisicion = service.obtenerResumen("adquisicion");

        // 1. Validar vista COMERCIAL
        assertEquals("comercial", comercial.departamento());
        assertEquals("moneda", comercial.unidadTendencia());
        assertEquals(4, comercial.kpis().size());
        assertEquals("Ingresos Recurrentes (MRR)", comercial.kpis().get(0).titulo());
        assertEquals("$75.00", comercial.kpis().get(0).valorFormateado());
        assertEquals("Ticket Promedio por Comercio", comercial.kpis().get(1).titulo());
        assertEquals("$25.00", comercial.kpis().get(1).valorFormateado());
        assertEquals("Comercios en Planes Destacados", comercial.kpis().get(2).titulo());
        assertEquals("3 (100%)", comercial.kpis().get(2).valorFormateado());
        assertEquals("Ingreso Potencial en Revisión", comercial.kpis().get(3).titulo());
        assertEquals("$40.00", comercial.kpis().get(3).valorFormateado());

        PuntoMensual ultimoMesComercial = comercial.tendenciaMensual().meses().get(5);
        assertTrue(ultimoMesComercial.valorFormateado().startsWith("$"));
        assertEquals("$75", ultimoMesComercial.valorFormateado());

        // 2. Validar vista OPERACIONES
        assertEquals("operaciones", operaciones.departamento());
        assertEquals("entero", operaciones.unidadTendencia());
        assertNotEquals(comercial.preguntaClave(), operaciones.preguntaClave());
        assertNotEquals(comercial.tituloTendencia(), operaciones.tituloTendencia());
        assertEquals("Tasa de Aprobación", operaciones.kpis().get(0).titulo());
        assertEquals("40.0%", operaciones.kpis().get(0).valorFormateado()); // 2 aprobadas/publicadas de 5
        assertEquals("Solicitudes Estancadas (>24h)", operaciones.kpis().get(1).titulo());
        assertEquals("1", operaciones.kpis().get(1).valorFormateado());
        assertEquals("Prioritarias en Espera (Plan $25)", operaciones.kpis().get(2).titulo());
        assertEquals("1", operaciones.kpis().get(2).valorFormateado());
        assertEquals("risk", operaciones.kpis().get(2).semaforo()); // >12h Plan $25
        assertEquals("Solicitudes Pendientes Totales", operaciones.kpis().get(3).titulo());
        assertEquals("2", operaciones.kpis().get(3).valorFormateado());

        for (PuntoMensual pm : operaciones.tendenciaMensual().meses()) {
            assertFalse(pm.valorFormateado().contains("$"), "Operaciones no debe mostrar símbolo $");
        }

        // 3. Validar vista ADQUISICIÓN
        assertEquals("adquisicion", adquisicion.departamento());
        assertEquals("entero", adquisicion.unidadTendencia());
        assertNotEquals(operaciones.preguntaClave(), adquisicion.preguntaClave());
        assertEquals("Comercios Activos en Mapa", adquisicion.kpis().get(0).titulo());
        assertEquals("3", adquisicion.kpis().get(0).valorFormateado());
        assertEquals("Municipios Cubiertos", adquisicion.kpis().get(1).titulo());
        assertEquals("2 / 5", adquisicion.kpis().get(1).valorFormateado()); // Ataco y Juayúa cubiertos de 5
        assertEquals("Cobertura Georreferenciada", adquisicion.kpis().get(2).titulo());
        assertEquals("66.7%", adquisicion.kpis().get(2).valorFormateado()); // 2 de 3 activos con GPS
        assertEquals("Nuevos Registros (últimos 30 días)", adquisicion.kpis().get(3).titulo());
        assertEquals("3", adquisicion.kpis().get(3).valorFormateado());

        for (PuntoMensual pm : adquisicion.tendenciaMensual().meses()) {
            assertFalse(pm.valorFormateado().contains("$"), "Adquisición no debe mostrar símbolo $");
        }
    }

    @Test
    void manejaColeccionesVaciasSinDivisionPorCero() {
        QuerySnapshot vacio = snapshot(List.of());
        when(colPlanes.get()).thenReturn(ApiFutures.immediateFuture(vacio));
        when(colLugares.get()).thenReturn(ApiFutures.immediateFuture(vacio));
        when(colComercios.get()).thenReturn(ApiFutures.immediateFuture(vacio));
        when(colSolicitudes.get()).thenReturn(ApiFutures.immediateFuture(vacio));

        for (String dept : List.of("comercial", "operaciones", "adquisicion")) {
            DashboardAdminResumen res = service.obtenerResumen(dept);
            assertNotNull(res);
            assertEquals(4, res.kpis().size());
            for (KpiCard kpi : res.kpis()) {
                assertNotNull(kpi.titulo());
                assertNotNull(kpi.valorFormateado());
                assertTrue(List.of("ok", "warn", "risk").contains(kpi.semaforo()));
            }
            assertEquals(6, res.tendenciaMensual().meses().size());
        }
    }

    private QuerySnapshot snapshot(List<QueryDocumentSnapshot> docs) {
        QuerySnapshot snap = mock(QuerySnapshot.class);
        when(snap.isEmpty()).thenReturn(docs.isEmpty());
        when(snap.getDocuments()).thenReturn(docs);
        return snap;
    }

    private QueryDocumentSnapshot doc(String id, Map<String, Object> data) {
        QueryDocumentSnapshot d = mock(QueryDocumentSnapshot.class);
        when(d.getId()).thenReturn(id);
        when(d.getData()).thenReturn(data);
        when(d.getString("nombre")).thenReturn(data.get("nombre") instanceof String s ? s : null);
        when(d.get("precio")).thenReturn(data.get("precio"));
        return d;
    }
}
