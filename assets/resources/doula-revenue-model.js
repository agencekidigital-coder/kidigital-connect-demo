const official = 'https://entreprendre.service-public.gouv.fr/vosdroits/';

export const regulatory = Object.freeze({
  checkedOn: '2026-12-07',
  contributions: 25.6,
  training: 0.2,
  micro: 83600,
  vatBase: 37500,
  vatUpper: 41250,
  sources: [
    ['Cotisations micro-entrepreneur', official + 'F36232'],
    ['Contribution à la formation professionnelle', official + 'F23459'],
    ['Régime fiscal de la micro-entreprise', official + 'F23267'],
    ['Dépassement du seuil micro', official + 'F32353'],
    ['Franchise en base de TVA', official + 'F21746'],
    ['Urssaf', 'https://www.urssaf.fr/'],
  ],
});

// Slider limits are ergonomic. The text fields accept higher values for special scenarios.
export const fields = [
  { key: 'sessions', label: 'Rendez-vous individuels par mois travaillé', initial: 20, slider: 100, max: 10000, integer: true },
  { key: 'sessionPrice', label: 'Tarif HT par rendez-vous', unit: '€', initial: 75, slider: 250, max: 1000000 },
  { key: 'workshops', label: 'Ateliers par mois travaillé', initial: 4, slider: 30, max: 10000, integer: true },
  { key: 'attendees', label: 'Participantes payantes par atelier', initial: 6, slider: 50, max: 10000 },
  { key: 'attendeePrice', label: 'Tarif HT par participante', unit: '€', initial: 25, slider: 150, max: 1000000 },
  { key: 'other', label: 'Autres recettes du mois travaillé de même catégorie', unit: '€ HT', initial: 0, slider: 2000, max: 1000000 },
  { key: 'months', label: 'Mois travaillés dans l’année', initial: 11, min: 1, slider: 12, max: 12, integer: true },
  { key: 'expenses', label: 'Dépenses professionnelles mensuelles moyennes sur 12 mois', unit: '€', initial: 200, slider: 3000, max: 1000000 },
  { key: 'socialRate', label: 'Taux de cotisations sociales', unit: '%', initial: regulatory.contributions, slider: 99.99, max: 99.99, step: 0.01 },
  { key: 'trainingRate', label: 'Taux de contribution à la formation (CFP)', unit: '%', initial: regulatory.training, slider: 99.99, max: 99.99, step: 0.01 },
  { key: 'goal', label: 'Objectif de revenu mensuel moyen avant impôt', unit: '€', initial: 1500, slider: 6000, max: 1000000 },
];

export const frenchNumber = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
export const formatMoney = amount => euros.format(amount);

export function readValue(raw, field) {
  const clean = String(raw ?? '').trim().replace(/[ \u00a0\u202f]/g, '');
  if (!clean) return { error: 'Renseigne une valeur. Saisis 0 si le montant est nul.' };
  if (!/^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(clean)) return { error: 'Saisis un nombre positif ou nul, avec deux décimales au maximum.' };
  const value = Number(clean.replace(',', '.'));
  if (!Number.isFinite(value) || value < (field.min ?? 0) || value > field.max) {
    return { error: `Saisis une valeur entre ${frenchNumber.format(field.min ?? 0)} et ${frenchNumber.format(field.max)}.` };
  }
  if (field.integer && !Number.isInteger(value)) return { error: 'Saisis un nombre entier.' };
  return { value };
}

export function simulate(raw) {
  const values = {};
  const errors = {};
  for (const field of fields) {
    const {value,error} = readValue(raw[field.key], field);
    if (error) errors[field.key] = error;
    else values[field.key] = value;
  }
  const totalRate = values.socialRate + values.trainingRate;
  if (totalRate >= 100) {
    const message = 'Le total des cotisations et de la CFP doit rester inférieur à 100 %.';
    errors.socialRate = message;
    errors.trainingRate = message;
  }
  if (Object.keys(errors).length) return { errors };
  const { sessions, sessionPrice, workshops, attendees, attendeePrice, other, months, expenses, goal, socialRate, trainingRate } = values;
  const individual = sessions * sessionPrice;
  const collective = workshops * attendees * attendeePrice;
  const activeMonth = individual + collective + other;
  const annual = activeMonth * months;
  const contributions = annual * socialRate / 100;
  const training = annual * trainingRate / 100;
  const annualExpenses = expenses * 12;
  const annualIncome = annual - contributions - training - annualExpenses;
  const averageIncome = annualIncome / 12;
  return { values, individual, collective, other, activeMonth, annual, contributions, training,
    deductions: contributions + training, annualExpenses, annualIncome, averageIncome,
    required: (goal * 12 + annualExpenses) / (months * (1 - totalRate / 100)),
    gap: averageIncome - goal,
    thresholds: { micro: annual > regulatory.micro, vatBase: annual > regulatory.vatBase, vatUpper: annual > regulatory.vatUpper } };
}

export const metrics = [
  ['individual', 'Rendez-vous individuels par mois travaillé'],
  ['collective', 'Ateliers par mois travaillé'],
  ['other', 'Autres recettes par mois travaillé'],
  ['activeMonth', 'Chiffre d’affaires HT par mois travaillé'],
  ['annual', 'Chiffre d’affaires HT annuel'],
  ['contributions', 'Cotisations sociales annuelles'],
  ['training', 'Contribution à la formation annuelle'],
  ['deductions', 'Prélèvements annuels totaux'],
  ['annualExpenses', 'Dépenses professionnelles annuelles'],
  ['annualIncome', 'Revenu disponible annuel avant impôt'],
  ['averageIncome', 'Revenu mensuel moyen sur 12 mois'],
  ['required', 'CA HT par mois travaillé pour atteindre ton objectif'],
  ['gap', 'Écart mensuel avec l’objectif'],
];
