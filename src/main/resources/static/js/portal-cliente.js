const portalCliente = {
    comercios: [],
    solicitudes: [],
    comercioActual: null,
    resenas: [],
    resenasCargadasPara: null,
    imagenesExistentes: [],
    archivosPendientes: [],
    objectUrls: [],
    cambiosInformacionPendientes: false,
    cambiosGaleriaPendientes: false
};

const imagenComercioVacia = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 640 360'%3E%3Crect width='640' height='360' fill='%23e2e8f0'/%3E%3Cpath d='M240 210h160v90H240zM220 210l30-70h140l30 70' fill='none' stroke='%2394a3b8' stroke-width='12'/%3E%3C/svg%3E";

function nombrePlan(solicitud) {
    if (!solicitud) return 'No especificado';
    if (solicitud.planNombre) return solicitud.planNombre;
    const nombres = {
        presencia_basica: 'Presencia Básica',
        socio_turismap: 'Socio TurisMap',
        socio_premium: 'Socio Premium'
    };
    return nombres[solicitud.planId] || solicitud.planId || 'No especificado';
}

document.addEventListener('DOMContentLoaded', async () => {
    const token = localStorage.getItem('token');
    const rol = (localStorage.getItem('userTipo') || '').trim().toLowerCase();
    if (!token || rol !== 'cliente') {
        await cerrarSesionCliente();
        return;
    }

    document.getElementById('nombre-cliente').textContent =
        localStorage.getItem('userName') || 'socio';

    document.getElementById('btn-cerrar-sesion').addEventListener('click', event => {
        event.preventDefault();
        cerrarSesionCliente();
    });

    // Navegación Sidebar (Mis negocios / Solicitudes)
    document.getElementById('cnav-negocios').addEventListener('click', (e) => {
        e.preventDefault();
        mostrarVista('negocios');
    });
    document.getElementById('cnav-solicitudes').addEventListener('click', (e) => {
        e.preventDefault();
        mostrarVista('solicitudes');
    });

    document.getElementById('btn-volver-negocios').addEventListener('click', mostrarListaNegocios);
    document.getElementById('btn-guardar-fotos-cli').addEventListener('click', guardarGaleriaCliente);
    document.getElementById('btnAgregarUrl').addEventListener('click', agregarUrlGaleria);
    document.getElementById('inputUrlDirecta').addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            agregarUrlGaleria();
        }
    });

    document.getElementById('cli-input-fotos').addEventListener('change', event => {
        agregarArchivosGaleria(Array.from(event.target.files || []));
        event.target.value = '';
    });

    // Soporte para botón opcional de detección GPS automática
    const btnGps = document.getElementById('btn-detectar-gps');
    if (btnGps) {
        btnGps.addEventListener('click', detectarUbicacionGpsCliente);
    }

    inicializarDropzone();
    inicializarPestanas();

    document.getElementById('formInformacionCompleta').addEventListener('submit', guardarInformacion);
    document.getElementById('formInformacionCompleta').addEventListener('input', () => {
        portalCliente.cambiosInformacionPendientes = true;
    });

    await cargarDatosPortal();
});

function detectarUbicacionGpsCliente() {
    if (!navigator.geolocation) {
        mostrarNotificacion('Tu navegador no soporta geolocalización GPS.', 'error');
        return;
    }
    mostrarNotificacion('Detectando coordenadas GPS del negocio...', 'info');
    navigator.geolocation.getCurrentPosition(
        pos => {
            const lat = Number(pos.coords.latitude.toFixed(6));
            const lng = Number(pos.coords.longitude.toFixed(6));
            const inputLat = document.getElementById('cli-latitud');
            const inputLng = document.getElementById('cli-longitud');
            if (inputLat) inputLat.value = lat;
            if (inputLng) inputLng.value = lng;
            portalCliente.cambiosInformacionPendientes = true;
            mostrarNotificacion(`Ubicación GPS obtenida: ${lat}, ${lng}`, 'exito');
        },
        () => {
            mostrarNotificacion('No se pudo acceder al sensor GPS. Ingresa las coordenadas manualmente.', 'advertencia');
        },
        { enableHighAccuracy: true, timeout: 10000 }
    );
}

function mostrarVista(vista) {
    const seccionNegocios = document.getElementById('mis-negocios');
    const seccionGestion = document.getElementById('gestion-comercio');
    const seccionSolicitudes = document.getElementById('solicitudes');
    const navNegocios = document.getElementById('cnav-negocios');
    const navSolicitudes = document.getElementById('cnav-solicitudes');

    if (vista === 'solicitudes') {
        seccionNegocios.hidden = true;
        seccionGestion.hidden = true;
        seccionSolicitudes.hidden = false;
        navNegocios.classList.remove('active');
        navSolicitudes.classList.add('active');
        seccionSolicitudes.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
        seccionSolicitudes.hidden = true;
        navSolicitudes.classList.remove('active');
        navNegocios.classList.add('active');
        if (portalCliente.comercioActual) {
            seccionGestion.hidden = false;
            seccionNegocios.hidden = true;
        } else {
            seccionNegocios.hidden = false;
            seccionGestion.hidden = true;
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

async function extraerMensajeErrorCliente(respuesta) {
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

async function fetchClienteAutenticado(url, opciones = {}) {
    const token = localStorage.getItem('token');
    const rol = (localStorage.getItem('userTipo') || '').trim().toLowerCase();
    if (!token || rol !== 'cliente') {
        await cerrarSesionCliente();
        throw new Error('La sesión del cliente no está disponible.');
    }
    const headers = new Headers(opciones.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    if (opciones.body && !(opciones.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    const respuesta = await fetch(url, { ...opciones, headers });
    if (respuesta.status === 401) {
        await cerrarSesionCliente();
        throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
    }
    if (respuesta.status === 403) {
        const detalle = await extraerMensajeErrorCliente(respuesta);
        const mensaje = detalle || 'No tienes permisos suficientes para realizar esta operación.';
        mostrarNotificacion(mensaje, 'advertencia');
        const errorPermisos = new Error(mensaje);
        errorPermisos.status = 403;
        errorPermisos.notificado = true;
        throw errorPermisos;
    }
    if (!respuesta.ok) {
        const detalle = await extraerMensajeErrorCliente(respuesta);
        throw new Error(detalle || `Error del servidor (${respuesta.status}).`);
    }
    return respuesta;
}

async function cargarDatosPortal() {
    const resultados = await Promise.allSettled([
        fetchClienteAutenticado('/api/comercios/mios').then(respuesta => respuesta.json()),
        fetchClienteAutenticado('/api/solicitudes/mias').then(respuesta => respuesta.json())
    ]);

    const [resultadoComercios, resultadoSolicitudes] = resultados;
    if (resultadoComercios.status === 'fulfilled' && Array.isArray(resultadoComercios.value)) {
        portalCliente.comercios = resultadoComercios.value;
        renderizarComercios();
        precargarConteoResenas(portalCliente.comercios);
    } else {
        document.getElementById('estado-comercios').hidden = false;
        document.getElementById('estado-comercios').textContent = 'No fue posible consultar tus comercios.';
        mostrarNotificacion('Error al conectar con el servidor para consultar comercios.', 'error');
    }

    if (resultadoSolicitudes.status === 'fulfilled' && Array.isArray(resultadoSolicitudes.value)) {
        portalCliente.solicitudes = resultadoSolicitudes.value;
        renderizarSolicitudes();
        if (portalCliente.comercioActual) {
            renderizarFichaComercio(portalCliente.comercioActual);
        }
    } else {
        document.getElementById('estado-solicitudes').hidden = false;
        document.getElementById('estado-solicitudes').textContent = 'No fue posible consultar tus solicitudes.';
    }
}

async function precargarConteoResenas(comercios) {
    if (!Array.isArray(comercios) || !comercios.length) return;
    await Promise.allSettled(
        comercios.map(async comercio => {
            if (!comercio?.id) return;
            const respuesta = await fetchClienteAutenticado(
                `/api/resenas/destino/comercio/${encodeURIComponent(comercio.id)}`
            );
            const resenas = await respuesta.json();
            sincronizarMetricasResenas(comercio.id, resenas);
        })
    );
}

function sincronizarMetricasResenas(comercioId, resenas) {
    const lista = Array.isArray(resenas) ? resenas : [];
    const cantidad = lista.length;
    const suma = lista.reduce((acc, item) => acc + (Number(item.calificacion) || 0), 0);
    const promedio = cantidad > 0 ? suma / cantidad : 0;

    const comercio = portalCliente.comercios.find(item => item.id === comercioId);
    if (comercio) {
        comercio.cantidadResenas = cantidad;
        comercio.calificacionPromedio = promedio;
    }

    if (portalCliente.comercioActual?.id === comercioId) {
        portalCliente.comercioActual.cantidadResenas = cantidad;
        portalCliente.comercioActual.calificacionPromedio = promedio;
        document.getElementById('resumen-calificacion').textContent = formatearCalificacion(promedio);
        document.getElementById('resumen-total-resenas').textContent =
            `${cantidad} ${cantidad === 1 ? 'reseña recibida' : 'reseñas recibidas'}`;
    }

    renderizarComercios();
}

function renderizarComercios() {
    const contenedor = document.getElementById('lista-comercios');
    const estado = document.getElementById('estado-comercios');
    contenedor.replaceChildren();
    document.getElementById('conteo-comercios').textContent =
        `${portalCliente.comercios.length} ${portalCliente.comercios.length === 1 ? 'negocio' : 'negocios'}`;

    if (portalCliente.comercios.length === 0) {
        estado.hidden = false;
        estado.textContent = portalCliente.solicitudes.length
            ? 'Aún no tienes comercios publicados. En la sección "Solicitudes" puedes revisar el avance del trámite.'
            : 'Aún no hay comercios asociados a tu cuenta de socio.';
        return;
    }
    estado.hidden = true;

    portalCliente.comercios.forEach(comercio => {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = 'business-card';
        boton.dataset.comercioId = comercio.id || '';

        const imagen = document.createElement('img');
        imagen.className = 'business-card-image';
        imagen.alt = comercio.nombre || 'Comercio';
        imagen.loading = 'lazy';
        imagen.src = esUrlHttp(comercio.imagenUrls?.[0]) ? comercio.imagenUrls[0] : imagenComercioVacia;
        imagen.addEventListener('error', () => { imagen.src = imagenComercioVacia; }, { once: true });

        const cuerpo = document.createElement('div');
        cuerpo.className = 'business-card-body';
        const fila = document.createElement('div');
        fila.className = 'business-card-top';
        const datos = document.createElement('div');
        const nombre = document.createElement('h3');
        nombre.textContent = comercio.nombre || 'Comercio sin nombre';
        const categoria = document.createElement('p');
        categoria.textContent = [comercio.categoria, comercio.direccion].filter(Boolean).join(' · ') || 'Sin categoría';
        datos.append(nombre, categoria);

        const estadoComercio = document.createElement('span');
        estadoComercio.className = `status-pill ${claseEstadoComercio(comercio.estado)}`;
        estadoComercio.textContent = etiquetaEstadoComercio(comercio.estado);
        fila.append(datos, estadoComercio);

        const meta = document.createElement('div');
        meta.className = 'business-card-meta';
        const resenas = Number(comercio.cantidadResenas) || 0;
        meta.textContent = `${formatearCalificacion(comercio.calificacionPromedio)} ★  ·  ${resenas} ${resenas === 1 ? 'reseña' : 'reseñas'}`;
        cuerpo.append(fila, meta);
        boton.append(imagen, cuerpo);

        boton.addEventListener('click', () => {
            if (hayCambiosPendientes() && !window.confirm('Tienes cambios sin guardar. ¿Descartarlos y abrir este comercio?')) {
                return;
            }
            seleccionarComercio(comercio);
        });
        contenedor.appendChild(boton);
    });
}

function renderizarSolicitudes() {
    const contenedor = document.getElementById('lista-solicitudes');
    const estado = document.getElementById('estado-solicitudes');
    contenedor.replaceChildren();
    const solicitudes = [...portalCliente.solicitudes].sort((a, b) =>
        new Date(b.fechaRegistro || 0) - new Date(a.fechaRegistro || 0));
    document.getElementById('conteo-solicitudes').textContent =
        `${solicitudes.length} ${solicitudes.length === 1 ? 'solicitud' : 'solicitudes'}`;

    if (!solicitudes.length) {
        estado.hidden = false;
        estado.textContent = 'No tienes solicitudes registradas en este momento.';
        return;
    }
    estado.hidden = true;

    solicitudes.forEach(solicitud => {
        const tarjeta = document.createElement('article');
        tarjeta.className = 'request-card';
        const encabezado = document.createElement('div');
        encabezado.className = 'request-card-header';
        const nombreDatos = document.createElement('div');
        const nombre = document.createElement('h3');
        nombre.textContent = solicitud.nombreNegocio || 'Solicitud sin nombre';
        const subtitulo = document.createElement('p');
        subtitulo.className = 'request-card-subtitle';
        subtitulo.textContent = `${solicitud.categoria || 'Categoría no especificada'} · ${solicitud.municipio || 'Municipio no especificado'}`;
        nombreDatos.append(nombre, subtitulo);

        const estadoSolicitud = document.createElement('span');
        estadoSolicitud.className = `status-pill ${claseEstadoSolicitud(solicitud.estado)}`;
        estadoSolicitud.textContent = etiquetaEstadoSolicitud(solicitud.estado);
        encabezado.append(nombreDatos, estadoSolicitud);

        const detalles = document.createElement('dl');
        detalles.className = 'request-details';
        agregarDetalleSolicitud(detalles, 'Plan Solicitado', nombrePlan(solicitud));
        agregarDetalleSolicitud(detalles, 'Dirección', solicitud.direccion || 'No especificada');
        agregarDetalleSolicitud(detalles, 'Teléfono', solicitud.telefono || 'No especificado');
        agregarDetalleSolicitud(detalles, 'Horario', solicitud.horario || 'No especificado');
        agregarDetalleSolicitud(detalles, 'Sitio web', solicitud.sitioWeb || 'No especificado');
        agregarDetalleSolicitud(detalles, 'Fecha de solicitud', formatearFecha(solicitud.fechaRegistro));

        const latSol = solicitud.latitud ?? solicitud.coordenadas?.latitud;
        const lngSol = solicitud.longitud ?? solicitud.coordenadas?.longitud;
        if (latSol && lngSol) {
            agregarDetalleSolicitud(detalles, 'Ubicación GPS', `${latSol}, ${lngSol}`);
        }

        tarjeta.append(encabezado, detalles);
        if (solicitud.descripcion) {
            const descripcion = document.createElement('p');
            descripcion.className = 'request-description';
            descripcion.textContent = solicitud.descripcion;
            tarjeta.appendChild(descripcion);
        }
        contenedor.appendChild(tarjeta);
    });
}

function agregarDetalleSolicitud(lista, etiqueta, valor) {
    const elemento = document.createElement('div');
    const titulo = document.createElement('dt');
    titulo.textContent = etiqueta;
    const dato = document.createElement('dd');
    dato.textContent = valor;
    elemento.append(titulo, dato);
    lista.appendChild(elemento);
}

function seleccionarComercio(comercio) {
    portalCliente.comercioActual = comercio;
    portalCliente.resenasCargadasPara = null;
    portalCliente.cambiosInformacionPendientes = false;
    portalCliente.cambiosGaleriaPendientes = false;

    document.getElementById('mis-negocios').hidden = true;
    document.getElementById('solicitudes').hidden = true;
    document.getElementById('gestion-comercio').hidden = false;
    document.getElementById('gestion-comercio').scrollIntoView({ behavior: 'smooth', block: 'start' });

    renderizarFichaComercio(comercio);
    seleccionarPestana('resumen');
}

function renderizarFichaComercio(comercio) {
    const solicitud = solicitudAsociada(comercio);
    document.getElementById('gestion-nombre').textContent = comercio.nombre || 'Comercio sin nombre';
    document.getElementById('gestion-subtitulo').textContent =
        [comercio.categoria, comercio.direccion].filter(Boolean).join(' · ') || 'Ficha de tu comercio';
    const estado = document.getElementById('gestion-estado');
    estado.className = `status-pill ${claseEstadoComercio(comercio.estado)}`;
    estado.textContent = etiquetaEstadoComercio(comercio.estado);

    document.getElementById('resumen-estado').textContent = etiquetaEstadoComercio(comercio.estado);
    document.getElementById('resumen-calificacion').textContent = formatearCalificacion(comercio.calificacionPromedio);
    const cantidad = Number(comercio.cantidadResenas) || 0;
    document.getElementById('resumen-total-resenas').textContent =
        `${cantidad} ${cantidad === 1 ? 'reseña recibida' : 'reseñas recibidas'}`;
    document.getElementById('resumen-fotos').textContent =
        Array.isArray(comercio.imagenUrls) ? comercio.imagenUrls.length : '0';

    const latActual = comercio.latitud ?? comercio.coordenadas?.latitud ?? solicitud?.latitud ?? solicitud?.coordenadas?.latitud;
    const lngActual = comercio.longitud ?? comercio.coordenadas?.longitud ?? solicitud?.longitud ?? solicitud?.coordenadas?.longitud;

    const datos = document.getElementById('datos-principales');
    datos.replaceChildren();
    [
        ['Nombre comercial', comercio.nombre],
        ['Categoría', comercio.categoria],
        ['Dirección', comercio.direccion],
        ['Teléfono', comercio.telefono],
        ['Horario', comercio.horario],
        ['Sitio web', comercio.sitioWeb],
        ['Precio desde', comercio.precioDesde == null ? '' : `$${Number(comercio.precioDesde).toFixed(2)}`],
        ['Servicios', Array.isArray(comercio.servicios) ? comercio.servicios.join(', ') : ''],
        ['Ubicación GPS', (latActual && lngActual) ? `${latActual}, ${lngActual} (Visible en App)` : 'No configurada (Incompleta)']
    ].forEach(([etiqueta, valor]) => {
        const fila = document.createElement('div');
        const titulo = document.createElement('dt');
        titulo.textContent = etiqueta;
        const dato = document.createElement('dd');
        dato.textContent = valor || 'No especificado';
        fila.append(titulo, dato);
        datos.appendChild(fila);
    });

    const solicitudAsociadaContenedor = document.getElementById('datos-solicitud-asociada');
    const datosSolicitud = document.getElementById('datos-solicitud-comercio');
    datosSolicitud.replaceChildren();
    solicitudAsociadaContenedor.hidden = !solicitud;
    if (solicitud) {
        [
            ['Municipio', solicitud.municipio],
            ['Plan solicitado', nombrePlan(solicitud)],
            ['Estado de solicitud', etiquetaEstadoSolicitud(solicitud.estado)],
            ['Fecha de solicitud', formatearFecha(solicitud.fechaRegistro)],
            ['Solicitante', solicitud.nombreCompleto],
            ['Correo de contacto', solicitud.email]
        ].forEach(([etiqueta, valor]) => {
            const fila = document.createElement('div');
            const titulo = document.createElement('dt');
            titulo.textContent = etiqueta;
            const dato = document.createElement('dd');
            dato.textContent = valor || 'No especificado';
            fila.append(titulo, dato);
            datosSolicitud.appendChild(fila);
        });
    }

    // Llenado directo de los campos del formulario de Información
    document.getElementById('cli-nombre-completo').value = comercio.nombre || '';
    document.getElementById('cli-categoria').value = comercio.categoria || '';
    document.getElementById('cli-direccion').value = comercio.direccion || '';
    document.getElementById('cli-municipio').value = comercio.municipio || solicitud?.municipio || '';
    document.getElementById('cli-telefono').value = comercio.telefono || '';
    document.getElementById('cli-horario').value = comercio.horario || '';
    document.getElementById('cli-web').value = comercio.sitioWeb || '';
    document.getElementById('cli-precio').value = comercio.precioDesde ?? '';
    document.getElementById('cli-descripcion').value = comercio.descripcion || '';

    // Llenado de inputs GPS si existen en el formulario
    const inputLat = document.getElementById('cli-latitud');
    const inputLng = document.getElementById('cli-longitud');
    if (inputLat) inputLat.value = (latActual != null && latActual !== '') ? latActual : '';
    if (inputLng) inputLng.value = (lngActual != null && lngActual !== '') ? lngActual : '';

    portalCliente.imagenesExistentes = Array.isArray(comercio.imagenUrls) ? [...comercio.imagenUrls] : [];
    portalCliente.archivosPendientes = [];
    renderizarGaleria();
}

function solicitudAsociada(comercio) {
    if (comercio.solicitudId) {
        return portalCliente.solicitudes.find(solicitud => solicitud.id === comercio.solicitudId) || null;
    }
    const nombre = normalizarNombre(comercio.nombre);
    if (!nombre) return null;
    const coincidencias = portalCliente.solicitudes.filter(solicitud =>
        normalizarNombre(solicitud.nombreNegocio) === nombre);
    return coincidencias.length === 1 ? coincidencias[0] : null;
}

function normalizarNombre(valor) {
    return String(valor || '').trim().toLocaleLowerCase('es-SV');
}

async function guardarInformacion(event) {
    event.preventDefault();
    const comercio = portalCliente.comercioActual;
    if (!comercio?.id) return;

    const solicitud = solicitudAsociada(comercio);
    const boton = document.getElementById('btn-guardar-informacion');
    boton.disabled = true;
    boton.textContent = 'Guardando…';

    try {
        // Rescate robusto de coordenadas GPS existentes o ingresadas
        const latInput = document.getElementById('cli-latitud');
        const lngInput = document.getElementById('cli-longitud');
        let latVal = latInput ? parseFloat(latInput.value) : NaN;
        let lngVal = lngInput ? parseFloat(lngInput.value) : NaN;

        if (isNaN(latVal) || latVal === 0) {
            latVal = Number(comercio.latitud ?? comercio.coordenadas?.latitud ?? solicitud?.latitud ?? solicitud?.coordenadas?.latitud);
        }
        if (isNaN(lngVal) || lngVal === 0) {
            lngVal = Number(comercio.longitud ?? comercio.coordenadas?.longitud ?? solicitud?.longitud ?? solicitud?.coordenadas?.longitud);
        }

        const actualizado = {
            ...comercio,
            nombre: document.getElementById('cli-nombre-completo').value.trim(),
            categoria: document.getElementById('cli-categoria').value.trim(),
            direccion: document.getElementById('cli-direccion').value.trim(),
            municipio: document.getElementById('cli-municipio').value.trim(),
            telefono: document.getElementById('cli-telefono').value.trim(),
            horario: document.getElementById('cli-horario').value.trim(),
            sitioWeb: document.getElementById('cli-web').value.trim(),
            precioDesde: document.getElementById('cli-precio').value === ''
                ? null
                : Number(document.getElementById('cli-precio').value),
            descripcion: document.getElementById('cli-descripcion').value.trim(),
            lugarId: comercio.lugarId || solicitud?.lugarId || comercio.municipio || ''
        };

        // Si existen coordenadas válidas, persistirlas en formato directo y mapa anidado
        if (!isNaN(latVal) && !isNaN(lngVal) && latVal !== 0 && lngVal !== 0) {
            actualizado.latitud = latVal;
            actualizado.longitud = lngVal;
            actualizado.coordenadas = { latitud: latVal, longitud: lngVal };
        }

        delete actualizado.creadoEn;
        delete actualizado.actualizadoEn;

        const respuesta = await fetchClienteAutenticado(`/api/comercios/${encodeURIComponent(comercio.id)}`, {
            method: 'PUT',
            body: JSON.stringify(actualizado)
        });
        const guardado = await respuesta.json();
        guardado.cantidadResenas = comercio.cantidadResenas;
        guardado.calificacionPromedio = comercio.calificacionPromedio;

        portalCliente.comercioActual = guardado;
        portalCliente.cambiosInformacionPendientes = false;
        portalCliente.comercios = portalCliente.comercios.map(item =>
            item.id === comercio.id ? portalCliente.comercioActual : item);
        renderizarFichaComercio(portalCliente.comercioActual);
        renderizarComercios();
        mostrarNotificacion('¡Información comercial guardada y actualizada con éxito!', 'exito');
    } catch (error) {
        console.error('Error al guardar la información del comercio:', error);
        if (!error?.notificado) {
            mostrarNotificacion(error.message || 'No se pudo guardar la información.', 'error');
        }
    } finally {
        boton.disabled = false;
        boton.textContent = 'Guardar información';
    }
}

function inicializarDropzone() {
    const zona = document.getElementById('cli-dropzone');
    if (!zona) return;
    ['dragenter', 'dragover'].forEach(nombreEvento => zona.addEventListener(nombreEvento, event => {
        event.preventDefault();
        zona.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach(nombreEvento => zona.addEventListener(nombreEvento, event => {
        event.preventDefault();
        zona.classList.remove('dragover');
    }));
    zona.addEventListener('drop', event => {
        event.preventDefault();
        zona.classList.remove('dragover');
        agregarArchivosGaleria(Array.from(event.dataTransfer.files || []));
    });
}

function agregarArchivosGaleria(archivos) {
    const permitidos = archivos.filter(archivo =>
        ['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type) &&
        archivo.size <= 10 * 1024 * 1024
    );
    if (permitidos.length !== archivos.length) {
        mostrarNotificacion('Algunas fotos se descartaron: solo JPG, PNG o WebP de hasta 10 MB.', 'advertencia');
    }
    portalCliente.archivosPendientes.push(...permitidos);
    if (permitidos.length) {
        portalCliente.cambiosGaleriaPendientes = true;
        mostrarNotificacion(`${permitidos.length} imagen(es) lista(s). Haz clic en "Guardar galería" para subirlas.`, 'advertencia');
    }
    renderizarGaleria();
}

function agregarUrlGaleria() {
    const campo = document.getElementById('inputUrlDirecta');
    const valor = campo.value.trim();
    if (!esUrlHttp(valor)) {
        mostrarNotificacion('Ingresa un enlace directo válido (http:// o https://).', 'advertencia');
        return;
    }
    if (portalCliente.imagenesExistentes.includes(valor)) {
        mostrarNotificacion('Esta URL ya se encuentra agregada en la lista.', 'advertencia');
        return;
    }
    portalCliente.imagenesExistentes.push(valor);
    portalCliente.cambiosGaleriaPendientes = true;
    campo.value = '';
    renderizarGaleria();
    mostrarNotificacion('Imagen añadida a la vista previa. Recuerda hacer clic en "Guardar galería".', 'advertencia');
}

function renderizarGaleria() {
    portalCliente.objectUrls.forEach(url => URL.revokeObjectURL(url));
    portalCliente.objectUrls = [];
    const contenedor = document.getElementById('cli-contenedor-miniaturas');
    const vacio = document.getElementById('galeria-vacia');
    contenedor.replaceChildren();

    const total = portalCliente.imagenesExistentes.length + portalCliente.archivosPendientes.length;
    vacio.hidden = total > 0;

    portalCliente.imagenesExistentes.forEach((url, indice) => {
        const imagen = document.createElement('img');
        imagen.src = url;
        imagen.alt = `Imagen ${indice + 1}`;
        agregarMiniatura(contenedor, imagen, () => {
            portalCliente.imagenesExistentes.splice(indice, 1);
            portalCliente.cambiosGaleriaPendientes = true;
            renderizarGaleria();
            mostrarNotificacion('Foto removida de la galería previa.', 'info');
        });
    });

    portalCliente.archivosPendientes.forEach((archivo, indice) => {
        const url = URL.createObjectURL(archivo);
        portalCliente.objectUrls.push(url);
        const imagen = document.createElement('img');
        imagen.src = url;
        imagen.alt = `Nueva foto ${indice + 1}`;
        agregarMiniatura(contenedor, imagen, () => {
            portalCliente.archivosPendientes.splice(indice, 1);
            portalCliente.cambiosGaleriaPendientes = true;
            renderizarGaleria();
            mostrarNotificacion('Archivo removido.', 'info');
        });
    });
}

function agregarMiniatura(contenedor, imagen, eliminar) {
    const item = document.createElement('div');
    item.className = 'miniatura-item';
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'miniatura-eliminar';
    boton.setAttribute('aria-label', 'Quitar foto');
    boton.textContent = '×';
    boton.addEventListener('click', eliminar);
    item.append(imagen, boton);
    contenedor.appendChild(item);
}

async function guardarGaleriaCliente() {
    const comercio = portalCliente.comercioActual;
    if (!comercio?.id) return;
    const boton = document.getElementById('btn-guardar-fotos-cli');
    boton.disabled = true;
    boton.textContent = 'Guardando galería…';

    try {
        let imagenUrls = [...portalCliente.imagenesExistentes];
        if (portalCliente.archivosPendientes.length) {
            const formulario = new FormData();
            portalCliente.archivosPendientes.forEach(archivo => formulario.append('archivos', archivo));
            const subida = await fetchClienteAutenticado('/api/archivos/subir', {
                method: 'POST',
                body: formulario
            });
            const urls = await subida.json();
            if (Array.isArray(urls)) {
                imagenUrls = [...imagenUrls, ...urls];
            }
        }

        const actualizado = { ...comercio, imagenUrls };
        delete actualizado.creadoEn;
        delete actualizado.actualizadoEn;

        const respuesta = await fetchClienteAutenticado(`/api/comercios/${encodeURIComponent(comercio.id)}`, {
            method: 'PUT',
            body: JSON.stringify(actualizado)
        });
        const guardado = await respuesta.json();
        guardado.cantidadResenas = comercio.cantidadResenas;
        guardado.calificacionPromedio = comercio.calificacionPromedio;

        portalCliente.comercioActual = guardado;
        portalCliente.comercios = portalCliente.comercios.map(item =>
            item.id === comercio.id ? portalCliente.comercioActual : item);
        portalCliente.imagenesExistentes = [...imagenUrls];
        portalCliente.archivosPendientes = [];
        portalCliente.cambiosGaleriaPendientes = false;

        renderizarFichaComercio(portalCliente.comercioActual);
        mostrarNotificacion('¡Galería actualizada y sincronizada con la app móvil!', 'exito');
    } catch (error) {
        console.error('Error al guardar galería:', error);
        if (!error?.notificado) {
            mostrarNotificacion(error.message || 'No se pudo guardar la galería.', 'error');
        }
    } finally {
        boton.disabled = false;
        boton.textContent = 'Guardar galería';
    }
}

async function cargarResenas(comercio) {
    const comercioId = comercio.id;
    const lista = document.getElementById('lista-resenas');
    const estado = document.getElementById('estado-resenas');
    lista.replaceChildren();
    estado.hidden = false;
    estado.textContent = 'Cargando reseñas de visitantes…';
    document.getElementById('conteo-resenas').textContent = '…';

    try {
        const respuesta = await fetchClienteAutenticado(
            `/api/resenas/destino/comercio/${encodeURIComponent(comercioId)}`
        );
        const resenas = await respuesta.json();
        if (portalCliente.comercioActual?.id !== comercioId) return;
        portalCliente.resenas = resenas;
        portalCliente.resenasCargadasPara = comercioId;
        renderizarResenas();
    } catch (error) {
        if (portalCliente.comercioActual?.id !== comercioId) return;
        console.error('Error al cargar reseñas:', error);
        estado.textContent = 'No se pudieron consultar las reseñas de este comercio.';
    }
}

function renderizarResenas() {
    const lista = document.getElementById('lista-resenas');
    const estado = document.getElementById('estado-resenas');
    lista.replaceChildren();
    const resenas = Array.isArray(portalCliente.resenas) ? portalCliente.resenas : [];
    document.getElementById('conteo-resenas').textContent =
        `${resenas.length} ${resenas.length === 1 ? 'reseña' : 'reseñas'}`;
    estado.hidden = resenas.length > 0;

    if (portalCliente.comercioActual?.id) {
        sincronizarMetricasResenas(portalCliente.comercioActual.id, resenas);
    }

    if (!resenas.length) {
        estado.textContent = 'Este comercio todavía no tiene opiniones registradas.';
        return;
    }

    resenas.forEach(resena => {
        const resenaId = resena.id || `comercio_${portalCliente.comercioActual?.id}_${resena.usuarioUid}`;
        const tarjeta = document.createElement('article');
        tarjeta.className = 'review-card';
        tarjeta.dataset.resenaId = resenaId;

        const encabezado = document.createElement('div');
        encabezado.className = 'review-card-header';
        const usuario = document.createElement('strong');
        usuario.textContent = resena.usuarioUid ? `Visitante ${resena.usuarioUid.slice(0, 8)}` : 'Visitante';

        const calificacion = document.createElement('span');
        const valor = Math.max(0, Math.min(5, Math.round(Number(resena.calificacion) || 0)));
        calificacion.className = 'review-rating';
        calificacion.textContent = `${'★'.repeat(valor)}${'☆'.repeat(5 - valor)} ${resena.calificacion || 0}/5`;
        encabezado.append(usuario, calificacion);

        const comentario = document.createElement('p');
        comentario.textContent = resena.comentario || 'Sin comentario escrito.';

        const fecha = document.createElement('time');
        fecha.textContent = formatearFecha(resena.creadoEn);

        tarjeta.append(encabezado, comentario, fecha);

        if (resena.respuesta) {
            const respuestaBox = document.createElement('div');
            respuestaBox.className = 'propietario-respuesta-box';
            const tituloResp = document.createElement('strong');
            tituloResp.textContent = 'Tu respuesta pública como propietario:';
            const textoResp = document.createElement('p');
            textoResp.textContent = resena.respuesta;
            respuestaBox.append(tituloResp, textoResp);
            tarjeta.appendChild(respuestaBox);
        }

        const acciones = document.createElement('div');
        acciones.className = 'review-actions';

        const btnResponder = document.createElement('button');
        btnResponder.type = 'button';
        btnResponder.className = 'btn-action-reply';
        btnResponder.textContent = resena.respuesta ? 'Editar respuesta' : 'Contestar reseña';

        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'btn-action-delete';
        btnEliminar.textContent = 'Eliminar';

        acciones.append(btnResponder, btnEliminar);
        tarjeta.appendChild(acciones);

        const editorRespuesta = document.createElement('div');
        editorRespuesta.className = 'reply-editor';
        editorRespuesta.hidden = true;

        const areaTexto = document.createElement('textarea');
        areaTexto.rows = 2;
        areaTexto.placeholder = 'Escribe tu respuesta pública para que los visitantes la vean en la app...';
        areaTexto.value = resena.respuesta || '';

        const botonesEditor = document.createElement('div');
        botonesEditor.className = 'reply-editor-buttons';

        const btnGuardarResp = document.createElement('button');
        btnGuardarResp.type = 'button';
        btnGuardarResp.className = 'btn-primary';
        btnGuardarResp.style.padding = '0.45rem 1rem';
        btnGuardarResp.textContent = 'Publicar respuesta';

        const btnCancelarResp = document.createElement('button');
        btnCancelarResp.type = 'button';
        btnCancelarResp.className = 'btn-secondary';
        btnCancelarResp.style.padding = '0.45rem 1rem';
        btnCancelarResp.textContent = 'Cancelar';

        botonesEditor.append(btnGuardarResp, btnCancelarResp);
        editorRespuesta.append(areaTexto, botonesEditor);
        tarjeta.appendChild(editorRespuesta);

        btnResponder.addEventListener('click', () => {
            editorRespuesta.hidden = !editorRespuesta.hidden;
            if (!editorRespuesta.hidden) areaTexto.focus();
        });

        btnCancelarResp.addEventListener('click', () => {
            editorRespuesta.hidden = true;
        });

        btnGuardarResp.addEventListener('click', async () => {
            const texto = areaTexto.value.trim();
            if (!texto) {
                mostrarNotificacion('Por favor redacta una respuesta antes de publicar.', 'advertencia');
                return;
            }
            btnGuardarResp.disabled = true;
            btnGuardarResp.textContent = 'Publicando…';
            try {
                await fetchClienteAutenticado(`/api/resenas/${encodeURIComponent(resenaId)}/respuesta`, {
                    method: 'PUT',
                    body: JSON.stringify({ respuesta: texto })
                });
                resena.respuesta = texto;
                renderizarResenas();
                mostrarNotificacion('¡Respuesta publicada para los visitantes en la app móvil!', 'exito');
            } catch (err) {
                if (!err?.notificado) {
                    mostrarNotificacion(err.message || 'No se pudo guardar la respuesta.', 'error');
                }
            } finally {
                btnGuardarResp.disabled = false;
                btnGuardarResp.textContent = 'Publicar respuesta';
            }
        });

        btnEliminar.addEventListener('click', async () => {
            if (!window.confirm('¿Seguro que deseas eliminar esta reseña? Ya no aparecerá en la aplicación móvil.')) {
                return;
            }
            btnEliminar.disabled = true;
            try {
                await fetchClienteAutenticado(`/api/resenas/${encodeURIComponent(resenaId)}`, {
                    method: 'DELETE'
                });
                portalCliente.resenas = portalCliente.resenas.filter(r => (r.id || `comercio_${portalCliente.comercioActual?.id}_${r.usuarioUid}`) !== resenaId);
                renderizarResenas();
                mostrarNotificacion('Reseña eliminada con éxito de la base de datos.', 'info');
            } catch (err) {
                if (!err?.notificado) {
                    mostrarNotificacion(err.message || 'No fue posible eliminar la reseña.', 'error');
                }
                btnEliminar.disabled = false;
            }
        });

        lista.appendChild(tarjeta);
    });
}

function inicializarPestanas() {
    document.querySelectorAll('.business-tab').forEach(boton => {
        boton.addEventListener('click', () => seleccionarPestana(boton.dataset.tab));
    });
}

function seleccionarPestana(tab) {
    document.querySelectorAll('.business-tab').forEach(boton => {
        const activa = boton.dataset.tab === tab;
        boton.classList.toggle('active', activa);
        boton.setAttribute('aria-selected', String(activa));
    });
    document.querySelectorAll('.business-tab-panel').forEach(panel => {
        panel.hidden = panel.id !== `tab-${tab}`;
    });
    if (tab === 'resenas' && portalCliente.comercioActual &&
        portalCliente.resenasCargadasPara !== portalCliente.comercioActual.id) {
        cargarResenas(portalCliente.comercioActual);
    }
}

function mostrarListaNegocios() {
    if (hayCambiosPendientes() && !window.confirm('Tienes cambios sin guardar. ¿Descartarlos y volver al listado de negocios?')) {
        return;
    }
    portalCliente.comercioActual = null;
    portalCliente.resenasCargadasPara = null;
    portalCliente.cambiosInformacionPendientes = false;
    portalCliente.cambiosGaleriaPendientes = false;
    document.getElementById('gestion-comercio').hidden = true;
    document.getElementById('mis-negocios').hidden = false;
    document.getElementById('solicitudes').hidden = true;
    document.getElementById('cnav-solicitudes').classList.remove('active');
    document.getElementById('cnav-negocios').classList.add('active');
    document.getElementById('mis-negocios').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function hayCambiosPendientes() {
    return portalCliente.cambiosInformacionPendientes || portalCliente.cambiosGaleriaPendientes;
}

// ==========================================================================
// Sistema de Notificaciones Flotantes (Toasts)
// ==========================================================================
function mostrarNotificacion(mensaje, tipo = 'exito', duracion = 4500) {
    let contenedor = document.getElementById('toast-container');
    if (!contenedor) {
        contenedor = document.createElement('div');
        contenedor.id = 'toast-container';
        contenedor.className = 'toast-container';
        document.body.appendChild(contenedor);
    }

    const iconos = {
        exito: '✓',
        advertencia: '⚠',
        error: '✕',
        info: 'ℹ'
    };

    const toast = document.createElement('div');
    toast.className = `toast-item toast-${tipo}`;
    toast.setAttribute('role', 'alert');

    const icono = document.createElement('span');
    icono.className = 'toast-icon';
    icono.textContent = iconos[tipo] || 'ℹ';

    const texto = document.createElement('div');
    texto.className = 'toast-content';
    texto.textContent = mensaje;

    const btnCerrar = document.createElement('button');
    btnCerrar.type = 'button';
    btnCerrar.className = 'toast-close';
    btnCerrar.textContent = '×';
    btnCerrar.setAttribute('aria-label', 'Cerrar alerta');
    btnCerrar.addEventListener('click', () => cerrarToast(toast));

    toast.append(icono, texto, btnCerrar);
    contenedor.appendChild(toast);

    let cerrado = false;
    const temporizador = setTimeout(() => cerrarToast(toast), duracion);

    function cerrarToast(elemento) {
        if (cerrado) return;
        cerrado = true;
        clearTimeout(temporizador);
        elemento.classList.add('toast-hiding');
        const eliminar = () => {
            clearTimeout(fallbackTimer);
            if (elemento.isConnected) {
                elemento.remove();
            }
        };
        const fallbackTimer = setTimeout(eliminar, 350);
        elemento.addEventListener('animationend', eliminar, { once: true });
    }
}

function mostrarMensaje(mensaje, error = false, tipo = null) {
    const estilo = tipo || (error ? 'error' : 'exito');
    mostrarNotificacion(mensaje, estilo);
}

function esUrlHttp(valor) {
    try {
        return ['http:', 'https:'].includes(new URL(valor).protocol);
    } catch {
        return false;
    }
}

function etiquetaEstadoComercio(estado) {
    const normalizado = String(estado || '').toLowerCase();
    if (normalizado === 'publicado') return 'Publicado';
    if (normalizado === 'pendiente') return 'Pendiente de publicación';
    return estado || 'Sin estado';
}

function claseEstadoComercio(estado) {
    const normalizado = String(estado || '').toLowerCase();
    if (normalizado === 'publicado') return 'status-published';
    if (normalizado === 'pendiente') return 'status-unpublished';
    return 'status-unpublished';
}

function etiquetaEstadoSolicitud(estado) {
    const normalizado = String(estado || 'PENDIENTE').toUpperCase();
    if (normalizado === 'APROBADO') return 'Aprobada';
    if (normalizado === 'RECHAZADO') return 'Rechazada';
    if (normalizado === 'COMERCIO_REGISTRADO') return 'Comercio registrado';
    if (normalizado === 'COMERCIO_REGISTRADO_Y_PUBLICADO') return 'Comercio registrado y publicado';
    return 'En revisión';
}

function claseEstadoSolicitud(estado) {
    const normalizado = String(estado || 'PENDIENTE').toUpperCase();
    if (normalizado === 'APROBADO') return 'status-approved';
    if (normalizado === 'RECHAZADO') return 'status-rejected';
    if (normalizado === 'COMERCIO_REGISTRADO') return 'status-registered';
    if (normalizado === 'COMERCIO_REGISTRADO_Y_PUBLICADO') return 'status-published';
    return 'status-pending';
}

function formatearCalificacion(valor) {
    const numero = Number(valor);
    return Number.isFinite(numero) && numero > 0 ? numero.toFixed(1) : '—';
}

function formatearFecha(valor) {
    if (!valor) return 'Fecha no disponible';
    let fecha;
    if (typeof valor === 'string' || typeof valor === 'number') {
        fecha = new Date(valor);
    } else if (typeof valor === 'object') {
        const segundos = valor.seconds ?? valor._seconds;
        fecha = Number.isFinite(Number(segundos)) ? new Date(Number(segundos) * 1000) : new Date(NaN);
    }
    return fecha && !Number.isNaN(fecha.getTime())
        ? fecha.toLocaleString('es-SV', { dateStyle: 'medium', timeStyle: 'short' })
        : 'Fecha no disponible';
}

async function cerrarSesionCliente() {
    ['token', 'userTipo', 'userName', 'userCorreo', 'userTelefono'].forEach(clave =>
        localStorage.removeItem(clave));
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