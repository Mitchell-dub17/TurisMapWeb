(() => {
    'use strict';

    const API_RESUMEN_URL = '/api/admin/dashboard/resumen';

    const FALLBACK_POR_DEPARTAMENTO = {
        comercial: {
            eyebrow: 'INTELIGENCIA DE NEGOCIOS · DIRECCIÓN COMERCIAL & PLANES',
            subtituloEncabezado: 'Monitoreo ejecutivo de ingresos recurrentes (MRR), ticket promedio, adopción de planes destacados y pipeline.',
            preguntaClave: 'Pregunta clave: ¿Alcanzamos la meta de ingresos recurrentes (MRR) e impulsamos los planes $15 y $25?',
            tituloTendencia: 'Tendencia Temporal de Ingresos (MRR)',
            subtituloTendencia: 'Ingresos recurrentes estimados de comercios publicados por mes frente a meta ($100)',
            unidadTendencia: 'moneda',
            tituloTop: 'Distribución por Plan',
            subtituloTop: 'Participación de planes $25, $15 y $5 y municipio comercial líder',
            etiquetaTopBadge: 'PLANES',
            reglaNegocio: 'Impulsar migración a planes $15 y $25 y activar ingresos en revisión',
            tituloTactico: 'Desglose Táctico Comercial y Pipeline',
            subtituloTactico: 'Suscripciones activas e ingresos potenciales pendientes de activación',
            kpis: [
                { titulo: 'Ingresos Recurrentes (MRR)', valorFormateado: '$0.00', subtitulo: '0 comercios activos · Meta $150', categoria: 'MRR' },
                { titulo: 'Ticket Promedio por Comercio', valorFormateado: '$0.00', subtitulo: 'Sin comercios activos · Meta ≥ $15', categoria: 'Ticket' },
                { titulo: 'Comercios en Planes Destacados', valorFormateado: '0 (0%)', subtitulo: 'Planes $15 y $25 · Meta ≥ 50%', categoria: 'Planes' },
                { titulo: 'Ingreso Potencial en Revisión', valorFormateado: '$0.00', subtitulo: '0 solicitudes pendientes en cola', categoria: 'Pipeline' }
            ],
            top: [
                { etiqueta: 'Plan Socio Premium ($25)', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Plan Socio TurisMap ($15)', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Plan Presencia Básica ($5)', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Municipio Líder en Ruta', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' }
            ]
        },
        operaciones: {
            eyebrow: 'INTELIGENCIA DE NEGOCIOS · OPERACIONES & APROBACIONES',
            subtituloEncabezado: 'Control del embudo de solicitudes, tiempos de respuesta SLA (< 24h) y atención prioritaria Plan $25 (< 12h).',
            preguntaClave: 'Pregunta clave: ¿Aprobamos las solicitudes dentro del SLA operativo sin estancar planes prioritarios?',
            tituloTendencia: 'Tendencia Temporal de Solicitudes',
            subtituloTendencia: 'Solicitudes de comercios recibidas por mes frente a meta operativa (5/mes)',
            unidadTendencia: 'entero',
            tituloTop: 'Estado de Solicitudes',
            subtituloTop: 'Distribución del embudo de revisión y prioridad SLA',
            etiquetaTopBadge: 'SLA',
            reglaNegocio: 'Priorizar revisión Plan $25 (< 12h) y resolver cola general (< 24h)',
            tituloTactico: 'Desglose Táctico de Solicitudes y SLA',
            subtituloTactico: 'Cola de revisión ordenada por severidad de espera y prioridad comercial',
            kpis: [
                { titulo: 'Tasa de Aprobación', valorFormateado: '0.0%', subtitulo: '0 solicitudes registradas · Meta ≥ 90%', categoria: 'Conversión' },
                { titulo: 'Solicitudes Estancadas (>24h)', valorFormateado: '0', subtitulo: 'Máximo permitido: 1 · Dentro de SLA', categoria: 'SLA' },
                { titulo: 'Prioritarias en Espera (Plan $25)', valorFormateado: '0', subtitulo: 'Sin pendientes Plan $25 · SLA < 12h', categoria: 'Plan $25' },
                { titulo: 'Solicitudes Pendientes Totales', valorFormateado: '0', subtitulo: 'Cola al día · Meta espera < 12h', categoria: 'Cola' }
            ],
            top: [
                { etiqueta: 'Solicitudes Plan $25 (Prioridad <12h)', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Solicitudes Aprobadas / Publicadas', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Solicitudes Pendientes de Revisión', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Solicitudes Rechazadas', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' }
            ]
        },
        adquisicion: {
            eyebrow: 'INTELIGENCIA DE NEGOCIOS · ADQUISICIÓN & MUNICIPIOS',
            subtituloEncabezado: 'Expansión territorial en municipios registrados, presencia activa en mapa y calidad de coordenadas GPS.',
            preguntaClave: 'Pregunta clave: ¿Cubrimos todos los municipios del catálogo con comercios activos y georreferenciados?',
            tituloTendencia: 'Tendencia Temporal de Altas de Comercios',
            subtituloTendencia: 'Comercios incorporados al directorio por mes frente a meta de captación (4/mes)',
            unidadTendencia: 'entero',
            tituloTop: 'Top Municipios',
            subtituloTop: 'Concentración territorial de comercios activos en la ruta',
            etiquetaTopBadge: 'TOP 4',
            reglaNegocio: 'Garantizar coordenadas GPS válidas en el 100% de comercios publicados',
            tituloTactico: 'Desglose Táctico Territorial y Cobertura GPS',
            subtituloTactico: 'Estado de publicación en mapa, georreferenciación y cobertura municipal',
            kpis: [
                { titulo: 'Comercios Activos en Mapa', valorFormateado: '0', subtitulo: 'Sin comercios registrados', categoria: 'Directorio' },
                { titulo: 'Municipios Cubiertos', valorFormateado: '0 / 0', subtitulo: 'Colección lugares sin registros', categoria: 'Territorio' },
                { titulo: 'Cobertura Georreferenciada', valorFormateado: '0.0%', subtitulo: 'Sin comercios activos · Meta 100%', categoria: 'GPS' },
                { titulo: 'Nuevos Registros (últimos 30 días)', valorFormateado: '0', subtitulo: 'Altas últimos 30 días · Meta ≥ 4', categoria: 'Altas 30d' }
            ],
            top: [
                { etiqueta: 'Sin municipios registrados', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Sin municipios registrados', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Sin municipios registrados', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' },
                { etiqueta: 'Sin municipios registrados', cantidad: 0, porcentaje: 0, resumen: '0 (0%)' }
            ]
        }
    };

    const estado = {
        departamento: 'comercial',
        semaforo: 'all',
        ultimoResumen: null,
        cachePorDepartamento: {},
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

        const deptInicial = normalizarDepartamento(dom.selectDepartamento ? dom.selectDepartamento.value : 'comercial');
        estado.departamento = deptInicial;
        actualizarBotonesSemaforo(estado.semaforo);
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
        dom.eyebrow = document.getElementById('bi-admin-eyebrow');
        dom.headerSubtitle = document.getElementById('bi-admin-header-subtitle');
        dom.question = document.getElementById('bi-admin-question');

        dom.selectDepartamento = document.getElementById('bi-admin-departamento');
        dom.grupoSemaforo = document.getElementById('bi-admin-semaforo-filtros');
        dom.countOk = document.getElementById('bi-admin-count-ok');
        dom.countWarn = document.getElementById('bi-admin-count-warn');
        dom.countRisk = document.getElementById('bi-admin-count-risk');

        dom.kpiGrid = document.getElementById('bi-admin-kpi-grid');
        dom.kpiCards = dom.kpiGrid
            ? Array.from(dom.kpiGrid.querySelectorAll('.bi-kpi-card')).slice(0, 4).map((card) => {
                const footerSpans = card.querySelectorAll('.bi-kpi-footer span');
                return {
                    card,
                    pill: card.querySelector('.status-pill'),
                    title: card.querySelector('.bi-kpi-title'),
                    value: card.querySelector('.bi-kpi-value'),
                    sub: footerSpans[0] || null,
                    cat: footerSpans[1] || null
                };
            })
            : [];

        dom.trendTitle = document.getElementById('bi-admin-trend-title');
        dom.trendSubtitle = document.getElementById('bi-admin-trend-subtitle');
        dom.trendLegendReal = document.getElementById('bi-admin-trend-legend-real');
        dom.trendLegendMeta = document.getElementById('bi-admin-trend-legend-meta');
        dom.trendBars = document.getElementById('bi-admin-trend-bars');
        dom.trendLabels = document.getElementById('bi-admin-trend-labels');

        dom.topTitle = document.getElementById('bi-admin-top-title');
        dom.topSubtitle = document.getElementById('bi-admin-top-subtitle');
        dom.topBadge = document.getElementById('bi-admin-top-badge');
        dom.topList = document.getElementById('bi-admin-top-list');
        dom.ruleText = document.getElementById('bi-admin-rule-text');

        dom.tacticalTitle = document.getElementById('bi-admin-tactical-title');
        dom.tacticalSubtitle = document.getElementById('bi-admin-tactical-subtitle');
        dom.tacticalStatus = document.getElementById('bi-admin-tactical-status');
        dom.tacticalBody = document.getElementById('bi-admin-tactical-body');
        dom.modalReglas = document.getElementById('modal-bi-reglas-admin');
    }

    function inicializarEventos() {
        if (dom.selectDepartamento) {
            dom.selectDepartamento.addEventListener('change', (event) => {
                const nuevoDept = normalizarDepartamento(event.target.value);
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
                const nuevoEstado = normalizarFiltroSemaforo(boton.getAttribute('data-bi-status'));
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
        const filtro = normalizarFiltroSemaforo(statusActivo);
        dom.grupoSemaforo.querySelectorAll('[data-bi-status]').forEach((btn) => {
            const esActivo = btn.getAttribute('data-bi-status') === filtro;
            btn.classList.toggle('active', esActivo);
        });
    }

    async function cargarResumen(departamentoSolicitado) {
        if (!verificarSesionAdmin()) {
            cerrarSesion();
            return;
        }

        const departamento = normalizarDepartamento(departamentoSolicitado);

        if (estado.controladorActual) {
            estado.controladorActual.abort();
        }

        const controlador = new AbortController();
        estado.controladorActual = controlador;
        const secuencia = ++estado.secuenciaSolicitud;

        const resumenEnCache = estado.cachePorDepartamento[departamento];
        if (resumenEnCache) {
            estado.ultimoResumen = resumenEnCache;
            renderizarResumen(resumenEnCache);
        } else {
            renderizarEstadoCarga(departamento);
        }

        try {
            const token = localStorage.getItem('token');
            const url = `${API_RESUMEN_URL}?departamento=${encodeURIComponent(departamento)}`;
            const respuesta = await fetch(url, {
                method: 'GET',
                cache: 'no-store',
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
                renderizarEstadoError(mensajePermisos, departamento);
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

            const deptNormalizado = normalizarDepartamento(datos && datos.departamento ? datos.departamento : departamento);
            estado.cachePorDepartamento[deptNormalizado] = datos;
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
            renderizarEstadoError(
                error && error.message ? error.message : 'No se pudo conectar con el servidor.',
                departamento
            );
        } finally {
            if (estado.controladorActual === controlador) {
                estado.controladorActual = null;
            }
        }
    }

    // =========================================================================
    // ESTADOS DE UI: CARGA, ERROR Y RESUMEN COMPLETO
    // =========================================================================

    function renderizarEstadoCarga(departamento) {
        const fb = obtenerFallbackDepartamento(departamento);

        if (dom.eyebrow) dom.eyebrow.textContent = fb.eyebrow;
        if (dom.headerSubtitle) dom.headerSubtitle.textContent = fb.subtituloEncabezado;
        if (dom.question) dom.question.textContent = fb.preguntaClave;

        if (dom.countOk) dom.countOk.textContent = '—';
        if (dom.countWarn) dom.countWarn.textContent = '—';
        if (dom.countRisk) dom.countRisk.textContent = '—';

        if (dom.trendTitle) dom.trendTitle.textContent = fb.tituloTendencia;
        if (dom.trendSubtitle) dom.trendSubtitle.textContent = fb.subtituloTendencia;
        if (dom.topTitle) dom.topTitle.textContent = fb.tituloTop;
        if (dom.topSubtitle) dom.topSubtitle.textContent = fb.subtituloTop;
        if (dom.topBadge) dom.topBadge.textContent = fb.etiquetaTopBadge;
        if (dom.ruleText) dom.ruleText.textContent = fb.reglaNegocio;
        if (dom.tacticalTitle) dom.tacticalTitle.textContent = fb.tituloTactico;
        if (dom.tacticalSubtitle) dom.tacticalSubtitle.textContent = fb.subtituloTactico;

        if (dom.tacticalStatus) {
            dom.tacticalStatus.textContent = 'CARGANDO...';
        }

        dom.kpiCards.forEach((slot, idx) => {
            const kpiFallback = fb.kpis[idx] || fb.kpis[0];
            if (slot.title) slot.title.textContent = kpiFallback.titulo;
            if (slot.value) {
                slot.value.textContent = '—';
                slot.value.removeAttribute('title');
            }
            if (slot.sub) slot.sub.textContent = kpiFallback.subtitulo;
            if (slot.cat) slot.cat.textContent = kpiFallback.categoria;
            actualizarPillElemento(slot.pill, 'empty', 'Cargando...');
        });

        renderizarFilaMensajeTabla('Cargando métricas e indicadores desde Firebase Firestore...');
    }

    function renderizarEstadoError(mensaje, departamento) {
        const dept = normalizarDepartamento(departamento || estado.departamento);

        if (dom.tacticalStatus) {
            dom.tacticalStatus.textContent = 'ERROR DE CARGA';
        }

        if (!estado.ultimoResumen || normalizarDepartamento(estado.ultimoResumen.departamento) !== dept) {
            aplicarVistaPorDefecto(dept);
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
            renderizarEstadoError('La respuesta del servidor no tiene un formato válido.', estado.departamento);
            return;
        }

        const dept = normalizarDepartamento(resumen.departamento || estado.departamento);
        estado.departamento = dept;
        if (dom.selectDepartamento && dom.selectDepartamento.value !== dept) {
            dom.selectDepartamento.value = dept;
        }

        renderizarEncabezado(resumen, dept);
        renderizarContadoresSemaforo(resumen.contadoresSemaforo);
        actualizarBotonesSemaforo(estado.semaforo);
        renderizarKpis(resumen.kpis, dept);
        renderizarTendenciaMensual(resumen, dept);
        renderizarTopElementos(resumen, dept);
        renderizarTablaTactica(resumen, dept);
    }

    // =========================================================================
    // RENDERIZADO POR SECCIÓN (100% DOM SEGURO CONTRA XSS)
    // =========================================================================

    function renderizarEncabezado(resumen, dept) {
        const fb = obtenerFallbackDepartamento(dept);
        if (dom.eyebrow) {
            dom.eyebrow.textContent = textoSeguro(resumen.etiquetaDepartamento, fb.eyebrow);
        }
        if (dom.headerSubtitle) {
            dom.headerSubtitle.textContent = textoSeguro(resumen.subtituloEncabezado, fb.subtituloEncabezado);
        }
        if (dom.question) {
            dom.question.textContent = textoSeguro(resumen.preguntaClave, fb.preguntaClave);
        }
    }

    function renderizarContadoresSemaforo(contadores) {
        const ok = enteroSeguro(contadores && contadores.ok, 0);
        const warn = enteroSeguro(contadores && contadores.warn, 0);
        const risk = enteroSeguro(contadores && contadores.risk, 0);

        if (dom.countOk) dom.countOk.textContent = String(ok);
        if (dom.countWarn) dom.countWarn.textContent = String(warn);
        if (dom.countRisk) dom.countRisk.textContent = String(risk);
    }

    function aplicarVistaPorDefecto(dept) {
        const fb = obtenerFallbackDepartamento(dept);
        renderizarEncabezado({}, dept);
        renderizarContadoresSemaforo({ ok: 0, warn: 0, risk: 0 });
        renderizarKpis([], dept);
        renderizarTendenciaMensual({ unidadTendencia: fb.unidadTendencia }, dept);
        renderizarTopElementos({ topElementos: fb.top }, dept);
    }

    function renderizarKpis(kpisLista, dept) {
        const fb = obtenerFallbackDepartamento(dept);
        const lista = Array.isArray(kpisLista) ? kpisLista : [];

        dom.kpiCards.forEach((slot, idx) => {
            const kpiData = lista[idx] || null;
            const kpiFallback = fb.kpis[idx] || fb.kpis[0];

            const titulo = textoSeguro(kpiData && kpiData.titulo, kpiFallback.titulo);
            const valorTexto = textoSeguro(kpiData && kpiData.valorFormateado, kpiFallback.valorFormateado);
            const subtitulo = textoSeguro(kpiData && kpiData.subtitulo, kpiFallback.subtitulo);
            const categoria = textoSeguro(kpiData && kpiData.categoria, kpiFallback.categoria);
            const semaforo = normalizarSemaforo(kpiData && kpiData.semaforo);
            const etiquetaEstado = textoSeguro(
                kpiData && kpiData.etiquetaEstado,
                kpiData ? etiquetaPorSemaforo(semaforo) : 'Sin datos'
            );

            if (slot.title) {
                slot.title.textContent = titulo;
            }
            if (slot.value) {
                slot.value.textContent = valorTexto;
                if (kpiData && typeof kpiData.detalle === 'string' && kpiData.detalle.trim()) {
                    slot.value.title = kpiData.detalle.trim();
                } else {
                    slot.value.removeAttribute('title');
                }
            }
            if (slot.sub) {
                slot.sub.textContent = subtitulo;
            }
            if (slot.cat) {
                slot.cat.textContent = categoria;
            }

            actualizarPillElemento(slot.pill, semaforo, etiquetaEstado);
        });
    }

    function actualizarPillElemento(pill, semaforo, etiqueta) {
        if (!pill) {
            return;
        }
        pill.className = `status-pill ${clasePillPorSemaforo(semaforo)}`;
        const dot = document.createElement('span');
        dot.className = 'status-dot';
        pill.replaceChildren(dot, document.createTextNode(etiqueta));
    }

    function renderizarTendenciaMensual(resumen, dept) {
        const fb = obtenerFallbackDepartamento(dept);
        const tendencia = resumen && resumen.tendenciaMensual ? resumen.tendenciaMensual : null;

        const titulo = textoSeguro(
            (resumen && resumen.tituloTendencia) || (tendencia && tendencia.titulo),
            fb.tituloTendencia
        );
        const subtitulo = textoSeguro(
            (resumen && resumen.subtituloTendencia) || (tendencia && tendencia.subtitulo),
            fb.subtituloTendencia
        );
        const unidad = textoSeguro(
            (resumen && resumen.unidadTendencia) || (tendencia && tendencia.unidad),
            fb.unidadTendencia
        );
        const esMoneda = unidad === 'moneda';

        if (dom.trendTitle) {
            dom.trendTitle.textContent = titulo;
        }
        if (dom.trendSubtitle) {
            dom.trendSubtitle.textContent = subtitulo;
        }
        if (dom.trendLegendReal) {
            dom.trendLegendReal.textContent = esMoneda
                ? '■ Ingresos'
                : (dept === 'operaciones' ? '■ Solicitudes' : '■ Comercios');
        }
        if (dom.trendLegendMeta) {
            const metaTexto = textoSeguro(tendencia && tendencia.metaFormateada, '');
            dom.trendLegendMeta.textContent = metaTexto ? `┄ Meta (${metaTexto})` : '┄ Meta';
        }

        if (!dom.trendBars || !dom.trendLabels) {
            return;
        }

        const meses = Array.isArray(tendencia && tendencia.meses) && tendencia.meses.length === 6
            ? tendencia.meses
            : crearMesesVacios(esMoneda);

        const fragmentosBarras = document.createDocumentFragment();
        const fragmentosLabels = document.createDocumentFragment();

        meses.forEach((punto, idx) => {
            const valorNum = numeroSeguro(punto && punto.valor, 0);
            const valorTexto = formatearEtiquetaBarra(valorNum, esMoneda, punto && punto.valorFormateado);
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
                const estadoMeta = punto.cumpleMeta ? 'En meta' : 'Bajo meta';
                fill.title = `${etiquetaMes} (${punto.claveMes}): ${valorTexto} · ${estadoMeta}`;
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

    function renderizarTopElementos(resumen, dept) {
        const fb = obtenerFallbackDepartamento(dept);

        if (dom.topTitle) {
            dom.topTitle.textContent = textoSeguro(resumen && resumen.tituloTop, fb.tituloTop);
        }
        if (dom.topSubtitle) {
            dom.topSubtitle.textContent = textoSeguro(resumen && resumen.subtituloTop, fb.subtituloTop);
        }
        if (dom.topBadge) {
            dom.topBadge.textContent = textoSeguro(resumen && resumen.etiquetaTopBadge, fb.etiquetaTopBadge);
        }
        if (dom.ruleText) {
            dom.ruleText.textContent = textoSeguro(resumen && resumen.reglaNegocio, fb.reglaNegocio);
        }

        if (!dom.topList) {
            return;
        }

        const topElementos = resumen && Array.isArray(resumen.topElementos) ? resumen.topElementos : null;
        const elementos = topElementos && topElementos.length > 0
            ? topElementos.slice(0, 4)
            : fb.top;

        const fragmento = document.createDocumentFragment();
        elementos.forEach((item) => {
            const pct = limitar(numeroSeguro(item && item.porcentaje, 0), 0, 100);
            const etiqueta = textoSeguro(item && item.etiqueta, 'Sin categoría');
            const resumenTexto = textoSeguro(item && item.resumen, `${enteroSeguro(item && item.cantidad, 0)} (0%)`);

            const row = document.createElement('div');

            const head = document.createElement('div');
            head.className = 'bi-top-row-head';

            const spanNombre = document.createElement('span');
            spanNombre.textContent = etiqueta;

            const spanResumen = document.createElement('span');
            spanResumen.textContent = resumenTexto;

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

    function renderizarTablaTactica(resumen, deptExplicito) {
        const dept = normalizarDepartamento(deptExplicito || (resumen && resumen.departamento) || estado.departamento);
        const fb = obtenerFallbackDepartamento(dept);
        const desglose = resumen && resumen.desgloseTactico ? resumen.desgloseTactico : null;
        const todasLasFilas = Array.isArray(desglose && desglose.filas) ? desglose.filas : [];

        if (dom.tacticalTitle) {
            dom.tacticalTitle.textContent = textoSeguro(desglose && desglose.titulo, fb.tituloTactico);
        }
        if (dom.tacticalSubtitle) {
            dom.tacticalSubtitle.textContent = textoSeguro(desglose && desglose.subtitulo, fb.subtituloTactico);
        }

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
                'No existen registros en Firestore para este departamento todavía.'
            );
            return;
        }

        const filtroActivo = normalizarFiltroSemaforo(estado.semaforo);
        const filasFiltradas = filtroActivo === 'all'
            ? todasLasFilas
            : todasLasFilas.filter((f) => normalizarSemaforo(f && f.semaforo) === filtroActivo);

        if (filasFiltradas.length === 0) {
            renderizarFilaMensajeTabla(
                'No hay registros en este departamento que coincidan con el filtro de semaforización seleccionado.'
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
        pill.append(dot, document.createTextNode(textoSeguro(fila && fila.etiquetaSemaforo, etiquetaPorSemaforo(semaforo))));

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

    function normalizarDepartamento(valor) {
        const limpio = typeof valor === 'string'
            ? valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
            : '';
        if (limpio.startsWith('operacion')) {
            return 'operaciones';
        }
        if (limpio.startsWith('adquisicion')) {
            return 'adquisicion';
        }
        return 'comercial';
    }

    function obtenerFallbackDepartamento(dept) {
        return FALLBACK_POR_DEPARTAMENTO[normalizarDepartamento(dept)] || FALLBACK_POR_DEPARTAMENTO.comercial;
    }

    function formatearEtiquetaBarra(valorNum, esMoneda, textoServidor) {
        if (esMoneda) {
            if (typeof textoServidor === 'string' && textoServidor.trim().startsWith('$')) {
                return textoServidor.trim();
            }
            if (!Number.isFinite(valorNum) || valorNum === 0) {
                return '$0';
            }
            return Number.isInteger(valorNum) ? `$${valorNum}` : `$${valorNum.toFixed(2)}`;
        }
        return String(Math.max(0, Math.round(Number.isFinite(valorNum) ? valorNum : 0)));
    }

    function crearMesesVacios(esMoneda) {
        const ceroTexto = esMoneda ? '$0' : '0';
        return Array.from({ length: 6 }, (_, i) => ({
            claveMes: '',
            etiqueta: `Mes ${i + 1}`,
            valor: 0,
            valorFormateado: ceroTexto,
            porcentajeBarra: 8,
            cumpleMeta: false
        }));
    }

    function normalizarFiltroSemaforo(valor) {
        if (valor === 'ok' || valor === 'warn' || valor === 'risk') {
            return valor;
        }
        return 'all';
    }

    function normalizarSemaforo(valor) {
        if (valor === 'ok' || valor === 'warn' || valor === 'risk') {
            return valor;
        }
        return 'empty';
    }

    function etiquetaPorSemaforo(semaforo) {
        switch (semaforo) {
            case 'ok':
                return 'En Meta';
            case 'warn':
                return 'Observación';
            case 'risk':
                return 'Riesgo SLA';
            default:
                return 'Sin datos';
        }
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