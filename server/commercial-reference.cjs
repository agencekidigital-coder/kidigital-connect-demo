const reference = require('../marketing/commercial-reference.json');
const number = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function offerPrice(key) {
  const cents = reference.offers[key]?.monthlyCents;
  if (!Number.isSafeInteger(cents)) throw Error('Tarif non renseigné : ' + key);
  return cents === 0 ? 'Gratuit' : number.format(cents / 100) + ' €';
}
function featureCopy(keys) {
  return keys.map(key => {
    if (!Object.hasOwn(reference.publicCopy, key)) throw Error('État commercial inconnu : ' + key);
    return reference.publicCopy[key];
  }).join(' ');
}
module.exports = { ...reference, offerPrice, featureCopy };
