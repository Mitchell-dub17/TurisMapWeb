document.addEventListener('DOMContentLoaded', () => {
    const MUNICIPIOS_META = {
        'Concepción de Ataco': { lugarId: 'ataco', lat: 13.8703, lng: -89.8483 },
        'Apaneca': { lugarId: 'apaneca', lat: 13.8569, lng: -89.8031 },
        'Juayúa': { lugarId: 'juayua', lat: 13.8417, lng: -89.7456 },
        'Salcoatitán': { lugarId: 'salcoatitan', lat: 13.8294, lng: -89.7547 },
        'Nahuizalco': { lugarId: 'nahuizalco', lat: 13.7766, lng: -89.7364 }
    };

    const mapaEl = document.getElementById('minimapa-sector');
    let mapa = null;
    let marcadorPin = null;

    if (mapaEl) {
        if (typeof L !== 'undefined') {
            mapa = L.map('minimapa-sector').setView([13.8569, -89.8031], 13);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '&copy; OpenStreetMap'
            }).addTo(mapa);

            mapa.on('click', (e) => fijarCoordenadas(e.latlng.lat, e.latlng.lng));

            // Fuerza a Leaflet a ajustar los mosaicos al ancho real del Grid CSS
            setTimeout(() => mapa.invalidateSize(), 250);
        } else {
            mapaEl.innerHTML = '<p style="padding:20px;color:#ef4444;font-size:13px;">No se pudo cargar Leaflet. Verifica tu conexión a internet o revisa la consola (F12).</p>';
        }
    }


    function fijarCoordenadas(lat, lng) {
        const latNum = Number(lat.toFixed(6));
        const lngNum = Number(lng.toFixed(6));
        document.getElementById('latitud').value = latNum;
        document.getElementById('longitud').value = lngNum;

        if (!mapa) return;
        if (!marcadorPin) {
            marcadorPin = L.marker([latNum, lngNum], { draggable: true }).addTo(mapa);
            marcadorPin.on('dragend', (e) => {
                const pos = e.target.getLatLng();
                fijarCoordenadas(pos.lat, pos.lng);
            });
        } else {
            marcadorPin.setLatLng([latNum, lngNum]);
        }
    }

    // Permitir edición manual de coordenadas si el admin las pega directo
    const inputLat = document.getElementById('latitud');
    const inputLng = document.getElementById('longitud');
    inputLat?.removeAttribute('readonly');
    inputLng?.removeAttribute('readonly');

    function sincronizarPinDesdeInputs() {
        const lat = parseFloat(inputLat.value);
        const lng = parseFloat(inputLng.value);
        if (Number.isFinite(lat) && Number.isFinite(lng) && mapa) {
            mapa.setView([lat, lng], 15);
            fijarCoordenadas(lat, lng);
        }
    }
    inputLat?.addEventListener('change', sincronizarPinDesdeInputs);
    inputLng?.addEventListener('change', sincronizarPinDesdeInputs);

    // Vista previa en vivo
    document.getElementById('nombre')?.addEventListener('input', (e) => {
        const prev = document.getElementById('prev-nombre');
        if (prev) prev.textContent = e.target.value.trim() || 'Nombre del Sector';
    });

    document.getElementById('municipio')?.addEventListener('change', (e) => {
        const mun = e.target.value;
        const prev = document.getElementById('prev-municipio');
        if (prev) prev.textContent = mun || 'Municipio seleccionado';

        const meta = MUNICIPIOS_META[mun];
        if (meta && mapa) {
            mapa.setView([meta.lat, meta.lng], 15);
            fijarCoordenadas(meta.lat, meta.lng);
        }
    });

    document.getElementById('categoria')?.addEventListener('change', (e) => {
        const texto = e.target.options[e.target.selectedIndex]?.text || 'Categoría';
        const prev = document.getElementById('prev-categoria');
        if (prev) prev.textContent = texto;
    });

    document.getElementById('descripcion')?.addEventListener('input', (e) => {
        const prev = document.getElementById('prev-descripcion');
        if (prev) {
            prev.textContent = e.target.value.trim()
                || 'Aquí se mostrará la descripción del sector público tal como la leerá el turista al tocar el pin...';
        }
    });

    document.getElementById('etiquetas')?.addEventListener('input', (e) => {
        const cont = document.getElementById('prev-tags');
        if (!cont) return;
        const lista = e.target.value.split(',').map(t => t.trim()).filter(Boolean);
        cont.innerHTML = lista.length
            ? lista.map(t => `<span class="preview-tag">${t}</span>`).join('')
            : '<span class="preview-tag">Vista panorámica</span>';
    });

    document.getElementById('imagenes')?.addEventListener('change', (e) => {
        const thumbs = document.getElementById('preview-thumbs');
        const prevImg = document.getElementById('prev-img');
        const prevSin = document.getElementById('prev-sin-imagen');
        if (!thumbs) return;

        thumbs.innerHTML = '';
        const files = Array.from(e.target.files || []);
        if (files.length > 0) {
            if (prevImg) {
                prevImg.src = URL.createObjectURL(files[0]);
                prevImg.style.display = 'block';
            }
            if (prevSin) prevSin.style.display = 'none';

            files.forEach(file => {
                const img = document.createElement('img');
                img.src = URL.createObjectURL(file);
                thumbs.appendChild(img);
            });
        }
    });

    async function subirImagenes(archivos) {
        if (!archivos || archivos.length === 0) return [];
        const formData = new FormData();
        archivos.forEach(file => formData.append('archivos', file));

        const res = await fetchAutenticado('/api/archivos/subir', {
            method: 'POST',
            body: formData
        });
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || 'Error al subir las imágenes');
        }
        return Array.isArray(data) ? data : [];
    }

    document.getElementById('form-nuevo-sector')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('button[type="submit"]');
        const spanBtn = btn?.querySelector('span');

        const nombre = document.getElementById('nombre').value.trim();
        const municipio = document.getElementById('municipio').value;
        const categoria = document.getElementById('categoria').value;
        const descripcion = document.getElementById('descripcion').value.trim();
        const latitud = parseFloat(document.getElementById('latitud').value);
        const longitud = parseFloat(document.getElementById('longitud').value);
        const etiquetas = document.getElementById('etiquetas').value
            .split(',').map(t => t.trim()).filter(Boolean);
        const archivos = Array.from(document.getElementById('imagenes')?.files || []);

        if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) {
            alert('Selecciona un punto en el minimapa o ingresa coordenadas GPS válidas.');
            return;
        }

        if (btn) btn.disabled = true;
        if (spanBtn) spanBtn.textContent = 'Subiendo fotos...';

        try {
            const urlsImagenes = await subirImagenes(archivos);

            if (spanBtn) spanBtn.textContent = 'Guardando sector...';

            const payload = {
                nombre,
                categoria,
                descripcion,
                municipio,
                lugarId: MUNICIPIOS_META[municipio]?.lugarId || '',
                coordenadas: {
                    latitud,
                    longitud
                },
                imagenes: urlsImagenes,
                etiquetas,
                activo: true
            };

            const res = await fetchAutenticado('/api/sectores', {
                method: 'POST',
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error || 'No se pudo registrar el sector público');
            }

            alert('Sector público guardado correctamente. Ya aparece en la app móvil.');
            window.location.href = '/admin/sectores';
        } catch (error) {
            console.error('Error guardando sector público:', error);
            if (!error?.notificado) {
                alert(error.message || 'Ocurrió un error al guardar el sector público.');
            }
        } finally {
            if (btn) btn.disabled = false;
            if (spanBtn) spanBtn.textContent = 'Guardar en el Mapa';
        }
    });
});