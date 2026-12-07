import { fields, frenchNumber, formatMoney, simulate } from './doula-revenue-model.js';

const tool = document.querySelector('[data-doula-revenue]');
if (tool) {
  const controls = fields.map(field => ({
    field, input: tool.querySelector('#calc-' + field.key),
    slider: tool.querySelector('#range-' + field.key),
    error: tool.querySelector('#error-' + field.key),
  }));
  const resultRows = [...tool.querySelectorAll('[data-metric]')];
  const chart = tool.querySelector('[data-chart]');
  const bars = [...chart.querySelectorAll('progress')];
  const status = tool.querySelector('[data-status]');
  const print = tool.querySelector('[data-print]');
  const reset = tool.querySelector('[data-reset]');

  function update(announce = false) {
    const result = simulate(Object.fromEntries(controls.map(({field,input}) => [field.key,input.value])));
    for (const {field,input,slider,error} of controls) {
      const message = result.errors?.[field.key];
      input.setAttribute('aria-invalid', String(Boolean(message)));
      error.hidden = !message;
      error.textContent = message ?? '';
      if (result.values) {
        const value = result.values[field.key];
        slider.max = Math.max(field.slider,value);
        slider.value = value;
      }
    }
    const valid = !result.errors;
    for (const row of resultRows) row.textContent = valid ? formatMoney(result[row.dataset.metric]) : '—';
    for (const alert of tool.querySelectorAll('[data-threshold]')) {
      alert.hidden = !valid || !result.thresholds[alert.dataset.threshold] ||
        (alert.dataset.threshold === 'vatBase' && result.thresholds.vatUpper);
    }
    chart.hidden = !valid || result.activeMonth === 0;
    for (const bar of bars) {
      bar.value = valid && result.activeMonth > 0 ? result[bar.dataset.share] / result.activeMonth * 100 : 0;
      bar.nextElementSibling.textContent = valid ? formatMoney(result[bar.dataset.share]) : '—';
    }
    print.disabled = !valid;
    tool.toggleAttribute('data-deficit', valid && result.averageIncome < 0);
    if (announce) status.textContent = valid
      ? 'Revenu mensuel moyen estimé : ' + formatMoney(result.averageIncome)
      : 'Corrige les champs signalés pour afficher une estimation.';
  }

  for (const {field,input,slider} of controls) {
    input.addEventListener('input', () => {
      const number = Number(input.value.replace(/[ \u00a0\u202f]/g, '').replace(',', '.'));
      if (input.value.trim() && Number.isFinite(number) && number >= (field.min ?? 0) && number <= field.max) {
        slider.max = Math.max(field.slider,number);
        slider.value = number;
      }
      update();
    });
    input.addEventListener('change', () => update(true));
    slider.addEventListener('input', () => {
      input.value = frenchNumber.format(Number(slider.value));
      update();
    });
    slider.addEventListener('change', () => update(true));
  }
  print.addEventListener('click', () => window.print());
  reset.addEventListener('click', () => {
    for (const {field,input,slider} of controls) {
      input.value = frenchNumber.format(field.initial);
      slider.max = field.slider;
      slider.value = field.initial;
    }
    update(true);
  });
  tool.querySelector('[data-controls]').disabled = false;
  update();
}
