document.addEventListener("DOMContentLoaded", () => {
    const API_BASE = "/api/suscripciones";

    // =========================================================================
    // 1. UTILIDADES DE SESIÓN JWT / LOCALSTORAGE, ESCAPE HTML Y FETCH
    // =========================================================================
    function escapeHtml(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function mostrarToast(mensaje) {
        const toast = document.getElementById("toast-admin");
        if (!toast) return;
        toast.textContent = mensaje;
        toast.classList.add("show");
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => toast.classList.remove("show"), 2600);
    }

    function obtenerTokenJWT() {
        const clavesComunes = ["token", "jwt", "authToken", "turismap_token", "accessToken"];
        for (const storage of [localStorage, sessionStorage]) {
            for (const clave of clavesComunes) {
                const val = storage.getItem(clave);
                if (val && val.split(".").length === 3) return val;
            }
            for (let i = 0; i < storage.length; i++) {
                const val = storage.getItem(storage.key(i));
                if (val && val.startsWith("eyJ") && val.split(".").length === 3) {
                    return val;
                }
            }
        }
        return null;
    }

    function obtenerUsuarioSesion() {
        const token = obtenerTokenJWT();
        const correoStorage = (localStorage.getItem("userCorreo") || "").trim();
        const nombreStorage = (localStorage.getItem("userName") || "").trim();
        const rolStorage = (localStorage.getItem("userTipo") || "").trim();

        let claims = {};
        if (token) {
            try {
                const base64Url = token.split(".")[1];
                const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
                const jsonPayload = decodeURIComponent(
                    atob(base64)
                        .split("")
                        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
                        .join("")
                );
                claims = JSON.parse(jsonPayload) || {};
            } catch (e) {
                console.warn("No se pudo decodificar el JWT:", e);
            }
        }

        const sub = String(claims.sub || "").trim();
        const uid = String(claims.user_id || claims.uid || (!sub.includes("@") ? sub : "")).trim();
        const correo = String(claims.email || claims.correo || (sub.includes("@") ? sub : "") || correoStorage).trim();
        const nombre = String(claims.nombre || claims.name || nombreStorage || "Socio TurisMap").trim();
        const rol = String(claims.rol || claims.role || rolStorage || "").trim();

        const identificador = uid || correo;
        if (!identificador) return null;

        return { uid, correo, nombre, rol, identificador };
    }

    async function apiFetch(url, options = {}) {
        const token = obtenerTokenJWT();
        const headers = {
            "Content-Type": "application/json",
            ...(options.headers || {})
        };
        if (token) {
            headers["Authorization"] = `Bearer ${token}`;
        }

        const res = await fetch(url, { ...options, headers });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            const msg = data.mensaje || data.error || `Error HTTP ${res.status}`;
            throw new Error(msg);
        }
        return data;
    }

    function mapearBadgeEstado(estadoVisual) {
        switch ((estadoVisual || "").toUpperCase()) {
            case "ACTIVA":
                return { clase: "status-activa", texto: "Activa" };
            case "POR_VENCER":
                return { clase: "status-vencer", texto: "Por vencer" };
            case "PENDIENTE_PAGO":
                return { clase: "status-pendiente", texto: "Pendiente de validación" };
            default:
                return { clase: "status-vencida", texto: "Vencida" };
        }
    }

    function obtenerEstadoBloqueoPlan(sub) {
        if (!sub) {
            return {
                bloqueado: false,
                tipo: "sin_plan",
                motivo: "",
                textoBotonActual: "Renovar este plan",
                textoBotonOtro: "Seleccionar plan"
            };
        }

        const estado = String(sub.estadoVisual || sub.estado || "").toUpperCase();
        const tieneDias = sub.diasRestantes !== null && sub.diasRestantes !== undefined;
        const diasRestantes = tieneDias ? Number(sub.diasRestantes) : 0;
        const vencimiento = sub.fechaVencimientoTexto || "la fecha de vencimiento";

        if (estado === "PENDIENTE_PAGO") {
            return {
                bloqueado: true,
                tipo: "pendiente",
                motivo: "Ya tienes una solicitud de suscripción pendiente de validación por el administrador.",
                textoBotonActual: "Solicitud en revisión",
                textoBotonOtro: "Solicitud en revisión"
            };
        }

        const estaVencida = estado === "VENCIDA" || (tieneDias && diasRestantes <= 0);
        if (!estaVencida && (estado === "ACTIVA" || estado === "POR_VENCER" || diasRestantes > 0)) {
            const detalleDias = diasRestantes > 0
                ? ` (${diasRestantes} ${diasRestantes === 1 ? "día restante" : "días restantes"})`
                : "";
            return {
                bloqueado: true,
                tipo: "vigente",
                motivo: `Tu plan actual (${sub.nombrePlan || sub.planId}) está vigente hasta el ${vencimiento}${detalleDias}. Podrás renovarlo o cambiar de plan una vez que finalice su vigencia.`,
                textoBotonActual: diasRestantes > 0 ? `Vigente (${diasRestantes}d restantes)` : "Plan vigente",
                textoBotonOtro: "Disponible al vencer tu plan"
            };
        }

        return {
            bloqueado: false,
            tipo: "vencida",
            motivo: "Tu suscripción ha vencido. Ya puedes renovar tu plan actual o elegir uno nuevo.",
            textoBotonActual: "Renovar este plan",
            textoBotonOtro: "Seleccionar plan"
        };
    }

    // =========================================================================
    // 2. NAVEGACIÓN DE PESTAÑAS
    // =========================================================================
    const pillTabs = document.querySelectorAll(".pill-tab");
    const tabSections = document.querySelectorAll(".tab-section");

    function activarTab(tabId) {
        pillTabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === tabId));
        tabSections.forEach((s) => s.classList.toggle("active", s.id === tabId));
    }

    pillTabs.forEach((tab) => {
        tab.addEventListener("click", () => activarTab(tab.dataset.tab));
    });

    document.querySelectorAll("[data-switch-tab]").forEach((btn) => {
        btn.addEventListener("click", () => activarTab(btn.dataset.switchTab));
    });

    // =========================================================================
    // 3. LÓGICA DE LA VISTA CLIENTE (cliente-suscripciones.html)
    // =========================================================================
    const contenedorPlanesGrid = document.querySelector("#tab-planes .plans-grid");
    const modalSolicitud = document.getElementById("modal-solicitud");
    let planSeleccionadoId = null;
    let planSeleccionadoPrecio = 0;
    let esCicloAnual = false;
    let planesCache = [];
    let detalleClienteCache = null;

    if (contenedorPlanesGrid) {
        inicializarVistaCliente();
    }

    async function inicializarVistaCliente() {
        document.getElementById("btn-logout-cliente-sub")?.addEventListener("click", () => {
            ["token", "userTipo", "userName", "userCorreo", "userTelefono"].forEach((k) => localStorage.removeItem(k));
        });

        const switchCiclo = document.getElementById("btn-ciclo-pago");
        if (switchCiclo) {
            switchCiclo.addEventListener("click", () => {
                esCicloAnual = !esCicloAnual;
                switchCiclo.classList.toggle("annual", esCicloAnual);
                document.getElementById("lbl-mensual").style.color = esCicloAnual ? "var(--text-muted)" : "var(--text-main)";
                document.getElementById("lbl-anual").style.color = esCicloAnual ? "var(--text-main)" : "var(--text-muted)";
                renderizarPlanesCliente(planesCache);
            });
        }

        document.getElementById("btn-cerrar-modal")?.addEventListener("click", () => {
            modalSolicitud?.classList.remove("open");
        });

        document.getElementById("filtro-negocios-cliente")?.addEventListener("input", () => {
            if (detalleClienteCache) {
                renderizarNegociosCliente(detalleClienteCache.comercios || [], detalleClienteCache.suscripcion);
            }
        });

        document.getElementById("btn-enviar-solicitud")?.addEventListener("click", async () => {
            const usuario = obtenerUsuarioSesion();
            if (!usuario || !usuario.identificador) {
                alert("Debes iniciar sesión para solicitar un plan.");
                return;
            }

            const bloqueo = obtenerEstadoBloqueoPlan(detalleClienteCache?.suscripcion);
            if (bloqueo.bloqueado) {
                alert(bloqueo.motivo);
                modalSolicitud?.classList.remove("open");
                return;
            }

            const metodoPago = document.getElementById("select-metodo")?.value || "";
            const referenciaPago = document.getElementById("input-referencia")?.value.trim() || "";

            if (!planSeleccionadoId || !metodoPago) {
                alert("Selecciona un método de pago antes de enviar.");
                return;
            }
            if (!referenciaPago) {
                alert("Ingresa el número de referencia o comprobante.");
                return;
            }

            const btnEnviar = document.getElementById("btn-enviar-solicitud");
            btnEnviar.disabled = true;
            btnEnviar.textContent = "Enviando...";

            try {
                await apiFetch(`${API_BASE}/solicitar`, {
                    method: "POST",
                    body: JSON.stringify({
                        uidCliente: usuario.identificador,
                        nombreCliente: usuario.nombre,
                        correoCliente: usuario.correo,
                        planId: planSeleccionadoId,
                        precioFinal: planSeleccionadoPrecio,
                        ciclo: esCicloAnual ? "anual" : "mensual",
                        metodoPago,
                        referenciaPago
                    })
                });

                modalSolicitud?.classList.remove("open");
                document.getElementById("input-referencia").value = "";
                activarTab("tab-estado");
                await cargarDetalleCliente(usuario.identificador);
            } catch (err) {
                alert("No se pudo enviar la solicitud: " + err.message);
            } finally {
                btnEnviar.disabled = false;
                btnEnviar.textContent = "Enviar solicitud";
            }
        });

        const usuario = obtenerUsuarioSesion();
        const [resPlanes, resDetalle] = await Promise.allSettled([
            apiFetch(`${API_BASE}/planes`),
            usuario ? apiFetch(`${API_BASE}/cliente/${encodeURIComponent(usuario.identificador)}`) : Promise.reject("Sin sesión")
        ]);

        if (resPlanes.status === "fulfilled" && Array.isArray(resPlanes.value)) {
            planesCache = resPlanes.value;
        }

        if (resDetalle.status === "fulfilled" && resDetalle.value) {
            detalleClienteCache = resDetalle.value;
            aplicarDetalleClienteEnVista(detalleClienteCache);
        } else {
            const tituloSin = document.getElementById("titulo-sin-plan");
            const descSin = document.getElementById("desc-sin-plan");
            if (tituloSin) tituloSin.textContent = "Aún no tienes una suscripción activa";
            if (descSin) descSin.textContent = "Selecciona un plan para activar la visibilidad de tus negocios en la aplicación móvil de TurisMap.";
        }

        renderizarPlanesCliente(planesCache);
    }

    async function cargarDetalleCliente(identificador) {
        try {
            const data = await apiFetch(`${API_BASE}/cliente/${encodeURIComponent(identificador)}`);
            detalleClienteCache = data;
            aplicarDetalleClienteEnVista(data);
            renderizarNegociosCliente(comercios, sub);
            renderizarHistorialCliente(sub, comercios);
        } catch (err) {
            console.warn("No se pudo cargar el detalle del cliente:", err.message);
        }
    }

    function aplicarDetalleClienteEnVista(data) {
        const sub = data.suscripcion;
        const comercios = Array.isArray(data.comercios) ? data.comercios : [];
        const limiteNegocios = Number(data.limiteNegocios || Math.max(3, comercios.length));
        const activosCount = comercios.filter((c) => c.activo === true).length;

        const boxSinPlan = document.getElementById("cliente-sin-plan");
        const boxPlanActivo = document.getElementById("cliente-plan-activo");

        if (sub && boxPlanActivo && boxSinPlan) {
            const badge = mapearBadgeEstado(sub.estadoVisual || sub.estado);
            const bloqueo = obtenerEstadoBloqueoPlan(sub);
            const porcentajeUso = limiteNegocios > 0 ? Math.min(100, Math.round((comercios.length / limiteNegocios) * 100)) : 0;
            const claseBarra = comercios.length > limiteNegocios ? "exceeded" : (comercios.length === limiteNegocios ? "full" : "");
            const esPendiente = (sub.estado || "").toUpperCase() === "PENDIENTE_PAGO";

            boxSinPlan.style.display = "none";
            boxPlanActivo.style.display = "block";
            boxPlanActivo.innerHTML = `
                <div class="membership-hero">
                    <div>
                        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 8px;">
                            <h2 style="font-size: 1.4rem; margin: 0;">${escapeHtml(sub.nombrePlan || sub.planId)}</h2>
                            <span class="status-badge ${badge.clase}">${badge.texto}</span>
                        </div>
                        <p style="color: var(--text-muted); font-size: 0.86rem; margin-bottom: 12px;">
                            ${sub.accesoPanel
                ? "Tienes habilitado el Panel Web de Socios para administrar información, galería y reseñas."
                : "Plan de presencia en la aplicación móvil TurisMap."}
                        </p>

                        <div class="membership-metrics">
                            <div class="metric-pill-box">
                                <small>Tarifa del Plan</small>
                                <strong>$${Number(sub.precio || 0).toFixed(2)} USD</strong>
                            </div>
                            <div class="metric-pill-box">
                                <small>Vencimiento</small>
                                <strong>${escapeHtml(sub.fechaVencimientoTexto || "Pendiente")}</strong>
                            </div>
                            <div class="metric-pill-box">
                                <small>Vigencia Restante</small>
                                <strong>${sub.diasRestantes > 0 ? `${sub.diasRestantes} días` : (esPendiente ? "En revisión" : "Vencido")}</strong>
                            </div>
                        </div>

                        ${esPendiente ? `
                            <div class="alert-banner-pending">
                                <span>Tu solicitud de plan está en revisión administrativa. Tus negocios se activarán automáticamente al aprobarse.</span>
                            </div>
                        ` : ""}
                    </div>

                    <div class="capacity-panel">
                        <div class="capacity-header">
                            <span>Capacidad de Negocios</span>
                            <span style="color: var(--indigo, #4f46e5);">${comercios.length} de ${limiteNegocios} espacios</span>
                        </div>
                        <div class="capacity-bar-track">
                            <div class="capacity-bar-fill ${claseBarra}" style="width: ${porcentajeUso}%;"></div>
                        </div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.78rem; color: var(--text-muted);">
                            <span>${activosCount} ${activosCount === 1 ? "visible" : "visibles"} en la app</span>
                            <span>${Math.max(0, limiteNegocios - comercios.length)} disponibles</span>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" id="btn-cambiar-plan-cliente" style="margin-top: 6px;">
                            ${bloqueo.bloqueado ? "Ver planes disponibles" : (comercios.length >= limiteNegocios ? "Ampliar capacidad del plan" : "Cambiar o renovar plan")}
                        </button>
                    </div>
                </div>
            `;

            document.getElementById("btn-cambiar-plan-cliente")?.addEventListener("click", () => activarTab("tab-planes"));
        } else if (boxSinPlan) {
            document.getElementById("titulo-sin-plan").textContent = "Aún no tienes una suscripción activa";
            document.getElementById("desc-sin-plan").textContent = "Selecciona un plan para activar la visibilidad de tus negocios en la aplicación móvil de TurisMap.";
        }

        const btnRegNegocio = document.getElementById("btn-registrar-negocio-plan");
        if (btnRegNegocio && sub && comercios.length >= limiteNegocios) {
            btnRegNegocio.textContent = "Ampliar plan (+ negocios)";
            btnRegNegocio.href = "#";
            btnRegNegocio.onclick = (e) => {
                e.preventDefault();
                activarTab("tab-planes");
            };
        }

        renderizarNegociosCliente(comercios, sub);
        renderizarHistorialCliente(sub);
    }

    function renderizarNegociosCliente(comercios, sub) {
        const listaNegociosEl = document.getElementById("cliente-lista-negocios");
        const totalNegociosEl = document.getElementById("cliente-total-negocios");
        const inputFiltro = document.getElementById("filtro-negocios-cliente");

        if (totalNegociosEl) totalNegociosEl.textContent = comercios.length;
        if (!listaNegociosEl) return;

        if (inputFiltro) {
            inputFiltro.style.display = comercios.length >= 2 ? "inline-block" : "none";
        }

        if (comercios.length === 0) {
            listaNegociosEl.className = "empty-box";
            listaNegociosEl.innerHTML = `
                <h3>Sin negocios vinculados</h3>
                <p>Aquí se mostrarán tus comercios asociados y si están visibles o pausados según tu suscripción.</p>
            `;
            return;
        }

        const termino = (inputFiltro?.value || "").toLowerCase().trim();
        const filtrados = comercios.filter((c) => {
            if (!termino) return true;
            const texto = `${c.nombre || ""} ${c.categoria || ""} ${c.municipio || ""} ${c.direccion || ""}`.toLowerCase();
            return texto.includes(termino);
        });

        listaNegociosEl.className = "client-biz-grid";

        if (filtrados.length === 0) {
            listaNegociosEl.className = "empty-box";
            listaNegociosEl.innerHTML = `
                <h3>Sin coincidencias</h3>
                <p>No encontramos negocios que coincidan con "${escapeHtml(termino)}".</p>
            `;
            return;
        }

        listaNegociosEl.innerHTML = filtrados
            .map((c, idx) => {
                const activo = c.activo === true;
                const portada = c.imagenPortada || (Array.isArray(c.imagenUrls) && c.imagenUrls[0]) || "";
                const vencimiento = c.fechaVencimientoTexto || sub?.fechaVencimientoTexto || "Según plan";

                return `
                    <article class="client-biz-card ${activo ? "" : "paused"}">
                        <div>
                            <div class="client-biz-cover">
                                <span class="client-biz-index">#${idx + 1}</span>
                                <span class="status-badge ${activo ? "status-activa" : "status-vencida"} client-biz-badge">
                                    ${activo ? "Visible en App" : "Pausado"}
                                </span>
                                ${portada
                    ? `<img src="${escapeHtml(portada)}" alt="${escapeHtml(c.nombre)}" loading="lazy" onerror="this.style.display='none'">`
                    : `<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`
                }
                            </div>
                            <div class="client-biz-body">
                                <h3 class="client-biz-title">${escapeHtml(c.nombre || "Comercio sin nombre")}</h3>
                                <div class="client-biz-meta">
                                    <div class="client-biz-meta-row">
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
                                        <span>${escapeHtml(c.categoria || "Comercio local")}</span>
                                    </div>
                                    <div class="client-biz-meta-row">
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                                        <span>${escapeHtml(c.municipio || "Ruta de las Flores")}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="client-biz-footer">
                            <span style="color: var(--text-muted);">Cobertura: <strong>${escapeHtml(vencimiento)}</strong></span>
                            <a href="/portal-cliente" style="color: var(--indigo, #4f46e5); font-weight: 700; text-decoration: none;">Administrar →</a>
                        </div>
                    </article>
                `;
            })
            .join("");
    }

    function renderizarHistorialCliente(sub, comercios = []) {
        const historialEl = document.getElementById("cliente-historial-pagos");
        if (!historialEl) return;

        let pagos = sub && Array.isArray(sub.historialPagos) ? [...sub.historialPagos] : [];

        // Respaldo: si aún no vienen desglosados desde el servidor, generar 1 registro por cada negocio
        if (pagos.length === 0 && Array.isArray(comercios) && comercios.length > 0) {
            pagos = comercios.map((c, idx) => ({
                negocioNombre: c.nombre || `Comercio #${idx + 1}`,
                fecha: c.fechaCobroTexto || sub?.fechaInicioTexto || sub?.fechaVencimientoTexto || "-",
                planNombre: c.planNombre || sub?.nombrePlan || sub?.planId || "Plan Comercio",
                metodoPago: sub?.metodoPago || "Asignación de plan",
                referencia: c.id ? `NEG-${c.id.slice(0, 6).toUpperCase()}` : "-",
                monto: Number(c.precioPlan ?? sub?.precio ?? 0),
                estado: c.activo === true ? "Aprobado" : "Pendiente"
            }));
        }

        if (pagos.length === 0) return;

        const totalCobrado = pagos.reduce((acc, item) => acc + (Number(item.monto) || 0), 0);

        historialEl.className = "";
        historialEl.innerHTML = `
            <table class="clean-table">
                <thead>
                    <tr>
                        <th>Negocio</th>
                        <th>Fecha</th>
                        <th>Plan</th>
                        <th>Método</th>
                        <th>Referencia</th>
                        <th>Monto</th>
                        <th>Estado</th>
                    </tr>
                </thead>
                <tbody>
                    ${pagos
            .map((p) => {
                const esPendiente = String(p.estado || "").toLowerCase().includes("pendiente");
                return `
                                <tr>
                                    <td><strong>${escapeHtml(p.negocioNombre || p.nombreNegocio || "Comercio asociado")}</strong></td>
                                    <td>${escapeHtml(p.fecha || "-")}</td>
                                    <td>${escapeHtml(p.planNombre || "-")}</td>
                                    <td>${escapeHtml(p.metodoPago || "-")}</td>
                                    <td>${escapeHtml(p.referencia || "-")}</td>
                                    <td><strong>$${Number(p.monto || 0).toFixed(2)}</strong></td>
                                    <td>
                                        <span class="status-badge ${esPendiente ? "status-pendiente" : "status-activa"}">
                                            ${escapeHtml(p.estado || "Aprobado")}
                                        </span>
                                    </td>
                                </tr>
                            `;
            })
            .join("")}
                </tbody>
                <tfoot>
                    <tr>
                        <td colspan="5" style="text-align: right; color: var(--text-muted); font-weight: 600;">
                            Total registrado (${pagos.length} ${pagos.length === 1 ? "negocio" : "negocios"}):
                        </td>
                        <td colspan="2">
                            <strong style="font-size: 0.98rem; color: var(--text-main);">$${totalCobrado.toFixed(2)} USD</strong>
                        </td>
                    </tr>
                </tfoot>
            </table>
        `;
    }
    function renderizarPlanesCliente(planes) {
        if (!contenedorPlanesGrid || !Array.isArray(planes) || planes.length === 0) return;
        const subActual = detalleClienteCache?.suscripcion || null;
        const planActualId = subActual?.planId || "";
        const bloqueo = obtenerEstadoBloqueoPlan(subActual);

        // Aviso informativo sobre vigencia antes de la cuadrícula de planes
        let avisoVigencia = document.getElementById("aviso-vigencia-planes");
        if (!avisoVigencia) {
            avisoVigencia = document.createElement("div");
            avisoVigencia.id = "aviso-vigencia-planes";
            contenedorPlanesGrid.parentNode.insertBefore(avisoVigencia, contenedorPlanesGrid);
        }

        if (bloqueo.bloqueado) {
            avisoVigencia.style.cssText =
                "margin-bottom: 16px; padding: 12px 16px; border-radius: 10px; background: #eef2ff; border: 1px solid #c7d2fe; color: #3730a3; font-size: 0.86rem; font-weight: 500;";
            avisoVigencia.textContent = bloqueo.motivo;
        } else {
            avisoVigencia.style.cssText = "display: none;";
            avisoVigencia.textContent = "";
        }

        contenedorPlanesGrid.innerHTML = planes
            .filter((p) => p.activo !== false)
            .map((plan, idx) => {
                const precioBase = Number(plan.precio || 0);
                const precioFinal = esCicloAnual ? (precioBase * 0.8).toFixed(2) : precioBase.toFixed(2);
                const esDestacado = idx === 1;
                const esPlanActual = planActualId && planActualId === plan.id;
                const beneficiosHtml = (plan.beneficios || [])
                    .map((b) => `<li>${escapeHtml(b)}</li>`)
                    .join("");
                const badgePanel = plan.accesoPanel
                    ? `<li style="color: var(--indigo); font-weight: 600;">Incluye acceso al Panel Web de Socios</li>`
                    : `<li style="color: var(--text-muted);">Presencia en app móvil TurisMap</li>`;

                const textoBoton = esPlanActual ? bloqueo.textoBotonActual : bloqueo.textoBotonOtro;
                const estiloBloqueado = bloqueo.bloqueado
                    ? "opacity: 0.6; cursor: not-allowed;"
                    : "";

                return `
                    <div class="plan-box ${esDestacado ? "featured" : ""}" data-plan-id="${escapeHtml(plan.id)}">
                        <div>
                            <span class="section-kicker" style="margin-bottom: 6px;">
                                ${esPlanActual ? "Tu Plan Actual" : (esDestacado ? "Recomendado" : "Plan TurisMap")}
                            </span>
                            <h3>${escapeHtml(plan.nombre || plan.id)}</h3>
                            <div class="plan-price">$${precioFinal} <span>${escapeHtml(plan.moneda || "USD")} / mes</span></div>
                            <p style="color: var(--text-muted); font-size: 0.84rem;">${escapeHtml(plan.descripcion || "")}</p>
                            <ul class="plan-list">
                                ${beneficiosHtml}
                                ${badgePanel}
                            </ul>
                        </div>
                        <button type="button" class="btn ${esPlanActual ? "btn-soft" : (esDestacado ? "btn-primary" : "btn-outline")} btn-abrir-solicitud"
                            ${bloqueo.bloqueado ? "disabled" : ""}
                            style="${estiloBloqueado}"
                            title="${escapeHtml(bloqueo.bloqueado ? bloqueo.motivo : textoBoton)}"
                            data-id="${escapeHtml(plan.id)}"
                            data-nombre="${escapeHtml(plan.nombre)}"
                            data-precio-num="${precioFinal}"
                            data-precio="$${precioFinal} ${escapeHtml(plan.moneda || "USD")} / mes ${esCicloAnual ? "(facturación anual)" : ""}">
                            ${escapeHtml(textoBoton)}
                        </button>
                    </div>
                `;
            })
            .join("");

        contenedorPlanesGrid.querySelectorAll(".btn-abrir-solicitud").forEach((btn) => {
            btn.addEventListener("click", () => {
                if (bloqueo.bloqueado) {
                    alert(bloqueo.motivo);
                    return;
                }
                planSeleccionadoId = btn.dataset.id;
                planSeleccionadoPrecio = Number(btn.dataset.precioNum || 0);
                document.getElementById("modal-plan-titulo").textContent = btn.dataset.nombre;
                document.getElementById("modal-plan-tarifa").textContent = `Tarifa seleccionada: ${btn.dataset.precio}`;
                modalSolicitud?.classList.add("open");
            });
        });
    }

    // =========================================================================
    // 4. LÓGICA DE LA VISTA ADMIN (admin-suscripciones.html)
    // =========================================================================
    const tbodyAdmin = document.getElementById("tbody-suscripciones");
    const buscadorAdmin = document.getElementById("buscador-admin");
    const filterChips = document.querySelectorAll(".filter-chip");
    const modalAsignar = document.getElementById("modal-asignar-admin");
    const modalConfirmComercio = document.getElementById("modal-confirmar-comercio");
    const drawer = document.getElementById("drawer-detalle");
    const drawerBackdrop = document.getElementById("drawer-backdrop");

    let suscripcionesAdminCache = [];
    let filtroEstadoAdmin = "todos";
    let suscripcionSeleccionadaDrawer = null;
    let accionComercioPendiente = null;
    const filasExpandidas = new Set();

    if (tbodyAdmin) {
        inicializarVistaAdmin();
    }

    async function inicializarVistaAdmin() {
        const drawerComp = document.getElementById("drawer-comprobante");
        if (drawerComp) drawerComp.style.display = "none";

        try {
            const planes = await apiFetch(`${API_BASE}/planes`);
            const selectPlan = document.getElementById("admin-select-plan");
            if (selectPlan && Array.isArray(planes) && planes.length > 0) {
                selectPlan.innerHTML =
                    `<option value="">Selecciona plan...</option>` +
                    planes
                        .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nombre)} ($${Number(p.precio || 0).toFixed(2)} ${escapeHtml(p.moneda || "USD")})</option>`)
                        .join("");
            }
        } catch (err) {
            console.warn("No se pudieron cargar los planes en el modal admin:", err.message);
        }

        buscadorAdmin?.addEventListener("input", renderizarTablaAdmin);
        filterChips.forEach((chip) => {
            chip.addEventListener("click", () => {
                filterChips.forEach((c) => c.classList.remove("active"));
                chip.classList.add("active");
                filtroEstadoAdmin = chip.dataset.filter;
                renderizarTablaAdmin();
            });
        });

        try {
            const clientes = await apiFetch(`${API_BASE}/clientes-disponibles`);
            const inputCliente = document.getElementById("admin-input-cliente");
            if (inputCliente && Array.isArray(clientes)) {
                const dl = document.createElement("datalist");
                dl.id = "datalist-clientes-reales";
                dl.innerHTML = clientes
                    .map((u) => `<option value="${escapeHtml(u.uid)}">${escapeHtml(u.nombre)} (${escapeHtml(u.correo)})</option>`)
                    .join("");
                document.body.appendChild(dl);
                inputCliente.setAttribute("list", "datalist-clientes-reales");
                inputCliente.placeholder = "Selecciona o escribe correo / UID...";
            }
        } catch (err) {
            console.warn("No se pudieron cargar usuarios:", err.message);
        }

        document.getElementById("btn-abrir-asignar")?.addEventListener("click", () => modalAsignar?.classList.add("open"));
        document.getElementById("btn-cerrar-asignar")?.addEventListener("click", () => modalAsignar?.classList.remove("open"));

        document.getElementById("btn-guardar-asignacion")?.addEventListener("click", async () => {
            const uidCliente = document.getElementById("admin-input-cliente")?.value.trim();
            const planId = document.getElementById("admin-select-plan")?.value;
            const estado = document.getElementById("admin-select-estado")?.value || "ACTIVA";
            const dias = parseInt(document.getElementById("admin-input-dias")?.value || "30", 10);

            if (!uidCliente || !planId) {
                alert("Ingresa el UID o correo del cliente y selecciona un plan.");
                return;
            }

            const btnGuardar = document.getElementById("btn-guardar-asignacion");
            btnGuardar.disabled = true;
            btnGuardar.textContent = "Guardando...";

            try {
                await apiFetch(`${API_BASE}/asignar`, {
                    method: "POST",
                    body: JSON.stringify({
                        uidCliente,
                        nombreCliente: uidCliente,
                        planId,
                        estado,
                        dias
                    })
                });

                modalAsignar?.classList.remove("open");
                document.getElementById("admin-input-cliente").value = "";
                mostrarToast("Suscripción asignada correctamente");
                await cargarSuscripcionesAdmin();
            } catch (err) {
                alert("Error al asignar suscripción: " + err.message);
            } finally {
                btnGuardar.disabled = false;
                btnGuardar.textContent = "Guardar suscripción";
            }
        });

        document.getElementById("btn-cancelar-comercio")?.addEventListener("click", cerrarModalConfirmComercio);
        modalConfirmComercio?.addEventListener("click", (e) => {
            if (e.target === modalConfirmComercio) cerrarModalConfirmComercio();
        });

        document.getElementById("btn-aceptar-comercio")?.addEventListener("click", async () => {
            if (!accionComercioPendiente) return;
            const { comercioId, nuevoEstadoActivo, nombreNegocio, btnEl } = accionComercioPendiente;
            cerrarModalConfirmComercio();
            await cambiarVisibilidadComercio(comercioId, nuevoEstadoActivo, nombreNegocio, btnEl);
        });

        document.getElementById("btn-cerrar-drawer")?.addEventListener("click", cerrarDrawer);
        drawerBackdrop?.addEventListener("click", cerrarDrawer);

        document.getElementById("btn-aprobar-suscripcion")?.addEventListener("click", async () => {
            if (!suscripcionSeleccionadaDrawer) return;
            try {
                await apiFetch(`${API_BASE}/${suscripcionSeleccionadaDrawer.id}/aprobar`, { method: "PUT" });
                cerrarDrawer();
                mostrarToast("Suscripción aprobada y comercios activados");
                await cargarSuscripcionesAdmin();
            } catch (err) {
                alert("No se pudo aprobar: " + err.message);
            }
        });

        document.getElementById("btn-suspender-suscripcion")?.addEventListener("click", async () => {
            if (!suscripcionSeleccionadaDrawer) return;
            try {
                await apiFetch(`${API_BASE}/${suscripcionSeleccionadaDrawer.id}/estado`, {
                    method: "PUT",
                    body: JSON.stringify({ estado: "VENCIDA" })
                });
                cerrarDrawer();
                mostrarToast("Suscripción marcada como vencida");
                await cargarSuscripcionesAdmin();
            } catch (err) {
                alert("No se pudo actualizar el estado: " + err.message);
            }
        });

        await cargarSuscripcionesAdmin();
    }

    function abrirModalConfirmComercio(comercioId, nuevoEstadoActivo, nombreNegocio, btnEl) {
        accionComercioPendiente = { comercioId, nuevoEstadoActivo, nombreNegocio, btnEl };

        const iconoEl = document.getElementById("confirm-comercio-icono");
        const kickerEl = document.getElementById("confirm-comercio-kicker");
        const tituloEl = document.getElementById("confirm-comercio-titulo");
        const mensajeEl = document.getElementById("confirm-comercio-mensaje");
        const btnAceptar = document.getElementById("btn-aceptar-comercio");

        if (nuevoEstadoActivo) {
            iconoEl.textContent = "✓";
            iconoEl.style.background = "rgba(16, 185, 129, 0.14)";
            iconoEl.style.color = "#059669";
            kickerEl.textContent = "Activar Comercio";
            tituloEl.textContent = `¿Activar "${nombreNegocio}" en la app?`;
            mensajeEl.textContent = "Este negocio volverá a mostrarse públicamente en el mapa y catálogo de TurisMap para todos los viajeros.";
            btnAceptar.textContent = "Aceptar y activar";
            btnAceptar.style.background = "";
            btnAceptar.style.borderColor = "";
        } else {
            iconoEl.textContent = "!";
            iconoEl.style.background = "rgba(239, 68, 68, 0.12)";
            iconoEl.style.color = "#dc2626";
            kickerEl.textContent = "Advertencia de Visibilidad";
            tituloEl.textContent = `¿Pausar "${nombreNegocio}" en la app?`;
            mensajeEl.textContent = "Este comercio dejará de verse en la app móvil y el mapa público hasta que vuelvas a activarlo. Sus datos no se eliminarán.";
            btnAceptar.textContent = "Aceptar y pausar";
            btnAceptar.style.background = "#dc2626";
            btnAceptar.style.borderColor = "#dc2626";
        }

        modalConfirmComercio?.classList.add("open");
    }

    function cerrarModalConfirmComercio() {
        modalConfirmComercio?.classList.remove("open");
        accionComercioPendiente = null;
    }

    async function cargarSuscripcionesAdmin() {
        try {
            suscripcionesAdminCache = await apiFetch(API_BASE);
            actualizarContadoresAdmin();
            renderizarTablaAdmin();
        } catch (err) {
            tbodyAdmin.innerHTML = `
                <tr>
                    <td colspan="7" style="padding: 36px 16px; text-align: center; color: var(--red-text);">
                        <strong>No se pudieron cargar las suscripciones</strong>
                        <div style="font-size: 0.84rem; margin-top: 4px;">${escapeHtml(err.message)}</div>
                    </td>
                </tr>
            `;
        }
    }

    async function cambiarVisibilidadComercio(comercioId, nuevoEstadoActivo, nombreNegocio, btnEl) {
        const textoOriginal = btnEl ? btnEl.textContent : "";
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.textContent = "Guardando...";
        }
        try {
            await apiFetch(`${API_BASE}/comercios/${encodeURIComponent(comercioId)}/estado`, {
                method: "PUT",
                body: JSON.stringify({ activo: nuevoEstadoActivo })
            });
            mostrarToast(`${nombreNegocio}: ${nuevoEstadoActivo ? "Visible en la app" : "Pausado en la app"}`);
            await cargarSuscripcionesAdmin();
        } catch (err) {
            alert("No se pudo cambiar el estado del comercio: " + err.message);
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.textContent = textoOriginal;
            }
        }
    }

    function normalizarFiltro(estadoVisual) {
        const e = (estadoVisual || "").toUpperCase();
        if (e === "ACTIVA") return "activa";
        if (e === "POR_VENCER") return "vencer";
        if (e === "PENDIENTE_PAGO") return "pendiente";
        return "vencida";
    }

    function actualizarContadoresAdmin() {
        const conteos = { todos: suscripcionesAdminCache.length, pendiente: 0, vencer: 0, activa: 0, vencida: 0 };
        suscripcionesAdminCache.forEach((s) => {
            const clave = normalizarFiltro(s.estadoVisual || s.estado);
            if (conteos[clave] !== undefined) conteos[clave]++;
        });

        Object.entries(conteos).forEach(([k, val]) => {
            const el = document.getElementById(`count-${k}`);
            if (el) el.textContent = val;
        });
    }

    function renderizarTablaAdmin() {
        const q = (buscadorAdmin?.value || "").toLowerCase().trim();
        const filtradas = suscripcionesAdminCache.filter((s) => {
            const claveEstado = normalizarFiltro(s.estadoVisual || s.estado);
            const coincideEstado = filtroEstadoAdmin === "todos" || claveEstado === filtroEstadoAdmin;
            const nombresNeg = Array.isArray(s.nombresNegocios) ? s.nombresNegocios.join(" ") : "";
            const textoFila = `${s.nombreCliente || ""} ${s.correoCliente || ""} ${s.uidCliente || ""} ${s.nombrePlan || ""} ${nombresNeg}`.toLowerCase();
            return coincideEstado && (!q || textoFila.includes(q));
        });

        if (filtradas.length === 0) {
            tbodyAdmin.innerHTML = `
                <tr id="fila-vacia-admin">
                    <td colspan="7" style="padding: 44px 16px; text-align: center;">
                        <strong style="display: block; font-size: 0.98rem; margin-bottom: 4px;">Sin suscripciones para mostrar</strong>
                        <span style="color: var(--text-muted); font-size: 0.85rem;">No hay registros que coincidan con el filtro actual.</span>
                    </td>
                </tr>
            `;
            return;
        }

        const tpl = document.getElementById("tpl-fila-admin");
        tbodyAdmin.innerHTML = "";

        filtradas.forEach((sub) => {
            const clone = tpl.content.cloneNode(true);
            const trPrincipal = clone.querySelector("tr.fila-principal");
            const detalles = Array.isArray(sub.detallesNegocios) ? sub.detallesNegocios : [];
            const totalNeg = detalles.length || sub.cantidadNegocios || 0;
            const activosCount = detalles.filter((d) => d.activo === true).length;
            const estaExpandida = filasExpandidas.has(sub.id);

            clone.querySelector('[data-field="cliente"]').textContent = sub.nombreCliente || sub.uidCliente || "Sin nombre";
            clone.querySelector('[data-field="correo"]').textContent = sub.correoCliente || sub.uidCliente || "";

            const celdaNegocios = clone.querySelector('[data-field="negocios"]');

            if (totalNeg === 0) {
                celdaNegocios.innerHTML = `<span style="color: var(--text-muted); font-size: 0.84rem;">0 negocios</span>`;
            } else if (totalNeg === 1) {
                const neg = detalles[0];
                const activo = neg && neg.activo === true;
                celdaNegocios.innerHTML = `
                    <div class="single-biz-inline" title="Vence: ${escapeHtml(neg?.fechaVencimientoTexto || sub.fechaVencimientoTexto || "-")}">
                        <span class="status-dot ${activo ? "on" : "off"}"></span>
                        <strong style="font-weight: 600;">${escapeHtml(neg?.nombre || sub.nombresNegocios?.[0] || "Comercio")}</strong>
                        ${neg?.id ? `<button type="button" class="btn-mini-toggle">${activo ? "Pausar" : "Activar"}</button>` : ""}
                    </div>
                `;
                const btnQuick = celdaNegocios.querySelector(".btn-mini-toggle");
                btnQuick?.addEventListener("click", (e) => {
                    e.stopPropagation();
                    abrirModalConfirmComercio(neg.id, !activo, neg.nombre, btnQuick);
                });
            } else {
                celdaNegocios.innerHTML = `
                    <button type="button" class="accordion-trigger-pill ${estaExpandida ? "expanded" : ""}">
                        <span>${totalNeg} negocios</span>
                        <span style="font-size: 0.74rem; opacity: 0.85;">· ${activosCount} activos</span>
                        <span class="chevron">▾</span>
                    </button>
                `;
            }

            clone.querySelector('[data-field="plan"]').textContent = sub.nombrePlan || sub.planId;
            clone.querySelector('[data-field="monto"]').textContent = `$${Number(sub.precio || 0).toFixed(2)}`;
            clone.querySelector('[data-field="vencimiento"]').textContent = sub.fechaVencimientoTexto || "Sin definir";

            const badgeInfo = mapearBadgeEstado(sub.estadoVisual || sub.estado);
            const badgeEl = clone.querySelector('[data-field="estado"]');
            badgeEl.textContent = badgeInfo.texto;
            badgeEl.classList.add(badgeInfo.clase);

            clone.querySelector('[data-action="revisar"]').addEventListener("click", () => abrirDrawerAdmin(sub));

            tbodyAdmin.appendChild(trPrincipal);

            if (totalNeg >= 2) {
                const trAcordeon = document.createElement("tr");
                trAcordeon.className = `accordion-row ${estaExpandida ? "open" : ""}`;
                if (estaExpandida) trPrincipal.classList.add("row-expanded");

                const cardsHtml = detalles.map((neg, idx) => {
                    const activo = neg.activo === true;
                    const vencTexto = neg.fechaVencimientoTexto || sub.fechaVencimientoTexto || "Sin definir";
                    const dias = neg.diasRestantes ?? sub.diasRestantes ?? 0;

                    return `
                        <div class="biz-mini-card ${activo ? "" : "paused"}">
                            <div>
                                <div class="biz-card-top">
                                    <div style="display: flex; align-items: center; gap: 6px;">
                                        <span class="biz-index-tag">#${idx + 1}</span>
                                        <strong style="font-size: 0.92rem; color: var(--text-main);">${escapeHtml(neg.nombre)}</strong>
                                    </div>
                                    <span class="status-badge ${activo ? "status-activa" : "status-vencida"}" style="font-size: 0.72rem; padding: 3px 8px;">
                                        ${activo ? "Visible" : "Pausado"}
                                    </span>
                                </div>
                                <div class="biz-card-meta" style="margin-top: 8px;">
                                    <span>Categoría: <strong>${escapeHtml(neg.categoria || "Comercio local")}</strong> · ${escapeHtml(neg.municipio || "Ruta de las Flores")}</span>
                                    <span>Vencimiento: <strong>${escapeHtml(vencTexto)}</strong> ${dias > 0 ? `(${dias} días)` : ""}</span>
                                    ${neg.direccion ? `<span>Dir: ${escapeHtml(neg.direccion)}</span>` : ""}
                                </div>
                            </div>
                            <div class="biz-card-footer">
                                <span style="color: var(--text-muted); font-family: monospace;">${escapeHtml(neg.id.slice(0, 10))}...</span>
                                <button type="button" class="btn-card-action btn-toggle-biz"
                                    data-biz-id="${escapeHtml(neg.id)}"
                                    data-biz-nombre="${escapeHtml(neg.nombre)}"
                                    data-next-state="${!activo}">
                                    ${activo ? "Pausar en App" : "Activar en App"}
                                </button>
                            </div>
                        </div>
                    `;
                }).join("");

                trAcordeon.innerHTML = `
                    <td colspan="7">
                        <div class="accordion-tray">
                            <div class="accordion-tray-header">
                                <span>
                                    Comercios vinculados a <strong>${escapeHtml(sub.nombreCliente)}</strong> ·
                                    Cobertura: <strong>${activosCount} de ${totalNeg} visibles en la app</strong>
                                </span>
                                <span>Vigencia del plan hasta: <strong>${escapeHtml(sub.fechaVencimientoTexto || "Sin definir")}</strong></span>
                            </div>
                            <div class="biz-cards-grid">
                                ${cardsHtml}
                            </div>
                        </div>
                    </td>
                `;

                const pillBtn = trPrincipal.querySelector(".accordion-trigger-pill");
                pillBtn?.addEventListener("click", () => {
                    const abrir = !trAcordeon.classList.contains("open");
                    trAcordeon.classList.toggle("open", abrir);
                    trPrincipal.classList.toggle("row-expanded", abrir);
                    pillBtn.classList.toggle("expanded", abrir);
                    if (abrir) {
                        filasExpandidas.add(sub.id);
                    } else {
                        filasExpandidas.delete(sub.id);
                    }
                });

                trAcordeon.querySelectorAll(".btn-toggle-biz").forEach((btn) => {
                    btn.addEventListener("click", () => {
                        const bizId = btn.dataset.bizId;
                        const bizNombre = btn.dataset.bizNombre;
                        const nextState = btn.dataset.nextState === "true";
                        abrirModalConfirmComercio(bizId, nextState, bizNombre, btn);
                    });
                });

                tbodyAdmin.appendChild(trAcordeon);
            }
        });
    }

    function abrirDrawerAdmin(sub) {
        suscripcionSeleccionadaDrawer = sub;
        document.getElementById("drawer-nombre").textContent = sub.nombreCliente || sub.uidCliente;
        document.getElementById("drawer-subtitulo").innerHTML = `
            Plan: <strong>${escapeHtml(sub.nombrePlan)}</strong> ($${Number(sub.precio || 0).toFixed(2)} USD)<br>
            UID: <code>${escapeHtml(sub.uidCliente || "-")}</code><br>
            Negocios vinculados: <strong>${sub.cantidadNegocios || 0}</strong><br>
            Método: ${escapeHtml(sub.metodoPago || "No especificado")} ${sub.referenciaPago ? `· Ref: ${escapeHtml(sub.referenciaPago)}` : ""}<br>
            Vencimiento: ${escapeHtml(sub.fechaVencimientoTexto || "Sin definir")}
        `;
        drawer?.classList.add("open");
        drawerBackdrop?.classList.add("open");
    }

    function cerrarDrawer() {
        drawer?.classList.remove("open");
        drawerBackdrop?.classList.remove("open");
        suscripcionSeleccionadaDrawer = null;
    }

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            modalSolicitud?.classList.remove("open");
            modalAsignar?.classList.remove("open");
            cerrarModalConfirmComercio();
            cerrarDrawer();
        }
    });
});