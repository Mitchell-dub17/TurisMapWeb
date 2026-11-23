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
let miniaturasObjectUrls = [];
let mockupObjectUrl = null;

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

function inicializarDropzone() {
    const dropzone = document.getElementById('dropzone');
    const inputFotos = document.getElementById('input-fotos');

    if (!dropzone || !inputFotos) return;

    dropzone.addEventListener('click', (e) => {
        if (e.target === inputFotos) return;
        inputFotos.click();
    });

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
    revocarMiniaturasObjectUrls();
    contenedor.replaceChildren();

    imagenesExistentes.forEach((url, idx) => {
        const div = document.createElement('div');
        div.className = 'miniatura-item';

        const img = document.createElement('img');
        img.src = url;
        img.alt = 'Foto existente';
        img.addEventListener('error', () => {
            img.src = 'https://placehold.co/100x100?text=Error+URL';
        }, { once: true });

        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'miniatura-eliminar';
        btnEliminar.textContent = '×';
        btnEliminar.addEventListener('click', () => eliminarFotoExistente(idx));

        div.append(img, btnEliminar);
        contenedor.appendChild(div);
    });

    archivosParaSubir.forEach((file, idx) => {
        const previewUrl = URL.createObjectURL(file);
        miniaturasObjectUrls.push(previewUrl);

        const div = document.createElement('div');
        div.className = 'miniatura-item';

        const img = document.createElement('img');
        img.src = previewUrl;
        img.alt = 'Previa local';

        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'miniatura-eliminar';
        btnEliminar.textContent = '×';
        btnEliminar.addEventListener('click', () => eliminarArchivo(idx));

        div.append(img, btnEliminar);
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
        const etiquetas = tags.length > 0 ? tags : ['Vista panorámica'];
        prevLlamativo.replaceChildren();
        etiquetas.forEach(t => {
            const span = document.createElement('span');
            span.className = 'preview-tag-pill';
            span.style.cssText = 'background: rgba(99, 102, 241, 0.1); color: #4F46E5; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 700;';
            span.textContent = t;
            prevLlamativo.appendChild(span);
        });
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
    tbody.replaceChildren();

    comerciosCache.forEach(com => {
        const tr = document.createElement('tr');
        const estadoClase = com.estado === 'publicado' ? 'badge-admin' : 'badge-user';

        const tdNombre = document.createElement('td');
        const divNombre = document.createElement('div');
        divNombre.className = 'table-main-text';
        divNombre.textContent = com.nombre || '';
        tdNombre.appendChild(divNombre);

        const tdCategoria = document.createElement('td');
        tdCategoria.textContent = com.categoria || '';

        const tdEstado = document.createElement('td');
        const badgeEstado = document.createElement('span');
        badgeEstado.className = `badge ${estadoClase}`;
        badgeEstado.textContent = com.estado || '';
        tdEstado.appendChild(badgeEstado);

        const tdAcciones = document.createElement('td');

        const btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'btn-secondary';
        btnEditar.style.marginRight = '5px';
        btnEditar.textContent = 'Editar';
        btnEditar.addEventListener('click', () => editarComercio(com.id));

        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'btn-danger';
        btnEliminar.textContent = 'Eliminar';
        btnEliminar.addEventListener('click', (e) => eliminarComercio(com.id, e.currentTarget));

        tdAcciones.append(btnEditar, btnEliminar);

        if (com.estado !== 'publicado') {
            const btnPublicar = document.createElement('button');
            btnPublicar.type = 'button';
            btnPublicar.className = 'btn-secondary';
            btnPublicar.style.marginLeft = '5px';
            btnPublicar.textContent = 'Publicar';
            btnPublicar.addEventListener('click', (e) => publicarComercio(com.id, e.currentTarget));
            tdAcciones.appendChild(btnPublicar);
        }

        tr.append(tdNombre, tdCategoria, tdEstado, tdAcciones);
        tbody.appendChild(tr);
    });
}

window.cancelarEdicionComercio = function() {
    document.getElementById('formAgregarNegocio').reset();
    document.getElementById('comercio-id').value = '';
    document.getElementById('solicitud-id').value = '';
    const latInput = document.getElementById('latitud');
    const lngInput = document.getElementById('longitud');
    if (latInput) latInput.value = '';
    if (lngInput) lngInput.value = '';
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

window.editarComercio = function(id) {
    const com = comerciosCache.find(c => c.id === id);
    if (!com) return;

    cambiarVista('negocios');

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

    // Cargar coordenadas con fallback a campos planos y limpieza explícita si no existen
    const latInput = document.getElementById('latitud');
    const lngInput = document.getElementById('longitud');
    const latValor = com.coordenadas?.latitud ?? com.latitud;
    const lngValor = com.coordenadas?.longitud ?? com.longitud;
    if (latInput) {
        latInput.value = (latValor !== null && latValor !== undefined && latValor !== '') ? latValor : '';
    }
    if (lngInput) {
        lngInput.value = (lngValor !== null && lngValor !== undefined && lngValor !== '') ? lngValor : '';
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
            comercio.latitud = latitud;
            comercio.longitud = longitud;
            comercio.coordenadas = {
                latitud: latitud,
                longitud: longitud
            };
        } else {
            delete comercio.latitud;
            delete comercio.longitud;
            delete comercio.coordenadas;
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
        btn.textContent = document.getElementById('comercio-id').value ? 'Guardar Cambios' : 'Guardar y Publicar';
    }
});

window.eliminarComercio = async function(id, boton = null) {
    if (boton?.disabled) return;
    if (!confirm('¿Deseas eliminar este comercio?')) return;
    if (boton) boton.disabled = true;
    try {
        await fetchAutenticado(`/api/comercios/${id}`, { method: 'DELETE' });
        await cargarComercios();
        await cargarSolicitudes();
    } catch (e) {
        if (!e?.notificado) {
            alert('Error al eliminar comercio');
        }
    } finally {
        if (boton) boton.disabled = false;
    }
};

window.publicarComercio = async function(id, boton = null) {
    if (boton?.disabled) return;
    if (!confirm('¿Publicar este comercio para la aplicación móvil?')) return;
    if (boton) boton.disabled = true;
    try {
        const respuesta = await fetchAutenticado(`/api/comercios/${id}/publicar`, { method: 'PUT' });
        if (!respuesta.ok) {
            throw new Error(await respuesta.text() || 'Error al publicar comercio.');
        }
        await cargarComercios();
        await cargarSolicitudes();
    } catch (e) {
        if (!e?.notificado) {
            alert(e.message || 'Error al publicar comercio');
        }
    } finally {
        if (boton) boton.disabled = false;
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
        selectMunicipio.replaceChildren();
        const optDefault = document.createElement('option');
        optDefault.value = '';
        optDefault.textContent = 'Selecciona ubicación...';
        selectMunicipio.appendChild(optDefault);
        lugaresCache.forEach(lugar => {
            const option = document.createElement('option');
            option.value = lugar.id;
            option.textContent = lugar.nombre;
            selectMunicipio.appendChild(option);
        });
    }

    if (!tbody) return;
    tbody.replaceChildren();
    lugaresCache.forEach(lugar => {
        const tr = document.createElement('tr');

        const tdNombre = document.createElement('td');
        const divNombre = document.createElement('div');
        divNombre.className = 'table-main-text';
        divNombre.textContent = lugar.nombre || '';
        const smallUbi = document.createElement('small');
        smallUbi.style.color = 'var(--text-muted)';
        smallUbi.textContent = lugar.ubicacionCorta || '';
        tdNombre.append(divNombre, smallUbi);

        const tdCat = document.createElement('td');
        tdCat.textContent = lugar.categoria || 'TODOS';

        const tdCalif = document.createElement('td');
        tdCalif.textContent = lugar.calificacion ? Number(lugar.calificacion).toFixed(1) : 'N/A';

        const tdClima = document.createElement('td');
        tdClima.textContent = lugar.clima || 'N/A';

        const tdAcciones = document.createElement('td');
        const btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'btn-secondary';
        btnEditar.textContent = 'Ver/Editar';
        btnEditar.addEventListener('click', () => editarLugarCompleto(lugar.id));

        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'btn-danger';
        btnEliminar.style.marginLeft = '5px';
        btnEliminar.textContent = 'Eliminar';
        btnEliminar.addEventListener('click', (e) => eliminarLugar(lugar.id, e.currentTarget));

        tdAcciones.append(btnEditar, btnEliminar);
        tr.append(tdNombre, tdCat, tdCalif, tdClima, tdAcciones);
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

window.eliminarLugar = async function(id, boton = null) {
    if (boton?.disabled) return;
    if (!confirm('¿Deseas eliminar este municipio?')) return;
    if (boton) boton.disabled = true;
    try {
        await fetchAutenticado(`/api/lugares/${id}`, { method: 'DELETE' });
        await cargarMunicipios();
    } catch (e) {
        if (!e?.notificado) {
            alert('Error al eliminar el municipio.');
        }
    } finally {
        if (boton) boton.disabled = false;
    }
};

window.agregarAtractivoFila = function(atractivo = null) {
    const container = document.getElementById('atractivos-container');
    if (!container) return;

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

    const header = document.createElement('div');
    header.style.cssText = 'display: flex; justify-content: space-between; margin-bottom: 10px;';

    const strongTitulo = document.createElement('strong');
    strongTitulo.style.color = 'var(--primary)';
    strongTitulo.textContent = 'Atractivo';

    const btnEliminar = document.createElement('button');
    btnEliminar.type = 'button';
    btnEliminar.className = 'btn-danger';
    btnEliminar.style.cssText = 'padding: 4px 8px; font-size: 11px;';
    btnEliminar.textContent = 'Eliminar';
    btnEliminar.addEventListener('click', () => div.remove());

    header.append(strongTitulo, btnEliminar);

    const inputId = document.createElement('input');
    inputId.type = 'hidden';
    inputId.className = 'atr-id';
    inputId.value = idValue;

    const inputColor = document.createElement('input');
    inputColor.type = 'hidden';
    inputColor.className = 'atr-color';
    inputColor.value = String(colorHex);

    const crearCampo = (etiquetaTexto, claseInput, tipo, valor, requerido, claseGrupo = 'form-group flex-1') => {
        const group = document.createElement('div');
        group.className = claseGrupo;
        const label = document.createElement('label');
        label.textContent = etiquetaTexto;
        const input = document.createElement('input');
        input.type = tipo;
        input.className = claseInput;
        input.value = valor;
        if (requerido) input.required = true;
        group.append(label, input);
        return group;
    };

    const row1 = document.createElement('div');
    row1.className = 'form-row';
    row1.style.marginBottom = '10px';
    row1.append(
        crearCampo('Título', 'atr-titulo', 'text', titulo, true),
        crearCampo('Etiqueta', 'atr-etiqueta', 'text', etiqueta, true),
        crearCampo('Acción', 'atr-accion', 'text', accion, true)
    );

    const row2 = document.createElement('div');
    row2.className = 'form-row';
    row2.style.marginBottom = '10px';
    row2.append(
        crearCampo('Descripción', 'atr-descripcion', 'text', descripcion, true, 'form-group flex-2')
    );

    const row3 = document.createElement('div');
    row3.className = 'form-row';
    row3.style.marginBottom = '0';
    row3.append(
        crearCampo('URL de Imagen', 'atr-imagen', 'url', imagenUrl, false)
    );

    div.append(header, inputId, inputColor, row1, row2, row3);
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

    tbody.replaceChildren();
    usuariosCache.forEach(usuario => {
        const tr = document.createElement('tr');
        const rolNormalizado = (usuario.rol || '').toLowerCase();

        const tdNombre = document.createElement('td');
        const divNombre = document.createElement('div');
        divNombre.className = 'table-main-text';
        divNombre.textContent = usuario.nombre || 'Sin nombre';
        tdNombre.appendChild(divNombre);

        const tdEmail = document.createElement('td');
        tdEmail.textContent = usuario.email || '';

        const tdRol = document.createElement('td');
        const selectRol = document.createElement('select');
        selectRol.style.cssText = 'width: 120px; padding: 6px; border-radius: 6px; border: 1px solid var(--border-color);';

        [
            ['admin', 'Admin'],
            ['cliente', 'Cliente'],
            ['viajero', 'Viajero']
        ].forEach(([valor, texto]) => {
            const opt = document.createElement('option');
            opt.value = valor;
            opt.textContent = texto;
            opt.selected = rolNormalizado === valor;
            selectRol.appendChild(opt);
        });

        selectRol.addEventListener('change', (e) => cambiarRolUsuario(usuario.id, e.target.value, e.target));
        tdRol.appendChild(selectRol);

        const tdAcciones = document.createElement('td');
        const btnBaja = document.createElement('button');
        btnBaja.type = 'button';
        btnBaja.className = 'btn-danger';
        btnBaja.textContent = 'Dar de baja';
        btnBaja.addEventListener('click', (e) => eliminarUsuarioPlataforma(usuario.id, e.currentTarget));
        tdAcciones.appendChild(btnBaja);

        tr.append(tdNombre, tdEmail, tdRol, tdAcciones);
        tbody.appendChild(tr);
    });
}

window.cambiarRolUsuario = async function(id, nuevoRol, selectEl = null) {
    if (selectEl?.disabled) return;
    if (!confirm(`¿Deseas cambiar el rol a ${nuevoRol}?`)) {
        await cargarUsuarios();
        return;
    }
    if (selectEl) selectEl.disabled = true;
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
    } finally {
        if (selectEl) selectEl.disabled = false;
    }
};

window.eliminarUsuarioPlataforma = async function(id, boton = null) {
    if (boton?.disabled) return;
    if (!confirm('¿Deseas dar de baja a este usuario permanentemente?')) return;
    if (boton) boton.disabled = true;
    try {
        await fetchAutenticado(`/api/usuarios/${id}`, { method: 'DELETE' });
        alert('Usuario eliminado correctamente.');
        await cargarUsuarios();
    } catch (error) {
        console.error('Error al eliminar usuario:', error);
        if (!error?.notificado) {
            alert(error.message || 'Error al eliminar el usuario.');
        }
    } finally {
        if (boton) boton.disabled = false;
    }
};


// ==========================================
// 7. SOLICITUDES DE REGISTRO DE COMERCIOS
// ==========================================
let solicitudesCache = [];
let solicitudesCargadas = false;
let estadoFiltroActivo = 'TODAS';

async function cargarSolicitudes() {
    const tbody = document.getElementById('tbody-solicitudes');

    try {
        const res = await fetchAutenticado('/api/solicitudes/admin/todas');
        solicitudesCache = await res.json();
        solicitudesCargadas = true;
        actualizarKpis();
        actualizarBadgeSolicitudesPendientes();
        if (tbody) {
            aplicarFiltrosYRenderizar();
        }
    } catch (err) {
        console.error("Error al cargar solicitudes:", err);
        if (tbody) {
            tbody.replaceChildren();
            const trErr = document.createElement('tr');
            const tdErr = document.createElement('td');
            tdErr.colSpan = 7;
            tdErr.style.cssText = 'text-align:center; padding:30px; color:#FF5A78;';
            tdErr.textContent = 'Error al consultar las solicitudes.';
            trErr.appendChild(tdErr);
            tbody.appendChild(trErr);
        }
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
    tbody.replaceChildren();

    if (!lista || lista.length === 0) {
        const trVacio = document.createElement('tr');
        const tdVacio = document.createElement('td');
        tdVacio.colSpan = 7;
        tdVacio.style.cssText = 'text-align: center; padding: 40px; color: #94A3B8;';
        tdVacio.textContent = 'No se encontraron solicitudes con los filtros aplicados.';
        trVacio.appendChild(tdVacio);
        tbody.appendChild(trVacio);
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

        // Col 1: Establecimiento
        const tdEst = document.createElement('td');
        const bizCell = document.createElement('div');
        bizCell.className = 'biz-cell';
        const bizAvatar = document.createElement('div');
        bizAvatar.className = 'biz-avatar';
        bizAvatar.textContent = inicial;
        const bizInfo = document.createElement('div');
        bizInfo.className = 'biz-info';
        const strongNegocio = document.createElement('strong');
        strongNegocio.textContent = s.nombreNegocio || 'Sin Nombre';
        const spanCat = document.createElement('span');
        spanCat.className = 'biz-tag';
        spanCat.textContent = s.categoria || 'Comercio';
        bizInfo.append(strongNegocio, spanCat);
        bizCell.append(bizAvatar, bizInfo);
        tdEst.appendChild(bizCell);

        // Col 2: Plan solicitado
        const tdPlan = document.createElement('td');
        const planBadge = document.createElement('span');
        planBadge.className = 'biz-tag';
        planBadge.textContent = obtenerPlanNombre(s);
        tdPlan.appendChild(planBadge);

        // Col 3: Propietario / Contacto
        const tdContacto = document.createElement('td');
        const contactCell = document.createElement('div');
        contactCell.className = 'contact-cell';
        const strongProp = document.createElement('strong');
        strongProp.textContent = s.nombreCompleto || 'Propietario';
        const linkWa = document.createElement('a');
        linkWa.href = `https://wa.me/503${telefonoLimpio}`;
        linkWa.target = '_blank';
        linkWa.rel = 'noopener noreferrer';
        linkWa.className = 'btn-whatsapp-pill';
        linkWa.title = 'Escribir por WhatsApp';
        linkWa.textContent = `💬 +503 ${s.telefono || ''}`;
        contactCell.append(strongProp, linkWa);
        tdContacto.appendChild(contactCell);

        // Col 4: Ubicación
        const tdUbicacion = document.createElement('td');
        const strongMuni = document.createElement('strong');
        strongMuni.style.cssText = 'color:#0F172A; font-size:13px;';
        strongMuni.textContent = s.municipio || 'Ruta de las Flores';
        const br = document.createElement('br');
        const smallDir = document.createElement('small');
        smallDir.style.color = '#64748B';
        smallDir.textContent = s.direccion || 'Sin dirección';
        tdUbicacion.append(strongMuni, br, smallDir);

        // Col 5: Registro
        const tdFecha = document.createElement('td');
        const spanFecha = document.createElement('span');
        spanFecha.className = 'solicitud-fecha';
        spanFecha.style.cssText = 'color:#64748B; font-size:12px;';
        spanFecha.textContent = formatearFechaSolicitud(s.fechaRegistro);
        tdFecha.appendChild(spanFecha);

        // Col 6: Estado
        const tdEstado = document.createElement('td');
        const statusPill = document.createElement('span');
        statusPill.className = `status-pill ${statusClass}`;
        const statusDot = document.createElement('span');
        statusDot.className = 'status-dot';
        statusPill.append(statusDot, document.createTextNode(' ' + etiquetaEstado));
        tdEstado.appendChild(statusPill);

        // Col 7: Acciones
        const tdAcciones = document.createElement('td');
        const actionsCell = document.createElement('div');
        actionsCell.className = 'actions-cell';

        const btnVer = document.createElement('button');
        btnVer.type = 'button';
        btnVer.className = 'btn-action-icon btn-ver-pro';
        btnVer.title = 'Ver detalles completos';
        btnVer.textContent = '👁️';
        btnVer.addEventListener('click', () => abrirDetalleSolicitud(s.id));
        actionsCell.appendChild(btnVer);

        if (!estadoFinalizado && estado !== 'APROBADO') {
            const btnValidar = document.createElement('button');
            btnValidar.type = 'button';
            btnValidar.className = 'btn-action-icon btn-validar-pro';
            btnValidar.title = 'Aprobar establecimiento';
            btnValidar.textContent = '✓ Validar';
            btnValidar.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'APROBADO', e.currentTarget));
            actionsCell.appendChild(btnValidar);
        }

        if (!estadoFinalizado && estado !== 'RECHAZADO') {
            const btnRechazar = document.createElement('button');
            btnRechazar.type = 'button';
            btnRechazar.className = 'btn-action-icon btn-rechazar-pro';
            btnRechazar.title = 'Descartar solicitud';
            btnRechazar.textContent = '✕';
            btnRechazar.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'RECHAZADO', e.currentTarget));
            actionsCell.appendChild(btnRechazar);
        }

        tdAcciones.appendChild(actionsCell);

        tr.append(tdEst, tdPlan, tdContacto, tdUbicacion, tdFecha, tdEstado, tdAcciones);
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
    const whatsappWrapper = document.getElementById('modal-det-whatsapp-wrapper');
    whatsappWrapper.replaceChildren();
    const linkWhatsapp = document.createElement('a');
    linkWhatsapp.href = `https://wa.me/503${telLimpio}`;
    linkWhatsapp.target = '_blank';
    linkWhatsapp.rel = 'noopener noreferrer';
    linkWhatsapp.className = 'btn-whatsapp-pill';
    linkWhatsapp.style.cssText = 'font-size:13px; padding:6px 14px;';
    linkWhatsapp.textContent = `💬 Chatear con +503 ${s.telefono || ''}`;
    whatsappWrapper.appendChild(linkWhatsapp);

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
        botonRechazar.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'RECHAZADO', e.currentTarget));
        const botonAprobar = document.createElement('button');
        botonAprobar.type = 'button';
        botonAprobar.className = 'btn-primary';
        botonAprobar.style.cssText = 'background:#00D166; color:#000;';
        botonAprobar.textContent = '✓ Validar y Aprobar';
        botonAprobar.addEventListener('click', (e) => cambiarEstadoSolicitud(s.id, 'APROBADO', e.currentTarget));
        contenedorAcciones.append(botonRechazar, botonAprobar);
    }

    document.getElementById('modal-detalle-solicitud').classList.add('active');
};

window.cerrarDetalleSolicitud = function() {
    document.getElementById('modal-detalle-solicitud').classList.remove('active');
};

window.cambiarEstadoSolicitud = async function(id, nuevoEstado, boton = null) {
    if (boton?.disabled) return;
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

    if (boton) boton.disabled = true;
    try {
        const respuesta = await fetchAutenticado(url, {
            method: 'PATCH'
        });
        if (!respuesta.ok) {
            throw new Error(await respuesta.text() || 'No se pudo actualizar el estado.');
        }
        await cargarSolicitudes();
        cerrarDetalleSolicitud();
    } catch (e) {
        if (!e?.notificado) {
            alert(e.message || 'No se pudo actualizar el estado de la solicitud.');
        }
    } finally {
        if (boton) boton.disabled = false;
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
});

// ==========================================
// 9. CARGAR SOLICITUDES APROBADAS EN FORMULARIO
// ==========================================
let solicitudesAprobadasCache = [];

function actualizarBadgeSolicitudesPendientes() {
    const aprobadas = solicitudesCache.filter(s => s.estado === 'APROBADO');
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
}

window.abrirModalSolicitudesAprobadas = async function() {
    if (!solicitudesCargadas) {
        await cargarSolicitudes();
    } else {
        actualizarBadgeSolicitudesPendientes();
    }

    const modal = document.getElementById('modal-solicitudes-aprobadas');
    const lista = document.getElementById('lista-solicitudes-aprobadas');

    if (!modal || !lista) return;

    lista.replaceChildren();
    const SVG_NS = 'http://www.w3.org/2000/svg';

    if (solicitudesAprobadasCache.length === 0) {
        const emptyBox = document.createElement('div');
        emptyBox.style.cssText = 'text-align: center; padding: 40px 20px; color: #64748B;';

        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('width', '48');
        svg.setAttribute('height', '48');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', '#94A3B8');
        svg.setAttribute('stroke-width', '1.5');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.style.marginBottom = '16px';

        const circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('cx', '12');
        circle.setAttribute('cy', '12');
        circle.setAttribute('r', '10');
        const line1 = document.createElementNS(SVG_NS, 'line');
        line1.setAttribute('x1', '12');
        line1.setAttribute('y1', '8');
        line1.setAttribute('x2', '12');
        line1.setAttribute('y2', '12');
        const line2 = document.createElementNS(SVG_NS, 'line');
        line2.setAttribute('x1', '12');
        line2.setAttribute('y1', '16');
        line2.setAttribute('x2', '12.01');
        line2.setAttribute('y2', '16');
        svg.append(circle, line1, line2);

        const pVacio = document.createElement('p');
        pVacio.style.cssText = 'margin: 0; font-size: 14px;';
        pVacio.textContent = 'No hay solicitudes aprobadas pendientes de procesar.';

        emptyBox.append(svg, pVacio);
        lista.appendChild(emptyBox);
    } else {
        solicitudesAprobadasCache.forEach(s => {
            const card = document.createElement('div');
            card.className = 'solicitud-item-card';
            card.style.cssText = 'background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px; cursor: pointer; transition: all 0.2s; display: flex; gap: 12px; align-items: flex-start;';
            card.addEventListener('click', () => cargarSolicitudEnFormulario(s.id));

            const avatar = document.createElement('div');
            avatar.style.cssText = 'width: 48px; height: 48px; background: linear-gradient(135deg, #4F46E5, #7C3AED); border-radius: 10px; display: flex; align-items: center; justify-content: center; color: white; font-weight: 800; font-size: 18px; flex-shrink: 0;';
            avatar.textContent = (s.nombreNegocio || 'N').charAt(0).toUpperCase();

            const body = document.createElement('div');
            body.style.cssText = 'flex: 1; min-width: 0;';

            const titleRow = document.createElement('div');
            titleRow.style.cssText = 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;';

            const h4 = document.createElement('h4');
            h4.style.cssText = 'margin: 0; font-size: 14px; font-weight: 700; color: #0F172A;';
            h4.textContent = s.nombreNegocio || 'Sin Nombre';

            const badgeAprobado = document.createElement('span');
            badgeAprobado.style.cssText = 'background: #00D166; color: #000; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 6px; margin-left: 8px; flex-shrink: 0;';
            badgeAprobado.textContent = 'APROBADO';

            titleRow.append(h4, badgeAprobado);

            const pUbi = document.createElement('p');
            pUbi.style.cssText = 'margin: 4px 0 0; font-size: 12px; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;';
            pUbi.textContent = `📍 ${s.municipio || 'Sin municipio'} · ${s.categoria || 'Sin categoría'}`;

            const pMeta = document.createElement('p');
            pMeta.style.cssText = 'margin: 4px 0 0; font-size: 11px; color: #94A3B8;';
            pMeta.textContent = `📋 Plan: ${obtenerPlanNombre(s)} · 👤 ${s.nombreCompleto || 'Sin propietario'}`;

            body.append(titleRow, pUbi, pMeta);

            const arrowWrap = document.createElement('div');
            arrowWrap.style.cssText = 'color: #4F46E5; display: flex; align-items: center;';
            const svgArrow = document.createElementNS(SVG_NS, 'svg');
            svgArrow.setAttribute('width', '20');
            svgArrow.setAttribute('height', '20');
            svgArrow.setAttribute('viewBox', '0 0 24 24');
            svgArrow.setAttribute('fill', 'none');
            svgArrow.setAttribute('stroke', 'currentColor');
            svgArrow.setAttribute('stroke-width', '2');
            svgArrow.setAttribute('stroke-linecap', 'round');
            svgArrow.setAttribute('stroke-linejoin', 'round');
            const poly = document.createElementNS(SVG_NS, 'polyline');
            poly.setAttribute('points', '9 18 15 12 9 6');
            svgArrow.appendChild(poly);
            arrowWrap.appendChild(svgArrow);

            card.append(avatar, body, arrowWrap);
            lista.appendChild(card);
        });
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
        'artesanias_souvenirs': 'Artesanías / Souvenirs',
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

    // Cargar coordenadas desde la solicitud con fallback y limpieza explícita
    const latInput = document.getElementById('latitud');
    const lngInput = document.getElementById('longitud');
    const latSol = solicitud.coordenadas?.latitud ?? solicitud.latitud;
    const lngSol = solicitud.coordenadas?.longitud ?? solicitud.longitud;
    if (latInput) {
        latInput.value = (latSol !== null && latSol !== undefined && latSol !== '') ? latSol : '';
    }
    if (lngInput) {
        lngInput.value = (lngSol !== null && lngSol !== undefined && lngSol !== '') ? lngSol : '';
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