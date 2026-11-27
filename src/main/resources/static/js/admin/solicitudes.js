let solicitudesCache = [];
let estadoFiltroActivo = 'TODAS';

document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('btn-refrescar-solicitudes')?.addEventListener('click', cargarSolicitudes);
    document.getElementById('input-buscar-solicitud')?.addEventListener('input', aplicarFiltrosYRenderizar);
    await cargarSolicitudes();
});

async function cargarSolicitudes() {
    const tbody = document.getElementById('tbody-solicitudes');
    try {
        const res = await fetchAutenticado('/api/solicitudes/admin/todas');
        solicitudesCache = await res.json();
        actualizarKpis();
        aplicarFiltrosYRenderizar();
    } catch (err) {
        console.error('Error al cargar solicitudes:', err);
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px; color:#dc2626;">Error al consultar las solicitudes.</td></tr>';
    }
}

function actualizarKpis() {
    document.getElementById('kpi-total').textContent = solicitudesCache.length;
    document.getElementById('kpi-pendientes').textContent = solicitudesCache.filter(s => (s.estado || 'PENDIENTE') === 'PENDIENTE').length;
    document.getElementById('kpi-aprobadas').textContent = solicitudesCache.filter(s => s.estado === 'APROBADO').length;
    document.getElementById('kpi-rechazadas').textContent = solicitudesCache.filter(s => s.estado === 'RECHAZADO').length;
}

function aplicarFiltrosYRenderizar() {
    const query = (document.getElementById('input-buscar-solicitud')?.value || '').toLowerCase().trim();
    const filtradas = solicitudesCache.filter(s => {
        const cumpleEstado = estadoFiltroActivo === 'TODAS' || (s.estado || 'PENDIENTE') === estadoFiltroActivo;
        const cumpleQuery = !query ||
            (s.nombreNegocio && s.nombreNegocio.toLowerCase().includes(query)) ||
            (s.nombreCompleto && s.nombreCompleto.toLowerCase().includes(query)) ||
            (s.municipio && s.municipio.toLowerCase().includes(query)) ||
            (s.telefono && s.telefono.includes(query)) ||
            obtenerPlanNombre(s).toLowerCase().includes(query);
        return cumpleEstado && cumpleQuery;
    });
    renderizarTablaSolicitudes(filtradas);
}

function renderizarTablaSolicitudes(lista) {
    const tbody = document.getElementById('tbody-solicitudes');
    if (!tbody) return;
    tbody.replaceChildren();

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:40px; color:#94A3B8;">No se encontraron solicitudes con los filtros aplicados.</td></tr>';
        return;
    }

    lista.forEach(s => {
        const tr = document.createElement('tr');
        const estado = s.estado || 'PENDIENTE';
        let statusClass = 'status-pending';
        if (estado === 'APROBADO') statusClass = 'status-approved';
        if (estado === 'RECHAZADO') statusClass = 'status-rejected';
        if (['COMERCIO_REGISTRADO', 'COMERCIO_REGISTRADO_Y_PUBLICADO'].includes(estado)) statusClass = 'status-registered';

        const inicial = (s.nombreNegocio || 'N').charAt(0).toUpperCase();
        const telLimpio = (s.telefono || '').replace(/\D/g, '');
        const etiquetaEstado = {
            PENDIENTE: 'Pendiente',
            APROBADO: 'Aprobada',
            RECHAZADO: 'Rechazada',
            COMERCIO_REGISTRADO: 'Comercio registrado',
            COMERCIO_REGISTRADO_Y_PUBLICADO: 'Comercio registrado y publicado'
        }[estado] || estado;
        const estadoFinalizado = ['COMERCIO_REGISTRADO', 'COMERCIO_REGISTRADO_Y_PUBLICADO'].includes(estado);

        tr.innerHTML = `
            <td>
                <div class="biz-cell">
                    <div class="biz-avatar">${inicial}</div>
                    <div class="biz-info">
                        <strong>${s.nombreNegocio || 'Sin Nombre'}</strong>
                        <span class="biz-tag">${s.categoria || 'Comercio'}</span>
                    </div>
                </div>
            </td>
            <td><span class="biz-tag">${obtenerPlanNombre(s)}</span></td>
            <td>
                <div class="contact-cell">
                    <strong>${s.nombreCompleto || 'Propietario'}</strong>
                    <a href="https://wa.me/503${telLimpio}" target="_blank" rel="noopener noreferrer" class="btn-whatsapp-pill">WhatsApp +503 ${s.telefono || ''}</a>
                </div>
            </td>
            <td>
                <strong style="color:#0F172A; font-size:13px;">${s.municipio || 'Ruta de las Flores'}</strong><br>
                <small style="color:#64748B;">${s.direccion || 'Sin dirección'}</small>
            </td>
            <td><span style="color:#64748B; font-size:12px;">${formatearFechaSolicitud(s.fechaRegistro)}</span></td>
            <td><span class="status-pill ${statusClass}"><span class="status-dot"></span> ${etiquetaEstado}</span></td>
            <td><div class="actions-cell"></div></td>
        `;

        const actionsCell = tr.querySelector('.actions-cell');
        const btnVer = document.createElement('button');
        btnVer.type = 'button';
        btnVer.className = 'btn-action-icon';
        btnVer.textContent = 'Detalles';
        btnVer.addEventListener('click', () => abrirDetalleSolicitud(s.id));
        actionsCell.appendChild(btnVer);

        if (!estadoFinalizado && estado !== 'APROBADO') {
            const btnVal = document.createElement('button');
            btnVal.type = 'button';
            btnVal.className = 'btn-action-icon btn-validar-pro';
            btnVal.textContent = 'Aprobar';
            btnVal.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'APROBADO', e.currentTarget));
            actionsCell.appendChild(btnVal);
        }

        if (!estadoFinalizado && estado !== 'RECHAZADO') {
            const btnRech = document.createElement('button');
            btnRech.type = 'button';
            btnRech.className = 'btn-action-icon btn-rechazar-pro';
            btnRech.textContent = 'Rechazar';
            btnRech.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'RECHAZADO', e.currentTarget));
            actionsCell.appendChild(btnRech);
        }

        tbody.appendChild(tr);
    });
}

function obtenerPlanNombre(s) {
    const planId = s.planId || s.plan?.id || '';
    const nombres = { presencia_basica: 'Presencia Básica', socio_turismap: 'Socio TurisMap', socio_premium: 'Socio Premium' };
    return s.planNombre || s.plan?.nombre || nombres[planId] || planId || 'Sin plan';
}

function formatearFechaSolicitud(fecha) {
    if (!fecha) return 'Reciente';
    const d = new Date(fecha);
    return Number.isNaN(d.getTime()) ? fecha : d.toLocaleString('es-SV', { dateStyle: 'medium', timeStyle: 'short' });
}

window.filtrarPorEstado = function(nuevoEstado) {
    estadoFiltroActivo = nuevoEstado;
    document.querySelectorAll('.filter-pills .pill-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-estado') === nuevoEstado);
    });
    aplicarFiltrosYRenderizar();
};

window.abrirDetalleSolicitud = function(id) {
    const s = solicitudesCache.find(item => item.id === id);
    if (!s) return;

    document.getElementById('modal-det-negocio').textContent = s.nombreNegocio || 'Sin Nombre';
    document.getElementById('modal-det-sub').textContent = `${s.municipio || 'Ruta de las Flores'} · ${s.categoria || 'Comercio'}`;
    document.getElementById('modal-det-encargado').textContent = s.nombreCompleto || '-';
    document.getElementById('modal-det-email').textContent = s.email || 'No especificado';
    document.getElementById('modal-det-fecha').textContent = formatearFechaSolicitud(s.fechaRegistro);
    document.getElementById('modal-det-plan').textContent = obtenerPlanNombre(s);
    document.getElementById('modal-det-propietario-uid').textContent = s.propietarioUid || 'No especificado';
    document.getElementById('modal-det-horario').textContent = s.horario || 'No especificado';

    const sitioWeb = document.getElementById('modal-det-sitio-web');
    const urlWeb = (s.sitioWeb || '').trim();
    if (/^https?:\/\//i.test(urlWeb)) {
        sitioWeb.href = urlWeb;
        sitioWeb.textContent = urlWeb;
    } else {
        sitioWeb.removeAttribute('href');
        sitioWeb.textContent = urlWeb || 'No especificado';
    }

    const lat = Number(s.coordenadas?.latitud);
    const lng = Number(s.coordenadas?.longitud);
    const validas = Number.isFinite(lat) && Number.isFinite(lng) && s.coordenadas?.latitud !== '' && s.coordenadas?.longitud !== '';
    const coordsTxt = document.getElementById('modal-det-coordenadas');
    const linkMapa = document.getElementById('modal-det-mapa');
    if (validas) {
        coordsTxt.textContent = `${lat}, ${lng}`;
        linkMapa.href = `https://www.google.com/maps?q=${lat},${lng}`;
        linkMapa.hidden = false;
    } else {
        coordsTxt.textContent = 'No especificadas';
        linkMapa.hidden = true;
    }

    document.getElementById('modal-det-direccion').textContent = s.direccion || 'Sin dirección física';
    document.getElementById('modal-det-descripcion').textContent = s.descripcion || 'Sin descripción adicional.';

    const telLimpio = (s.telefono || '').replace(/\D/g, '');
    document.getElementById('modal-det-whatsapp-wrapper').innerHTML =
        `<a href="https://wa.me/503${telLimpio}" target="_blank" rel="noopener noreferrer" class="btn-whatsapp-pill">💬 Chatear con +503 ${s.telefono || ''}</a>`;

    const acciones = document.getElementById('modal-det-acciones');
    const finalizado = ['COMERCIO_REGISTRADO', 'COMERCIO_REGISTRADO_Y_PUBLICADO'].includes(s.estado);
    acciones.replaceChildren();

    const btnCerrar = document.createElement('button');
    btnCerrar.type = 'button';
    btnCerrar.className = 'btn-secondary';
    btnCerrar.textContent = 'Cerrar';
    btnCerrar.addEventListener('click', cerrarDetalleSolicitud);
    acciones.appendChild(btnCerrar);

    if (!finalizado) {
        const btnRech = document.createElement('button');
        btnRech.type = 'button';
        btnRech.className = 'btn-danger';
        btnRech.textContent = 'Rechazar';
        btnRech.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'RECHAZADO', e.currentTarget));

        const btnAprob = document.createElement('button');
        btnAprob.type = 'button';
        btnAprob.className = 'btn-primary';
        btnAprob.textContent = '✓ Validar y Aprobar';
        btnAprob.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'APROBADO', e.currentTarget));
        acciones.append(btnRech, btnAprob);
    }

    document.getElementById('modal-detalle-solicitud').classList.add('active');
};

window.cerrarDetalleSolicitud = function() {
    document.getElementById('modal-detalle-solicitud')?.classList.remove('active');
};

window.cambiarEstadoSolicitud = async function(id, nuevoEstado, boton) {
    let url = `/api/solicitudes/admin/${encodeURIComponent(id)}/estado?estado=${encodeURIComponent(nuevoEstado)}`;
    if (nuevoEstado === 'RECHAZADO') {
        const motivo = prompt('Motivo de rechazo (opcional):', '');
        if (motivo === null) return;
        if (motivo.trim()) url += `&motivo=${encodeURIComponent(motivo.trim())}`;
    } else if (!confirm(`¿Marcar esta solicitud como ${nuevoEstado}?`)) {
        return;
    }

    if (boton) boton.disabled = true;
    try {
        await fetchAutenticado(url, { method: 'PATCH' });
        await cargarSolicitudes();
        cerrarDetalleSolicitud();
    } catch (e) {
        if (!e?.notificado) alert(e.message || 'No se pudo actualizar la solicitud.');
    } finally { if (boton) boton.disabled = false; }
};