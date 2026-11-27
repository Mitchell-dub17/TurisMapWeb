const CLAVES_SESION_TURISMAP = ['token', 'userTipo', 'userName', 'userCorreo', 'userTelefono'];

document.addEventListener('DOMContentLoaded', async () => {
    const token = localStorage.getItem('token');
    const rol = (localStorage.getItem('userTipo') || '').trim().toLowerCase();

    if (!token || rol !== 'admin') {
        await cerrarSesion();
    }
});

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

window.fetchAutenticado = fetchAutenticado;
window.cerrarSesion = cerrarSesion;

document.addEventListener('DOMContentLoaded', () => {
    if (window.lucide) lucide.createIcons();
});