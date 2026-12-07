const BRAND = 'Naïtéa';
const DEFAULT_IMAGE = '/assets/landing/naitea-social.png';
const DEFAULT_ALT = 'Naïtéa : espace professionnel, ateliers, rendez-vous et communication';
const TITLE_LIMIT = 72;
const DESCRIPTION_LIMIT = 165;

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const clean = value => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/gu, ' ').trim() : '';
const key = value => clean(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function shorten(value, limit) {
  const cleanValue = clean(value);
  const chars = Array.from(cleanValue);
  if (chars.length <= limit) return cleanValue;
  const slice = chars.slice(0, limit - 1).join('');
  const word = slice.replace(/\s+\S*$/u, '').replace(/[\s,:;–-]+$/u, '');
  return (word.length >= limit / 2 ? word : slice) + '…';
}

const width = value => Array.from(value).length;

function branded(title, keepLocation) {
  const base = clean(title).replace(/\s*\|\s*Na[iï]t[eé]a$/iu, '') || BRAND;
  const suffix = ' | ' + BRAND;
  if (keepLocation && width(base + suffix) > TITLE_LIMIT) return base;
  return shorten(base, TITLE_LIMIT - width(suffix)) + suffix;
}

function safeImage(image, canonical) {
  if (!image) return null;
  try {
    const url = new URL(image, canonical);
    const origin = new URL(canonical).origin;
    if (url.protocol === 'https:' && url.origin === origin && !url.search && !url.hash && !url.username && !url.password) return url.href;
  } catch {}
  return null;
}

function render({ canonical, title, description, image, imageAlt, imageWidth, imageHeight, type = 'website', keepLocation = false }) {
  const pageTitle = branded(title, keepLocation);
  const snippet = shorten(description, DESCRIPTION_LIMIT);
  const custom = safeImage(image, canonical);
  const photo = custom || new URL(DEFAULT_IMAGE, canonical).href;
  const alt = custom ? (clean(imageAlt) || clean(title)) : DEFAULT_ALT;
  const tags = [
    ['property', 'og:type', type], ['property', 'og:locale', 'fr_FR'],
    ['property', 'og:site_name', BRAND], ['property', 'og:title', pageTitle],
    ['property', 'og:description', snippet], ['property', 'og:url', canonical],
    ['property', 'og:image', photo], ['property', 'og:image:alt', alt],
    ...(!custom || imageWidth && imageHeight ? [
      ['property', 'og:image:width', custom ? imageWidth : '1200'],
      ['property', 'og:image:height', custom ? imageHeight : '630'],
    ] : []),
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', pageTitle],
    ['name', 'twitter:description', snippet], ['name', 'twitter:image', photo], ['name', 'twitter:image:alt', alt],
  ];
  return [
    '<title>' + escape(pageTitle) + '</title>',
    '<link rel="canonical" href="' + escape(canonical) + '">',
    '<meta name="description" content="' + escape(snippet) + '">',
    ...tags.map(([attr, label, content]) => '<meta ' + attr + '="' + label + '" content="' + escape(content) + '">'),
  ].join('\n');
}

const contains = (full, part) => Boolean(part) && (' ' + key(full) + ' ').includes(' ' + key(part) + ' ');
const dedupe = values => values.filter((value, index) => value && values.findIndex(other => key(other) === key(value)) === index);
const sentence = phrase => /[.!?…]$/u.test(phrase) ? phrase : phrase + '.';

// Composite public professions retain the first supplied part when space is tight.
const firstPart = value => value.split(/\s+et\s+|\s*[;,]\s*/iu)[0].trim();
// A comma, semicolon or department code can delimit an additional service area.
const firstLocality = value => value.split(/\s*[;,]\s*|\s+et\s+(?=[^;,]+\s+\d{2,3}$)/iu)[0].trim();
const joinLocation = (subject, location) => [subject, location && !contains(subject, location) ? 'à ' + location : ''].filter(Boolean).join(' ');

function professionalTitle(job, city, name) {
  const build = (role, locality, label) => {
    const subject = role && !contains(label, role) ? role : label;
    const headline = joinLocation(subject, locality);
    return role && subject === role && label && label !== role ? headline + ' – ' + label : headline;
  };
  if (!city) return build(job, '', name);
  const candidates = [
    build(job, city, name),
    build(firstPart(job), city, name),
    build(firstPart(job), firstLocality(city), name),
    build(firstPart(job), firstLocality(city), ''),
  ];
  return candidates.find(candidate => width(candidate) <= TITLE_LIMIT) ?? candidates.at(-1);
}

function professional(canonical, model) {
  const profile = model.profile;
  const details = profile.profile_details || {};
  const name = clean(profile.business_name);
  const job = clean(details.job);
  const city = clean(details.city);
  const area = clean(details.areas);
  const role = contains(name, job) ? '' : job;
  const cityLabel = city && !contains(name + ' ' + role, city) ? 'à ' + city : '';
  const title = professionalTitle(job, city, name) || 'Fiche professionnelle';
  const focus = dedupe([
    ...(Array.isArray(details.specialties) ? details.specialties.map(clean) : []),
    ...model.services.filter(service => service.status === 'active').map(service => clean(service.title)),
  ]).filter(item => !contains(title, item)).slice(0, 3);
  const intro = ((name || 'Découvrez cette professionnelle') + (role ? (name ? ', ' : ' : ') + role : '') + ' ' + cityLabel).trim();
  const context = focus.length ? 'Spécialités et prestations : ' + focus.join(', ') : clean(details.headline || details.approach) || area;
  return {
    canonical, title, keepLocation: Boolean(city), description: [intro, context].filter(Boolean).map(sentence).join(' '),
    image: model.portrait_url, imageAlt: name ? 'Portrait de ' + name : undefined, type: 'profile',
  };
}

function offer(canonical, item, { city, modality, kind, image, imageAlt, plain }) {
  const name = clean(item.title) || kind;
  const provider = clean(item.business_name);
  const qualifier = modality === 'video' ? 'en visio'
    : clean(city) ? 'à ' + clean(city)
    : { home: 'à domicile', practice: 'en cabinet', phone: 'par téléphone' }[modality] || '';
  const qualified = !qualifier || contains(name, qualifier) ||
    (city && contains(name, city)) || (modality === 'video' && /\b(visio|visioconference|distance|ligne)\b/u.test(key(name)))
    ? name : name + ' ' + qualifier;
  const isLocal = Boolean(clean(city) && modality !== 'video' && modality !== 'phone');
  let title = qualified;
  if (isLocal && width(qualified) > TITLE_LIMIT) {
    const locality = firstLocality(clean(city));
    const ending = ' à ' + locality;
    const at = name.toLocaleLowerCase('fr').lastIndexOf(ending.toLocaleLowerCase('fr'));
    const subject = at > 0 ? name.slice(0, at) : name;
    const budget = TITLE_LIMIT - width(ending);
    title = joinLocation(budget >= 12 ? shorten(subject, budget) : subject, locality);
  } else if (!isLocal && width(qualified) > TITLE_LIMIT - 9) {
    title = name;
  }
  const lead = qualified + (provider && !contains(qualified, provider) ? ' avec ' + provider : '');
  const details = clean(plain(item.description || ''));
  return { canonical, title, keepLocation: isLocal, description: [lead, details && !contains(lead, details) ? details : 'Consultez les informations de cette prestation.']
    .map(sentence).join(' '), image, imageAlt };
}

module.exports = { render, professional, offer };
