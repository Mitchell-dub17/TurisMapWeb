// Cambio de pestañas en la vista Cliente
function activarTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('active', panel.id === tabId);
    });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => activarTab(btn.dataset.tab));
});

// Filtro por estado y buscador en la vista Admin
const buscador = document.getElementById('buscador-clientes');
const pills = document.querySelectorAll('.pill');
const filas = document.querySelectorAll('#tabla-suscripciones tbody tr');
let filtroActivo = 'todos';

function filtrarTabla() {
    const texto = (buscador?.value || '').toLowerCase().trim();

    filas.forEach((fila) => {
        const estado = fila.dataset.estado;
        const contenido = fila.textContent.toLowerCase();
        const coincideEstado = filtroActivo === 'todos' || estado === filtroActivo;
        const coincideTexto = !texto || contenido.includes(texto);

        fila.style.display = coincideEstado && coincideTexto ? '' : 'none';
    });
}

if (buscador) {
    buscador.addEventListener('input', filtrarTabla);
}

pills.forEach((pill) => {
    pill.addEventListener('click', () => {
        pills.forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        filtroActivo = pill.dataset.filter;
        filtrarTabla();
    });
});

// Modal visual de vista previa
function abrirModal(titulo, descripcion) {
    const modal = document.getElementById('modal-preview');
    if (!modal) return;
    document.getElementById('modal-titulo').textContent = titulo;
    document.getElementById('modal-descripcion').textContent = descripcion;
    modal.classList.add('open');
}

function cerrarModal() {
    const modal = document.getElementById('modal-preview');
    if (modal) modal.classList.remove('open');
}