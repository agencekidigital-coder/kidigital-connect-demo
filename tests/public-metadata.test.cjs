const assert = require('node:assert/strict');
const { test } = require('node:test');
const { render, professional, offer } = require('../server/public-metadata.cjs');

const canonical = 'https://naitea.fr/professionnelle/camille-lille';

test('profile metadata uses public geography, active offers and a hosted portrait', () => {
  const page = professional(canonical, {
    profile: { business_name: 'Camille', public_email: 'private@example.test',
      profile_details: { job: 'Doula', city: 'Lille', specialties: ['Portage', 'Portage'] } },
    portrait_url: '/professionnelle/camille-lille/photo/portrait',
    services: [{ status: 'active', title: 'Massage bébé' }, { status: 'draft', title: 'Secret' }],
  });
  const html = render(page);
  assert.match(html, /<title>Doula à Lille – Camille \| Naïtéa<\/title>/);
  assert.match(html, /Portage, Massage bébé/);
  assert.match(html, /property="og:image" content="https:\/\/naitea.fr\/professionnelle\/camille-lille\/photo\/portrait"/);
  assert.doesNotMatch(html, /private@example|Secret|Portage, Portage/);
  const sparse = render(professional(canonical, { profile: { business_name: 'Camille' }, services: [] }));
  assert.match(sparse, /<title>Camille \| Naïtéa<\/title>/);
  assert.match(sparse, /naitea-social.png/);
});

test('public offer titles add known location or modality once and escape supplied text', () => {
  for (const [title, options, expected] of [
    ['Massage bébé', { city: 'Lille' }, 'Massage bébé à Lille'],
    ['Portage à Bordeaux', { city: 'Bordeaux' }, 'Portage à Bordeaux'],
    ['Accompagnement à l’allaitement', { modality: 'video' }, 'Accompagnement à l’allaitement en visio'],
  ]) {
    const page = offer('https://naitea.fr/atelier/demo', { title, business_name: 'Camille', description: '<script>exemple</script>' },
      { ...options, kind: 'Atelier', plain: value => value });
    assert.equal(page.title, expected);
    assert.match(page.description, /Camille/);
    const html = render({ ...page, image: '/\\outside.example/secret' });
    assert.doesNotMatch(html, /<script>|outside.example/);
    assert.match(html, /property="og:url" content="https:\/\/naitea.fr\/atelier\/demo"/);
    assert.match(html, /name="twitter:image:alt"/);
  }
  const long = render({ canonical, title: 'Une prestation pour les familles '.repeat(8), description: 'Mot '.repeat(90) });
  assert(Array.from(long.match(/<title>(.*?)<\/title>/)[1]).length <= 72);
  assert(Array.from(long.match(/name="description" content="([^"]*)"/)[1]).length <= 165);
});

test('long local titles preserve the supplied principal profession and city ahead of the brand', () => {
  const page = professional(canonical, {
    profile: { business_name: 'Naïma LACIDES',
      profile_details: { job: 'Accompagnante périnatale et masseuse', city: "Cournon d’Auvergne et Puy de Dôme 63" } },
    services: [],
  });
  assert.match(page.title, /^Accompagnante périnatale à Cournon d’Auvergne – Naïma LACIDES$/);
  const local = offer('https://naitea.fr/atelier/demo', {
    title: 'Atelier de portage physiologique pour les familles et préparation en pratique',
    business_name: 'Camille',
  }, { city: 'Bordeaux', kind: 'Atelier', plain: value => value });
  assert.match(render(local), /<title>Atelier de portage[^<]+ à Bordeaux(?: \| Naïtéa)?<\/title>/);
  const noBrand = render({ canonical, title: 'Une prestation pour les familles à Saint-Germain-en-Laye ou à proximité',
    description: 'Exemple local', keepLocation: true });
  assert.match(noBrand, /<title>[^<]+Saint-Germain-en-Laye ou à proximité<\/title>/);
});
