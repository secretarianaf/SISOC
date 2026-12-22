const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function visor(textareas = [], selectores = []) {
    const handlers = {};
    let reloads = 0;
    class Element {
        constructor(archivo) { this.archivo = archivo; }
        closest() { return this.archivo; }
    }
    const document = {
        visibilityState: 'visible',
        addEventListener(name, callback) { handlers[name] = callback; },
        querySelectorAll(query) {
            if (query === 'textarea[name="observaciones"]') return textareas;
            return query === '.js-documento-estado' ? selectores : [];
        },
    };
    const window = {
        location: { reload() { reloads++; } },
        addEventListener(name, callback) { handlers[name] = callback; },
    };
    const source = fs.readFileSync(path.join(__dirname, '../../rendicioncuentasmensual/static/custom/js/rendicioncuentasmensual_detail.js'), 'utf8');
    vm.runInNewContext(source, { document, window, Element });
    return { handlers, document, Element, reloads: () => reloads };
}

test('volver al detalle después de abrir un archivo refresca una sola vez', () => {
    const view = visor();
    view.handlers.click({ target: new view.Element(true) });
    view.document.visibilityState = 'hidden';
    view.handlers.visibilitychange();
    assert.equal(view.reloads(), 0);
    view.document.visibilityState = 'visible';
    view.handlers.visibilitychange();
    view.handlers.focus();
    assert.equal(view.reloads(), 1);
});

test('recuperar el foco sin abrir documentos conserva el formulario', () => {
    const view = visor();
    view.handlers.click({ target: new view.Element(false) });
    view.handlers.focus();
    assert.equal(view.reloads(), 0);
});

test('abrir un archivo en segundo plano no refresca en el próximo foco', () => {
    const view = visor();
    view.handlers.click({ target: new view.Element(true) });
    view.handlers.focus();
    assert.equal(view.reloads(), 0);
});

test('volver del visor con una observación sin guardar posterga el refresco', () => {
    const textarea = { value: 'Falta la firma' };
    const view = visor([textarea]);
    view.handlers.click({ target: new view.Element(true) });
    view.handlers.blur();
    view.handlers.focus();
    assert.equal(view.reloads(), 0);
    textarea.value = '';
    view.handlers.blur();
    view.handlers.focus();
    assert.equal(view.reloads(), 1);
});

test('volver del visor con un estado elegido sin guardar posterga el refresco', () => {
    const selector = { value: 'validado' };
    const view = visor([], [selector]);
    view.handlers.click({ target: new view.Element(true) });
    view.handlers.blur();
    view.handlers.focus();
    assert.equal(view.reloads(), 0);
    selector.value = '';
    view.handlers.blur();
    view.handlers.focus();
    assert.equal(view.reloads(), 1);
});

test('la revisión muestra la observación anterior sin abrir el editor', () => {
    const view = visor();
    const visibility = new Map();
    const editor = { classList: { toggle(name, hidden) { visibility.set('editor:' + name, hidden); } } };
    const input = { value: '', parentElement: editor };
    const row = { classList: { toggle(name, hidden) { visibility.set('row:' + name, hidden); } } };
    const selector = { value: '', dataset: { documentoId: '1' }, addEventListener() {} };
    const elements = {
        'observaciones-1': input,
        'observaciones-row-1': row,
        'observaciones-display-1': {},
    };
    view.document.getElementById = (id) => elements[id] || null;
    view.document.querySelectorAll = (query) => query === '.js-documento-estado' ? [selector] : [];
    view.handlers.DOMContentLoaded();
    assert.equal(visibility.get('row:d-none'), false);
    assert.equal(visibility.get('editor:d-none'), true);
});

test('volver del visor con la revisión ya guardada refresca la lectura', () => {
    const selector = { value: 'subsanar', dataset: { estadoGuardado: 'subsanar' } };
    const textarea = { value: 'Falta la firma ', dataset: { observacionesGuardadas: 'Falta la firma' } };
    const view = visor([textarea], [selector]);
    view.handlers.click({ target: new view.Element(true) });
    view.handlers.blur();
    view.handlers.focus();
    assert.equal(view.reloads(), 1);
});

test('volver del visor con una revisión guardada pero cambiada posterga el refresco', () => {
    const selector = { value: 'subsanar', dataset: { estadoGuardado: 'validado' } };
    const view = visor([], [selector]);
    view.handlers.click({ target: new view.Element(true) });
    view.handlers.blur();
    view.handlers.focus();
    assert.equal(view.reloads(), 0);
});

function filaRevision() {
    const nodo = () => ({ classList: { toggle() {}, add() {}, remove() {} } });
    const celda = {
        children: [],
        get firstChild() { return this.children[0] || null; },
        insertBefore(child) { this.children.unshift(child); },
    };
    const textarea = { value: 'Falta la firma', dataset: {}, parentElement: nodo() };
    const fila = { ...nodo(), querySelector: () => celda };
    const estado = { innerHTML: '' };
    const feedback = { textContent: '', className: '', classList: { add(name) { feedback.className += ' ' + name; } } };
    return { celda, textarea, fila, estado, feedback };
}

test('guardar una revisión actualiza la fila sin recargar y deja el borrador editable', async () => {
    const view = visor();
    let submit;
    let request;
    const form = { addEventListener(event, callback) { if (event === 'submit') submit = callback; } };
    const selector = { value: 'subsanar', dataset: { documentoId: '1' }, addEventListener() {} };
    const dom = filaRevision();
    const elements = {
        'revision-documento-1': form,
        'observaciones-1': dom.textarea,
        'observaciones-row-1': dom.fila,
        'estado-cell-1': dom.estado,
        'revision-feedback': dom.feedback,
    };
    view.document.getElementById = (id) => elements[id] || dom.celda.children.find((child) => child.id === id) || null;
    view.document.createElement = () => ({
        id: '', className: '', innerHTML: '',
        set textContent(value) { this.innerHTML = String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); },
    });
    view.document.querySelectorAll = (query) => query === '.js-documento-estado' ? [selector] : [];
    const source = fs.readFileSync(path.join(__dirname, '../../rendicioncuentasmensual/static/custom/js/rendicioncuentasmensual_detail.js'), 'utf8');
    vm.runInNewContext(source, {
        document: view.document,
        window: { location: { href: '/rendicion/1/', reload() { request.reloaded = true; } }, addEventListener() {} },
        Element: view.Element,
        FormData: class extends Map { constructor() { super(); } },
        fetch(url, options) {
            request = { url, options, reloaded: false };
            return Promise.resolve({
                ok: true,
                json: async () => ({
                    message: 'Selección guardada. Se confirmará al finalizar la revisión.',
                    documento: { estado_visual: 'subsanar', estado_visual_display: 'A Subsanar', observaciones: 'Falta la firma' },
                }),
            });
        },
    });
    view.handlers.DOMContentLoaded();
    submit({ preventDefault() {} });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(request.options.body.get('estado'), 'subsanar');
    assert.equal(request.options.body.get('observaciones'), 'Falta la firma');
    assert.equal(request.reloaded, false);
    assert.equal(dom.estado.innerHTML, '<span class="badge-validacion no-validado">A Subsanar</span>');
    assert.equal(dom.celda.children[0].id, 'observaciones-display-1');
    assert.equal(dom.celda.children[0].innerHTML, '<strong>Observaciones:</strong> Falta la firma');
    assert.equal(selector.dataset.estadoGuardado, 'subsanar');
    assert.equal(dom.textarea.dataset.observacionesGuardadas, 'Falta la firma');
    assert.equal(dom.textarea.value, 'Falta la firma');
    assert.equal(dom.feedback.textContent, 'Selección guardada. Se confirmará al finalizar la revisión.');
    assert.match(dom.feedback.className, /alert-success/);
    assert.notEqual(selector.disabled, true);
});

test('guardar una revisión envía la selección por POST sin recargar', async () => {
    const view = visor();
    let submit;
    let request;
    const form = { addEventListener(event, callback) { if (event === 'submit') submit = callback; } };
    const selector = { value: 'validado', dataset: { documentoId: '1' }, addEventListener() {} };
    const elements = { 'revision-documento-1': form };
    view.document.getElementById = (id) => elements[id] || null;
    view.document.querySelectorAll = (query) => query === '.js-documento-estado' ? [selector] : [];
    const source = fs.readFileSync(path.join(__dirname, '../../rendicioncuentasmensual/static/custom/js/rendicioncuentasmensual_detail.js'), 'utf8');
    vm.runInNewContext(source, {
        document: view.document,
        window: { location: { href: '/rendicion/1/', reload() { request.reloaded = true; } }, addEventListener() {} },
        Element: view.Element,
        FormData: class extends Map { constructor() { super(); } },
        fetch(url, options) {
            request = { url, options, reloaded: false };
            return Promise.resolve({ ok: true, json: async () => ({ message: 'Guardado' }) });
        },
    });
    view.handlers.DOMContentLoaded();
    let prevented = false;
    submit({ preventDefault() { prevented = true; } });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(prevented, true);
    assert.equal(request.url, '/rendicion/1/');
    assert.equal(request.options.method, 'POST');
    assert.equal(request.options.body.get('estado'), 'validado');
    assert.equal(request.reloaded, false);
    assert.equal(selector.dataset.estadoGuardado, 'validado');
    assert.notEqual(selector.disabled, true);
});

test('categoría filtra actividades y conserva la selección al editar', () => {
    const callbacks = {};
    const category = { value: 'Salud', addEventListener(event, callback) { callbacks[event] = callback; } };
    const activity = {
        value: '2', options: [],
        replaceChildren(...options) { this.options = options; this.value = ''; },
        add(option) { this.options.push(option); if (option.selected) this.value = option.value; },
    };
    const options = { textContent: JSON.stringify([
        { id: 1, categoria: 'Arte', actividad: 'Dibujo' },
        { id: 2, categoria: 'Salud', actividad: 'Yoga' },
    ]) };
    const source = fs.readFileSync(path.join(__dirname, '../../comedores/templates/comedor/actividad_espacio_pwa_form.html'), 'utf8');
    const script = source.match(/<script nonce="[^"]*">([\s\S]*?)<\/script>/)[1];
    vm.runInNewContext(script, {
        document: { getElementById(id) { return { id_categoria: category, id_catalogo_actividad: activity, 'activity-options': options }[id] || null; } },
        Option: function (text, value, defaultSelected, selected) { Object.assign(this, { text, value, selected }); },
    });
    assert.deepEqual(activity.options.map((option) => option.text), ['Seleccionar', 'Yoga']);
    assert.equal(activity.value, '2');
    category.value = 'Arte';
    callbacks.change();
    assert.deepEqual(activity.options.map((option) => option.text), ['Seleccionar', 'Dibujo']);
    assert.equal(activity.value, '');
    category.value = '';
    callbacks.change();
    assert.equal(activity.disabled, true);
});
