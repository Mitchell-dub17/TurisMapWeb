const CLAVES_SESION_TURISMAP = ['token', 'userTipo', 'userName', 'userCorreo', 'userTelefono'];

// ==========================================
// 1. SESIÓN Y NAVEGACIÓN
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    const token = localStorage.getItem('token');
    const rol = (localStorage.getItem('userTipo') || '').trim().toLowerCase();

    if (!token || rol !== 'admin') {
        await cerrarSesion();
        return;
    }

    inicializarDropzone();
    inicializarSoporteUrlDirectaAdmin();
    inicializarEscuchadoresVistaPrevia();

    await cargarComercios();
    await cargarMunicipios();
    await cargarPlanes();
    await cargarSolicitudes();

    actualizarVistaPreviaEnVivo();

    const btnRef = document.getElementById('btn-refrescar-solicitudes');
    if (btnRef) {
        btnRef.addEventListener('click', () => {
            cargarSolicitudes();
        });
    }

    const inputBuscar = document.getElementById('input-buscar-solicitud');
    if (inputBuscar) {
        inputBuscar.addEventListener('input', aplicarFiltrosYRenderizar);
    }
});

async function cambiarVista(vista) {
    const nuevaVista = document.getElementById('vista-' + vista);

    if (!nuevaVista) {
        console.warn('No existe la vista solicitada:', vista);
        return;
    }

    document.querySelectorAll('[id^="vista-"]').forEach(el => {
        el.classList.remove('vista-activa', 'fade-in');
        el.classList.add('vista-oculta');
    });

    document.querySelectorAll('.sidebar nav a').forEach(el => {
        el.classList.remove('active');
    });

    nuevaVista.classList.remove('vista-oculta');
    nuevaVista.classList.add('vista-activa', 'fade-in');

    const btnActivo = document.getElementById('nav-' + vista);
    if (btnActivo) {
        btnActivo.classList.add('active');
    }

    if (vista === 'municipios') {
        await cargarMunicipios();
    } else if (vista === 'usuarios') {
        await cargarUsuarios();
    } else if (vista === 'negocios' || vista === 'registrados') {
        await cargarComercios();
    } else if (vista === 'solicitudes') {
        await cargarSolicitudes();
    }
}

async function extraerMensajeErrorRespuesta(respuesta) {
    try {
        const texto = await respuesta.text();
        if (!texto) return '';
        try {
            const data = JSON.parse(texto);
            return data.mensaje || data.message || data.error || texto;
        } catch {
            return texto;
        }
    } catch {
        return '';
    }
}

async function fetchAutenticado(url, opciones = {}) {
    const token = localStorage.getItem('token');
    const rol = (localStorage.getItem('userTipo') || '').trim().toLowerCase();

    if (!token || rol !== 'admin') {
        await cerrarSesion();
        throw new Error('La sesión administrativa no está disponible.');
    }

    const headers = new Headers(opciones.headers || {});
    headers.set('Authorization', `Bearer ${token}`);

    if (opciones.body && !(opciones.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    const respuesta = await fetch(url, { ...opciones, headers });

    if (respuesta.status === 401) {
        await cerrarSesion();
        throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
    }

    if (respuesta.status === 403) {
        const detalle = await extraerMensajeErrorRespuesta(respuesta);
        const mensaje = detalle || 'No tienes permisos suficientes para realizar esta operación.';
        alert(mensaje);
        const errorPermisos = new Error(mensaje);
        errorPermisos.status = 403;
        errorPermisos.notificado = true;
        throw errorPermisos;
    }

    if (!respuesta.ok) {
        const detalle = await extraerMensajeErrorRespuesta(respuesta);
        throw new Error(detalle || `Error HTTP: ${respuesta.status}`);
    }

    return respuesta;
}

async function cerrarSesion() {
    CLAVES_SESION_TURISMAP.forEach(clave => localStorage.removeItem(clave));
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

window.cambiarVista = cambiarVista;
window.cerrarSesion = cerrarSesion;
window.fetchAutenticado = fetchAutenticado;


// ==========================================
// 2. MANEJO DE ARCHIVOS Y FOTOGRAFÍAS (HÍBRIDO)
// ==========================================
let archivosParaSubir = [];
let imagenesExistentes = [];

function inicializarDropzone() {
    const dropzone = document.getElementById('dropzone');
    const inputFotos = document.getElementById('input-fotos');

    if (!dropzone || !inputFotos) return;

    ['dragenter', 'dragover'].forEach(evento => {
        dropzone.addEventListener(evento, (e) => {
            e.preventDefault();
            dropzone.classList.add('dragover');
        });
    });

    ['dragleave', 'drop'].forEach(evento => {
        dropzone.addEventListener(evento, (e) => {
            e.preventDefault();
            dropzone.classList.remove('dragover');
        });
    });

    dropzone.addEventListener('drop', (e) => {
        const archivos = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
        agregarArchivos(archivos);
    });

    inputFotos.addEventListener('change', () => {
        const archivos = Array.from(inputFotos.files);
        agregarArchivos(archivos);
        inputFotos.value = '';
    });
}

function inicializarSoporteUrlDirectaAdmin() {
    const btn = document.getElementById('btnAdminAgregarUrl');
    const input = document.getElementById('adminInputUrlDirecta');

    if (!btn || !input) return;

    btn.addEventListener('click', () => {
        const url = input.value.trim();

        if (!url) {
            alert('Por favor ingresa o pega una URL válida.');
            return;
        }

        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            alert('La URL debe comenzar con http:// o https://');
            return;
        }

        imagenesExistentes.push(url);
        renderizarMiniaturas();
        sincronizarMockupConPrimeraFoto();

        input.value = '';
    });
}

function agregarArchivos(nuevosArchivos) {
    archivosParaSubir = [...archivosParaSubir, ...nuevosArchivos];
    renderizarMiniaturas();
    sincronizarMockupConPrimeraFoto();
}

window.eliminarArchivo = function(index) {
    archivosParaSubir.splice(index, 1);
    renderizarMiniaturas();
    sincronizarMockupConPrimeraFoto();
};

window.eliminarFotoExistente = function(index) {
    imagenesExistentes.splice(index, 1);
    renderizarMiniaturas();
    sincronizarMockupConPrimeraFoto();
};

function renderizarMiniaturas() {
    const contenedor = document.getElementById('contenedor-miniaturas');
    if (!contenedor) return;
    contenedor.innerHTML = '';

    imagenesExistentes.forEach((url, idx) => {
        const div = document.createElement('div');
        div.className = 'miniatura-item';
        div.innerHTML = `
            <img src="${url}" alt="Foto existente" onerror="this.src='https://placehold.co/100x100?text=Error+URL'">
            <button type="button" class="miniatura-eliminar" onclick="eliminarFotoExistente(${idx})">&times;</button>
        `;
        contenedor.appendChild(div);
    });

    archivosParaSubir.forEach((file, idx) => {
        const previewUrl = URL.createObjectURL(file);
        const div = document.createElement('div');
        div.className = 'miniatura-item';
        div.innerHTML = `
            <img src="${previewUrl}" alt="Previa local">
            <button type="button" class="miniatura-eliminar" onclick="eliminarArchivo(${idx})">&times;</button>
        `;
        contenedor.appendChild(div);
    });
}

function sincronizarMockupConPrimeraFoto() {
    const mockupImg = document.getElementById('prev-imagen');
    if (!mockupImg) return;

    if (archivosParaSubir.length > 0) {
        mockupImg.src = URL.createObjectURL(archivosParaSubir[0]);
    } else if (imagenesExistentes.length > 0) {
        mockupImg.src = imagenesExistentes[0];
    } else {
        mockupImg.src = 'https://placehold.co/400x220?text=Sin+Imagen';
    }
}


// ==========================================
// 3. REACTIVIDAD EN VIVO DEL MOCKUP
// ==========================================
function actualizarVistaPreviaEnVivo() {
    const inputNombre = document.getElementById('nombre');
    const selectTipo = document.getElementById('tipo');
    const selectMuni = document.getElementById('municipio');
    const inputDesc = document.getElementById('descripcion');
    const inputLlamativo = document.getElementById('llamativo');
    const inputPrecio = document.getElementById('precioDesde');

    // 1. Nombre
    const prevNombre = document.getElementById('prev-nombre');
    if (prevNombre && inputNombre) {
        prevNombre.textContent = inputNombre.value.trim() || 'Nombre del Establecimiento';
    }

    // 2. Categoría (Badge)
    const prevCategoria = document.getElementById('prev-categoria');
    if (prevCategoria && selectTipo) {
        const textoCat = selectTipo.options[selectTipo.selectedIndex]?.text;
        prevCategoria.textContent = (selectTipo.value && textoCat !== 'Selecciona una...')
            ? textoCat
            : 'Categoría';
    }

    // 3. Municipio
    const prevMuni = document.getElementById('prev-municipio');
    if (prevMuni && selectMuni) {
        const textoMuni = selectMuni.options[selectMuni.selectedIndex]?.text;
        prevMuni.textContent = (selectMuni.value && textoMuni !== 'Selecciona ubicación...')
            ? textoMuni
            : 'Municipio seleccionado';
    }

    // 4. Descripción
    const prevDesc = document.getElementById('prev-descripcion');
    if (prevDesc && inputDesc) {
        prevDesc.textContent = inputDesc.value.trim() || 'Aquí se mostrará la descripción del negocio tal como la leerá el turista...';
    }

    // 5. Servicios / Etiquetas
    const prevLlamativo = document.getElementById('prev-llamativo');
    if (prevLlamativo && inputLlamativo) {
        const tags = inputLlamativo.value.split(',').map(s => s.trim()).filter(Boolean);
        if (tags.length > 0) {
            prevLlamativo.innerHTML = tags
                .map(t => `<span class="preview-tag-pill" style="background: rgba(99, 102, 241, 0.1); color: #4F46E5; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 700;">${t}</span>`)
                .join(' ');
        } else {
            prevLlamativo.innerHTML = `<span class="preview-tag-pill" style="background: rgba(99, 102, 241, 0.1); color: #4F46E5; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 700;">Vista panorámica</span>`;
        }
    }

    // 6. Precio sugerido
    const prevPrecio = document.getElementById('prev-precio');
    if (prevPrecio && inputPrecio) {
        const valor = parseFloat(inputPrecio.value);
        prevPrecio.textContent = (!isNaN(valor) && valor > 0)
            ? `Desde $${valor.toFixed(2)}`
            : 'Desde $0.00';
    }
}

function inicializarEscuchadoresVistaPrevia() {
    const campos = ['nombre', 'tipo', 'municipio', 'descripcion', 'llamativo', 'precioDesde'];
    campos.forEach(id => {
        const elem = document.getElementById(id);
        if (elem) {
            elem.addEventListener('input', actualizarVistaPreviaEnVivo);
            elem.addEventListener('change', actualizarVistaPreviaEnVivo);
        }
    });
}


// ==========================================
// 4. COMERCIOS (AGREGAR / EDITAR / ELIMINAR)
// ==========================================
let comerciosCache = [];

async function cargarComercios() {
    try {
        const respuesta = await fetchAutenticado('/api/comercios');
        comerciosCache = await respuesta.json();
        renderComercios();
    } catch (error) {
        console.error('Error cargando comercios:', error);
    }
}

function renderComercios() {
    const tbody = document.getElementById('tabla-comercios-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    comerciosCache.forEach(com => {
        const tr = document.createElement('tr');
        const estadoClase = com.estado === 'publicado' ? 'badge-admin' : 'badge-user';
        tr.innerHTML = `
            <td><div class="table-main-text">${com.nombre}</div></td>
            <td>${com.categoria}</td>
            <td><span class="badge ${estadoClase}">${com.estado}</span></td>
            <td>
                <button class="btn-secondary" style="margin-right: 5px;" onclick="editarComercio('${com.id}')">Editar</button>
                <button class="btn-danger" onclick="eliminarComercio('${com.id}')">Eliminar</button>
                ${com.estado !== 'publicado' ? `<button class="btn-secondary" style="margin-left: 5px;" onclick="publicarComercio('${com.id}')">Publicar</button>` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

window.cancelarEdicionComercio = function() {
    document.getElementById('formAgregarNegocio').reset();
    document.getElementById('comercio-id').value = '';
    document.getElementById('solicitud-id').value = '';
    archivosParaSubir = [];
    imagenesExistentes = [];
    renderizarMiniaturas();
    sincronizarMockupConPrimeraFoto();
    actualizarVistaPreviaEnVivo();
    document.getElementById('btn-cancelar-comercio').style.display = 'none';
    document.getElementById('btn-submit-comercio').textContent = 'Guardar y Publicar';
};

window.editarComercio = function(id) {
    const com = comerciosCache.find(c => c.id === id);
    if (!com) return;

    cambiarVista('negocios');

    document.getElementById('comercio-id').value = com.id;
    document.getElementById('nombre').value = com.nombre || '';
    document.getElementById('municipio').value = com.lugarId || '';
    document.getElementById('tipo').value = com.categoria || '';
    document.getElementById('descripcion').value = com.descripcion || '';
    document.getElementById('direccion').value = com.direccion || '';
    document.getElementById('telefono').value = com.telefono || '';
    document.getElementById('sitioWeb').value = com.sitioWeb || '';
    document.getElementById('horario').value = com.horario || '';
    document.getElementById('precioDesde').value = com.precioDesde || '';
    document.getElementById('llamativo').value = (com.servicios || []).join(', ');
    document.getElementById('propietarioUid').value = com.propietarioUid || '';
    document.getElementById('plan').value = com.planId || '';

    // Cargar coordenadas si existen
    if (com.coordenadas) {
        document.getElementById('latitud').value = com.coordenadas.latitud || '';
        document.getElementById('longitud').value = com.coordenadas.longitud || '';
    }

    imagenesExistentes = Array.isArray(com.imagenUrls) ? [...com.imagenUrls] : [];
    archivosParaSubir = [];
    renderizarMiniaturas();
    sincronizarMockupConPrimeraFoto();
    actualizarVistaPreviaEnVivo();

    document.getElementById('btn-cancelar-comercio').style.display = 'inline-block';
    document.getElementById('btn-submit-comercio').textContent = 'Guardar Cambios';

    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    btn.textContent = archivosParaSubir.length > 0 ? 'Subiendo archivos y guardando...' : 'Guardando cambios...';

    try {
        let todasLasUrls = [...imagenesExistentes];

        if (archivosParaSubir.length > 0) {
            const formData = new FormData();
            archivosParaSubir.forEach(archivo => {
                formData.append('archivos', archivo);
            });

            const resSubida = await fetchAutenticado('/api/archivos/subir', {
                method: 'POST',
                body: formData
            });

            const nuevasUrls = await resSubida.json();
            todasLasUrls = [...todasLasUrls, ...nuevasUrls];
        }

        let comercio = {};
        if (id) {
            const original = comerciosCache.find(c => c.id === id);
            if (original) {
                comercio = { ...original };
                delete comercio.creadoEn;
                delete comercio.actualizadoEn;
            }
        } else {
            comercio.estado = 'publicado';
            comercio.destacado = false;
        }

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

        // Agregar coordenadas si están presentes
        const latitud = parseFloat(document.getElementById('latitud').value);
        const longitud = parseFloat(document.getElementById('longitud').value);
        if (!isNaN(latitud) && !isNaN(longitud)) {
            comercio.coordenadas = {
                latitud: latitud,
                longitud: longitud
            };
        }

        const solicitudId = document.getElementById('solicitud-id').value;
        let url = id ? `/api/comercios/${id}` : '/api/comercios';
        const method = id ? 'PUT' : 'POST';

        // Si es un nuevo comercio y hay un solicitudId, agregarlo como parámetro de query
        if (!id && solicitudId) {
            url += `?solicitudId=${encodeURIComponent(solicitudId)}`;
        }

        await fetchAutenticado(url, {
            method: method,
            body: JSON.stringify(comercio)
        });

        alert(id ? 'Comercio actualizado correctamente.' : 'Negocio registrado con imágenes exitosamente.');
        cancelarEdicionComercio();
        await cargarComercios();
        await cargarSolicitudes();
        await actualizarBadgeSolicitudesPendientes();

        if (id) {
            await cambiarVista('registrados');
        }
    } catch (error) {
        console.error('Error al procesar el negocio:', error);
        if (!error?.notificado) {
            alert(error.message || 'Error al guardar el comercio en la base de datos.');
        }
    } finally {
        btn.disabled = false;
        btn.textContent = document.getElementById('comercio-id').value ? 'Guardar Cambios' : 'Guardar en Firebase';
    }
});

window.eliminarComercio = async function(id) {
    if (!confirm('¿Deseas eliminar este comercio?')) return;
    try {
        await fetchAutenticado(`/api/comercios/${id}`, { method: 'DELETE' });
        await cargarComercios();
    } catch (e) {
        if (!e?.notificado) {
            alert('Error al eliminar comercio');
        }
    }
};

window.publicarComercio = async function(id) {
    if (!confirm('¿Publicar este comercio para la aplicación móvil?')) return;
    try {
        const respuesta = await fetchAutenticado(`/api/comercios/${id}/publicar`, { method: 'PUT' });
        if (!respuesta.ok) {
            throw new Error(await respuesta.text() || 'Error al publicar comercio.');
        }
        await cargarComercios();
        await cargarSolicitudes();
        await actualizarBadgeSolicitudesPendientes();
    } catch (e) {
        if (!e?.notificado) {
            alert(e.message || 'Error al publicar comercio');
        }
    }
};


// ==========================================
// 5. PLANES DE COMERCIO
// ==========================================
let planesCache = [];

async function cargarPlanes() {
    try {
        const respuesta = await fetchAutenticado('/api/planes');
        planesCache = await respuesta.json();
        renderPlanes();
    } catch (error) {
        console.error('Error cargando planes:', error);
    }
}

function renderPlanes() {
    const selectPlan = document.getElementById('plan');
    if (!selectPlan) return;

    selectPlan.innerHTML = '<option value="">Selecciona plan...</option>';
    planesCache.forEach(plan => {
        const option = document.createElement('option');
        option.value = plan.id;
        option.textContent = plan.nombre;
        selectPlan.appendChild(option);
    });
}

// ==========================================
// 6. MUNICIPIOS Y ATRACTIVOS
// ==========================================
let lugaresCache = [];

async function cargarMunicipios() {
    try {
        const respuesta = await fetchAutenticado('/api/lugares');
        lugaresCache = await respuesta.json();
        renderMunicipios();
    } catch (error) {
        console.error('Error cargando municipios:', error);
    }
}

function renderMunicipios() {
    const tbody = document.getElementById('tabla-municipios-body');
    const selectMunicipio = document.getElementById('municipio');

    if (selectMunicipio) {
        selectMunicipio.innerHTML = '<option value="">Selecciona ubicación...</option>';
        lugaresCache.forEach(lugar => {
            const option = document.createElement('option');
            option.value = lugar.id;
            option.textContent = lugar.nombre;
            selectMunicipio.appendChild(option);
        });
    }

    if (!tbody) return;
    tbody.innerHTML = '';
    lugaresCache.forEach(lugar => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><div class="table-main-text">${lugar.nombre}</div><small style="color:var(--text-muted)">${lugar.ubicacionCorta || ''}</small></td>
            <td>${lugar.categoria || 'TODOS'}</td>
            <td>${lugar.calificacion ? lugar.calificacion.toFixed(1) : 'N/A'}</td>
            <td>${lugar.clima || 'N/A'}</td>
            <td>
                <button class="btn-secondary" onclick="editarLugarCompleto('${lugar.id}')">Ver/Editar</button>
                <button class="btn-danger" style="margin-left: 5px;" onclick="eliminarLugar('${lugar.id}')">Eliminar</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

window.abrirFormLugar = function() {
    document.getElementById('formLugar').reset();
    document.getElementById('lugar-id').value = '';
    document.getElementById('lugar-form-title').innerText = 'Registrar Nuevo Municipio';
    document.getElementById('atractivos-container').innerHTML = '';
    agregarAtractivoFila();
    document.getElementById('panel-tabla-lugares').classList.add('vista-oculta');
    document.getElementById('panel-form-lugar').classList.remove('vista-oculta');
};

window.cerrarFormLugar = function() {
    document.getElementById('panel-form-lugar').classList.add('vista-oculta');
    document.getElementById('panel-tabla-lugares').classList.remove('vista-oculta');
};

window.editarLugarCompleto = function(id) {
    const lugar = lugaresCache.find(l => l.id === id);
    if (!lugar) return;

    document.getElementById('lugar-id').value = lugar.id || '';
    document.getElementById('lugar-nombre').value = lugar.nombre || '';
    document.getElementById('lugar-subtitulo').value = lugar.subtitulo || '';
    document.getElementById('lugar-categoria').value = lugar.categoria || 'TODOS';
    document.getElementById('lugar-imagen').value = lugar.imagenPortadaUrl || '';
    document.getElementById('lugar-historia').value = lugar.historia || '';
    document.getElementById('lugar-ubiCorta').value = lugar.ubicacionCorta || '';
    document.getElementById('lugar-ubiLarga').value = lugar.ubicacionLarga || '';
    document.getElementById('lugar-elevacion').value = lugar.elevacion || '';
    document.getElementById('lugar-clima').value = lugar.clima || '';

    if (lugar.ubicacionCoordenadas) {
        document.getElementById('lugar-lat').value = lugar.ubicacionCoordenadas.latitud || '';
        document.getElementById('lugar-lng').value = lugar.ubicacionCoordenadas.longitud || '';
    } else {
        document.getElementById('lugar-lat').value = '';
        document.getElementById('lugar-lng').value = '';
    }

    document.getElementById('lugar-calificacion').value = lugar.calificacion || '';
    document.getElementById('lugar-resenas').value = lugar.cantidadResenas || '';
    document.getElementById('lugar-tempTit').value = lugar.mejorTemporadaTitulo || '';
    document.getElementById('lugar-tempDesc').value = lugar.mejorTemporadaDesc || '';

    if (lugar.directorioStats) {
        document.getElementById('stat-titGral').value = lugar.directorioStats.tituloGeneral || '';
        document.getElementById('stat-descGral').value = lugar.directorioStats.descripcionGeneral || '';
        document.getElementById('st1-ico').value = lugar.directorioStats.stat1Icon || '';
        document.getElementById('st1-txt').value = lugar.directorioStats.stat1Texto || '';
        document.getElementById('st2-ico').value = lugar.directorioStats.stat2Icon || '';
        document.getElementById('st2-txt').value = lugar.directorioStats.stat2Texto || '';
        document.getElementById('st3-ico').value = lugar.directorioStats.stat3Icon || '';
        document.getElementById('st3-txt').value = lugar.directorioStats.stat3Texto || '';
        document.getElementById('st4-ico').value = lugar.directorioStats.stat4Icon || '';
        document.getElementById('st4-txt').value = lugar.directorioStats.stat4Texto || '';
    }

    const container = document.getElementById('atractivos-container');
    container.innerHTML = '';
    if (lugar.atractivos && lugar.atractivos.length > 0) {
        lugar.atractivos.forEach(atractivo => agregarAtractivoFila(atractivo));
    } else {
        agregarAtractivoFila();
    }

    document.getElementById('lugar-form-title').innerText = 'Editar Datos: ' + lugar.nombre;
    document.getElementById('panel-tabla-lugares').classList.add('vista-oculta');
    document.getElementById('panel-form-lugar').classList.remove('vista-oculta');
};

window.eliminarLugar = async function(id) {
    if (!confirm('¿Deseas eliminar este municipio?')) return;
    try {
        await fetchAutenticado(`/api/lugares/${id}`, { method: 'DELETE' });
        await cargarMunicipios();
    } catch (e) {
        alert('Error al eliminar el municipio.');
    }
};

window.agregarAtractivoFila = function(atractivo = null) {
    const container = document.getElementById('atractivos-container');
    const div = document.createElement('div');
    div.className = 'atractivo-row';
    div.style.marginBottom = '15px';
    div.style.padding = '15px';
    div.style.background = '#f8fafc';
    div.style.border = '1px solid #cbd5e1';
    div.style.borderRadius = '8px';

    const idValue = atractivo?.id || '';
    const titulo = atractivo?.titulo || '';
    const descripcion = atractivo?.descripcion || '';
    const etiqueta = atractivo?.etiqueta || '';
    const accion = atractivo?.accion || 'Ver más';
    const imagenUrl = atractivo?.imagenUrl || '';
    const colorHex = atractivo?.etiquetaColorHex || 4279986484;

    div.innerHTML = `
        <div style="display: flex; justify-content: space-between; margin-bottom: 10px;">
            <strong style="color:var(--primary);">Atractivo</strong>
            <button type="button" class="btn-danger" style="padding: 4px 8px; font-size: 11px;" onclick="this.parentElement.parentElement.remove()">Eliminar</button>
        </div>
        <input type="hidden" class="atr-id" value="${idValue}">
        <input type="hidden" class="atr-color" value="${colorHex}">
        <div class="form-row" style="margin-bottom: 10px;">
            <div class="form-group flex-1"><label>Título</label><input type="text" class="atr-titulo" value="${titulo}" required></div>
            <div class="form-group flex-1"><label>Etiqueta</label><input type="text" class="atr-etiqueta" value="${etiqueta}" required></div>
            <div class="form-group flex-1"><label>Acción</label><input type="text" class="atr-accion" value="${accion}" required></div>
        </div>
        <div class="form-row" style="margin-bottom: 10px;">
            <div class="form-group flex-2"><label>Descripción</label><input type="text" class="atr-descripcion" value="${descripcion}" required></div>
        </div>
        <div class="form-row" style="margin-bottom: 0;">
            <div class="form-group flex-1"><label>URL de Imagen</label><input type="url" class="atr-imagen" value="${imagenUrl}"></div>
        </div>
    `;
    container.appendChild(div);
};

document.getElementById('formLugar')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const btn = this.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Guardando...';

    const id = document.getElementById('lugar-id').value;
    let atractivos = [];

    document.querySelectorAll('.atractivo-row').forEach(row => {
        let atrId = row.querySelector('.atr-id').value;
        if (!atrId) atrId = 'atr_' + Math.random().toString(36).substr(2, 9);

        atractivos.push({
            id: atrId,
            etiqueta: row.querySelector('.atr-etiqueta').value,
            etiquetaColorHex: parseInt(row.querySelector('.atr-color').value) || 4279986484,
            titulo: row.querySelector('.atr-titulo').value,
            descripcion: row.querySelector('.atr-descripcion').value,
            accion: row.querySelector('.atr-accion').value,
            imagenUrl: row.querySelector('.atr-imagen').value
        });
    });

    const lugarPayload = {
        nombre: document.getElementById('lugar-nombre').value,
        subtitulo: document.getElementById('lugar-subtitulo').value,
        categoria: document.getElementById('lugar-categoria').value,
        imagenPortadaUrl: document.getElementById('lugar-imagen').value,
        historia: document.getElementById('lugar-historia').value,
        ubicacionCorta: document.getElementById('lugar-ubiCorta').value,
        ubicacionLarga: document.getElementById('lugar-ubiLarga').value,
        elevacion: document.getElementById('lugar-elevacion').value,
        clima: document.getElementById('lugar-clima').value,
        calificacion: parseFloat(document.getElementById('lugar-calificacion').value) || null,
        cantidadResenas: parseInt(document.getElementById('lugar-resenas').value) || null,
        mejorTemporadaTitulo: document.getElementById('lugar-tempTit').value,
        mejorTemporadaDesc: document.getElementById('lugar-tempDesc').value,
        ubicacionCoordenadas: {
            latitud: parseFloat(document.getElementById('lugar-lat').value) || null,
            longitud: parseFloat(document.getElementById('lugar-lng').value) || null
        },
        directorioStats: {
            tituloGeneral: document.getElementById('stat-titGral').value,
            descripcionGeneral: document.getElementById('stat-descGral').value,
            stat1Icon: document.getElementById('st1-ico').value,
            stat1Texto: document.getElementById('st1-txt').value,
            stat2Icon: document.getElementById('st2-ico').value,
            stat2Texto: document.getElementById('st2-txt').value,
            stat3Icon: document.getElementById('st3-ico').value,
            stat3Texto: document.getElementById('st3-txt').value,
            stat4Icon: document.getElementById('st4-ico').value,
            stat4Texto: document.getElementById('st4-txt').value
        },
        atractivos: atractivos
    };

    if (id) lugarPayload.id = id;

    try {
        const url = id ? `/api/lugares/${id}` : '/api/lugares';
        const method = id ? 'PUT' : 'POST';

        await fetchAutenticado(url, {
            method: method,
            body: JSON.stringify(lugarPayload)
        });

        alert('Municipio guardado correctamente.');
        cerrarFormLugar();
        await cargarMunicipios();
    } catch (error) {
        console.error('Error al guardar:', error);
        alert('Hubo un error al guardar los datos.');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Guardar Registro';
    }
});


// ==========================================
// 6. GESTIÓN DE USUARIOS
// ==========================================
let usuariosCache = [];

async function cargarUsuarios() {
    try {
        const respuesta = await fetchAutenticado('/api/usuarios');
        usuariosCache = await respuesta.json();
        renderUsuarios();
    } catch (error) {
        console.error('Error cargando usuarios:', error);
    }
}

function renderUsuarios() {
    const tbody = document.getElementById('tabla-usuarios-body');
    if (!tbody) return;

    tbody.innerHTML = '';
    usuariosCache.forEach(usuario => {
        const tr = document.createElement('tr');
        const rolNormalizado = (usuario.rol || '').toLowerCase();

        tr.innerHTML = `
            <td><div class="table-main-text">${usuario.nombre || 'Sin nombre'}</div></td>
            <td>${usuario.email}</td>
            <td>
                <select onchange="cambiarRolUsuario('${usuario.id}', this.value)" style="width: 120px; padding: 6px; border-radius: 6px; border: 1px solid var(--border-color);">
                    <option value="admin" ${rolNormalizado === 'admin' ? 'selected' : ''}>Admin</option>
                    <option value="cliente" ${rolNormalizado === 'cliente' ? 'selected' : ''}>Cliente</option>
                    <option value="viajero" ${rolNormalizado === 'viajero' ? 'selected' : ''}>Viajero</option>
                </select>
            </td>
            <td>
                <button class="btn-danger" onclick="eliminarUsuarioPlataforma('${usuario.id}')">Dar de baja</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

window.cambiarRolUsuario = async function(id, nuevoRol) {
    if (!confirm(`¿Deseas cambiar el rol a ${nuevoRol}?`)) {
        await cargarUsuarios();
        return;
    }
    try {
        await fetchAutenticado(`/api/usuarios/${id}/rol`, {
            method: 'PUT',
            body: JSON.stringify({ nuevoRol: nuevoRol })
        });
        alert('Rol modificado exitosamente.');
        await cargarUsuarios();
    } catch (error) {
        console.error('Error al cambiar rol:', error);
        if (!error?.notificado) {
            alert(error.message || 'Error al modificar el rol del usuario.');
        }
        await cargarUsuarios();
    }
};

window.eliminarUsuarioPlataforma = async function(id) {
    if (!confirm('¿Deseas dar de baja a este usuario permanentemente?')) return;
    try {
        await fetchAutenticado(`/api/usuarios/${id}`, { method: 'DELETE' });
        alert('Usuario eliminado correctamente.');
        await cargarUsuarios();
    } catch (error) {
        console.error('Error al eliminar usuario:', error);
        if (!error?.notificado) {
            alert(error.message || 'Error al eliminar el usuario.');
        }
    }
};


// ==========================================
// 7. SOLICITUDES DE REGISTRO DE COMERCIOS
// ==========================================
let solicitudesCache = [];
let estadoFiltroActivo = 'TODAS';

async function cargarSolicitudes() {
    const tbody = document.getElementById('tbody-solicitudes');
    if (!tbody) return;

    try {
        const res = await fetchAutenticado('/api/solicitudes/admin/todas');
        solicitudesCache = await res.json();
        actualizarKpis();
        aplicarFiltrosYRenderizar();
    } catch (err) {
        console.error("Error al cargar solicitudes:", err);
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px; color:#FF5A78;">Error al consultar las solicitudes.</td></tr>';
    }
}

function actualizarKpis() {
    const total = solicitudesCache.length;
    const pendientes = solicitudesCache.filter(s => (s.estado || 'PENDIENTE') === 'PENDIENTE').length;
    const aprobadas = solicitudesCache.filter(s => s.estado === 'APROBADO').length;
    const rechazadas = solicitudesCache.filter(s => s.estado === 'RECHAZADO').length;
    const registrados = solicitudesCache.filter(s =>
        ['COMERCIO_REGISTRADO', 'COMERCIO_REGISTRADO_Y_PUBLICADO'].includes(s.estado)
    ).length;

    const elTotal = document.getElementById('kpi-total');
    const elPend = document.getElementById('kpi-pendientes');
    const elAprob = document.getElementById('kpi-aprobadas');
    const elRech = document.getElementById('kpi-rechazadas');

    if (elTotal) elTotal.textContent = total;
    if (elPend) elPend.textContent = pendientes;
    if (elAprob) elAprob.textContent = aprobadas;
    if (elRech) elRech.textContent = rechazadas;
}

function aplicarFiltrosYRenderizar() {
    const query = (document.getElementById('input-buscar-solicitud')?.value || '').toLowerCase().trim();

    let filtradas = solicitudesCache.filter(s => {
        const cumpleEstado = estadoFiltroActivo === 'TODAS' || (s.estado || 'PENDIENTE') === estadoFiltroActivo;
        const cumpleQuery = !query ||
            (s.nombreNegocio && s.nombreNegocio.toLowerCase().includes(query)) ||
            (s.nombreCompleto && s.nombreCompleto.toLowerCase().includes(query)) ||
            (s.municipio && s.municipio.toLowerCase().includes(query)) ||
            (s.telefono && s.telefono.includes(query)) ||
            obtenerPlanNombre(s).toLowerCase().includes(query) ||
            obtenerPlanId(s).toLowerCase().includes(query);

        return cumpleEstado && cumpleQuery;
    });

    renderizarTablaSolicitudes(filtradas);
}

function renderizarTablaSolicitudes(lista) {
    const tbody = document.getElementById('tbody-solicitudes');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!lista || lista.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; padding: 40px; color: #94A3B8;">
                    No se encontraron solicitudes con los filtros aplicados.
                </td>
            </tr>`;
        return;
    }

    lista.forEach(s => {
        const tr = document.createElement('tr');
        const estado = s.estado || 'PENDIENTE';

        let statusClass = 'status-pending';
        if (estado === 'APROBADO') statusClass = 'status-approved';
        if (estado === 'RECHAZADO') statusClass = 'status-rejected';
        if (estado === 'COMERCIO_REGISTRADO' || estado === 'COMERCIO_REGISTRADO_Y_PUBLICADO') {
            statusClass = 'status-registered';
        }

        const inicial = (s.nombreNegocio || 'N').charAt(0).toUpperCase();
        const telefonoLimpio = (s.telefono || '').replace(/\D/g, '');
        const etiquetaEstado = {
            PENDIENTE: 'Pendiente',
            APROBADO: 'Aprobada',
            RECHAZADO: 'Rechazada',
            COMERCIO_REGISTRADO: 'Comercio registrado',
            COMERCIO_REGISTRADO_Y_PUBLICADO: 'Comercio registrado y publicado'
        }[estado] || estado;
        const estadoFinalizado = [
            'COMERCIO_REGISTRADO',
            'COMERCIO_REGISTRADO_Y_PUBLICADO'
        ].includes(estado);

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
            <td></td>
            <td>
                <div class="contact-cell">
                    <strong>${s.nombreCompleto || 'Propietario'}</strong>
                    <a href="https://wa.me/503${telefonoLimpio}" target="_blank" class="btn-whatsapp-pill" title="Escribir por WhatsApp">
                        💬 +503 ${s.telefono || ''}
                    </a>
                </div>
            </td>
            <td>
                <strong style="color:#0F172A; font-size:13px;">${s.municipio || 'Ruta de las Flores'}</strong><br>
                <small style="color:#64748B;">${s.direccion || 'Sin dirección'}</small>
            </td>
            <td><span class="solicitud-fecha" style="color:#64748B; font-size:12px;"></span></td>
            <td>
                <span class="status-pill ${statusClass}">
                    <span class="status-dot"></span>
                    ${etiquetaEstado}
                </span>
            </td>
            <td>
                <div class="actions-cell">
                    <button class="btn-action-icon btn-ver-pro" onclick="abrirDetalleSolicitud('${s.id}')" title="Ver detalles completos">
                        👁️
                    </button>
                    ${!estadoFinalizado && estado !== 'APROBADO' ? `
                    <button class="btn-action-icon btn-validar-pro" onclick="cambiarEstadoSolicitud('${s.id}', 'APROBADO')" title="Aprobar establecimiento">
                        ✓ Validar
                    </button>` : ''}
                    ${!estadoFinalizado && estado !== 'RECHAZADO' ? `
                    <button class="btn-action-icon btn-rechazar-pro" onclick="cambiarEstadoSolicitud('${s.id}', 'RECHAZADO')" title="Descartar solicitud">
                        ✕
                    </button>` : ''}
                </div>
            </td>
        `;
        const planCell = tr.children[1];
        const planBadge = document.createElement('span');
        planBadge.className = 'biz-tag';
        planBadge.textContent = obtenerPlanNombre(s);
        planCell.appendChild(planBadge);
        tr.querySelector('.solicitud-fecha').textContent = formatearFechaSolicitud(s.fechaRegistro);
        tbody.appendChild(tr);
    });
}

function obtenerPlanId(solicitud) {
    return solicitud.planId || solicitud.plan?.id || '';
}

function obtenerPlanNombre(solicitud) {
    const planId = obtenerPlanId(solicitud);
    const nombresConocidos = {
        presencia_basica: 'Presencia Básica',
        socio_turismap: 'Socio TurisMap',
        socio_premium: 'Socio Premium'
    };
    return solicitud.planNombre || solicitud.plan?.nombre || nombresConocidos[planId] || planId || 'Sin plan';
}

function formatearFechaSolicitud(fecha) {
    if (!fecha) return 'Reciente';
    const fechaParseada = new Date(fecha);
    return Number.isNaN(fechaParseada.getTime())
        ? fecha
        : fechaParseada.toLocaleString('es-SV', { dateStyle: 'medium', timeStyle: 'short' });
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
    const urlSitioWeb = (s.sitioWeb || '').trim();
    if (/^https?:\/\//i.test(urlSitioWeb)) {
        sitioWeb.href = urlSitioWeb;
        sitioWeb.textContent = urlSitioWeb;
        sitioWeb.hidden = false;
    } else {
        sitioWeb.removeAttribute('href');
        sitioWeb.textContent = urlSitioWeb || 'No especificado';
    }

    const latitud = Number(s.coordenadas?.latitud);
    const longitud = Number(s.coordenadas?.longitud);
    const coordenadasValidas = Number.isFinite(latitud) && Number.isFinite(longitud)
        && latitud >= -90 && latitud <= 90
        && longitud >= -180 && longitud <= 180
        && s.coordenadas?.latitud !== null && s.coordenadas?.latitud !== ''
        && s.coordenadas?.longitud !== null && s.coordenadas?.longitud !== '';
    const coordenadasTexto = document.getElementById('modal-det-coordenadas');
    const enlaceMapa = document.getElementById('modal-det-mapa');
    if (coordenadasValidas) {
        coordenadasTexto.textContent = `${latitud}, ${longitud}`;
        enlaceMapa.href = `https://www.google.com/maps?q=${latitud},${longitud}`;
        enlaceMapa.hidden = false;
    } else {
        coordenadasTexto.textContent = 'No especificadas';
        enlaceMapa.removeAttribute('href');
        enlaceMapa.hidden = true;
    }

    document.getElementById('modal-det-direccion').textContent = s.direccion || 'Sin dirección física';
    document.getElementById('modal-det-descripcion').textContent = s.descripcion || 'Sin descripción adicional.';

    const telLimpio = (s.telefono || '').replace(/\D/g, '');
    document.getElementById('modal-det-whatsapp-wrapper').innerHTML = `
        <a href="https://wa.me/503${telLimpio}" target="_blank" class="btn-whatsapp-pill" style="font-size:13px; padding:6px 14px;">
            💬 Chatear con +503 ${s.telefono}
        </a>`;

    const contenedorAcciones = document.getElementById('modal-det-acciones');
    const estadoFinalizado = [
        'COMERCIO_REGISTRADO',
        'COMERCIO_REGISTRADO_Y_PUBLICADO'
    ].includes(s.estado);
    contenedorAcciones.replaceChildren();
    const botonCerrar = document.createElement('button');
    botonCerrar.type = 'button';
    botonCerrar.className = 'btn-secondary';
    botonCerrar.textContent = 'Cerrar';
    botonCerrar.addEventListener('click', cerrarDetalleSolicitud);
    contenedorAcciones.appendChild(botonCerrar);
    if (!estadoFinalizado) {
        const botonRechazar = document.createElement('button');
        botonRechazar.type = 'button';
        botonRechazar.className = 'btn-danger';
        botonRechazar.textContent = 'Rechazar';
        botonRechazar.addEventListener('click', () => cambiarEstadoSolicitud(s.id, 'RECHAZADO'));
        const botonAprobar = document.createElement('button');
        botonAprobar.type = 'button';
        botonAprobar.className = 'btn-primary';
        botonAprobar.style.cssText = 'background:#00D166; color:#000;';
        botonAprobar.textContent = '✓ Validar y Aprobar';
        botonAprobar.addEventListener('click', () => cambiarEstadoSolicitud(s.id, 'APROBADO'));
        contenedorAcciones.append(botonRechazar, botonAprobar);
    }

    document.getElementById('modal-detalle-solicitud').classList.add('active');
};

window.cerrarDetalleSolicitud = function() {
    document.getElementById('modal-detalle-solicitud').classList.remove('active');
};

window.cambiarEstadoSolicitud = async function(id, nuevoEstado) {
    let url = `/api/solicitudes/admin/${encodeURIComponent(id)}/estado?estado=${encodeURIComponent(nuevoEstado)}`;

    if (nuevoEstado === 'RECHAZADO') {
        const entradaMotivo = prompt(
            'Motivo de rechazo (opcional). Pulsa Aceptar para rechazar la solicitud o Cancelar para abortar:',
            ''
        );
        if (entradaMotivo === null) return;
        const motivo = entradaMotivo.trim();
        if (motivo) {
            url += `&motivo=${encodeURIComponent(motivo)}`;
        }
    } else {
        if (!confirm(`¿Estás seguro de marcar esta solicitud como ${nuevoEstado}?`)) return;
    }

    try {
        const respuesta = await fetchAutenticado(url, {
            method: 'PATCH'
        });
        if (!respuesta.ok) {
            throw new Error(await respuesta.text() || 'No se pudo actualizar el estado.');
        }
        await cargarSolicitudes();
        await actualizarBadgeSolicitudesPendientes();
        cerrarDetalleSolicitud();
    } catch (e) {
        alert(e.message || 'No se pudo actualizar el estado de la solicitud.');
    }
};

window.cargarSolicitudes = cargarSolicitudes;
window.aplicarFiltrosYRenderizar = aplicarFiltrosYRenderizar;

// ==========================================
// 8. CONTROL DE MENÚ DESPLEGABLE
// ==========================================
window.toggleNavGroup = function(groupId) {
    const group = document.getElementById('nav-group-' + groupId);
    if (group) {
        group.classList.toggle('open');
    }
};

// Abrir el grupo de negocios por defecto al cargar
document.addEventListener('DOMContentLoaded', () => {
    const negociosGroup = document.getElementById('nav-group-negocios');
    if (negociosGroup) {
        negociosGroup.classList.add('open');
    }

    // Cargar contador de solicitudes aprobadas pendientes
    actualizarBadgeSolicitudesPendientes();
});

// ==========================================
// 9. CARGAR SOLICITUDES APROBADAS EN FORMULARIO
// ==========================================
let solicitudesAprobadasCache = [];

async function actualizarBadgeSolicitudesPendientes() {
    try {
        const res = await fetchAutenticado('/api/solicitudes/admin/todas');
        const todas = await res.json();
        const aprobadas = todas.filter(s => s.estado === 'APROBADO');
        solicitudesAprobadasCache = aprobadas;

        const badge = document.getElementById('badge-solicitudes-pendientes');
        if (badge) {
            if (aprobadas.length > 0) {
                badge.textContent = aprobadas.length;
                badge.style.display = 'inline-block';
            } else {
                badge.style.display = 'none';
            }
        }
    } catch (e) {
        console.error('Error al cargar solicitudes aprobadas:', e);
    }
}

window.abrirModalSolicitudesAprobadas = async function() {
    await actualizarBadgeSolicitudesPendientes();

    const modal = document.getElementById('modal-solicitudes-aprobadas');
    const lista = document.getElementById('lista-solicitudes-aprobadas');

    if (!modal || !lista) return;

    if (solicitudesAprobadasCache.length === 0) {
        lista.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: #64748B;">
                <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 16px;">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
                <p style="margin: 0; font-size: 14px;">No hay solicitudes aprobadas pendientes de procesar.</p>
            </div>
        `;
    } else {
        lista.innerHTML = solicitudesAprobadasCache.map(s => `
            <div class="solicitud-item-card" onclick="cargarSolicitudEnFormulario('${s.id}')" style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px; cursor: pointer; transition: all 0.2s; display: flex; gap: 12px; align-items: flex-start;">
                <div style="width: 48px; height: 48px; background: linear-gradient(135deg, #4F46E5, #7C3AED); border-radius: 10px; display: flex; align-items: center; justify-content: center; color: white; font-weight: 800; font-size: 18px; flex-shrink: 0;">
                    ${(s.nombreNegocio || 'N').charAt(0).toUpperCase()}
                </div>
                <div style="flex: 1; min-width: 0;">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                        <h4 style="margin: 0; font-size: 14px; font-weight: 700; color: #0F172A;">${s.nombreNegocio || 'Sin Nombre'}</h4>
                        <span style="background: #00D166; color: #000; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 6px; margin-left: 8px; flex-shrink: 0;">APROBADO</span>
                    </div>
                    <p style="margin: 4px 0 0; font-size: 12px; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                        📍 ${s.municipio || 'Sin municipio'} · ${s.categoria || 'Sin categoría'}
                    </p>
                    <p style="margin: 4px 0 0; font-size: 11px; color: #94A3B8;">
                        📋 Plan: ${s.planNombre || s.planId || 'Sin plan'} · 👤 ${s.nombreCompleto || 'Sin propietario'}
                    </p>
                </div>
                <div style="color: #4F46E5; display: flex; align-items: center;">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="9 18 15 12 9 6"></polyline>
                    </svg>
                </div>
            </div>
        `).join('');
    }

    modal.classList.add('active');
};

window.cerrarModalSolicitudesAprobadas = function() {
    const modal = document.getElementById('modal-solicitudes-aprobadas');
    if (modal) {
        modal.classList.remove('active');
    }
};

window.cargarSolicitudEnFormulario = async function(solicitudId) {
    const solicitud = solicitudesAprobadasCache.find(s => s.id === solicitudId);
    if (!solicitud) return;

    // Asegurar que los planes estén cargados
    if (planesCache.length === 0) {
        await cargarPlanes();
    }

    // Asegurar que los municipios estén cargados
    if (lugaresCache.length === 0) {
        await cargarMunicipios();
    }

    // Rellenar formulario con datos de la solicitud
    console.log('Datos de la solicitud:', solicitud);
    console.log('Categoría:', solicitud.categoria);
    console.log('Plan ID:', solicitud.planId);
    console.log('Planes disponibles:', planesCache);
    console.log('IDs de planes:', planesCache.map(p => p.id));

    // Mapeo de categorías (de solicitud a select del formulario)
    const mapeoCategorias = {
        'restaurante_comida': 'Restaurante / Comida Típica',
        'cafeteria_bar': 'Cafetería / Bar',
        'hostal_hotel': 'Hostal / Hotel / Cabañas',
        'hotel_cabanas': 'Hostal / Hotel / Cabañas',
        'atractivo_natural': 'Atractivo Natural / Cascada',
        'artesanias': 'Artesanías / Souvenirs',
        'tours_aventura': 'Tours / Aventura'
    };

    const categoriaMapeada = mapeoCategorias[solicitud.categoria] || solicitud.categoria;

    console.log('Categoría original:', solicitud.categoria);
    console.log('Categoría mapeada:', categoriaMapeada);

    // Asignar categoría
    const selectTipo = document.getElementById('tipo');
    console.log('Select tipo existe:', !!selectTipo);
    console.log('Opciones en select tipo:', selectTipo.options.length);

    // Ver valores exactos de cada opción
    for (let i = 0; i < selectTipo.options.length; i++) {
        console.log(`Opción ${i}: value="${selectTipo.options[i].value}", text="${selectTipo.options[i].text}"`);
    }

    // Asignar directamente
    selectTipo.value = categoriaMapeada;
    console.log('Valor asignado a select tipo:', selectTipo.value);
    console.log('selectedIndex:', selectTipo.selectedIndex);

    // Forzar actualización visual
    setTimeout(() => {
        selectTipo.value = categoriaMapeada;
        console.log('Valor después de setTimeout:', selectTipo.value);
    }, 10);

    // Mapeo de planes (de solicitud a select del formulario)
    const mapeoPlanes = {
        'presencia_basica': 'Presencia Básica',
        'socio_turismap': 'Socio TurisMap',
        'socio_premium': 'Socio Premium'
    };

    let planIdAsignar = solicitud.planId || '';
    let planSeleccionado = planesCache.find(plan =>
        plan.id === planIdAsignar &&
        !['null', 'undefined'].includes(String(plan.id).toLowerCase())
    );
    if (!planSeleccionado && solicitud.planNombre) {
        const nombrePlan = mapeoPlanes[planIdAsignar] || solicitud.planNombre;
        planSeleccionado = planesCache.find(plan => plan.nombre === nombrePlan);
        planIdAsignar = planSeleccionado?.id || '';
    }
    if (!planSeleccionado || !planIdAsignar) {
        alert('No se pudo identificar el plan de esta solicitud. Actualiza los planes o corrige la solicitud antes de continuar.');
        return;
    }

    document.getElementById('nombre').value = solicitud.nombreNegocio || '';
    document.getElementById('descripcion').value = solicitud.descripcion || '';
    document.getElementById('direccion').value = solicitud.direccion || '';
    document.getElementById('telefono').value = solicitud.telefono || '';
    document.getElementById('sitioWeb').value = solicitud.sitioWeb || '';
    document.getElementById('horario').value = solicitud.horario || '';
    document.getElementById('propietarioUid').value = solicitud.propietarioUid || '';
    document.getElementById('solicitud-id').value = solicitud.id || '';

    // Cargar coordenadas desde la solicitud♠
    if (solicitud.coordenadas) {
        document.getElementById('latitud').value = solicitud.coordenadas.latitud || '';
        document.getElementById('longitud').value = solicitud.coordenadas.longitud || '';
    }

    // Asignar plan
    const selectPlan = document.getElementById('plan');
    console.log('Select plan existe:', !!selectPlan);
    console.log('Opciones en select plan:', selectPlan.options.length);
    console.log('Plan ID a asignar:', planIdAsignar);

    selectPlan.value = planIdAsignar;

    // Buscar lugarId correspondiente al nombre del municipio
    if (solicitud.municipio && lugaresCache.length > 0) {
        const lugar = lugaresCache.find(l => l.nombre === solicitud.municipio);
        if (lugar) {
            document.getElementById('municipio').value = lugar.id;
        } else {
            console.warn('No se encontró lugarId para municipio:', solicitud.municipio);
        }
    }

    // Campos no disponibles en solicitud (dejar vacíos para que el usuario los complete)
    // - llamativo (cosas llamativas)
    // - precioDesde

    // Actualizar vista previa
    actualizarVistaPreviaEnVivo();

    // Cerrar modal
    cerrarModalSolicitudesAprobadas();

    // Mostrar confirmación
    alert('Datos de la solicitud cargados correctamente. Revisa y completa la información antes de guardar.');
};