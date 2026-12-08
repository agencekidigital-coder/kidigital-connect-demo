/* Local image editing: no upload until the containing form is saved. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NaiteaImageCropper = api;
})(globalThis, function () {
  'use strict';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, Number.isFinite(Number(value)) ? Number(value) : min));
  function cropRect(width, height, ratio = 16 / 9, zoom = 1, x = 50, y = 50) {
    if (![width, height, ratio].every(v => Number.isFinite(v) && v > 0) || width * height > 40_000_000) throw Error('Image trop grande ou illisible.');
    const w = Math.min(width, height * ratio) / clamp(zoom, 1, 3), h = w / ratio;
    return [(width - w) * clamp(x, 0, 100) / 100, (height - h) * clamp(y, 0, 100) / 100, w, h];
  }
  function create({ host, ratio = 16 / 9, label = 'Recadrer la photo', transparent = false, maxEdge = 1600, allowRatio = false, isCurrent = () => true, onChange = () => {}, onError = () => {} }) {
    const document = host.ownerDocument, window = document.defaultView;
    const box = document.createElement('section'); box.className = 'naitea-image-cropper'; box.hidden = true;
    const title = document.createElement('h3'); title.textContent = label;
    const hint = document.createElement('p'); hint.textContent = 'Zoome et déplace la photo. Le résultat ci-dessous sera enregistré avec ton formulaire.';
    const canvas = document.createElement('canvas'); canvas.className = 'naitea-crop-preview'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Aperçu de la photo recadrée');
    if (ratio && ratio < 1) canvas.classList.add('is-portrait');
    const controls = document.createElement('div'); controls.className = 'naitea-crop-controls';
    const inputs = {};
    for (const [key, text, min, max, step, value] of [['zoom', 'Zoom', 1, 3, .05, 1], ['x', 'Position horizontale', 0, 100, 1, 50], ['y', 'Position verticale', 0, 100, 1, 50]]) {
      const field = document.createElement('label'), caption = document.createElement('span'), input = document.createElement('input');
      caption.textContent = text; input.type = 'range'; input.min = min; input.max = max; input.step = step; input.value = value; input.dataset.crop = key;
      field.append(caption, input); controls.append(field); inputs[key] = input;
      input.addEventListener('input', () => { draw(); schedule(); });
    }
    const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'btn secondary'; reset.textContent = 'Recentrer la photo';
    reset.addEventListener('click', () => { position(); draw(); schedule(); });
    box.append(title, hint, canvas, controls, reset); host.append(box);
    let chosenRatio=ratio;
    if(allowRatio){const field=document.createElement('label'),select=document.createElement('select');field.textContent='Proportions du recadrage';select.dataset.cropRatio='';for(const [v,t] of [['','Originales'],['3','Rectangle large'],['2','Rectangle'],['1','Carré']]){const o=document.createElement('option');o.value=v;o.textContent=t;select.append(o);}field.append(select);controls.prepend(field);select.addEventListener('change',()=>{chosenRatio=select.value?Number(select.value):null;if(image){position();draw();schedule();}});}
    if(transparent)canvas.classList.add('is-transparent');
    let image = null, sourceURL = '', revision = 0, timer = null, disposed = false;
    const current = n => !disposed && n === revision && host.isConnected && isCurrent();
    const position = () => { inputs.zoom.value = 1; inputs.x.value = 50; inputs.y.value = 50; };
    function rect() { return cropRect(image.naturalWidth, image.naturalHeight, chosenRatio||image.naturalWidth/image.naturalHeight, ...['zoom', 'x', 'y'].map(k => Number(inputs[k].value))); }
    function draw() {
      if (!image) return;
      const r = rect(), scale = Math.min(1, 760 / Math.max(r[2], r[3]));
      canvas.width = Math.max(1, Math.round(r[2] * scale)); canvas.height = Math.max(1, Math.round(r[3] * scale));
      const ctx = canvas.getContext('2d'); if (!ctx) throw Error('Recadrage indisponible.');
      if(!transparent){ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);}else ctx.clearRect(0,0,canvas.width,canvas.height); ctx.drawImage(image, ...r, 0, 0, canvas.width, canvas.height);
    }
    async function encode(n) {
      if (!current(n) || !image) return;
      try {
        const r = rect(), scale = Math.min(1, Math.min(2400,maxEdge) / Math.max(r[2], r[3])), output = document.createElement('canvas');
        output.width = Math.max(1, Math.round(r[2] * scale)); output.height = Math.max(1, Math.round(r[3] * scale));
        const ctx = output.getContext('2d'); if (!ctx) throw Error('Recadrage indisponible.');
        if(!transparent){ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, output.width, output.height);}else ctx.clearRect(0,0,output.width,output.height); ctx.drawImage(image, ...r, 0, 0, output.width, output.height);
        for (const quality of [.86, .72, .58, .42]) {
          const blob = await new Promise(resolve => output.toBlob(resolve, transparent?'image/png':'image/jpeg', quality));
          if (!current(n)) return;
          if (blob?.type === (transparent?'image/png':'image/jpeg') && blob.size && blob.size <= 1_100_000) { onChange(blob, { pending: false,width:output.width,height:output.height }); return; }
        }
        throw Error('Cette photo reste trop volumineuse. Choisis une autre image.');
      } catch (error) { if (current(n)) { onChange(null, { pending: false }); onError(error); } }
    }
    function schedule() {
      const n = ++revision; window.clearTimeout(timer); onChange(null, { pending: true });
      timer = window.setTimeout(() => encode(n), 100);
    }
    function clear() {
      revision++; window.clearTimeout(timer); if (sourceURL) window.URL.revokeObjectURL(sourceURL);
      sourceURL = ''; image = null; box.hidden = true; canvas.width = canvas.height = 1;
    }
    async function setSource(file) {
      if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 12 * 1024 * 1024) throw Error('Choisis une image JPG, PNG ou WebP de 12 Mo maximum.');
      clear(); const n = revision, url = window.URL.createObjectURL(file), next = new window.Image(); sourceURL = url;
      onChange(null, { pending: true });
      try {
        await new Promise((resolve, reject) => { next.onload = resolve; next.onerror = () => reject(Error('Image illisible.')); next.src = url; });
        if (!current(n)) return;
        cropRect(next.naturalWidth, next.naturalHeight, chosenRatio||next.naturalWidth/next.naturalHeight); image = next; position(); box.hidden = false; draw();
        await encode(n);
      } catch (error) { if (current(n)) { clear(); onChange(null, { pending: false }); throw error; } }
    }
    return { host, setSource, clear, dispose() { clear(); disposed = true; box.remove(); } };
  }
  return { cropRect, create };
});
