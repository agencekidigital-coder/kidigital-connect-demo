import { defaults, groups, frenchNumber, formatMetric, metrics, tariffs, timeParts, regulatory } from '../assets/resources/doula-tarifs-model.js';

export function renderDoulaTarifs() {
  const result=tariffs(defaults);
  const primaryMetrics = metrics.filter(([key]) => key === 'minimum' || key === 'commercial');
  const otherMetrics = metrics.filter(metric => !primaryMetrics.includes(metric));
  const fields=groups.map(({title,note,fields})=>`<fieldset disabled data-controls><legend>${title}</legend><p>${note}</p>
    ${fields.map(f=>`<div class="revenue-control"><label for="calc-${f.key}">${f.label} ${f.unit ? '('+f.unit+')' : ''}</label>
    <div class="revenue-inputs"><input id="range-${f.key}" aria-label="Curseur : ${f.label}" type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.initial}">
    <div class="revenue-value"><input id="calc-${f.key}" type="text" inputmode="${f.integer?'numeric':'decimal'}" maxlength="20" value="${frenchNumber.format(f.initial)}" aria-describedby="error-${f.key}" autocomplete="off"></div></div>
    <p id="error-${f.key}" class="revenue-error" hidden></p></div>`).join('')}</fieldset>`).join('');
  return `<section class="revenue-tool tariff-tool" id="outil" data-doula-tarifs aria-labelledby="titre-tarifs">
    <h2 id="titre-tarifs">Calcule le tarif de tes accompagnements</h2>
    <noscript><p>Active JavaScript pour modifier le scénario de référence.</p></noscript>
    <p class="tariff-print-date"><strong>Naïtéa</strong> · Date du calcul : <span data-print-date></span></p>
    <div class="revenue-layout"><div class="tariff-fields" role="region" aria-label="Paramètres du calculateur" tabindex="0">${fields}
    <button type="button" class="button button-outline" data-reset disabled>Réinitialiser</button></div>
    <div class="revenue-results" id="resultats-tarifs" role="region" aria-labelledby="titre-resultats-tarifs" tabindex="0"><h3 id="titre-resultats-tarifs">Ton estimation</h3><dl>
    ${[...primaryMetrics, ...otherMetrics].map(([key,label,type])=>`<div${key==='minimum'?' class="revenue-highlight tariff-primary"':''}><dt>${label}</dt><dd data-metric="${key}">${formatMetric(result[key],type)}</dd></div>`).join('')}
    </dl><p>Projection indicative : toutes les prestations ont la durée et les frais indiqués et occupent les heures vendues, au tarif minimum.</p>
    <div class="revenue-chart" data-chart><h4>Temps réel consacré à la prestation</h4>
    <div class="tariff-timebar" aria-hidden="true">${timeParts.map(([key])=>`<span data-segment="${key}" style="flex-grow:${defaults[key]}"></span>`).join('')}</div>
    <ul class="tariff-legend">${timeParts.map(([key,label])=>`<li><span class="tariff-dot" aria-hidden="true"></span>${label} <strong data-time="${key}">${defaults[key]} min</strong></li>`).join('')}</ul></div>
    ${[['vatBase','Seuil de base de franchise de TVA'],['vatUpper','Seuil majoré de franchise de TVA'],['micro','Seuil de référence du régime micro']].map(([key,label])=>`<p class="revenue-alert" data-threshold="${key}" hidden>${label} (${formatMetric(regulatory[key],'money')}) dépassé dans cette projection. Vérifie les conditions applicables à ton activité et ton historique.</p>`).join('')}
    <p>Références 2026. Estimation HT, avant impôt sur le revenu. Les seuils s’apprécient selon ta situation.</p>
    <button type="button" class="button" data-print disabled>Imprimer ou enregistrer en PDF</button>
    <p class="revenue-print-help">Choisis « Enregistrer au format PDF » dans la fenêtre d’impression.</p>
    <p class="revenue-assistive" role="status" data-status></p>
    <div class="tariff-print-date"><p>Sources réglementaires 2026</p><ul>${regulatory.sources.slice(0,5).map(([label,url])=>`<li><a href="${url}">${label}</a></li>`).join('')}</ul><p><a href="https://naitea.fr/ressources">Boîte à outils gratuite Naïtéa</a></p></div>
    </div></div>
    <aside class="tariff-mobile-summary" aria-label="Résultats du calculateur">
      <dl>${primaryMetrics.map(([key,,type])=>`<div><dt>${key === 'minimum' ? 'Minimum HT' : 'Indicatif HT'}</dt>
        <dd data-summary-metric="${key}">${formatMetric(result[key],type)}</dd></div>`).join('')}</dl>
      <a href="#resultats-tarifs" aria-label="Voir le détail de ton estimation">Détail <span aria-hidden="true">↓</span></a>
    </aside></section>`;
}
