# Publication des articles Naïtea

Dans `marketing/blog-articles.json`, `date` contient le jour de première publication, au calendrier de Paris. Ajouter `publishedAt` si la mise en ligne est attestée à une heure précise. Ajouter `modifiedAt` seulement après une modification éditoriale réelle et horodatée. Les deux champs précis acceptent une date ISO 8601 complète avec secondes et fuseau, comme `2026-12-06T15:10:30+01:00`. Cet exemple illustre le format. La date de compilation du site ne renseigne aucun de ces champs.

Le catalogue `marketing/blog-authors.json` réunit le nom et les données publiques des auteurs. Attribuer explicitement un article avec son `authorId` après validation éditoriale. Le portrait `photo` est facultatif. Pour ouvrir la page auteur, définir `publishPage` à `true`. La page reste absente tant qu’aucun article publié n’est attribué à cet auteur.

La couverture d’un article est facultative. Pour l’ajouter, placer le JPEG ou WebP optimisé dans `assets/blog/` et renseigner `cover.path` et `cover.alt`. Privilégier un format 1200 × 675 px. La même couverture alimente le HTML, le JSON-LD et les aperçus sociaux.
