# Publication des articles Naïtea

Dans `marketing/blog-articles.json`, `date` contient le jour de première publication, au calendrier de Paris. Ajouter `publishedAt` si la mise en ligne est attestée à une heure précise. Ajouter `modifiedAt` seulement après une modification éditoriale réelle et horodatée. Les deux champs précis acceptent une date ISO 8601 complète avec secondes et fuseau, comme `2026-12-06T15:10:30+01:00`. Cet exemple illustre le format. La date de compilation du site ne renseigne aucun de ces champs.

Le catalogue `marketing/blog-authors.json` réunit le nom et les données publiques des auteurs. Attribuer explicitement un article avec son `authorId` après validation éditoriale. Le portrait `photo` est facultatif. Pour ouvrir la page auteur, définir `publishPage` à `true`. La page reste absente tant qu’aucun article publié n’est attribué à cet auteur.

La couverture d’un article est facultative. Pour l’ajouter, placer le JPEG ou WebP optimisé dans `assets/blog/` et renseigner `cover.path` et `cover.alt`. Privilégier un format 1200 × 675 px. La même couverture alimente le HTML, le JSON-LD et les aperçus sociaux.

## Rubriques et enrichissements

- Renseigner `category` avec une clé de `marketing/blog-categories.json`. Une rubrique apparaît dès son premier article publié. La navigation générale s’affiche à partir de deux rubriques actives, et chaque article permet d’ouvrir sa rubrique.
- La rubrique reste hors sitemap et IndexNow avec `noindex, follow` tant que `indexable: true` n’a pas été validé. Pour l’activer, fournir une introduction originale (`intro`), un `seoTitle` et une `seoDescription` propres à la rubrique. L’introduction doit répondre à un besoin de navigation ou de compréhension distinct de la liste d’articles. Le nombre d’articles seul ne déclenche jamais l’indexation.
- Les articles avec quatre intertitres ou plus affichent un sommaire. Pour conserver une ancre lorsqu’un intertitre change, renseigner l’`id` déjà publié dans la section. Pour une couverture, fournir `width` et `height` en pixels avec le chemin et le texte alternatif.
- `credits` accepte des entrées `{ "authorId": "identifiant", "role": "contributor" }` ou le rôle `reviewer`. Les sources optionnelles utilisent `{ "title": "…", "url": "https://…" }`. `relatedArticles` contient des slugs et `relatedPages` des chemins du catalogue public. Les liens ne s’affichent qu’une fois leurs cibles publiées.
- La destination du CTA dépend du public de la rubrique. Les trois rubriques professionnelles utilisent le formulaire de liste d’attente existant. Côté familles renvoie vers l’annuaire.

## Gabarits hors blog

Ajouter les pages validées dans `marketing/editorial-pages.json`. Chaque entrée a un `kind`, un `path`, un `title` (H1), une `description` visible, un `seoTitle`, une `seoDescription` et des `sections` au même format que le blog. Le site ouvre la route seulement avec `published: true` et un contenu valide. `cover`, `modifiedAt` et `relatedPages` sont facultatifs.

| Valeur de `kind` | Route | Parcours |
| --- | --- | --- |
| `logiciel` | `/logiciel-{slug}` | Page commerciale par métier, vers la liste d’attente |
| `metier` | `/metiers/{slug}` | Découverte d’un métier, vers l’annuaire |
| `fonctionnalite` | `/fonctionnalites/{slug}` | Présentation d’une fonctionnalité, vers la liste d’attente |
| `ressource` | `/ressources/{slug}` | Modèle, checklist, calculateur ou outil, avec CTA selon `audience` si renseignée |
| `annuaire` | `/professionnelles/{slug}` | Page de catégorie éditoriale, vers l’annuaire existant |

Une ressource interactive peut charger un module local via `toolScript` sous `/assets/resources/`, monté dans `#outil`. Chaque module s’intègre avec sa ressource validée. Garder les instructions et le contenu principal lisibles dans le HTML serveur. Les pages de catégories d’annuaire utilisent le gabarit éditorial. Le filtrage dynamique des profils pourra être ajouté via la projection publique de l’annuaire.

Pour relier les familles de pages, renseigner leurs chemins publics dans `relatedPages`. Chaque gabarit utilise les métadonnées et le JSON-LD serveur existants, et partage le registre d’éligibilité avec le sitemap et IndexNow.

## Composition et maillage

Les sections acceptent `level: 2` (par défaut) et `level: 3` après un H2. Le sommaire affiche les H3 sous leur H2. Conserver les `id` déjà utilisés lors d’une retouche de titre.

- Les listes utilisent `items`, avec `ordered: true` pour une liste numérotée ou `type: "checklist"` pour une checklist. Chaque élément peut contenir du texte et des liens au format des paragraphes.
- Un bloc `{ "type": "faq", "entries": [{ "question": "…", "answer": ["…"] }] }` affiche toutes les réponses dans le HTML.
- Un bloc `{ "type": "cta", "destination": "professionals" }` renvoie vers la liste d’attente. Utiliser `families` pour l’annuaire, ou `path` et éventuellement `label` à la place de `destination` pour un lien vers une page publique du catalogue. Plusieurs blocs peuvent être placés dans un article.
- La publication d’une page commerciale, fonctionnalité ou ressource exige un lien contextuel depuis le corps d’une autre page ou d’un article publié, via un paragraphe, un CTA ou des liens associés. Les listes et menus générés ne comptent pas dans ce contrôle.
- Les index `/ressources` et `/fonctionnalites` apparaissent dans la navigation éditoriale à la publication de leur première page. Exécuter `node scripts/check-public-links.mjs` en production pour auditer les URL du sitemap, les liens entrants et l’accessibilité des pages depuis l’accueil.

## Photographier et illustrer un article

La couverture utilise le champ `cover`. Une photo dans une section utilise un bloc `{ "type": "image", "image": { … } }`. Les photos informatives ont un `alt` descriptif et propre à la photo. Une photo décorative en corps d’article utilise `decorative: true` et `alt: ""`.

Chaque objet image renseigne `path`, `width`, `height`, `alt`, un `caption` facultatif et `credit: { name, source, license }`. La source et la licence sont des URL HTTPS. Stocker les fichiers sous `assets/blog/`, avec un nom WebP descriptif, en minuscules et séparé par des tirets. Les `variants` contiennent les chemins et largeurs des versions plus petites. Générer les variantes avec le même cadrage. Pour la couverture, utiliser un original de 1200 × 675 px et proposer une version de 400 px et une de 768 px. Conserver les dimensions réelles dans le modèle.

La couverture se charge en priorité. Les photos dans le corps se chargent au défilement. Les variantes sont sélectionnées selon la largeur de lecture. La couverture alimente BlogPosting et les aperçus Open Graph et Twitter. Le build vérifie la présence des fichiers et des variantes pour les articles publiés.
