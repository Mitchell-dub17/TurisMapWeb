let lugaresCache = [];
const TIPOS_IMAGEN_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_TAMANO_IMAGEN_BYTES = 10 * 1024 * 1024;

document.addEventListener('DOMContentLoaded', async () => {
    inicializarEventosImagenPortada();
    await cargarMunicipios();
});

function validarArchivoImagen(file) {
    if (!file) return false;
    if (!TIPOS_IMAGEN_PERMITIDOS.includes(file.type)) {
        alert('Formato no permitido. Usa únicamente imágenes JPG, PNG o WebP.');
        return false;
    }
    if (file.size > MAX_TAMANO_IMAGEN_BYTES) {
        alert('La imagen supera el límite de 10 MB permitido por Cloudinary.');
        return false;
    }
    return true;
}

async function subirArchivoCloudinary(file) {
    const formData = new FormData();
    formData.append('archivos', file);

    const res = await fetchAutenticado('/api/archivos/subir', {
        method: 'POST',
        body: formData
    });

    const data = await res.json();
    if (!res.ok) {
        throw new Error(data?.error || 'Error al subir la imagen a Cloudinary.');
    }
    if (!Array.isArray(data) || data.length === 0 || !data[0]) {
        throw new Error('Cloudinary no devolvió una URL válida.');
    }
    return data[0];
}

function actualizarPreviewPortada(src, textoEstado = null) {
    const box = document.getElementById('lugar-imagen-preview-box');
    const img = document.getElementById('lugar-imagen-preview');
    const estado = document.getElementById('lugar-imagen-estado');
    if (!box || !img) return;

    if (src && src.trim() !== '') {
        img.src = src.trim();
        box.style.display = 'block';
    } else {
        img.src = '';
        box.style.display = 'none';
    }

    if (estado && textoEstado !== null) {
        estado.textContent = textoEstado;
    }
}

window.limpiarImagenPortada = function() {
    const inputFile = document.getElementById('lugar-imagen-file');
    const inputUrl = document.getElementById('lugar-imagen');
    if (inputFile) inputFile.value = '';
    if (inputUrl) inputUrl.value = '';
    actualizarPreviewPortada('', 'Formatos JPG, PNG o WebP (máx. 10 MB).');
};

function inicializarEventosImagenPortada() {
    const inputFile = document.getElementById('lugar-imagen-file');
    const inputUrl = document.getElementById('lugar-imagen');

    inputFile?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!validarArchivoImagen(file)) {
            inputFile.value = '';
            return;
        }
        const previewLocal = URL.createObjectURL(file);
        actualizarPreviewPortada(previewLocal, `Archivo listo para subir: ${file.name}`);
    });

    inputUrl?.addEventListener('input', () => {
        if (inputFile) inputFile.value = '';
        const url = inputUrl.value.trim();
        actualizarPreviewPortada(
            url,
            url ? 'Usando URL externa.' : 'Formatos JPG, PNG o WebP (máx. 10 MB).'
        );
    });
}

async function cargarMunicipios() {
    try {
        const res = await fetchAutenticado('/api/lugares');
        lugaresCache = await res.json();
        renderMunicipios();
    } catch (e) { console.error('Error cargando municipios:', e); }
}

function renderMunicipios() {
    const tbody = document.getElementById('tabla-municipios-body');
    if (!tbody) return;
    tbody.replaceChildren();

    lugaresCache.forEach(lugar => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>
                <div style="display:flex; align-items:center; gap:12px;">
                    ${lugar.imagenPortadaUrl
            ? `<img src="${lugar.imagenPortadaUrl}" alt="${lugar.nombre || ''}" style="width:44px; height:44px; border-radius:8px; object-fit:cover; border:1px solid #E2E8F0;">`
            : ''}
                    <div>
                        <div class="table-main-text">${lugar.nombre || ''}</div>
                        <small style="color:#64748B;">${lugar.ubicacionCorta || ''}</small>
                    </div>
                </div>
            </td>
            <td><span class="biz-tag">${lugar.categoria || 'TODOS'}</span></td>
            <td>${lugar.calificacion ? Number(lugar.calificacion).toFixed(1) + ' / 5.0' : 'N/A'}</td>
            <td>${lugar.clima || 'N/A'}</td>
            <td>
                <div class="actions-cell">
                    <button type="button" class="btn-secondary btn-editar-lugar">Ver / Editar</button>
                    <button type="button" class="btn-danger btn-eliminar-lugar">Eliminar</button>
                </div>
            </td>
        `;
        tr.querySelector('.btn-editar-lugar').addEventListener('click', () => editarLugarCompleto(lugar.id));
        tr.querySelector('.btn-eliminar-lugar').addEventListener('click', (e) => eliminarLugar(lugar.id, e.currentTarget));
        tbody.appendChild(tr);
    });
}

window.abrirFormLugar = function() {
    document.getElementById('formLugar').reset();
    document.getElementById('lugar-id').value = '';
    limpiarImagenPortada();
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

    const inputFile = document.getElementById('lugar-imagen-file');
    if (inputFile) inputFile.value = '';

    document.getElementById('lugar-id').value = lugar.id || '';
    document.getElementById('lugar-nombre').value = lugar.nombre || '';
    document.getElementById('lugar-subtitulo').value = lugar.subtitulo || '';
    document.getElementById('lugar-categoria').value = lugar.categoria || 'TODOS';
    document.getElementById('lugar-imagen').value = lugar.imagenPortadaUrl || '';
    actualizarPreviewPortada(
        lugar.imagenPortadaUrl || '',
        lugar.imagenPortadaUrl ? 'Imagen actual cargada. Puedes reemplazarla eligiendo un archivo local.' : 'Formatos JPG, PNG o WebP (máx. 10 MB).'
    );
    document.getElementById('lugar-historia').value = lugar.historia || '';
    document.getElementById('lugar-ubiCorta').value = lugar.ubicacionCorta || '';
    document.getElementById('lugar-ubiLarga').value = lugar.ubicacionLarga || '';
    document.getElementById('lugar-elevacion').value = lugar.elevacion || '';
    document.getElementById('lugar-clima').value = lugar.clima || '';
    document.getElementById('lugar-lat').value = lugar.ubicacionCoordenadas?.latitud || '';
    document.getElementById('lugar-lng').value = lugar.ubicacionCoordenadas?.longitud || '';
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
        lugar.atractivos.forEach(a => agregarAtractivoFila(a));
    } else {
        agregarAtractivoFila();
    }

    document.getElementById('lugar-form-title').innerText = 'Editar Datos: ' + lugar.nombre;
    document.getElementById('panel-tabla-lugares').classList.add('vista-oculta');
    document.getElementById('panel-form-lugar').classList.remove('vista-oculta');
};

window.eliminarLugar = async function(id, boton) {
    if (!confirm('¿Deseas eliminar este municipio?')) return;
    boton.disabled = true;
    try {
        await fetchAutenticado(`/api/lugares/${id}`, { method: 'DELETE' });
        await cargarMunicipios();
    } catch (e) {
        if (!e?.notificado) alert('Error al eliminar el municipio.');
    } finally { boton.disabled = false; }
};

window.agregarAtractivoFila = function(atractivo = null) {
    const container = document.getElementById('atractivos-container');
    if (!container) return;

    const div = document.createElement('div');
    div.className = 'atractivo-row';
    div.style.cssText = 'margin-bottom:14px; padding:16px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px;';

    const crearCampo = (etiqueta, clase, tipo, valor, req, clsGrupo = 'form-group flex-1') => {
        const g = document.createElement('div');
        g.className = clsGrupo;
        const lbl = document.createElement('label');
        lbl.textContent = etiqueta;
        const inp = document.createElement('input');
        inp.type = tipo;
        inp.className = clase;
        inp.value = valor;
        if (req) inp.required = true;
        g.append(lbl, inp);
        return g;
    };

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;';
    header.innerHTML = '<strong style="color:var(--indigo); font-size:0.85rem;">Atractivo Destacado</strong>';
    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn-danger';
    btnDel.style.cssText = 'padding:4px 10px; font-size:11px;';
    btnDel.textContent = 'Eliminar';
    btnDel.addEventListener('click', () => div.remove());
    header.appendChild(btnDel);

    const inputId = document.createElement('input');
    inputId.type = 'hidden';
    inputId.className = 'atr-id';
    inputId.value = atractivo?.id || '';

    const inputColor = document.createElement('input');
    inputColor.type = 'hidden';
    inputColor.className = 'atr-color';
    inputColor.value = String(atractivo?.etiquetaColorHex || 4279986484);

    const r1 = document.createElement('div');
    r1.className = 'form-row';
    r1.style.marginBottom = '10px';
    r1.append(
        crearCampo('Título', 'atr-titulo', 'text', atractivo?.titulo || '', true),
        crearCampo('Etiqueta', 'atr-etiqueta', 'text', atractivo?.etiqueta || '', true),
        crearCampo('Acción', 'atr-accion', 'text', atractivo?.accion || 'Ver más', true)
    );

    const r2 = document.createElement('div');
    r2.className = 'form-row';
    r2.style.marginBottom = '10px';
    r2.append(crearCampo('Descripción', 'atr-descripcion', 'text', atractivo?.descripcion || '', true, 'form-group flex-2'));

    // Bloque de imagen del atractivo (archivo local + URL opcional + vista previa)
    const r3 = document.createElement('div');
    r3.className = 'form-row';

    const grupoImg = document.createElement('div');
    grupoImg.className = 'form-group flex-1';

    const lblImg = document.createElement('label');
    lblImg.textContent = 'Imagen del Atractivo (Local o URL)';

    const inputFileAtr = document.createElement('input');
    inputFileAtr.type = 'file';
    inputFileAtr.className = 'atr-file';
    inputFileAtr.accept = 'image/jpeg,image/png,image/webp';
    inputFileAtr.style.display = 'none';

    const filaControles = document.createElement('div');
    filaControles.style.cssText = 'display:flex; gap:8px; align-items:center; flex-wrap:wrap;';

    const btnElegirFoto = document.createElement('button');
    btnElegirFoto.type = 'button';
    btnElegirFoto.className = 'btn-secondary';
    btnElegirFoto.textContent = 'Elegir foto local';
    btnElegirFoto.addEventListener('click', () => inputFileAtr.click());

    const inputUrlAtr = document.createElement('input');
    inputUrlAtr.type = 'url';
    inputUrlAtr.className = 'atr-imagen';
    inputUrlAtr.placeholder = 'O pega una URL https://...';
    inputUrlAtr.value = atractivo?.imagenUrl || '';
    inputUrlAtr.style.cssText = 'flex:1; min-width:180px;';

    filaControles.append(btnElegirFoto, inputUrlAtr);

    const estadoAtr = document.createElement('small');
    estadoAtr.style.cssText = 'display:block; margin-top:4px; color:#64748B;';
    estadoAtr.textContent = atractivo?.imagenUrl
        ? 'Imagen actual cargada.'
        : 'Formatos JPG, PNG o WebP (máx. 10 MB).';

    const previewBox = document.createElement('div');
    previewBox.style.cssText = `display:${atractivo?.imagenUrl ? 'block' : 'none'}; margin-top:8px; position:relative; width:130px; height:80px; border-radius:8px; overflow:hidden; border:1px solid #CBD5E1;`;

    const previewImg = document.createElement('img');
    previewImg.src = atractivo?.imagenUrl || '';
    previewImg.alt = 'Vista previa atractivo';
    previewImg.style.cssText = 'width:100%; height:100%; object-fit:cover;';

    const btnQuitarFoto = document.createElement('button');
    btnQuitarFoto.type = 'button';
    btnQuitarFoto.title = 'Quitar imagen';
    btnQuitarFoto.textContent = '✕';
    btnQuitarFoto.style.cssText = 'position:absolute; top:4px; right:4px; background:rgba(15,23,42,0.75); color:#fff; border:none; border-radius:999px; width:20px; height:20px; cursor:pointer; font-size:11px; line-height:1;';
    btnQuitarFoto.addEventListener('click', () => {
        inputFileAtr.value = '';
        inputUrlAtr.value = '';
        previewImg.src = '';
        previewBox.style.display = 'none';
        estadoAtr.textContent = 'Formatos JPG, PNG o WebP (máx. 10 MB).';
    });

    previewBox.append(previewImg, btnQuitarFoto);

    inputFileAtr.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!validarArchivoImagen(file)) {
            inputFileAtr.value = '';
            return;
        }
        previewImg.src = URL.createObjectURL(file);
        previewBox.style.display = 'block';
        estadoAtr.textContent = `Archivo listo para subir: ${file.name}`;
    });

    inputUrlAtr.addEventListener('input', () => {
        inputFileAtr.value = '';
        const val = inputUrlAtr.value.trim();
        if (val) {
            previewImg.src = val;
            previewBox.style.display = 'block';
            estadoAtr.textContent = 'Usando URL externa.';
        } else {
            previewImg.src = '';
            previewBox.style.display = 'none';
            estadoAtr.textContent = 'Formatos JPG, PNG o WebP (máx. 10 MB).';
        }
    });

    grupoImg.append(lblImg, inputFileAtr, filaControles, estadoAtr, previewBox);
    r3.appendChild(grupoImg);

    div.append(header, inputId, inputColor, r1, r2, r3);
    container.appendChild(div);
};

document.getElementById('formLugar')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const btn = this.querySelector('button[type="submit"]');
    btn.disabled = true;

    try {
        // 1. Subir imagen de portada si se eligió un archivo local
        let imagenPortadaFinal = document.getElementById('lugar-imagen').value.trim();
        const archivoPortada = document.getElementById('lugar-imagen-file')?.files?.[0];
        if (archivoPortada) {
            btn.textContent = 'Subiendo portada a Cloudinary...';
            imagenPortadaFinal = await subirArchivoCloudinary(archivoPortada);
            document.getElementById('lugar-imagen').value = imagenPortadaFinal;
        }

        // 2. Subir imágenes locales de cada atractivo destacado que tenga archivo seleccionado
        const filasAtractivos = Array.from(document.querySelectorAll('.atractivo-row'));
        const atractivos = [];

        for (let i = 0; i < filasAtractivos.length; i++) {
            const row = filasAtractivos[i];
            let atrId = row.querySelector('.atr-id').value;
            if (!atrId) atrId = 'atr_' + Math.random().toString(36).substring(2, 11);

            let imagenAtractivoFinal = row.querySelector('.atr-imagen').value.trim();
            const archivoAtractivo = row.querySelector('.atr-file')?.files?.[0];
            if (archivoAtractivo) {
                btn.textContent = `Subiendo foto atractivo ${i + 1}...`;
                imagenAtractivoFinal = await subirArchivoCloudinary(archivoAtractivo);
                row.querySelector('.atr-imagen').value = imagenAtractivoFinal;
            }

            atractivos.push({
                id: atrId,
                etiqueta: row.querySelector('.atr-etiqueta').value,
                etiquetaColorHex: parseInt(row.querySelector('.atr-color').value, 10) || 4279986484,
                titulo: row.querySelector('.atr-titulo').value,
                descripcion: row.querySelector('.atr-descripcion').value,
                accion: row.querySelector('.atr-accion').value,
                imagenUrl: imagenAtractivoFinal
            });
        }

        btn.textContent = 'Guardando municipio...';
        const id = document.getElementById('lugar-id').value;

        const payload = {
            nombre: document.getElementById('lugar-nombre').value,
            subtitulo: document.getElementById('lugar-subtitulo').value,
            categoria: document.getElementById('lugar-categoria').value,
            imagenPortadaUrl: imagenPortadaFinal,
            historia: document.getElementById('lugar-historia').value,
            ubicacionCorta: document.getElementById('lugar-ubiCorta').value,
            ubicacionLarga: document.getElementById('lugar-ubiLarga').value,
            elevacion: document.getElementById('lugar-elevacion').value,
            clima: document.getElementById('lugar-clima').value,
            calificacion: parseFloat(document.getElementById('lugar-calificacion').value) || null,
            cantidadResenas: parseInt(document.getElementById('lugar-resenas').value, 10) || null,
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
            atractivos
        };
        if (id) payload.id = id;

        await fetchAutenticado(id ? `/api/lugares/${id}` : '/api/lugares', {
            method: id ? 'PUT' : 'POST',
            body: JSON.stringify(payload)
        });
        alert('Municipio guardado correctamente.');
        cerrarFormLugar();
        await cargarMunicipios();
    } catch (err) {
        alert(err?.message || 'Hubo un error al guardar los datos.');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Guardar Registro';
    }
});