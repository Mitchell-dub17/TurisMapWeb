let sectoresCache = [];
let sectorEditandoId = null;

const ETIQUETAS_CATEGORIA = {
    mirador: 'Mirador',
    montana: 'Montaña',
    cerro: 'Cerro',
    laguna: 'Laguna',
    rio: 'Río / Cascada'
};

document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('filtro-nombre')?.addEventListener('input', renderTablaSectores);
    document.getElementById('filtro-categoria')?.addEventListener('change', renderTablaSectores);
    document.getElementById('filtro-municipio')?.addEventListener('change', renderTablaSectores);

    document.getElementById('form-editar-sector')?.addEventListener('submit', guardarEdicionSector);

    await cargarSectores();
});

async function cargarSectores() {
    const tbody = document.getElementById('tbody-sectores');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#64748b;">Cargando sectores públicos...</td></tr>';
    }

    try {
        const res = await fetchAutenticado('/api/sectores');
        sectoresCache = await res.json();
        renderTablaSectores();
    } catch (error) {
        console.error('Error cargando sectores públicos:', error);
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#ef4444;">Error al cargar los sectores públicos.</td></tr>';
        }
    }
}

function renderTablaSectores() {
    const tbody = document.getElementById('tbody-sectores');
    if (!tbody) return;

    const q = (document.getElementById('filtro-nombre')?.value || '').trim().toLowerCase();
    const catFiltro = document.getElementById('filtro-categoria')?.value || '';
    const munFiltro = document.getElementById('filtro-municipio')?.value || '';

    const filtrados = sectoresCache.filter(s => {
        const texto = `${s.nombre || ''} ${s.descripcion || ''}`.toLowerCase();
        const pasaTexto = !q || texto.includes(q);
        const pasaCat = !catFiltro || s.categoria === catFiltro;
        const pasaMun = !munFiltro || s.municipio === munFiltro;
        return pasaTexto && pasaCat && pasaMun;
    });

    tbody.replaceChildren();

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:36px; color:#64748b;">No hay sectores públicos que coincidan con el filtro.</td></tr>';
        return;
    }

    filtrados.forEach(sector => {
        const tr = document.createElement('tr');
        const fotoPrincipal = Array.isArray(sector.imagenes) && sector.imagenes.length > 0
            ? sector.imagenes[0]
            : '';
        const lat = sector.coordenadas?.latitud ?? 0;
        const lng = sector.coordenadas?.longitud ?? 0;
        const etiquetaCat = ETIQUETAS_CATEGORIA[sector.categoria] || sector.categoria || 'Mirador';

        tr.innerHTML = `
            <td>
                ${fotoPrincipal
            ? `<img src="${fotoPrincipal}" class="sector-thumb" alt="${sector.nombre || ''}">`
            : `<div class="sector-thumb">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                       </div>`
        }
            </td>
            <td>
                <div class="sector-name">${sector.nombre || 'Sin nombre'}</div>
                <div class="sector-desc">${sector.descripcion || ''}</div>
            </td>
            <td><span class="cat-pill">${etiquetaCat}</span></td>
            <td>${sector.municipio || '—'}</td>
            <td><span class="coords-code">${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}</span></td>
            <td>
                <div class="actions-cell">
                    <button type="button" class="btn-icon btn-editar" title="Editar">
                        <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                    </button>
                    <button type="button" class="btn-icon delete btn-eliminar" title="Eliminar">
                        <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    </button>
                </div>
            </td>
        `;

        tr.querySelector('.btn-editar').addEventListener('click', () => abrirModalEditar(sector));
        tr.querySelector('.btn-eliminar').addEventListener('click', (e) => eliminarSector(sector, e.currentTarget));
        tbody.appendChild(tr);
    });
}

function abrirModalEditar(sector) {
    sectorEditandoId = sector.id;
    document.getElementById('edit-nombre').value = sector.nombre || '';
    document.getElementById('edit-categoria').value = sector.categoria || 'mirador';
    document.getElementById('edit-descripcion').value = sector.descripcion || '';
    const inputFotos = document.getElementById('edit-nuevas-fotos');
    if (inputFotos) inputFotos.value = '';
    document.getElementById('modal-editar')?.classList.add('open');
}

window.cerrarModalEditar = function () {
    sectorEditandoId = null;
    document.getElementById('modal-editar')?.classList.remove('open');
};

async function guardarEdicionSector(e) {
    e.preventDefault();
    if (!sectorEditandoId) return;

    const btnSave = e.target.querySelector('.btn-save');
    if (btnSave) btnSave.disabled = true;

    try {
        const actual = sectoresCache.find(s => s.id === sectorEditandoId);
        const imagenesActuales = Array.isArray(actual?.imagenes) ? [...actual.imagenes] : [];
        const nuevosArchivos = Array.from(document.getElementById('edit-nuevas-fotos')?.files || []);

        if (nuevosArchivos.length > 0) {
            const formData = new FormData();
            nuevosArchivos.forEach(file => formData.append('archivos', file));
            const resUpload = await fetchAutenticado('/api/archivos/subir', {
                method: 'POST',
                body: formData
            });
            const urlsNuevas = await resUpload.json();
            if (!resUpload.ok) {
                throw new Error(urlsNuevas.error || 'Error al subir las nuevas fotografías');
            }
            if (Array.isArray(urlsNuevas)) {
                imagenesActuales.push(...urlsNuevas);
            }
        }

        const payload = {
            nombre: document.getElementById('edit-nombre').value.trim(),
            categoria: document.getElementById('edit-categoria').value,
            descripcion: document.getElementById('edit-descripcion').value.trim(),
            municipio: actual?.municipio,
            coordenadas: actual?.coordenadas,
            imagenes: imagenesActuales,
            etiquetas: actual?.etiquetas || [],
            activo: actual?.activo ?? true
        };

        const res = await fetchAutenticado(`/api/sectores/${sectorEditandoId}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            throw new Error('No se pudieron guardar los cambios');
        }

        cerrarModalEditar();
        await cargarSectores();
    } catch (error) {
        console.error('Error actualizando sector:', error);
        if (!error?.notificado) {
            alert(error.message || 'Error al actualizar el sector público.');
        }
    } finally {
        if (btnSave) btnSave.disabled = false;
    }
}

async function eliminarSector(sector, boton) {
    if (!confirm(`¿Deseas eliminar "${sector.nombre}" del mapa?`)) return;
    if (boton) boton.disabled = true;

    try {
        const res = await fetchAutenticado(`/api/sectores/${sector.id}`, {
            method: 'DELETE'
        });
        if (!res.ok) {
            throw new Error('No se pudo eliminar el sector');
        }
        await cargarSectores();
    } catch (error) {
        console.error('Error eliminando sector:', error);
        if (!error?.notificado) {
            alert(error.message || 'Error al eliminar el sector público.');
        }
    } finally {
        if (boton) boton.disabled = false;
    }
}