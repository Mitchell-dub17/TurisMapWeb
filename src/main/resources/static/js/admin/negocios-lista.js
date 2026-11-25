let comerciosCache = [];
let filtroComercioActual = 'TODOS';

document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('input-buscar-comercio')?.addEventListener('input', renderComercios);
    await cargarComercios();
});

async function cargarComercios() {
    try {
        const res = await fetchAutenticado('/api/comercios');
        comerciosCache = await res.json();
        actualizarKpisComercios();
        renderComercios();
    } catch (e) { console.error('Error cargando comercios:', e); }
}

function actualizarKpisComercios() {
    const total = comerciosCache.length;
    const publicados = comerciosCache.filter(c => c.estado === 'publicado').length;
    document.getElementById('kpi-com-total').textContent = total;
    document.getElementById('kpi-com-publicados').textContent = publicados;
    document.getElementById('kpi-com-pendientes').textContent = total - publicados;
}

window.filtrarComercios = function(filtro) {
    filtroComercioActual = filtro;
    document.querySelectorAll('.filter-pills .pill-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.filtro === filtro);
    });
    renderComercios();
};

function renderComercios() {
    const tbody = document.getElementById('tabla-comercios-body');
    if (!tbody) return;
    const q = (document.getElementById('input-buscar-comercio')?.value || '').toLowerCase().trim();

    const lista = comerciosCache.filter(c => {
        const esPub = c.estado === 'publicado';
        const pasaEstado = filtroComercioActual === 'TODOS'
            || (filtroComercioActual === 'publicado' && esPub)
            || (filtroComercioActual === 'pendiente' && !esPub);
        const texto = `${c.nombre || ''} ${c.categoria || ''} ${c.direccion || ''}`.toLowerCase();
        return pasaEstado && (!q || texto.includes(q));
    });

    tbody.replaceChildren();
    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:36px; color:#64748B;">No hay comercios que coincidan con el filtro.</td></tr>';
        return;
    }

    lista.forEach(com => {
        const tr = document.createElement('tr');
        const esPublicado = com.estado === 'publicado';
        const foto = Array.isArray(com.imagenUrls) && com.imagenUrls.length > 0 ? com.imagenUrls[0] : '';

        const tdNombre = document.createElement('td');
        const bizCell = document.createElement('div');
        bizCell.className = 'biz-cell';
        const avatar = document.createElement('div');
        avatar.className = 'biz-avatar';
        if (foto) {
            const img = document.createElement('img');
            img.src = foto;
            avatar.appendChild(img);
        } else {
            avatar.textContent = (com.nombre || 'C').charAt(0).toUpperCase();
        }
        const info = document.createElement('div');
        info.className = 'biz-info';
        const strong = document.createElement('strong');
        strong.textContent = com.nombre || 'Sin nombre';
        const small = document.createElement('small');
        small.style.color = '#64748B';
        small.textContent = com.direccion || 'Ruta de las Flores';
        info.append(strong, small);
        bizCell.append(avatar, info);
        tdNombre.appendChild(bizCell);

        const tdCat = document.createElement('td');
        const tag = document.createElement('span');
        tag.className = 'biz-tag';
        tag.textContent = com.categoria || 'General';
        tdCat.appendChild(tag);

        const tdEstado = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = `badge ${esPublicado ? 'badge-admin' : 'badge-user'}`;
        badge.textContent = com.estado || 'pendiente';
        tdEstado.appendChild(badge);

        const tdAcciones = document.createElement('td');
        const wrap = document.createElement('div');
        wrap.className = 'actions-cell';

        const btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'btn-secondary';
        btnEditar.textContent = 'Editar';
        btnEditar.addEventListener('click', () => {
            window.location.href = `/admin/negocios/nuevo?editar=${encodeURIComponent(com.id)}`;
        });

        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'btn-danger';
        btnEliminar.textContent = 'Eliminar';
        btnEliminar.addEventListener('click', () => eliminarComercio(com.id, btnEliminar));

        wrap.append(btnEditar);
        if (!esPublicado) {
            const btnPub = document.createElement('button');
            btnPub.type = 'button';
            btnPub.className = 'btn-primary';
            btnPub.textContent = 'Publicar';
            btnPub.addEventListener('click', () => publicarComercio(com.id, btnPub));
            wrap.append(btnPub);
        }
        wrap.append(btnEliminar);
        tdAcciones.appendChild(wrap);

        tr.append(tdNombre, tdCat, tdEstado, tdAcciones);
        tbody.appendChild(tr);
    });
}

async function eliminarComercio(id, boton) {
    if (!confirm('¿Deseas eliminar este comercio?')) return;
    boton.disabled = true;
    try {
        await fetchAutenticado(`/api/comercios/${id}`, { method: 'DELETE' });
        await cargarComercios();
    } catch (e) {
        if (!e?.notificado) alert('Error al eliminar comercio');
    } finally { boton.disabled = false; }
}

async function publicarComercio(id, boton) {
    if (!confirm('¿Publicar este comercio para la aplicación móvil?')) return;
    boton.disabled = true;
    try {
        await fetchAutenticado(`/api/comercios/${id}/publicar`, { method: 'PUT' });
        await cargarComercios();
    } catch (e) {
        if (!e?.notificado) alert(e.message || 'Error al publicar comercio');
    } finally { boton.disabled = false; }
}