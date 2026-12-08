import { frenchNumber, formatMoney, regulatory, readValue } from './doula-revenue-model.js';
export { frenchNumber, formatMoney, regulatory };

export const groups = [
  ['Tes objectifs financiers', [
    ['income', 'Revenu mensuel souhaité avant impôt', '€', 1500, 10000],
    ['fixed', 'Charges fixes mensuelles', '€', 200, 5000],
    ['social', 'Cotisations sociales', '%', regulatory.contributions, 99.99],
    ['training', 'Contribution à la formation professionnelle', '%', regulatory.training, 99.99],
  ], 'Les taux préremplis correspondent à la micro-BNC non réglementée en 2026. Adapte-les à ton statut.'],
  ['Ton organisation', [
    ['weekly', 'Temps de travail hebdomadaire', 'h', 30, 168, 0.01],
    ['weeks', 'Semaines travaillées par an', '', 46, 52, 1, true],
    ['share', 'Part du temps consacrée aux prestations et tâches associées', '%', 70, 100, 0.01],
  ], 'Prévois du temps pour ton administratif général, ta communication, ta formation et les périodes sans réservation. Compte la préparation, les déplacements et le suivi directement associés aux prestations vendues.'],
  ['Ton accompagnement', [
    ['family', 'Temps passé avec la famille', 'min', 90, 1440, 0, true],
    ['travel', 'Déplacements aller-retour', 'min', 30, 1440, 0, true],
    ['prep', 'Préparation et suivi', 'min', 15, 1440, 0, true],
    ['direct', 'Frais directs supplémentaires', '€', 5, 2000],
  ], 'Renseigne uniquement les frais directs qui ne sont pas déjà inclus dans tes charges fixes.'],
  ['Majoration de sécurité facultative', [
    ['buffer', 'Majoration du tarif minimum', '%', 0, 30],
  ], 'Cette majoration ne correspond pas à un taux de marge comptable.'],
].map(([title, rows, note]) => ({ title, note, fields: rows.map(([key,label,unit,initial,max,min=0,integer=false]) =>
  ({key,label,unit,initial,max,min,integer,slider:max,step:integer?1:.01})) }));
export const tariffFields = groups.flatMap(group => group.fields);
export const defaults = Object.fromEntries(tariffFields.map(field => [field.key,field.initial]));
export const timeParts = [['family','Avec la famille'],['travel','Déplacements'],['prep','Préparation et suivi']];
export const metrics = [
  ['annual','Objectif de CA annuel HT hors frais directs','money'],
  ['hours','Heures annuelles consacrées aux prestations','hours'],
  ['hourly','Taux horaire minimum estimé HT','money'],
  ['minutes','Temps réel par accompagnement','duration'],
  ['minimum','Tarif minimum estimé HT','money'],
  ['commercial','Tarif commercial indicatif HT','money'],
  ['projected','CA annuel total théorique HT','money'],
];
export function formatMetric(value,type) {
  if(type==='hours') return frenchNumber.format(value)+' h';
  if(type==='duration') return Math.floor(value/60)+' h '+String(value%60).padStart(2,'0');
  return formatMoney(value);
}

export function tariffs(raw) {
  const values = {}, errors = {};
  for (const field of tariffFields) {
    const {value,error} = readValue(raw[field.key],field);
    if(error) errors[field.key]=error;
    else values[field.key]=value;
  }
  if(Object.keys(errors).length) return {errors};
  const {income,fixed,social,training,weekly,weeks,share,family,travel,prep,direct,buffer}=values;
  const rate=(social+training)/100;
  const minutes=family+travel+prep;
  if(rate>=1) errors.social='Le total des prélèvements doit être inférieur à 100 %.';
  if(minutes<=0) errors.family='Renseigne un temps total de prestation supérieur à zéro.';
  if(Object.keys(errors).length) return {errors};
  const annual=(income+fixed)*12/(1-rate);
  const hours=weekly*weeks*share/100;
  const hourly=annual/hours;
  const minimum=hourly*minutes/60+direct/(1-rate);
  const marked=minimum*(1+buffer/100);
  const multiple=marked/5;
  const nearest=Math.round(multiple);
  const commercial=(Math.abs(multiple-nearest)<=Number.EPSILON*Math.max(1,multiple)*4?nearest:Math.ceil(multiple))*5;
  const projected=hours/(minutes/60)*minimum;
  if(![annual,hours,hourly,minimum,commercial,projected].every(Number.isFinite)) return {errors:{weekly:'Vérifie les valeurs saisies.'}};
  return {values,annual,hours,hourly,minutes,minimum,commercial,projected};
}
