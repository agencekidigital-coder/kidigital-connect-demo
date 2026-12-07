import { fields, frenchNumber, formatMoney, metrics, regulatory, simulate } from '../assets/resources/doula-revenue-model.js';

export function renderDoulaRevenue() {
  const example = simulate(Object.fromEntries(fields.map(field => [field.key,field.initial])));
  const controls = fields.map(({ key, label, unit, initial, slider, integer, min = 0, step = integer ? 1 : 0.01 }) => `
    <div class="revenue-control">
      <label for="calc-${key}">${label}</label>
      <div class="revenue-inputs">
        <input id="range-${key}" aria-label="Curseur : ${label}" type="range" min="${min}" max="${slider}" step="${step}" value="${initial}">
        <div class="revenue-value"><input type="text" inputmode="${integer ? 'numeric' : 'decimal'}" id="calc-${key}"
          maxlength="20" value="${frenchNumber.format(initial)}" aria-describedby="error-${key}" autocomplete="off">${unit ? `<span aria-hidden="true">${unit}</span>` : ''}</div>
      </div>
      <p class="revenue-error" id="error-${key}" hidden></p>
    </div>`).join('');
  const summary = new Set(['activeMonth','annual','annualIncome','averageIncome','required','gap']);
  const rows = metrics.map(([key,label]) => `<div${summary.has(key) ? ' class="revenue-highlight"' : ''}>
    <dt>${label}</dt><dd data-metric="${key}">${formatMoney(example[key])}</dd></div>`).join('');
  const bars = [['individual','Rendez-vous'],['collective','Ateliers'],['other','Autres recettes']]
    .map(([key,label]) => `<div class="revenue-bar"><label for="share-${key}">${label}</label>
      <progress id="share-${key}" data-share="${key}" max="100" value="${example[key]/example.activeMonth*100}"></progress>
      <span>${formatMoney(example[key])}</span></div>`).join('');
  return `<section class="revenue-tool" id="outil" data-doula-revenue aria-labelledby="titre-simulation">
    <h2 id="titre-simulation">Calcule ton revenu de doula</h2>
    <p>Les montants sont calculés dans ton navigateur. Aucune inscription et aucun enregistrement des valeurs.</p>
    <noscript><p>Active JavaScript pour modifier le scénario. L’exemple chiffré et la méthode restent lisibles ci-dessous.</p></noscript>
    <div class="revenue-layout">
      <fieldset data-controls disabled><legend>Ton scénario</legend>${controls}
        <button type="button" class="button button-outline" data-reset>Réinitialiser</button>
      </fieldset>
      <div class="revenue-results">
        <h3>Résultats de la simulation</h3>
        <dl>${rows}</dl>
        <div class="revenue-chart" data-chart><h4>Répartition des recettes mensuelles</h4>${bars}</div>
        <p data-threshold="vatBase" class="revenue-alert" hidden>Ton CA dépasse le seuil de base de franchise de TVA (${formatMoney(regulatory.vatBase)}). Le maintien ou la sortie de franchise dépend aussi de ton historique.</p>
        <p data-threshold="vatUpper" class="revenue-alert" hidden>Ton CA dépasse le seuil majoré de franchise de TVA (${formatMoney(regulatory.vatUpper)}). Vérifie les règles d’assujettissement à partir de la date de dépassement.</p>
        <p data-threshold="micro" class="revenue-alert" hidden>Ton CA dépasse le seuil de référence du régime micro (${formatMoney(regulatory.micro)}). Une année simulée ne suffit pas à déterminer si tu dois changer de régime.</p>
        <button type="button" class="button" data-print disabled>Imprimer ou enregistrer en PDF</button>
        <p class="revenue-print-help">Pour obtenir un PDF, choisis « Enregistrer au format PDF » dans la fenêtre d’impression.</p>
        <p class="revenue-assistive" role="status" data-status></p>
      </div>
    </div>
  </section>`;
}
