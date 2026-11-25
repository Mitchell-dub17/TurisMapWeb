let archivosParaSubir = [];
let imagenesExistentes = [];
let miniaturasObjectUrls = [];
let mockupObjectUrl = null;
let planesCache = [];
let lugaresCache = [];
let solicitudesAprobadasCache = [];

function revocarMiniaturasObjectUrls() {
    miniaturasObjectUrls.forEach(url => URL.revokeObjectURL(url));
    miniaturasObjectUrls = [];
}

function revocarMockupObjectUrl() {
    if (mockupObjectUrl) {
        URL.revokeObjectURL(mockupObjectUrl);
        mockupObjectUrl = null;
    }
}

window.addEventListener('beforeunload', () => {
    revocarMiniaturasObjectUrls();
    revocarMockupObjectUrl();
});

document.addEventListener('DOMContentLoaded', async () => {
    inicializarDropzone();
    inicializarSoporteUrlDirectaAdmin();
    inicializarEscuchadoresVistaPrevia();

    await Promise.all([
        cargarMunicipios(),
        cargarPlanes(),
        cargarSolicitudesAprobadas()
    ]);

    const params = new URLSearchParams(window.location.search);
    const editarId = params.get('editar');
    if (editarId) {
        await cargarComercioParaEditar(editarId);
    }

    actualizarVistaPreviaEnVivo();
});

function inicializarDropzone() {
    const dropzone = document.getElementById('dropzone');
    const inputFotos = document.getElementById('input-fotos');
    if (!dropzone || !inputFotos) return;

    dropzone.addEventListener('click', (e) => {
        if (e.target === inputFotos) return;
        inputFotos.click();
    });

    ['dragenter', 'dragover'].forEach(ev => {
        dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(ev => {
        dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); });
    });

    dropzone.addEventListener('drop', (e) => {
        const archivos = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
        agregarArchivos(archivos);
    });

    inputFotos.addEventListener('change', () => {
        agregarArchivos(Array.from(inputFotos.files));
        inputFotos.value = '';
    });
}

function inicializarSoporteUrlDirectaAdmin() {
    const btn = document.getElementById('btnAdminAgregarUrl');
    const input = document.getElementById('adminInputUrlDirecta');
    if (!btn || !input) return;

    btn.addEventListener('click', () => {
        const url = input.value.trim();
        if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
            alert('Ingresa una URL válida que comience con http:// o https://');
            return;
        }
        imagenesExistentes.push(url);
        renderizarMiniaturas();
        sincronizarMockupConPrimeraFoto();
        input.value = '';
    });
}

function agregarArchivos(nuevos) {
    archivosParaSubir = [...archivosParaSubir, ...nuevos];
    renderizarMiniaturas();
    sincronizarMockupConPrimeraFoto();
}

function renderizarMiniaturas() {
    const contenedor = document.getElementById('contenedor-miniaturas');
    if (!contenedor) return;
    revocarMiniaturasObjectUrls();
    contenedor.replaceChildren();

    imagenesExistentes.forEach((url, idx) => {
        const div = document.createElement('div');
        div.className = 'miniatura-item';
        const img = document.createElement('img');
        img.src = url;
        img.addEventListener('error', () => { img.src = 'https://placehold.co/100x100?text=Error'; }, { once: true });
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'miniatura-eliminar';
        btn.textContent = '×';
        btn.addEventListener('click', () => {
            imagenesExistentes.splice(idx, 1);
            renderizarMiniaturas();
            sincronizarMockupConPrimeraFoto();
        });
        div.append(img, btn);
        contenedor.appendChild(div);
    });

    archivosParaSubir.forEach((file, idx) => {
        const previewUrl = URL.createObjectURL(file);
        miniaturasObjectUrls.push(previewUrl);
        const div = document.createElement('div');
        div.className = 'miniatura-item';
        const img = document.createElement('img');
        img.src = previewUrl;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'miniatura-eliminar';
        btn.textContent = '×';
        btn.addEventListener('click', () => {
            archivosParaSubir.splice(idx, 1);
            renderizarMiniaturas();
            sincronizarMockupConPrimeraFoto();
        });
        div.append(img, btn);
        contenedor.appendChild(div);
    });
}

function sincronizarMockupConPrimeraFoto() {
    const mockupImg = document.getElementById('prev-imagen');
    if (!mockupImg) return;
    revocarMockupObjectUrl();

    if (archivosParaSubir.length > 0) {
        mockupObjectUrl = URL.createObjectURL(archivosParaSubir[0]);
        mockupImg.src = mockupObjectUrl;
    } else if (imagenesExistentes.length > 0) {
        mockupImg.src = imagenesExistentes[0];
    } else {
        mockupImg.src = 'https://placehold.co/400x220?text=Sin+Imagen';
    }
}

function actualizarVistaPreviaEnVivo() {
    const inputNombre = document.getElementById('nombre');
    const selectTipo = document.getElementById('tipo');
    const selectMuni = document.getElementById('municipio');
    const inputDesc = document.getElementById('descripcion');
    const inputLlamativo = document.getElementById('llamativo');
    const inputPrecio = document.getElementById('precioDesde');

    document.getElementById('prev-nombre').textContent = inputNombre?.value.trim() || 'Nombre del Establecimiento';

    const textoCat = selectTipo?.options[selectTipo.selectedIndex]?.text;
    document.getElementById('prev-categoria').textContent = (selectTipo?.value && textoCat !== 'Selecciona una...') ? textoCat : 'Categoría';

    const textoMuni = selectMuni?.options[selectMuni.selectedIndex]?.text;
    document.getElementById('prev-municipio').textContent = (selectMuni?.value && textoMuni !== 'Selecciona ubicación...') ? textoMuni : 'Municipio seleccionado';

    document.getElementById('prev-descripcion').textContent = inputDesc?.value.trim() || 'Aquí se mostrará la descripción del negocio tal como la leerá el turista...';

    const prevLlamativo = document.getElementById('prev-llamativo');
    const tags = (inputLlamativo?.value || '').split(',').map(s => s.trim()).filter(Boolean);
    const etiquetas = tags.length > 0 ? tags : ['Vista panorámica'];
    prevLlamativo.replaceChildren();
    etiquetas.forEach(t => {
        const span = document.createElement('span');
        span.style.cssText = 'background: rgba(88, 86, 235, 0.1); color: #5856eb; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700;';
        span.textContent = t;
        prevLlamativo.appendChild(span);
    });

    const valor = parseFloat(inputPrecio?.value);
    document.getElementById('prev-precio').textContent = (!isNaN(valor) && valor > 0) ? `Desde $${valor.toFixed(2)}` : 'Desde $0.00';
}

function inicializarEscuchadoresVistaPrevia() {
    ['nombre', 'tipo', 'municipio', 'descripcion', 'llamativo', 'precioDesde'].forEach(id => {
        const elem = document.getElementById(id);
        if (elem) {
            elem.addEventListener('input', actualizarVistaPreviaEnVivo);
            elem.addEventListener('change', actualizarVistaPreviaEnVivo);
        }
    });
}

async function cargarMunicipios() {
    try {
        const res = await fetchAutenticado('/api/lugares');
        lugaresCache = await res.json();
        const select = document.getElementById('municipio');
        select.innerHTML = '<option value="">Selecciona ubicación...</option>';
        lugaresCache.forEach(l => {
            const opt = document.createElement('option');
            opt.value = l.id;
            opt.textContent = l.nombre;
            select.appendChild(opt);
        });
    } catch (e) { console.error(e); }
}

async function cargarPlanes() {
    try {
        const res = await fetchAutenticado('/api/planes');
        planesCache = await res.json();
        const select = document.getElementById('plan');
        select.innerHTML = '<option value="">Selecciona plan...</option>';
        planesCache.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.nombre;
            select.appendChild(opt);
        });
    } catch (e) { console.error(e); }
}

let comercioOriginalEditando = null;

async function cargarComercioParaEditar(id) {
    try {
        const res = await fetchAutenticado('/api/comercios');
        const lista = await res.json();
        const com = lista.find(c => c.id === id);
        if (!com) return;

        comercioOriginalEditando = com;
        document.querySelector('.page-title').textContent = 'Editar Comercio';
        document.getElementById('comercio-id').value = com.id;
        document.getElementById('solicitud-id').value = com.solicitudId || '';
        document.getElementById('nombre').value = com.nombre || '';
        document.getElementById('municipio').value = com.lugarId || '';
        document.getElementById('tipo').value = com.categoria || '';
        document.getElementById('descripcion').value = com.descripcion || '';
        document.getElementById('direccion').value = com.direccion || '';
        document.getElementById('telefono').value = com.telefono || '';
        document.getElementById('sitioWeb').value = com.sitioWeb || '';
        document.getElementById('horario').value = com.horario || '';
        document.getElementById('precioDesde').value = com.precioDesde ?? '';
        document.getElementById('llamativo').value = (com.servicios || []).join(', ');
        document.getElementById('propietarioUid').value = com.propietarioUid || '';
        document.getElementById('plan').value = com.planId || '';

        const lat = com.coordenadas?.latitud ?? com.latitud;
        const lng = com.coordenadas?.longitud ?? com.longitud;
        document.getElementById('latitud').value = lat ?? '';
        document.getElementById('longitud').value = lng ?? '';

        imagenesExistentes = Array.isArray(com.imagenUrls) ? [...com.imagenUrls] : [];
        archivosParaSubir = [];
        renderizarMiniaturas();
        sincronizarMockupConPrimeraFoto();

        document.getElementById('btn-cancelar-comercio').style.display = 'inline-flex';
        document.getElementById('btn-submit-comercio').textContent = 'Guardar Cambios';
    } catch (e) { console.error('Error cargando comercio a editar:', e); }
}

window.cancelarEdicionComercio = function() {
    if (new URLSearchParams(window.location.search).get('editar')) {
        window.location.href = '/admin/negocios';
        return;
    }
    document.getElementById('formAgregarNegocio').reset();
    document.getElementById('comercio-id').value = '';
    document.getElementById('solicitud-id').value = '';
    comercioOriginalEditando = null;
    revocarMiniaturasObjectUrls();
    revocarMockupObjectUrl();
    archivosParaSubir = [];
    imagenesExistentes = [];
    renderizarMiniaturas();
    sincronizarMockupConPrimeraFoto();
    actualizarVistaPreviaEnVivo();
    document.getElementById('btn-cancelar-comercio').style.display = 'none';
    document.getElementById('btn-submit-comercio').textContent = 'Guardar y Publicar';
};

document.getElementById('formAgregarNegocio')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const btn = document.getElementById('btn-submit-comercio');
    const id = document.getElementById('comercio-id').value;
    const planSeleccionado = document.getElementById('plan').value;

    if (!id && (!planSeleccionado || ['null', 'undefined'].includes(planSeleccionado.toLowerCase()))) {
        alert('Selecciona un plan válido antes de registrar el comercio.');
        return;
    }

    btn.disabled = true;
    btn.textContent = archivosParaSubir.length > 0 ? 'Subiendo fotos y guardando...' : 'Guardando...';

    try {
        let todasLasUrls = [...imagenesExistentes];
        if (archivosParaSubir.length > 0) {
            const formData = new FormData();
            archivosParaSubir.forEach(f => formData.append('archivos', f));
            const resSubida = await fetchAutenticado('/api/archivos/subir', { method: 'POST', body: formData });
            const nuevasUrls = await resSubida.json();
            todasLasUrls = [...todasLasUrls, ...nuevasUrls];
        }

        let comercio = id && comercioOriginalEditando ? { ...comercioOriginalEditando } : { estado: 'publicado', destacado: false };
        delete comercio.creadoEn;
        delete comercio.actualizadoEn;

        comercio.nombre = document.getElementById('nombre').value;
        comercio.lugarId = document.getElementById('municipio').value;
        comercio.categoria = document.getElementById('tipo').value;
        comercio.descripcion = document.getElementById('descripcion').value;
        comercio.direccion = document.getElementById('direccion').value;
        comercio.telefono = document.getElementById('telefono').value;
        comercio.sitioWeb = document.getElementById('sitioWeb').value;
        comercio.horario = document.getElementById('horario').value;
        comercio.precioDesde = parseFloat(document.getElementById('precioDesde').value) || 0;
        comercio.servicios = document.getElementById('llamativo').value.split(',').map(s => s.trim()).filter(Boolean);
        comercio.propietarioUid = document.getElementById('propietarioUid').value;
        comercio.planId = planSeleccionado;
        comercio.imagenUrls = todasLasUrls;

        const latitud = parseFloat(document.getElementById('latitud').value);
        const longitud = parseFloat(document.getElementById('longitud').value);
        if (!isNaN(latitud) && !isNaN(longitud)) {
            comercio.latitud = latitud;
            comercio.longitud = longitud;
            comercio.coordenadas = { latitud, longitud };
        }

        const solicitudId = document.getElementById('solicitud-id').value;
        let url = id ? `/api/comercios/${id}` : '/api/comercios';
        if (!id && solicitudId) {
            comercio.solicitudId = solicitudId;
            url += `?solicitudId=${encodeURIComponent(solicitudId)}`;
        }

        await fetchAutenticado(url, { method: id ? 'PUT' : 'POST', body: JSON.stringify(comercio) });

        if (!id && solicitudId) {
            solicitudesAprobadasCache = solicitudesAprobadasCache.filter(s => s.id !== solicitudId);
            actualizarBadgeSolicitudes();
        }

        alert(id ? 'Comercio actualizado correctamente.' : 'Negocio registrado y publicado exitosamente.');

        if (id) {
            window.location.href = '/admin/negocios';
        } else {
            cancelarEdicionComercio();
            await cargarSolicitudesAprobadas();
        }
    } catch (error) {
        if (!error?.notificado) alert(error.message || 'Error al guardar el comercio.');
    } finally {
        btn.disabled = false;
        btn.textContent = id ? 'Guardar Cambios' : 'Guardar y Publicar';
    }
});

function actualizarBadgeSolicitudes() {
    const badge = document.getElementById('badge-solicitudes-pendientes');
    if (badge) {
        badge.textContent = solicitudesAprobadasCache.length;
        badge.style.display = solicitudesAprobadasCache.length > 0 ? 'inline-block' : 'none';
    }
}

async function cargarSolicitudesAprobadas() {
    try {
        const [resSolicitudes, resComercios] = await Promise.all([
            fetchAutenticado('/api/solicitudes/admin/todas'),
            fetchAutenticado('/api/comercios')
        ]);

        const todas = await resSolicitudes.json();
        const comercios = await resComercios.json();

        const idsYaRegistrados = new Set(
            comercios.map(c => c.solicitudId).filter(Boolean)
        );
        const nombresYaRegistrados = new Set(
            comercios.map(c => (c.nombre || '').trim().toLowerCase()).filter(Boolean)
        );

        solicitudesAprobadasCache = todas.filter(s => {
            if (s.estado !== 'APROBADO') return false;
            const nombreNorm = (s.nombreNegocio || '').trim().toLowerCase();
            const existeEnComercios = Boolean(s.comercioId)
                || idsYaRegistrados.has(s.id)
                || (nombreNorm && nombresYaRegistrados.has(nombreNorm));
            return !existeEnComercios;
        });

        actualizarBadgeSolicitudes();
    } catch (e) { console.error(e); }
}

function renderizarListaModalSolicitudes() {
    const lista = document.getElementById('lista-solicitudes-aprobadas');
    if (!lista) return;
    lista.replaceChildren();

    if (solicitudesAprobadasCache.length === 0) {
        lista.innerHTML = '<p style="text-align:center; padding:36px; color:#64748B;">No hay solicitudes aprobadas pendientes.</p>';
        return;
    }

    solicitudesAprobadasCache.forEach(s => {
        const card = document.createElement('div');
        card.style.cssText = 'background:#fff; border:1px solid #E2E8F0; border-radius:12px; padding:14px 16px; display:flex; justify-content:space-between; align-items:center; gap:12px;';

        const info = document.createElement('div');
        info.style.cssText = 'cursor:pointer; flex:1;';
        info.innerHTML = `
            <strong style="font-size:14px; color:#0F172A;">${s.nombreNegocio || 'Sin Nombre'}</strong>
            <div style="font-size:12px; color:#64748B; margin-top:3px;">${s.municipio || '-'} · ${s.categoria || '-'} · ${s.nombreCompleto || '-'}</div>
        `;
        info.addEventListener('click', () => cargarSolicitudEnFormulario(s.id));

        const acciones = document.createElement('div');
        acciones.style.cssText = 'display:flex; align-items:center; gap:8px; flex-shrink:0;';

        const btnOcultar = document.createElement('button');
        btnOcultar.type = 'button';
        btnOcultar.className = 'btn-secondary';
        btnOcultar.style.cssText = 'padding:5px 11px; font-size:12px; color:#b91c1c; border-color:#fecaca; background:#fff;';
        btnOcultar.textContent = 'Quitar';
        btnOcultar.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            await descartarSolicitudDeLista(s.id, btnOcultar);
        });

        const btnCargar = document.createElement('button');
        btnCargar.type = 'button';
        btnCargar.style.cssText = 'background:#DCFCE7; color:#15803D; border:none; font-size:12px; font-weight:700; padding:6px 12px; border-radius:999px; cursor:pointer;';
        btnCargar.textContent = 'Cargar';
        btnCargar.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            cargarSolicitudEnFormulario(s.id);
        });

        acciones.append(btnOcultar, btnCargar);
        card.append(info, acciones);
        lista.appendChild(card);
    });
}

window.abrirModalSolicitudesAprobadas = async function() {
    const modal = document.getElementById('modal-solicitudes-aprobadas');
    const lista = document.getElementById('lista-solicitudes-aprobadas');
    if (!modal || !lista) return;

    lista.innerHTML = '<p style="text-align:center; padding:36px; color:#64748B;">Cargando solicitudes...</p>';
    modal.classList.add('active');

    await cargarSolicitudesAprobadas();
    renderizarListaModalSolicitudes();
};

async function descartarSolicitudDeLista(solicitudId, boton) {
    if (!solicitudId) {
        alert('Esta solicitud no tiene ID válido.');
        return;
    }
    if (!confirm('¿Quitar esta solicitud de pendientes por registrar?')) return;

    boton.disabled = true;
    boton.textContent = 'Quitando...';

    try {
        const motivo = encodeURIComponent('Descartada desde registro de comercios');
        await fetchAutenticado(
            `/api/solicitudes/admin/${encodeURIComponent(solicitudId)}/estado?estado=RECHAZADO&motivo=${motivo}`,
            { method: 'PATCH' }
        );

        solicitudesAprobadasCache = solicitudesAprobadasCache.filter(s => s.id !== solicitudId);
        actualizarBadgeSolicitudes();
        renderizarListaModalSolicitudes();
    } catch (e) {
        console.error('Error al quitar solicitud:', e);
        if (!e?.notificado) alert(e.message || 'No se pudo quitar la solicitud.');
        boton.disabled = false;
        boton.textContent = 'Quitar';
    }
}

window.cerrarModalSolicitudesAprobadas = function() {
    document.getElementById('modal-solicitudes-aprobadas')?.classList.remove('active');
};

window.cargarSolicitudEnFormulario = function(solicitudId) {
    const s = solicitudesAprobadasCache.find(item => item.id === solicitudId);
    if (!s) return;

    const mapeoCategorias = {
        restaurante_comida: 'Restaurante / Comida Típica',
        cafeteria_bar: 'Cafetería / Bar',
        hostal_hotel: 'Hostal / Hotel / Cabañas',
        hotel_cabanas: 'Hostal / Hotel / Cabañas',
        atractivo_natural: 'Atractivo Natural / Cascada',
        artesanias_souvenirs: 'Artesanías / Souvenirs',
        tours_aventura: 'Tours / Aventura'
    };

    document.getElementById('tipo').value = mapeoCategorias[s.categoria] || s.categoria || '';
    document.getElementById('nombre').value = s.nombreNegocio || '';
    document.getElementById('descripcion').value = s.descripcion || '';
    document.getElementById('direccion').value = s.direccion || '';
    document.getElementById('telefono').value = s.telefono || '';
    document.getElementById('sitioWeb').value = s.sitioWeb || '';
    document.getElementById('horario').value = s.horario || '';
    document.getElementById('propietarioUid').value = s.propietarioUid || '';
    document.getElementById('solicitud-id').value = s.id || '';
    document.getElementById('latitud').value = s.coordenadas?.latitud ?? s.latitud ?? '';
    document.getElementById('longitud').value = s.coordenadas?.longitud ?? s.longitud ?? '';
    document.getElementById('plan').value = s.planId || '';

    const lugar = lugaresCache.find(l => l.nombre === s.municipio);
    if (lugar) document.getElementById('municipio').value = lugar.id;

    actualizarVistaPreviaEnVivo();
    cerrarModalSolicitudesAprobadas();
};x