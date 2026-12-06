const BRAND = 'Naïtea';
const DEFAULT_IMAGE = '/assets/landing/naitea-social.png';
const DEFAULT_ALT = 'Naïtea : espace professionnel, ateliers, rendez-vous et communication';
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

function branded(title) {
  const base = clean(title).replace(/\s*\|\s*Naïté?a$/iu, '');
  const suffix = ' | ' + BRAND;
  return shorten(base || BRAND, TITLE_LIMIT - suffix.length) + suffix;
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

function render({ canonical, title, description, image, imageAlt, type = 'website' }) {
  const pageTitle = branded(title);
  const snippet = shorten(description, DESCRIPTION_LIMIT);
  const custom = safeImage(image, canonical);
  const photo = custom || new URL(DEFAULT_IMAGE, canonical).href;
  const alt = custom ? (clean(imageAlt) || clean(title)) : DEFAULT_ALT;
  const tags = [
    ['property', 'og:type', type], ['property', 'og:locale', 'fr_FR'],
    ['property', 'og:site_name', BRAND], ['property', 'og:title', pageTitle],
    ['property', 'og:description', snippet], ['property', 'og:url', canonical],
    ['property', 'og:image', photo], ['property', 'og:image:alt', alt],
    ...(!custom ? [['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630']] : []),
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

function professional(canonical, model) {
  const profile = model.profile;
  const details = profile.profile_details || {};
  const name = clean(profile.business_name);
  const job = clean(details.job);
  const city = clean(details.city);
  const area = clean(details.areas);
  const role = contains(name, job) ? '' : job;
  const cityLabel = city && !contains(name + ' ' + role, city) ? 'à ' + city : '';
  const professionalName = name || role || 'Fiche professionnelle';
  const base = role && name ? name + ' – ' + role : professionalName;
  const all = (base + ' ' + cityLabel).trim();
  const title = all.length <= TITLE_LIMIT - 9 ? all : base;
  const focus = dedupe([
    ...(Array.isArray(details.specialties) ? details.specialties.map(clean) : []),
    ...model.services.filter(service => service.status === 'active').map(service => clean(service.title)),
  ]).filter(item => !contains(all, item)).slice(0, 3);
  const intro = ((name || 'Découvrez cette professionnelle') + (role ? (name ? ', ' : ' : ') + role : '') + ' ' + cityLabel).trim();
  const context = focus.length ? 'Spécialités et prestations : ' + focus.join(', ') : clean(details.headline || details.approach) || area;
  return {
    canonical, title, description: [intro, context].filter(Boolean).map(sentence).join(' '),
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
  const title = qualified.length <= TITLE_LIMIT - 9 ? qualified : name;
  const lead = qualified + (provider && !contains(qualified, provider) ? ' avec ' + provider : '');
  const details = clean(plain(item.description || ''));
  return { canonical, title, description: [lead, details && !contains(lead, details) ? details : 'Consultez les informations de cette prestation.']
    .map(sentence).join(' '), image, imageAlt };
}

module.exports = { render, professional, offer };
