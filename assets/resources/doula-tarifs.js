import { defaults, tariffFields, frenchNumber, formatMetric, metrics, tariffs, timeParts, regulatory } from './doula-tarifs-model.js';

const tool = document.querySelector('[data-doula-tarifs]');
if (tool) {
  const controls = tariffFields.map(field => ({
    field, input: tool.querySelector('#calc-' + field.key),
    slider: tool.querySelector('#range-' + field.key), error: tool.querySelector('#error-' + field.key),
  }));
  const print = tool.querySelector('[data-print]');
  const reset = tool.querySelector('[data-reset]');
  const status = tool.querySelector('[data-status]');
  const summary = [...tool.querySelectorAll('[data-summary-metric]')];
  const chart = tool.querySelector('[data-chart]');

  function update(announce = false) {
    const result = tariffs(Object.fromEntries(controls.map(({field,input}) => [field.key,input.value])));
    const valid = !result.errors;
    for (const {field,input,slider,error} of controls) {
      const message = result.errors?.[field.key];
      input.setAttribute('aria-invalid', String(Boolean(message)));
      error.hidden = !message;
      error.textContent = message ?? '';
      if (valid) slider.value = result.values[field.key];
    }
    for (const [key,,type] of metrics) tool.querySelector('[data-metric="'+key+'"]').textContent = valid ? formatMetric(result[key],type) : '—';
    for (const value of summary) value.textContent = tool.querySelector('[data-metric="' + value.dataset.summaryMetric + '"]').textContent;
    for (const alert of tool.querySelectorAll('[data-threshold]')) alert.hidden = !valid || result.projected <= regulatory[alert.dataset.threshold];
    chart.hidden = !valid;
    if (valid) for (const [key] of timeParts) {
      chart.querySelector('[data-segment="'+key+'"]').style.flexGrow = result.values[key];
      chart.querySelector('[data-time="'+key+'"]').textContent = frenchNumber.format(result.values[key])+' min';
    }
    print.disabled = !valid;
    if (announce) status.textContent = valid ? 'Tarif minimum : ' + formatMetric(result.minimum,'money') : 'Corrige les champs signalés.';
  }

  for (const {input,slider} of controls) {
    input.addEventListener('input', () => update());
    input.addEventListener('change', () => update(true));
    slider.addEventListener('input', () => { input.value = frenchNumber.format(Number(slider.value)); update(); });
    slider.addEventListener('change', () => update(true));
  }
  reset.addEventListener('click', () => {
    for (const {field,input} of controls) input.value = frenchNumber.format(defaults[field.key]);
    update(true);
  });
  const datePrint = () => { tool.querySelector('[data-print-date]').textContent = new Intl.DateTimeFormat('fr-FR',{dateStyle:'long'}).format(new Date()); };
  window.addEventListener('beforeprint', datePrint);
  print.addEventListener('click', () => { datePrint(); window.print(); });
  for (const block of tool.querySelectorAll('[data-controls]')) block.disabled=false;
  reset.disabled=false;
  update();
}
