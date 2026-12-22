// static/custom/js/celiaquia.js
(function () {
  function getCookie(name) {
    const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    return match ? match[2] : null;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('expediente-form');
    const btnPreview = document.getElementById('btn-preview');
    if (!form || !btnPreview) return;

    const fileInput = form.elements.namedItem('excel_masivo');
    const proof = form.elements.namedItem('preview_token');
    const saveButton = form.querySelector('button[type="submit"]');
    const help = document.getElementById('preview-help');
    const errorEl = document.getElementById('preview-error');
    const headerRow = document.getElementById('preview-headers');
    const bodyRows = document.getElementById('preview-rows');
    const container = document.getElementById('preview-container');
    const instruction = 'Previsualizá el Excel seleccionado antes de guardar.';

    function resetPreview() {
      errorEl.textContent = '';
      headerRow.replaceChildren();
      bodyRows.replaceChildren();
      container.classList.add('d-none');
      if (proof) {
        proof.value = '';
        saveButton.disabled = true;
        help.textContent = instruction;
      }
    }

    fileInput.addEventListener('change', resetPreview);
    if (proof) {
      form.addEventListener('submit', (event) => {
        if (proof.value) return;
        event.preventDefault();
        errorEl.textContent = instruction;
      });
    }

    btnPreview.addEventListener('click', async () => {
      resetPreview();
      const archivo = fileInput.files[0];
      if (!archivo) {
        errorEl.textContent = 'Primero seleccioná un archivo Excel.';
        return;
      }
      if (!window.PREVIEW_URL) {
        errorEl.textContent = 'URL de previsualización no configurada.';
        return;
      }

      const originalText = btnPreview.textContent;
      btnPreview.disabled = true;
      btnPreview.textContent = 'Cargando…';

      const formData = new FormData();
      formData.append('excel_masivo', archivo);
      formData.append('limit', 'all');

      try {
        const response = await fetch(window.PREVIEW_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'X-CSRFToken': getCookie('csrftoken'),
            'Accept': 'application/json'
          },
          body: formData
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || data.error) {
          throw new Error(data?.error || `HTTP ${response.status}`);
        }
        if (fileInput.files[0] !== archivo) return;

        for (const name of data.headers) {
          const header = document.createElement('th');
          header.scope = 'col';
          header.textContent = name;
          headerRow.append(header);
        }
        for (const fila of data.rows) {
          const row = bodyRows.insertRow();
          for (const column of data.headers) {
            row.insertCell().textContent = fila[column] ?? '';
          }
        }
        container.classList.remove('d-none');
        if (proof && data.preview_token) {
          proof.value = data.preview_token;
          saveButton.disabled = false;
          help.textContent = 'Vista previa lista. Ya podés guardar.';
        }
      } catch (err) {
        if (fileInput.files[0] === archivo) {
          errorEl.textContent = 'Error al previsualizar: ' + err.message;
        }
      } finally {
        btnPreview.disabled = false;
        btnPreview.textContent = originalText;
      }
    });
  });
})();
