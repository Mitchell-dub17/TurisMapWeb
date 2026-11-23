(() => {
    'use strict';

    const API_RESUMEN_URL = '/api/admin/dashboard/resumen';

    const estado = {
        departamento: 'comercial',
        semaforo: 'all',
        ultimoResumen: null,
        controladorActual: null,
        secuenciaSolicitud: 0
    };

    const dom = {};

    document.addEventListener('DOMContentLoaded', () => {
        if (!verificarSesionAdmin()) {
            cerrarSesion();
            return;
        }

        inicializarReferenciasDom();
        inicializarEventos();

        const deptInicial = dom.selectDepartamento ? dom.selectDepartamento.value : 'comercial';
        estado.departamento = deptInicial || 'comercial';
        cargarResumen(estado.departamento);
    });

    const CLAVES_SESION = ['token', 'userTipo', 'userName', 'userCorreo', 'userTelefono'];

    function verificarSesionAdmin() {
        const token = localStorage.getItem('token');
        const rol = (localStorage.getItem('userTipo') || '').trim().toLowerCase();
        return Boolean(token && rol === 'admin');
    }

    async function cerrarSesion() {
        CLAVES_SESION.forEach((clave) => localStorage.removeItem(clave));
        try {
            if (window.firebase && typeof window.firebase.auth === 'function') {
                await window.firebase.auth().signOut();
            } else if (typeof window.signOut === 'function' && window.auth) {
                await window.signOut(window.auth);
            } else if (window.firebaseAuth && typeof window.firebaseAuth.signOut === 'function') {
                await window.firebaseAuth.signOut();
            }
        } catch (error) {
            console.warn('No se pudo cerrar sesión en Firebase Auth:', error);
        }
        window.location.replace('/login');
    }

    window.cerrarSesion = cerrarSesion;

    function inicializarReferenciasDom() {
        dom.selectDepartamento = document.getElementById('bi-admin-departamento');
        dom.grupoSemaforo = document.getElementById('bi-admin-semaforo-filtros');
        dom.countOk = document.getElementById('bi-admin-count-ok');
        dom.countWarn = document.getElementById('bi-admin-count-warn');
        dom.countRisk = document.getElementById('bi-admin-count-risk');

        dom.kpiGrid = document.getElementById('bi-admin-kpi-grid');
        dom.kpiIngresos = document.getElementById('bi-kpi-ingresos');
        dom.kpiComercios = document.getElementById('bi-kpi-comercios');
        dom.kpiConversion = document.getElementById('bi-kpi-conversion');
        dom.kpiEstancadas = document.getElementById('bi-kpi-estancadas');

        dom.trendBars = document.getElementById('bi-admin-trend-bars');
        dom.trendLabels = document.getElementById('bi-admin-trend-labels');
        dom.topList = document.getElementById('bi-admin-top-list');

        dom.tacticalStatus = document.getElementById('bi-admin-tactical-status');
        dom.tacticalBody = document.getElementById('bi-admin-tactical-body');
        dom.modalReglas = document.getElementById('modal-bi-reglas-admin');
    }

    function inicializarEventos() {
        if (dom.selectDepartamento) {
            dom.selectDepartamento.addEventListener('change', (event) => {
                const nuevoDept = event.target.value || 'comercial';
                estado.departamento = nuevoDept;
                cargarResumen(nuevoDept);
            });
        }

        if (dom.grupoSemaforo) {
            dom.grupoSemaforo.addEventListener('click', (event) => {
                const boton = event.target.closest('[data-bi-status]');
                if (!boton) {
                    return;
                }
                const nuevoEstado = boton.getAttribute('data-bi-status') || 'all';
                if (nuevoEstado === estado.semaforo) {
                    return;
                }
                estado.semaforo = nuevoEstado;
                actualizarBotonesSemaforo(nuevoEstado);

                if (estado.ultimoResumen) {
                    renderizarTablaTactica(estado.ultimoResumen);
                }
            });
        }

        if (dom.modalReglas) {
            dom.modalReglas.addEventListener('click', (event) => {
                if (event.target === dom.modalReglas) {
                    dom.modalReglas.classList.remove('active');
                }
            });

            document.addEventListener('keydown', (event) => {
                if (event.key === 'Escape' && dom.modalReglas.classList.contains('active')) {
                    dom.modalReglas.classList.remove('active');
                }
            });
        }
    }

    function actualizarBotonesSemaforo(statusActivo) {
        if (!dom.grupoSemaforo) {
            return;
        }
        dom.grupoSemaforo.querySelectorAll('[data-bi-status]').forEach((btn) => {
            const esActivo = btn.getAttribute('data-bi-status') === statusActivo;
            btn.classList.toggle('active', esActivo);
        });
    }

    async function cargarResumen(departamento) {
        if (!verificarSesionAdmin()) {
            cerrarSesion();
            return;
        }

        if (estado.controladorActual) {
            estado.controladorActual.abort();
        }

        const controlador = new AbortController();
        estado.controladorActual = controlador;
        const secuencia = ++estado.secuenciaSolicitud;

        renderizarEstadoCarga();

        try {
            const token = localStorage.getItem('token');
            const url = `${API_RESUMEN_URL}?departamento=${encodeURIComponent(departamento)}`;
            const respuesta = await fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Accept': 'application/json'
                },
                signal: controlador.signal
            });

            if (respuesta.status === 401) {
                await cerrarSesion();
                return;
            }

            if (respuesta.status === 403) {
                let mensajePermisos = 'No tienes permisos suficientes para consultar este panel administrativo.';
                try {
                    const texto = await respuesta.text();
                    if (texto) {
                        const parsed = JSON.parse(texto);
                        const detalle = parsed && (parsed.mensaje || parsed.message || parsed.error);
                        if (typeof detalle === 'string' && detalle.trim()) {
                            mensajePermisos = detalle.trim();
                        }
                    }
                } catch (_) {
                    // Mantener mensaje por defecto si el cuerpo no es JSON
                }
                renderizarEstadoError(mensajePermisos);
                return;
            }

            if (!respuesta.ok) {
                let mensajeError = `Error HTTP ${respuesta.status} al consultar el dashboard.`;
                try {
                    const texto = await respuesta.text();
                    if (texto) {
                        const parsed = JSON.parse(texto);
                        if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
                            mensajeError = parsed.error.trim();
                        }
                    }
                } catch (_) {
                    // Mantener mensaje HTTP genérico si el cuerpo no es JSON
                }
                throw new Error(mensajeError);
            }

            const datos = await respuesta.json();
            if (secuencia !== estado.secuenciaSolicitud) {
                return;
            }

            estado.ultimoResumen = datos;
            renderizarResumen(datos);
        } catch (error) {
            if (error && error.name === 'AbortError') {
                return;
            }
            if (secuencia !== estado.secuenciaSolicitud) {
                return;
            }
            console.error('Error al cargar el dashboard administrativo:', error);
            renderizarEstadoError(error && error.message ? error.message : 'No se pudo conectar con el servidor.');
        } finally {
            if (estado.controladorActual === controlador) {
                estado.controladorActual = null;
            }
        }
    }

    // =========================================================================
    // ESTADOS DE UI: CARGA, ERROR Y RESUMEN COMPLETO
    // =========================================================================

    function renderizarEstadoCarga() {
        if (dom.tacticalStatus) {
            dom.tacticalStatus.textContent = 'CARGANDO...';
        }

        if (!estado.ultimoResumen) {
            ['mrr', 'comercios', 'conversion', 'riesgo'].forEach((clave) => {
                actualizarPillKpi(clave, 'empty', 'Cargando...');
            });
        }

        renderizarFilaMensajeTabla('Cargando métricas e indicadores desde Firebase Firestore...');
    }

    function renderizarEstadoError(mensaje) {
        if (dom.tacticalStatus) {
            dom.tacticalStatus.textContent = 'ERROR DE CARGA';
        }

        if (!estado.ultimoResumen) {
            aplicarKpisVacios();
        }

        if (!dom.tacticalBody) {
            return;
        }

        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 4;
        td.className = 'table-loading';

        const contenedor = document.createElement('div');
        contenedor.className = 'bi-tactical-error';

        const texto = document.createElement('p');
        texto.className = 'bi-tactical-error-msg';
        texto.textContent = textoSeguro(mensaje, 'Ocurrió un problema al consultar los datos de Firestore.');

        const btnReintentar = document.createElement('button');
        btnReintentar.type = 'button';
        btnReintentar.className = 'btn-secondary';
        btnReintentar.textContent = 'Reintentar';
        btnReintentar.addEventListener('click', () => {
            cargarResumen(estado.departamento);
        });

        contenedor.append(texto, btnReintentar);
        td.appendChild(contenedor);
        tr.appendChild(td);
        dom.tacticalBody.replaceChildren(tr);
    }

    function renderizarResumen(resumen) {
        if (!resumen || typeof resumen !== 'object') {
            renderizarEstadoError('La respuesta del servidor no tiene un formato válido.');
            return;
        }

        renderizarContadoresSemaforo(resumen.contadoresSemaforo);
        renderizarKpis(resumen.kpis, Boolean(resumen.tieneDatos));
        renderizarTendenciaMensual(resumen.tendenciaMensual);
        renderizarTopElementos(resumen.topElementos);
        renderizarTablaTactica(resumen);
    }

    // =========================================================================
    // RENDERIZADO POR SECCIÓN (100% DOM SEGURO CONTRA XSS)
    // =========================================================================

    function renderizarContadoresSemaforo(contadores) {
        const ok = enteroSeguro(contadores && contadores.ok, 0);
        const warn = enteroSeguro(contadores && contadores.warn, 0);
        const risk = enteroSeguro(contadores && contadores.risk, 0);

        if (dom.countOk) dom.countOk.textContent = String(ok);
        if (dom.countWarn) dom.countWarn.textContent = String(warn);
        if (dom.countRisk) dom.countRisk.textContent = String(risk);
    }

    function aplicarKpisVacios() {
        if (dom.kpiIngresos) dom.kpiIngresos.textContent = '$0.00';
        if (dom.kpiComercios) dom.kpiComercios.textContent = '0';
        if (dom.kpiConversion) dom.kpiConversion.textContent = '—';
        if (dom.kpiEstancadas) dom.kpiEstancadas.textContent = '0';

        ['mrr', 'comercios', 'conversion', 'riesgo'].forEach((clave) => {
            actualizarPillKpi(clave, 'empty', 'Sin datos');
        });
    }

    function renderizarKpis(kpis, tieneDatos) {
        if (!kpis || !tieneDatos) {
            aplicarKpisVacios();
            return;
        }

        actualizarTarjetaKpi('mrr', dom.kpiIngresos, kpis.mrr, '$0.00');
        actualizarTarjetaKpi('comercios', dom.kpiComercios, kpis.comercios, '0');
        actualizarTarjetaKpi('conversion', dom.kpiConversion, kpis.conversion, '—');
        actualizarTarjetaKpi('riesgo', dom.kpiEstancadas, kpis.riesgo, '0');
    }

    function actualizarTarjetaKpi(claveKpi, elementoValor, kpiData, valorPorDefecto) {
        const valorTexto = textoSeguro(kpiData && kpiData.valorFormateado, valorPorDefecto);
        const semaforo = normalizarSemaforo(kpiData && kpiData.semaforo);
        const etiqueta = textoSeguro(kpiData && kpiData.etiquetaEstado, 'Sin datos');

        if (elementoValor) {
            elementoValor.textContent = valorTexto;
            if (kpiData && typeof kpiData.detalle === 'string' && kpiData.detalle.trim()) {
                elementoValor.title = kpiData.detalle.trim();
            } else {
                elementoValor.removeAttribute('title');
            }
        }

        actualizarPillKpi(claveKpi, semaforo, etiqueta);
    }

    function actualizarPillKpi(claveKpi, semaforo, etiqueta) {
        if (!dom.kpiGrid) {
            return;
        }
        const tarjeta = dom.kpiGrid.querySelector(`[data-bi-kpi="${claveKpi}"]`);
        if (!tarjeta) {
            return;
        }
        const pill = tarjeta.querySelector('.status-pill');
        if (!pill) {
            return;
        }

        pill.className = `status-pill ${clasePillPorSemaforo(semaforo)}`;
        const dot = document.createElement('span');
        dot.className = 'status-dot';
        pill.replaceChildren(dot, document.createTextNode(etiqueta));
    }

    function renderizarTendenciaMensual(tendencia) {
        if (!dom.trendBars || !dom.trendLabels) {
            return;
        }

        const meses = Array.isArray(tendencia && tendencia.meses) && tendencia.meses.length === 6
            ? tendencia.meses
            : crearMesesVacios();

        const fragmentosBarras = document.createDocumentFragment();
        const fragmentosLabels = document.createDocumentFragment();

        meses.forEach((punto, idx) => {
            const valorNum = numeroSeguro(punto && punto.valor, 0);
            const valorTexto = textoSeguro(punto && punto.valorFormateado, '0');
            const etiquetaMes = textoSeguro(punto && punto.etiqueta, `Mes ${idx + 1}`);
            const pct = limitar(enteroSeguro(punto && punto.porcentajeBarra, 8), 8, 100);

            const col = document.createElement('div');
            col.className = 'bi-bar-col';

            const spanVal = document.createElement('span');
            spanVal.className = 'bi-bar-val';
            spanVal.textContent = valorTexto;

            const fill = document.createElement('div');
            fill.className = valorNum > 0 ? 'bi-bar-fill has-data' : 'bi-bar-fill';
            fill.style.height = `${pct}%`;
            if (punto && punto.claveMes) {
                fill.title = `${etiquetaMes} (${punto.claveMes}): ${valorTexto}`;
            }

            col.append(spanVal, fill);
            fragmentosBarras.appendChild(col);

            const spanLabel = document.createElement('span');
            spanLabel.textContent = etiquetaMes;
            fragmentosLabels.appendChild(spanLabel);
        });

        dom.trendBars.replaceChildren(fragmentosBarras);
        dom.trendLabels.replaceChildren(fragmentosLabels);
    }

    function renderizarTopElementos(topElementos) {
        if (!dom.topList) {
            return;
        }

        const elementos = Array.isArray(topElementos) && topElementos.length > 0
            ? topElementos.slice(0, 4)
            : [
                { etiqueta: 'Plan Socio Premium ($25)', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Plan Socio TurisMap ($15)', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Plan Presencia Básica ($5)', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Municipio Líder en Ruta', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' }
            ];

        const fragmento = document.createDocumentFragment();
        elementos.forEach((item) => {
            const pct = limitar(numeroSeguro(item && item.porcentaje, 0), 0, 100);
            const etiqueta = textoSeguro(item && item.etiqueta, 'Sin categoría');
            const resumen = textoSeguro(item && item.resumen, `${enteroSeguro(item && item.cantidad, 0)} (0%)`);

            const row = document.createElement('div');

            const head = document.createElement('div');
            head.className = 'bi-top-row-head';

            const spanNombre = document.createElement('span');
            spanNombre.textContent = etiqueta;

            const spanResumen = document.createElement('span');
            spanResumen.textContent = resumen;

            head.append(spanNombre, spanResumen);

            const track = document.createElement('div');
            track.className = 'bi-progress-track';

            const fill = document.createElement('div');
            fill.className = 'bi-progress-fill';
            fill.style.width = `${pct}%`;

            track.appendChild(fill);
            row.append(head, track);
            fragmento.appendChild(row);
        });

        dom.topList.replaceChildren(fragmento);
    }

    function renderizarTablaTactica(resumen) {
        const desglose = resumen && resumen.desgloseTactico ? resumen.desgloseTactico : null;
        const todasLasFilas = Array.isArray(desglose && desglose.filas) ? desglose.filas : [];

        if (dom.tacticalStatus) {
            const estadoTexto = textoSeguro(
                desglose && desglose.estadoGeneral,
                todasLasFilas.length > 0 ? 'ACTUALIZADO' : 'SIN REGISTROS'
            );
            dom.tacticalStatus.textContent = estadoTexto;
        }

        if (!dom.tacticalBody) {
            return;
        }

        if (todasLasFilas.length === 0) {
            renderizarFilaMensajeTabla(
                'No existen registros de comercios ni solicitudes en Firestore para mostrar todavía.'
            );
            return;
        }

        const filasFiltradas = estado.semaforo === 'all'
            ? todasLasFilas
            : todasLasFilas.filter((f) => normalizarSemaforo(f && f.semaforo) === estado.semaforo);

        if (filasFiltradas.length === 0) {
            renderizarFilaMensajeTabla(
                'No hay registros que coincidan con el filtro de semaforización seleccionado.'
            );
            return;
        }

        const fragmento = document.createDocumentFragment();
        filasFiltradas.forEach((fila) => {
            fragmento.appendChild(crearFilaTacticaDom(fila));
        });

        dom.tacticalBody.replaceChildren(fragmento);
    }

    function crearFilaTacticaDom(fila) {
        const tr = document.createElement('tr');

        // Columna 1: COMERCIO / SOLICITUD
        const tdTitulo = document.createElement('td');
        const strongTitulo = document.createElement('strong');
        strongTitulo.className = 'bi-tactical-primary';
        strongTitulo.textContent = textoSeguro(fila && fila.titulo, 'Sin nombre');

        const subTitulo = document.createElement('span');
        subTitulo.className = 'bi-tactical-secondary';
        const origen = textoSeguro(fila && fila.origen, 'REGISTRO');
        const sub = textoSeguro(fila && fila.subtitulo, '');
        subTitulo.textContent = sub ? `${origen} · ${sub}` : origen;

        tdTitulo.append(strongTitulo, subTitulo);

        // Columna 2: MUNICIPIO Y PLAN
        const tdUbicacion = document.createElement('td');
        const strongMuni = document.createElement('strong');
        strongMuni.className = 'bi-tactical-primary';
        strongMuni.textContent = textoSeguro(fila && fila.municipio, 'Sin municipio');

        const subPlan = document.createElement('span');
        subPlan.className = 'bi-tactical-secondary';
        const planNombre = textoSeguro(fila && fila.planNombre, 'Sin plan');
        const planPrecio = numeroSeguro(fila && fila.planPrecio, 0);
        subPlan.textContent = planPrecio > 0 ? `${planNombre} ($${planPrecio.toFixed(0)})` : planNombre;

        tdUbicacion.append(strongMuni, subPlan);

        // Columna 3: TIEMPO / MÉTRICA SLA
        const tdSla = document.createElement('td');
        const slaTexto = document.createElement('span');
        slaTexto.className = 'bi-tactical-sla';
        slaTexto.textContent = textoSeguro(fila && fila.metricaSla, 'Sin fecha');
        tdSla.appendChild(slaTexto);

        // Columna 4: SEMÁFORO Y ACCIÓN TÁCTICA
        const tdAccion = document.createElement('td');
        const semaforo = normalizarSemaforo(fila && fila.semaforo);
        const pill = document.createElement('span');
        pill.className = `status-pill ${clasePillPorSemaforo(semaforo)}`;
        const dot = document.createElement('span');
        dot.className = 'status-dot';
        pill.append(dot, document.createTextNode(textoSeguro(fila && fila.etiquetaSemaforo, 'Sin datos')));

        const accion = document.createElement('span');
        accion.className = 'bi-tactical-action';
        accion.textContent = textoSeguro(fila && fila.accionSugerida, 'Revisar en panel admin');

        tdAccion.append(pill, accion);

        tr.append(tdTitulo, tdUbicacion, tdSla, tdAccion);
        return tr;
    }

    function renderizarFilaMensajeTabla(mensaje) {
        if (!dom.tacticalBody) {
            return;
        }
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 4;
        td.className = 'table-loading';
        td.textContent = mensaje;
        tr.appendChild(td);
        dom.tacticalBody.replaceChildren(tr);
    }

    // =========================================================================
    // UTILIDADES DEFENSIVAS
    // =========================================================================

    function crearMesesVacios() {
        return Array.from({ length: 6 }, (_, i) => ({
            claveMes: '',
            etiqueta: `Mes ${i + 1}`,
            valor: 0,
            valorFormateado: '0',
            porcentajeBarra: 8,
            cumpleMeta: false
        }));
    }

    function normalizarSemaforo(valor) {
        if (valor === 'ok' || valor === 'warn' || valor === 'risk') {
            return valor;
        }
        return 'empty';
    }

    function clasePillPorSemaforo(semaforo) {
        switch (semaforo) {
            case 'ok':
                return 'status-ok';
            case 'warn':
                return 'status-warn';
            case 'risk':
                return 'status-risk';
            default:
                return 'status-unpublished';
        }
    }

    function textoSeguro(valor, fallback) {
        if (typeof valor === 'string' && valor.trim().length > 0) {
            return valor.trim();
        }
        return fallback;
    }

    function numeroSeguro(valor, fallback) {
        const num = Number(valor);
        return Number.isFinite(num) ? num : fallback;
    }

    function enteroSeguro(valor, fallback) {
        const num = Number(valor);
        return Number.isFinite(num) ? Math.round(num) : fallback;
    }

    function limitar(valor, min, max) {
        return Math.max(min, Math.min(max, valor));
    }
})();
