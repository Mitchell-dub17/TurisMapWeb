let usuariosCache = [];
let filtroRolUsuario = 'TODOS';

document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('input-buscar-usuario')?.addEventListener('input', renderUsuarios);
    await cargarUsuarios();
});

async function cargarUsuarios() {
    try {
        const res = await fetchAutenticado('/api/usuarios');
        usuariosCache = await res.json();
        actualizarKpisUsuarios();
        renderUsuarios();
    } catch (e) { console.error('Error cargando usuarios:', e); }
}

function actualizarKpisUsuarios() {
    document.getElementById('kpi-usr-total').textContent = usuariosCache.length;
    document.getElementById('kpi-usr-admin').textContent = usuariosCache.filter(u => (u.rol || '').toLowerCase() === 'admin').length;
    document.getElementById('kpi-usr-cliente').textContent = usuariosCache.filter(u => (u.rol || '').toLowerCase() === 'cliente').length;
    document.getElementById('kpi-usr-viajero').textContent = usuariosCache.filter(u => (u.rol || '').toLowerCase() === 'viajero').length;
}

window.filtrarUsuarios = function(rol) {
    filtroRolUsuario = rol;
    document.querySelectorAll('.filter-pills .pill-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.rol === rol);
    });
    renderUsuarios();
};

function renderUsuarios() {
    const tbody = document.getElementById('tabla-usuarios-body');
    if (!tbody) return;
    const q = (document.getElementById('input-buscar-usuario')?.value || '').toLowerCase().trim();

    const lista = usuariosCache.filter(u => {
        const r = (u.rol || '').toLowerCase();
        const pasaRol = filtroRolUsuario === 'TODOS' || r === filtroRolUsuario;
        const texto = `${u.nombre || ''} ${u.email || ''}`.toLowerCase();
        return pasaRol && (!q || texto.includes(q));
    });

    tbody.replaceChildren();
    lista.forEach(usuario => {
        const tr = document.createElement('tr');
        const rolNorm = (usuario.rol || '').toLowerCase();

        const tdNombre = document.createElement('td');
        const bizCell = document.createElement('div');
        bizCell.className = 'biz-cell';
        const avatar = document.createElement('div');
        avatar.className = 'biz-avatar';
        avatar.textContent = (usuario.nombre || 'U').charAt(0).toUpperCase();
        const strong = document.createElement('strong');
        strong.textContent = usuario.nombre || 'Sin nombre';
        bizCell.append(avatar, strong);
        tdNombre.appendChild(bizCell);

        const tdEmail = document.createElement('td');
        tdEmail.textContent = usuario.email || '';

        const tdRol = document.createElement('td');
        const selectRol = document.createElement('select');
        selectRol.style.cssText = 'padding:7px 11px; border-radius:9px; border:1px solid #cbd5e1; font-family:inherit; font-weight:600;';
        [['admin', 'Admin'], ['cliente', 'Cliente'], ['viajero', 'Viajero']].forEach(([val, txt]) => {
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = txt;
            opt.selected = rolNorm === val;
            selectRol.appendChild(opt);
        });
        selectRol.addEventListener('change', (e) => cambiarRolUsuario(usuario.id, e.target.value, e.target));
        tdRol.appendChild(selectRol);

        const tdAcciones = document.createElement('td');
        const wrap = document.createElement('div');
        wrap.className = 'actions-cell';
        const btnBaja = document.createElement('button');
        btnBaja.type = 'button';
        btnBaja.className = 'btn-danger';
        btnBaja.textContent = 'Dar de baja';
        btnBaja.addEventListener('click', (e) => eliminarUsuarioPlataforma(usuario.id, e.currentTarget));
        wrap.appendChild(btnBaja);
        tdAcciones.appendChild(wrap);

        tr.append(tdNombre, tdEmail, tdRol, tdAcciones);
        tbody.appendChild(tr);
    });
}

async function cambiarRolUsuario(id, nuevoRol, selectEl) {
    if (!confirm(`¿Deseas cambiar el rol a ${nuevoRol}?`)) {
        await cargarUsuarios();
        return;
    }
    selectEl.disabled = true;
    try {
        await fetchAutenticado(`/api/usuarios/${id}/rol`, {
            method: 'PUT',
            body: JSON.stringify({ nuevoRol })
        });
        alert('Rol modificado exitosamente.');
        await cargarUsuarios();
    } catch (error) {
        if (!error?.notificado) alert(error.message || 'Error al modificar el rol.');
        await cargarUsuarios();
    } finally { selectEl.disabled = false; }
}

async function eliminarUsuarioPlataforma(id, boton) {
    if (!confirm('¿Deseas dar de baja a este usuario permanentemente?')) return;
    boton.disabled = true;
    try {
        await fetchAutenticado(`/api/usuarios/${id}`, { method: 'DELETE' });
        alert('Usuario eliminado correctamente.');
        await cargarUsuarios();
    } catch (error) {
        if (!error?.notificado) alert(error.message || 'Error al eliminar el usuario.');
    } finally { boton.disabled = false; }
}