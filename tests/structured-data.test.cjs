const assert = require('node:assert/strict');
const { test } = require('node:test');
const { profileNodes, workshopNodes, appointmentNodes, script, homeGraph } = require('../server/structured-data.cjs');

const canonical = 'https://naitea.fr/professionnelle/cabinet-a-lille';
const hostile = '</script><img src=x onerror=alert(1)>';
const plain = value => value;
const profile = {
  workshop_catalog_slug: 'cabinet-a', business_name: hostile, public_details_enabled: true,
  google_rating: 5, google_review_count: 7, public_email: 'private-test@example.test',
  profile_details: { job: 'Doula', city: 'Lille', specialties: ['Parentalité'], instagram: 'javascript:alert(1)' },
};
const service = { id: 'public-offer', title: 'Soutien parental', description: 'Un accompagnement', duration_minutes: 60,
  status: 'active', modalities: ['home', 'video'], price_cents: 4500, booking_path: '/accompagnement-parentalite-lille' };

test('professional schema includes only visible active services and safely serializes user text', () => {
  const model = { profile, booking_open: true, portrait_url: '/\\outside.example/image',
    services: [service, { ...service, id: 'draft', status: 'draft' }] };
  const nodes = profileNodes(canonical, model, plain);
  assert.deepEqual(nodes.map(x => x['@type']), ['ProfilePage', 'Person', 'Service']);
  assert.equal(nodes[0].mainEntity['@id'], nodes[1]['@id']);
  assert.equal(nodes[2].offers.price, 45);
  assert.match(nodes[2].description, /60 minutes/);
  const html = script(nodes);
  assert(!html.includes(hostile) && !html.includes('outside.example') && !html.includes('javascript:'));
  assert(!html.includes('private-test@example.test') && !html.includes('aggregateRating'));
  assert.equal(JSON.parse(html.slice(html.indexOf('>') + 1, -9))['@graph'][1].name, hostile);
  assert.deepEqual(profileNodes(canonical, { ...model, profile: { ...profile, public_details_enabled: false } }, plain), []);
  const [booked] = appointmentNodes('https://naitea.fr' + service.booking_path, { ...service, business_name: hostile },
    { providerSlug: 'cabinet-a', modalities: ['home'], plain });
  assert.equal(booked['@id'], nodes[2]['@id']);
  assert.equal(booked.provider['@id'], nodes[1]['@id']);
  assert.equal(booked['@type'], 'Service');
});

test('eligibility excludes past, archived, cancelled, postponed, draft and virtual-only workshops', () => {
  const url = 'https://naitea.fr/atelier/parentalite';
  const workshop = { title: 'Atelier parentalité', starts_at: '2099-01-01T10:00:00Z', modality: 'venue',
    venue_street: '1 rue de Test', venue_city: 'Lille', venue_postal_code: '59000', price_cents: 0, status: 'published' };
  const opts = { seats: 1, now: Date.parse('2098-01-01T00:00:00Z'), plain };
  assert.equal(workshopNodes(url, workshop, opts)[0].offers.price, 0);
  for (const update of [{ status: 'cancelled' }, { status: 'postponed' }, { status: 'draft' },
    { starts_at: '2097-01-01T10:00:00Z' }, { modality: 'video' }, { venue_street: '' }, { archived_at: '2098-01-01' }]) {
    assert.deepEqual(workshopNodes(url, { ...workshop, ...update }, opts), []);
  }
  assert.deepEqual(workshopNodes(url, workshop, { ...opts, seats: undefined }), []);
});

test('homepage describes the application without a fabricated price or aggregate rating', () => {
  const nodes = homeGraph('https://naitea.fr/', 'https://naitea.fr', '')['@graph'];
  assert.equal(nodes.filter(node => node['@type'] === 'VideoObject').length, 2);
  assert(nodes.every(node => !node.offers && !node.aggregateRating && !node.isAccessibleForFree));
});

test('editorial timestamps are explicit and a known calendar day carries no invented hour', () => {
  const { isCalendarDate, isZonedTimestamp, parisCalendarDate } = require('../server/publication-dates.cjs');
  const { articleNodes } = require('../server/structured-data.cjs');
  assert.equal(parisCalendarDate('2026-12-05T23:10:30Z'), '2026-12-06');
  assert.equal(isCalendarDate('2026-02-29'), false);
  assert.equal(isCalendarDate('2028-02-29'), true);
  assert.equal(isZonedTimestamp('2026-12-06T15:05:18+01:00'), true);
  assert.equal(isZonedTimestamp('2026-12-06T14:05:18Z'), true);
  for (const invalid of ['2026-12-06', '2026-12-06T15:05:18', '2026-02-31T15:05:18Z', '2026-12-06T24:00:00Z']) {
    assert.equal(isZonedTimestamp(invalid), false, invalid);
  }
  const url = 'https://naitea.fr/blog/article-test';
  const base = { date: '2026-12-06', title: 'Article test', description: 'Exemple' };
  const [dayOnly] = articleNodes(url, base);
  assert.equal(dayOnly.datePublished, '2026-12-06');
  assert.equal(dayOnly.dateModified, undefined);
  const [precise] = articleNodes(url, { ...base, publishedAt: '2026-12-06T15:05:18+01:00', modifiedAt: '2026-12-07T10:00:00Z' });
  assert.equal(precise.datePublished, '2026-12-06T15:05:18+01:00');
  assert.equal(precise.dateModified, '2026-12-07T10:00:00Z');
});

test('article and author profile share a Person identifier and only declare supplied images', () => {
  const { articleNodes, authorPageNodes } = require('../server/structured-data.cjs');
  const author = { slug: 'camille-exemple', name: 'Camille Exemple', bio: 'Présentation publique.',
    pagePath: '/blog/auteurs/camille-exemple', photo: { path: '/assets/blog/portrait.webp', alt: 'Portrait de Camille' } };
  const [article] = articleNodes('https://naitea.fr/blog/article', {
    title: 'Article', author, cover: { path: '/assets/blog/couverture.webp', alt: 'Une illustration éditoriale' },
  });
  const [profile, person] = authorPageNodes('https://naitea.fr' + author.pagePath, author);
  assert.equal(article.author['@type'], 'Person');
  assert.deepEqual(article.author, person);
  assert.equal(profile.mainEntity['@id'], person['@id']);
  assert.equal(article.image, 'https://naitea.fr/assets/blog/couverture.webp');
  const [withoutCover] = articleNodes('https://naitea.fr/blog/article', { author });
  assert.equal(withoutCover.image, undefined);
});
