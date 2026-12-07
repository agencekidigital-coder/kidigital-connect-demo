# Revue Naïtéa | Acquisition, tarifs et IndexNow

## IndexNow en production

Au contrôle du 7 décembre 2026 vers 21 h 15 (Paris), les deux articles illustrés étaient en attente après cinq tentatives sur leur révision courante, chacune avec un dernier résultat HTTP 429. La landing doula était en attente après huit tentatives, avec le même statut. La file actuelle mémorise le dernier résultat et la prochaine échéance. Elle ne contient pas les horodatages unitaires des anciennes requêtes au fournisseur.

Les journaux Supabase montrent 60 appels de réservation de lot par heure complète. Entre 16 h et 21 h, heure de Paris, on observe respectivement 2, 10, 3, 3 et 5 fins de lot par heure. Une fin de lot peut aussi correspondre à une vérification différée ou à une simulation. Ce volume ne permet pas de déduire le nombre exact de requêtes à IndexNow ni de confirmer des doublons fournisseur. L’analyse du code a montré qu’une nouvelle empreinte pouvait faire repartir une reprise de zéro. Aucun envoi manuel. La clé reste la même.

La branche proposée préserve les délais en cours, prend en compte Retry-After, espace les réponses 429 de 30 minutes à un jour (ou davantage si le fournisseur le demande) et bloque les nouveaux lots pendant le délai commun. Les révisions gardent un identifiant par empreinte de contenu. Les tentatives effectivement lancées dans le Worker enregistrent en privé la date de départ, le chemin public, l’empreinte, le jeton de lot, le statut HTTP et le résultat. La rétention proposée est de 90 jours avec le nettoyage programmé. Un changement purement visuel ou technique ne modifie plus l’empreinte éditoriale. Le passage unique à cette nouvelle méthode peut renseigner une nouvelle empreinte. Les échéances déjà en attente sont conservées.

## Référentiel et texte soumis à validation

Les prix affichés dans les cartes de l’accueil et de la landing doula lisent le même référentiel. La grille est inchangée. Les états des fonctionnalités sont définis dans ce même fichier. Aucun paragraphe des articles n’a été réécrit.

Proposition de formulation pour les futures harmonisations, à approuver avant publication :
- Les fiches professionnelles publiées, l’annuaire et la liste d’attente sont accessibles publiquement.
- Les réservations, la gestion d’ateliers et Google Agenda sont accessibles sur invitation. La synchronisation Google Agenda dépend de la configuration du compte.
- Le studio, le suivi du chiffre d’affaires et les outils de facturation sont accessibles en démonstration.
- Le paiement en ligne et la facturation intégrée sont prévus au lancement. La facturation électronique est indisponible actuellement.

## Attribution, tableau de bord et RGPD

L’origine est une valeur prédéfinie. L’accueil identifie un accès direct sans paramètre. Les calls-to-action des pages publiques publiées peuvent indiquer le chemin éditorial dans le lien vers le formulaire. Les campagnes peuvent utiliser `/?origine=instagram#liste-attente`, et les autres clés autorisées `facebook`, `linkedin`, `kidigital`, `partenariat` et `campagne`. Une valeur inconnue ou refusée devient « inconnue ». Cette origine est déclarative et ne prouve pas l’identité du référent.

Le Worker écrit un agrégat quotidien après un HTTP 201 de création Brevo. Les HTTP 204 et les échecs ne comptent pas. Une adresse déjà connue de Brevo peut rejoindre la liste par une mise à jour et sera donc omise par ce comptage conservateur. Un échec du stockage agrégé ne bloque pas la confirmation du formulaire. Aucune reprise automatique de cet incrément, afin d’éviter de compter deux fois une réponse ambiguë. Le payload Brevo et ses protections restent identiques. Aucun identifiant de contact, e-mail, cookie, adresse IP, référent brut ou identifiant de navigation n’est stocké avec les agrégats.

Le tableau de bord Acquisition & Marketing est intégré à l’administration privée. L’API vérifie la session, puis la fonction SQL vérifie le rôle de fondatrice et la MFA avec le contrôle déjà utilisé par l’administration. Le tableau propose une période, un regroupement jour/semaine/mois, une source, une évolution temporelle, les répartitions et un CSV agrégé. Les sources par URL distinguent chaque article, landing métier et ressource. Aucun taux de conversion. La rétention proposée des agrégats est de 400 jours, avec purge planifiée, pour permettre une comparaison annuelle. L’attribution est désactivée sans `NAITEA_ACQUISITION_ENABLED` et le nettoyage sans `NAITEA_ACQUISITION_RETENTION_ENABLED`.

Proposition de mention pour la notice à relire avant activation :
> Lors d’une inscription à la liste d’attente, Naïtéa peut utiliser une catégorie d’origine prédéfinie pour mesurer les inscriptions par canal. Ce suivi produit des compteurs agrégés par jour, origine et offre. Aucun identifiant de navigation ni cookie publicitaire n’est utilisé. Les compteurs sont conservés 400 jours et consultables par l’administration autorisée.

Avant activation : valider la finalité, la base légale et la durée avec la responsable du traitement, informer au formulaire, publier la notice approuvée et vérifier les accès MFA dans la recette. Tester la distinction Brevo 201/204 en recette avec des contacts autorisés et confirmer si les nouvelles adhésions de contacts existants doivent être couvertes. La migration locale est testée en PostgreSQL isolé. Elle n’a pas été appliquée sur Supabase.
