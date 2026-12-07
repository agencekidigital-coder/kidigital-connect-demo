# Landing, publication et recadrage — 7 décembre 2026

## Fonctionnement préparé

- La landing charge le conteneur **GTM-W6W9FDNS** (destination GA4 existante **G-SQR4PKSBR8**) et **Clarity zov01du57y** seulement après l’accord spécifique correspondant. Aucun second tag GA4 n’est ajouté.
- Deux choix indépendants, refus et acceptation de même visibilité, sans case précochée. Les préférences sont datées et limitées à 180 jours. Un ancien accord v1, qui n’autorisait aucun outil facultatif, ne vaut pas nouvel accord. Un ancien refus valide est respecté.
- Le retrait désactive les consentements, supprime les cookies propriétaires accessibles et recharge la page pour retirer aussi les écouteurs des fournisseurs. Le retrait est répercuté entre onglets. L’expiration est revérifiée au retour sur la page et lors de son utilisation.
- Le suivi reste absent des espaces professionnels, familles, connexions, fiches, réservations, paiements et aperçus. Les URL contenant des paramètres inconnus, secrets ou coordonnées ne déclenchent pas de suivi. Seuls des paramètres UTM limités sont admis. Une arrivée depuis une route privée de Naïtea n’est pas suivie.
- Les formulaires et leurs messages sont masqués dans Clarity. Le code Naïtea n’envoie pas leurs valeurs à `dataLayer`. Consentement publicitaire, signaux Google et conversions avancées restent désactivés dans l’intégration ; GA4 reçoit uniquement le consentement statistique autorisé. Les cookies Analytics sont demandés pour 180 jours, sans renouvellement automatique.
- `NAITEA_LANDING_TRACKING_ENABLED` permet le retrait du suivi au prochain chargement. L’environnement doit aussi être `production` et l’origine exactement `https://naitea.fr`. La variable reste `false` dans les aperçus.
- Nouvelle information publique **/confidentialite-landing**, liée au bandeau, aux préférences, au pied de page et à la notice générale lorsque le suivi est activé. Elle distingue les statistiques des enregistrements, expose les prestataires, durées et transferts. Les six versions juridiques déjà publiées en base ne sont ni remplacées ni réécrites. Cette information supplémentaire devra aussi être prise en compte dans les prochaines versions du dossier et avant l’ouverture du portail RGPD global.

Laureen a confirmé le 7 décembre que la « collecte des données fournies par les utilisateurs » est déjà désactivée dans sa propriété Analytics. Le conteneur public expose des fonctions automatiques génériques ; ce réglage du compte doit rester désactivé lors de futures modifications du conteneur. Cette confirmation n’est pas présentée comme une inspection de l’administration Google par l’agent.

Les durées de conservation des événements dans les consoles Google/Clarity et les conditions des fournisseurs restent à contrôler par l’exploitante. La durée d’un cookie n’est pas la durée de conservation des événements. Aucun contrat fournisseur ou réglage de compte n’est accepté au nom de l’exploitante par ce changement.

## Accompagnements

Dans **Accompagnements → Ajouter ou Modifier**, « Publier » se trouve à côté d’« Enregistrer » pour un nouvel accompagnement ou un brouillon. Une action suffit à enregistrer et publier après validation du formulaire. « Enregistrer » conserve le statut sélectionné. Modifier un accompagnement actif le conserve actif.

Les cartes conservent leurs boutons directs « Modifier » et « Publier / Dépublier ». Les contrôles de paiement en ligne ne sont pas ouverts par cette modification.

La couverture possède un recadrage intégré au formulaire : zoom, positions horizontale et verticale, recentrage et annulation. Une photo existante peut être recadrée. Le résultat JPEG au format 16:9 reste dans le stockage privé du compte, selon les mêmes règles d’accès. Les changements ne sont téléversés qu’à l’enregistrement ; la sortie du formulaire et le changement de compte annulent la préparation locale.

## Bons cadeaux

Dans **Bons cadeaux → Personnaliser mes bons cadeaux**, choisir une photo ouvre un recadrage intégré, adapté au panneau photo du bon téléchargeable (560 × 1100). Le résultat alimente l’aperçu puis « Enregistrer mon modèle » le conserve. Une photo déjà enregistrée peut être recadrée. Le bon téléchargé reprend les pixels recadrés.

Ces modèles restent dans le fonctionnement local existant des bons cadeaux. Ce changement n’ouvre ni ventes réelles, ni paiements, ni synchronisation serveur des modèles. Les limites de la bêta restent visibles.

## Validation et limites

- Suite Node et contrôle SQL RGPD synthétique exécutés par la commande de construction existante.
- Tests navigateur des consentements : choix séparés, refus initial, retrait/rechargement, changement entre onglets, ancien accord, sept routes ou URL interdites et affichages 1440, 390 et 320 px. Tous les appels fournisseurs sont interceptés.
- Tests navigateur du vrai bundle professionnel avec comptes synthétiques : publication directe et depuis la carte, formulaire invalide, maintien du statut publié, enregistrement et réouverture des deux recadrages, pixels du JPEG et du bon PNG téléchargé, contrôle de paiement et changement de compte. Affichages 1440, 390 et 320 px.
- Vérification ponctuelle des **véritables JavaScript publics GTM et Clarity**, interceptés localement sous la CSP de production : requêtes GA4 `page_view` / `scroll` pour la bonne propriété, collectes Clarity, consentement publicitaire refusé, cookies Google à 180 jours et cookies Clarity aux durées annoncées. Aucun e-mail fictif ni son hash n’apparaît dans les requêtes observées. Les requêtes statistiques ont été interceptées et n’ont pas été transmises. Cela ne vérifie pas la réception dans les tableaux de bord.
- Aucun compte réel, aucune réservation, aucun e-mail ou paiement créé pour ces vérifications. Aucune migration de production nécessaire.

Après déploiement validé, contrôler une visite volontaire avec accord dans Analytics Temps réel et Clarity, puis le refus. Vérifier les réglages de conservation dans les deux consoles. Aucun suivi de santé ou données de familles n’est ajouté.

## Publication

Branche dédiée et PR vers `feature/naitea-workshops-persistence`. La publication en production attend la validation du lot conformément au cahier fourni (« sans […] déploiement en production non validé »). Aucune désactivation des portails RGPD ni modification des six documents publiés en base n’est nécessaire.
