const authors = require('../marketing/blog-authors.json');
const videoPublication = require('../marketing/video-publication.json');
const { isCalendarDate, isZonedTimestamp } = require('./publication-dates.cjs');

function videoUploadDate(id) {
  const { date, publishedAt } = videoPublication[id];
  if (!isCalendarDate(date) || (publishedAt !== undefined && !isZonedTimestamp(publishedAt))) {
    throw new Error('Date de publication de vidéo invalide : ' + id);
  }
  // Archived previews and creation records establish the day, without a public release time.
  return publishedAt ?? date;
}

const ORIGIN = 'https://naitea.fr';
const SCHEMA = 'https://schema.org/';
const ref = id => ({ '@id': id });
const homeId = (fragment, home = ORIGIN + '/') => ref(home + '#' + fragment);
const text = value => typeof value === 'string' && value.trim() ? value.trim() : undefined;
const list = values => [...new Set((Array.isArray(values) ? values : []).map(text).filter(Boolean))];

function publicURL(value, base) {
  if (!text(value)) return undefined;
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {}
  return undefined;
}

function localURL(path) {
  if (typeof path !== 'string' || !/^\/(?![\/\\])/.test(path)) return undefined;
  const url = publicURL(path, ORIGIN);
  return url && new URL(url).origin === ORIGIN ? url : undefined;
}
const graph = nodes => ({ '@context': SCHEMA.slice(0, -1), '@graph': nodes });
const serialize = data => JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, c =>
  '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const script = nodes => nodes?.length ? '<script type="application/ld+json">' + serialize(graph(nodes)) + '</script>' : '';

function homeGraph(home, assetOrigin, summary) {
  const founder = authorEntity({ ...authors['laureen-deman'], slug: 'laureen-deman' });
  const org = homeId('organisation', home);
  const website = homeId('website', home);
  const application = homeId('application', home);
  const description = 'Logiciel pour les professionnelles et professionnels de la périnatalité, de la parentalité et de la petite enfance.';
  const videos = [
    ['pro', 'Démonstration de l’espace professionnel Naïtéa', 'Calendrier, ateliers, disponibilités, familles, studio et bons cadeaux. Enregistrement commenté en français avec des données fictives.', 'PT34S'],
    ['familles', 'Démonstration de la fiche visible par les familles', 'Présentation de la professionnelle, ateliers et rendez-vous individuels. Voix et sous-titres français. Réservations et paiements de démonstration.', 'PT35.625S'],
  ].map(([id, name, description, duration]) => ({
    '@type': 'VideoObject', ...homeId('video-' + id, home), name, description, inLanguage: 'fr-FR',
    url: home + '#demo-' + id, contentUrl: assetOrigin + '/assets/landing/demo-' + id + '.mp4',
    thumbnailUrl: assetOrigin + '/assets/landing/demo-' + id + '-poster.jpg',
    uploadDate: videoUploadDate(id), duration, publisher: org,
  }));
  return graph([
    { '@type': 'Organization', ...org, name: 'Naïtéa', url: home, description,
      logo: assetOrigin + '/assets/berceau/transparent/naitea-logo.png', founder: ref(founder['@id']) },
    founder,
    { '@type': 'WebSite', ...website, name: 'Naïtéa', url: home, inLanguage: 'fr-FR', publisher: org },
    { '@type': 'WebPage', ...homeId('page', home), url: home, name: 'Logiciel tout en 1 périnatalité et parentalité | Naïtéa',
      inLanguage: 'fr-FR', description, abstract: summary, publisher: org, isPartOf: website, mainEntity: application,
      video: videos.map(video => ref(video['@id'])) },
    { '@type': 'WebApplication', ...application, name: 'Naïtéa', url: home, applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web', inLanguage: 'fr-FR', description, publisher: org,
      featureList: ['Gestion des ateliers collectifs', 'Rendez-vous individuels', 'Fiche professionnelle',
        'Suivi des familles', 'Studio de communication', 'Bons cadeaux personnalisables'] },
    ...videos,
  ]);
}

function professionalRef(slug, name) {
  const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug || '') && slug.length <= 180
    ? ORIGIN + '/professionnelle/' + slug + '#professional' : undefined;
  return text(name) ? { '@type': 'Person', ...(id ? ref(id) : {}), name: text(name) } : id ? ref(id) : undefined;
}

function offer(id, cents, url, availability) {
  if (!Number.isSafeInteger(cents) || cents < 0) return undefined;
  return { '@type': 'Offer', '@id': id, price: cents / 100, priceCurrency: 'EUR', url, availability };
}

const modes = { practice: 'En cabinet', home: 'À domicile', video: 'En visio', phone: 'Par téléphone' };
function serviceNode(service, url, id, provider, plain, { area, bookingURL, image, modalities } = {}) {
  const duration = Number.isSafeInteger(service.duration_minutes) && service.duration_minutes > 0
    ? 'Durée : ' + service.duration_minutes + ' minutes.' : undefined;
  const channels = list(modalities).map(mode => Object.hasOwn(modes, mode) ? modes[mode] : undefined).filter(Boolean);
  return {
    '@type': 'Service', '@id': id, url, name: text(service.title), provider, image,
    description: [text(plain(service.description || '')), duration,
      service.travel_fees === true ? 'Des frais de déplacement peuvent s’ajouter à domicile.' : undefined].filter(Boolean).join(' ') || undefined,
    areaServed: text(area),
    availableChannel: channels.length ? channels.map(name => ({
      '@type': 'ServiceChannel', name, serviceUrl: bookingURL,
    })) : undefined,
    offers: offer(id + '-offer', service.price_cents, bookingURL),
  };
}

function profileNodes(url, model, plain) {
  const profile = model.profile;
  const details = profile.profile_details || {};
  const name = text(profile.business_name);
  if (!name || profile.public_details_enabled !== true) return [];
  const entity = ref(professionalRef(profile.workshop_catalog_slug, name)['@id'] || url + '#professional');
  const sameAs = list([publicURL(profile.public_website), ...['instagram', 'facebook', 'tiktok', 'linkedin'].map(key => publicURL(details[key]))]);
  const services = model.services.filter(service => service.status === 'active' && text(service.title)).map(service => {
    const bookingURL = model.booking_open === true ? localURL(service.booking_path) : undefined;
    const id = bookingURL ? bookingURL + '#service' : url + '#service-' + service.id;
    return serviceNode(service, bookingURL || url, id, entity, plain, {
      area: service.booking_city || details.areas || details.city, bookingURL,
      image: localURL(service.photo_url), modalities: service.modalities?.length ? service.modalities : [service.modality],
    });
  });
  return [
    { '@type': 'ProfilePage', '@id': url + '#page', url, name, inLanguage: 'fr-FR',
      isPartOf: homeId('website'), mainEntity: entity, mentions: services.length ? services.map(s => ref(s['@id'])) : undefined },
    { '@type': 'Person', ...entity, name, url, jobTitle: text(details.job),
      description: text(details.approach) || text(details.headline), image: localURL(model.portrait_url),
      workLocation: text(details.city) ? { '@type': 'Place', name: text(details.city) } : undefined,
      knowsAbout: list(details.specialties).length ? list(details.specialties) : undefined,
      sameAs: sameAs.length ? sameAs : undefined },
    ...services,
  ];
}

function durationMinutes(label) {
  const value = text(label);
  if (!value) return undefined;
  const hours = /^(\d{1,2})\s*h(?:eures?)?\s*(\d{1,2})?(?:\s*min)?$/i.exec(value);
  const minutes = /^(\d{1,3})\s*(?:min(?:utes?)?)$/i.exec(value);
  const total = hours ? Number(hours[1]) * 60 + Number(hours[2] || 0) : minutes ? Number(minutes[1]) : 0;
  return total > 0 && total <= 1440 ? total : undefined;
}

function workshopNodes(url, workshop, { seats, image, organizerSlug, plain, now = Date.now() }) {
  const start = Date.parse(workshop.starts_at);
  if ((workshop.status && workshop.status !== 'published') || workshop.archived_at ||
      !text(workshop.title) || !Number.isFinite(start) || start <= now || workshop.modality !== 'venue' ||
      !text(workshop.venue_street) || !text(workshop.venue_city) || !text(workshop.venue_postal_code) ||
      !Number.isSafeInteger(seats) || seats < 0) return [];
  const minutes = durationMinutes(workshop.duration_label);
  return [{
    '@type': 'Event', '@id': url + '#event', url, name: workshop.title,
    description: text(plain(workshop.description || '')), image,
    startDate: new Date(start).toISOString(),
    endDate: minutes ? new Date(start + minutes * 60000).toISOString() : undefined,
    eventStatus: SCHEMA + 'EventScheduled', eventAttendanceMode: SCHEMA + 'OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: text(workshop.venue_name),
      address: { '@type': 'PostalAddress', streetAddress: workshop.venue_street,
        addressLocality: workshop.venue_city, postalCode: workshop.venue_postal_code } },
    organizer: professionalRef(organizerSlug, workshop.business_name),
    offers: offer(url + '#offer', workshop.price_cents, seats > 0 ? url + '/reserver' : undefined,
      SCHEMA + (seats > 0 ? 'InStock' : 'SoldOut')),
  }];
}

function appointmentNodes(url, service, { image, providerSlug, plain, modalities, area }) {
  const provider = professionalRef(providerSlug, service.business_name);
  return [serviceNode(service, url, url + '#service', provider, plain, {
    bookingURL: url, image, modalities, area,
  })];
}

function authorEntity(author) {
  if (!author) return undefined;
  const url = localURL(author.pagePath) || publicURL(author.url);
  return {
    '@type': author.type || 'Person', '@id': author.slug ? ORIGIN + '/blog#author-' + author.slug : undefined,
    name: author.name, description: author.bio, image: localURL(author.photo?.path), url,
  };
}

function authorPageNodes(url, author) {
  const person = authorEntity(author);
  return [
    { '@type': 'ProfilePage', '@id': url + '#page', url, name: author.name, inLanguage: 'fr-FR',
      isPartOf: homeId('website'), mainEntity: ref(person['@id']) },
    person,
  ];
}

function articleNodes(url, article) {
  if (!article) return [];
  return [
    { '@type': 'BlogPosting', '@id': url + '#article', url, headline: article.title,
      description: article.description, inLanguage: 'fr-FR', datePublished: article.publishedAt ?? article.date,
      dateModified: article.modifiedAt, image: localURL(article.cover?.path),
      author: authorEntity(article.author), articleSection: article.category?.title,
      contributor: article.contributors?.map(authorEntity),
      citation: article.sources?.map(source => source.url),
      publisher: homeId('organisation'), mainEntityOfPage: url,
      isPartOf: { '@type': 'Blog', '@id': ORIGIN + '/blog#blog', name: 'Le blog Naïtéa', url: ORIGIN + '/blog' } },
    { '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Tous les articles', item: ORIGIN + '/blog' },
      ...(article.category ? [{ '@type': 'ListItem', position: 2, name: article.category.title,
        item: ORIGIN + article.category.path }] : []),
      { '@type': 'ListItem', position: article.category ? 3 : 2, name: article.title, item: url },
    ] },
  ];
}

function editorialPageNodes(url, page) {
  const calculator = page.toolScript === '/assets/resources/doula-tarifs.js';
  return [{ '@type': page.articles || page.collection || page.kind === 'annuaire' ? 'CollectionPage' : 'WebPage',
    '@id': url + '#page', url, name: page.title, description: page.intro ?? page.description,
    inLanguage: 'fr-FR', isPartOf: homeId('website'), primaryImageOfPage: localURL(page.cover?.path ?? page.card?.image),
    ...(calculator ? { mainEntity: { '@id': url+'#calculateur' }, breadcrumb: { '@id': url+'#breadcrumb' } } : {})
  }, ...(calculator ? [
    { '@type':'WebApplication','@id':url+'#calculateur',url,name:page.title,applicationCategory:'FinanceApplication',
      operatingSystem:'Navigateur web',isAccessibleForFree:true,offers:{'@type':'Offer',price:0,priceCurrency:'EUR'} },
    { '@type':'BreadcrumbList','@id':url+'#breadcrumb',itemListElement:[
      {'@type':'ListItem',position:1,name:'Ressources gratuites',item:ORIGIN+'/ressources'},
      {'@type':'ListItem',position:2,name:page.title,item:url},
    ] },
  ] : [])];
}

module.exports = { homeGraph, serialize, script, profileNodes, workshopNodes, appointmentNodes, articleNodes, authorPageNodes, editorialPageNodes };
