# Revue Naïtéa | Acquisition, tarifs et IndexNow

## IndexNow en production

Au contrôle du 7 décembre 2026 vers 21 h 15 (Paris), les deux articles illustrés étaient en attente après cinq tentatives sur leur révision courante, chacune avec un dernier résultat HTTP 429. La landing doula était en attente après huit tentatives, avec le même statut. La file actuelle mémorise le dernier résultat et la prochaine échéance. Elle ne contient pas les horodatages unitaires des anciennes requêtes au fournisseur.

Les journaux Supabase montrent 60 appels de réservation de lot par heure complète. Entre 16 h et 21 h, heure de Paris, on observe respectivement 2, 10, 3, 3 et 5 fins de lot par heure. Une fin de lot peut aussi correspondre à une vérification différée ou à une simulation. Ce volume ne permet pas de déduire le nombre exact de requêtes à IndexNow ni de confirmer des doublons fournisseur. L’analyse du code a montré qu’une nouvelle empreinte pouvait faire repartir une reprise de zéro. Aucun envoi manuel. La clé reste la même.

La branche proposée préserve les délais en cours, prend en compte Retry-After, espace les réponses 429 d’une heure à deux jours (ou davantage si le fournisseur le demande) et bloque les nouveaux lots pendant le délai commun. Les révisions gardent un identifiant par empreinte de contenu. Les tentatives effectivement lancées dans le Worker enregistrent en privé la date de départ, le chemin public, l’empreinte, le jeton de lot, le statut HTTP et le résultat. La rétention proposée est de 90 jours avec un nettoyage programmé indépendant de l’acquisition. Un changement purement visuel ou technique ne modifie plus l’empreinte éditoriale. Le passage unique à cette nouvelle méthode peut renseigner une nouvelle empreinte. Les échéances déjà en attente sont conservées.

## Référentiel et texte soumis à validation

Les prix affichés dans les cartes de l’accueil et de la landing doula lisent le même référentiel. La grille est inchangée. Les états des fonctionnalités sont définis dans ce même fichier. Aucun paragraphe des articles n’a été réécrit.

Proposition de formulation pour les futures harmonisations, à approuver avant publication :
- Les fiches professionnelles publiées, l’annuaire et la liste d’attente sont accessibles publiquement.
- Les réservations, la gestion d’ateliers et Google Agenda sont accessibles sur invitation. La synchronisation Google Agenda dépend de la configuration du compte.
- Le studio, le suivi du chiffre d’affaires et les outils de facturation sont accessibles en démonstration.
- Le paiement en ligne et la facturation intégrée sont prévus au lancement. La facturation électronique est indisponible actuellement.

## Attribution, tableau de bord et RGPD

L’origine est une valeur prédéfinie. L’accueil identifie un accès direct sans paramètre. Les calls-to-action des pages publiques publiées peuvent indiquer le chemin éditorial dans le lien vers le formulaire. Les campagnes peuvent utiliser `/?origine=instagram#liste-attente`, et les autres clés autorisées `facebook`, `linkedin`, `kidigital`, `partenariat` et `campagne`. Une valeur inconnue ou refusée devient « inconnue ». Cette origine est déclarative et ne prouve pas l’identité du référent.

Après accord facultatif au formulaire, le Worker écrit un agrégat quotidien après un HTTP 201 de création Brevo. Les HTTP 204 et les échecs ne comptent pas. Une adresse déjà connue de Brevo peut rejoindre la liste par une mise à jour et sera donc omise par ce comptage conservateur. Un échec du stockage agrégé ne bloque pas la confirmation du formulaire. Aucune reprise automatique de cet incrément, afin d’éviter de compter deux fois une réponse ambiguë. Le payload Brevo et ses protections restent identiques. Aucun identifiant de contact, e-mail, cookie, adresse IP, référent brut ou identifiant de navigation n’est stocké avec les agrégats.

Le tableau de bord Acquisition & Marketing est intégré à l’administration privée. L’API vérifie la session, puis la fonction SQL vérifie le rôle de fondatrice et la MFA avec le contrôle déjà utilisé par l’administration. Le tableau propose une période, un regroupement jour/semaine/mois, une source, une évolution temporelle, les répartitions et un CSV agrégé. Les sources par URL distinguent chaque article, landing métier et ressource. L’indicateur et le CSV s’intitulent « Nouveaux contacts Brevo confirmés ». Aucun taux de conversion. La rétention proposée des agrégats est de 400 jours, avec purge planifiée, pour permettre une comparaison annuelle. L’attribution est désactivée sans `NAITEA_ACQUISITION_ENABLED` et le nettoyage sans `NAITEA_ACQUISITION_RETENTION_ENABLED`.

Proposition de mention pour la notice à relire avant activation :
> Si tu coches la case facultative au moment de t’inscrire à la liste d’attente, Naïtéa compte la catégorie d’origine de ton inscription, par exemple un article ou une campagne. Ce suivi sert à savoir quels contenus conduisent à une inscription. Il repose sur ton consentement et ne conditionne pas l’inscription. Les compteurs, agrégés par jour, origine et offre, sont conservés 400 jours pour comparer des périodes annuelles à saison équivalente. Ils sont réservés à l’administration autorisée. La mesure n’utilise aucun cookie publicitaire ni identifiant de navigation. Tu peux refuser la mesure ou retirer ton accord pour l’avenir, et exercer tes droits auprès de contact@naitea.fr. Une fois agrégé sans identifiant de contact, aucun compteur ne permet de retrouver ou d’effacer isolément une inscription.

Avant activation : publier cette notice après validation, contrôler la séparation réelle avec la liste d’attente et vérifier les accès MFA en recette. La case de mesure est décochée par défaut. La valeur de consentement n’est pas ajoutée à Brevo ni associée à un contact dans Supabase.

## Vérification Brevo

La [création de contact](https://developers.brevo.com/reference/create-contact) avec mise à jour activée confirme une création via HTTP 201. Le 204 ne distingue pas une première adhésion de l’actualisation d’un contact déjà dans la liste. L’API [d’ajout de contacts à une liste](https://developers.brevo.com/reference/add-contact-to-list) décrit les réussites et échecs par contact. Le comptage d’adhésions nécessiterait de vérifier si deux appels concurrents renvoient chacun une réussite et si la liste est déjà modifiée par le parcours de création actuel. Prélecture de la liste et deuxième écriture créeraient une course et risqueraient de rejouer des automatisations ou d’augmenter le quota. Un événement fournisseur d’adhésion avec identifiant stable et preuve d’authenticité est une autre piste. Aucun accès Brevo à une liste isolée ou à des contacts autorisés n’était disponible dans ce contrôle. La branche conserve donc le compteur 201, avec libellé explicite et tests simulés.

## Déploiement et retour arrière

Tester d’abord la migration dans un PostgreSQL isolé puis en recette, y compris les migrations déjà appliquées. Sauvegarder la file et noter les droits. Les fonctions IndexNow modifiées conservent leurs signatures. Le nettoyage IndexNow est planifié avec IndexNow même si les indicateurs marketing restent désactivés. Garder `NAITEA_ACQUISITION_ENABLED` et `NAITEA_ACQUISITION_RETENTION_ENABLED` désactivés jusqu’à validation de la notice et de la recette Brevo. Les tables ajoutées vivent dans le schéma privé et l’accès lecture exige fondatrice et MFA côté SQL.

Pour revenir en arrière, couper l’attribution et la rétention marketing, restaurer le Worker précédent, puis restaurer les définitions de réconciliation, de réservation et de conclusion IndexNow avec le script de retour arrière préparé. Garder les tables privées en lecture restreinte et conserver les échéances et l’historique existants. Pour suspendre tout envoi pendant le retour arrière, désactiver le mode live via la configuration prévue. Ne pas modifier la clé. Aucun SQL n’a été exécuté sur la production ni la recette pour cette PR.

## Recette Brevo isolée

Créer un espace ou un compte de recette Brevo avec une clé dédiée, une liste vide et aucune automatisation reliée à la production. Utiliser uniquement des alias contrôlés pour la recette. Préparer un alias absent, un contact présent hors liste, et un contact préinscrit. Confirmer l’état initial et final des adhésions via l’API de la liste, séparément des réponses HTTP.

| Cas | Procédure et résultat attendu |
| --- | --- |
| Nouveau contact | Soumettre avec consentement. Vérifier la création, l’adhésion et un incrément HTTP 201. |
| Contact existant hors liste | Soumettre avec consentement. Vérifier l’adhésion effective. Relever le code HTTP et confirmer que le compteur provisoire n’augmente pas sur 204. |
| Déjà inscrit | Ressoumettre. Confirmer que l’état d’adhésion reste identique et que le compteur reste stable. |
| Soumissions simultanées | Envoyer deux demandes parallèles sur un alias absent, puis sur un alias existant hors liste. Comparer les deux réponses, l’état final et les agrégats. Chaque nouvelle adhésion effective doit correspondre à un seul changement. |
| Consentement refusé | Soumettre sans cocher la mesure. Confirmer l’inscription et l’absence d’incrément. |
| Erreurs et délais | Simuler 4xx, 429, 5xx, délai dépassé avant traitement et délai dépassé après écriture avec un proxy de recette. Vérifier l’absence de faux succès côté mesure, le comportement de la nouvelle tentative et l’état final du contact. |

Le relevé de recette utilise les codes HTTP, horodatages et variations d’agrégats, sans adresses dans les rapports ou journaux statistiques. Détruire les alias de test et la liste à la clôture selon les règles de recette. Valider séparément la version de notice, le libellé et la preuve du choix de consentement avant toute activation de l’attribution et de sa rétention. Conserver le libellé « Nouveaux contacts Brevo confirmés » jusqu’à validation d’un indicateur exhaustif.

## Déploiement IndexNow et référentiel commercial

Avant la production, aligner la recette sur les prérequis IndexNow et fondatrice de la production. Tester la migration sur une base de recette isolée, avec des lignes synthétiques représentant une tentative expirée, une révision en cours et une soumission sous délai. Vérifier le rollback et les contrôles d’accès. Conserver une sauvegarde restaurable et un relevé de la file et de son temporisateur dans un espace d’administration à accès restreint. Répéter une restauration en recette. Préparer aussi l’identifiant du Worker précédent.

Appliquer ensuite la migration validée avant de promouvoir la version Worker qui l’utilise. Conserver la clé IndexNow, les délais de reprise et les lots en attente. Laisser les indicateurs d’attribution et de rétention marketing désactivés et surveiller les exécutions planifiées normales. En cas d’erreur, restaurer d’abord le Worker précédent, puis rétablir les fonctions SQL documentées si nécessaire en conservant les lignes de file et les historiques. Toute restauration de sauvegarde s’effectue après comparaison des changements depuis le dernier point de sauvegarde.
