# Ouverture de la bêta de configuration

Objectif demandé : cinq professionnelles dès le 2 décembre 2026 pour prendre en main l'outil et préparer leur activité. Les réservations des familles et les paiements seront ouverts ensuite.

## Périmètre préparé

- Compte : nom et nom professionnel. Depuis le 3 décembre : notice de confidentialité, export de configuration et préparation privée des coordonnées légales/TVA via `/parametres-facturation`, sans émission de facture. Voir `docs/beta-privacy-and-billing-setup.md`.
- Fiche connectée : coordonnées, site, photo, métier, ville, présentation, approche, spécialités, publics, langues, horaires, zone, formations, accessibilité, conditions d’annulation et réseaux. La charte et la galerie du prototype ne sont pas encore synchronisées.
- Aperçu privé `/apercu-familles` : profil et offres du compte, brouillons inclus avec leur statut privé. Fiche publique volontaire `/professionnelle/<slug>` : accompagnements actifs et prochains ateliers publiés uniquement. Même lien, données relues au chargement ; aperçu actualisé entre onglets après enregistrement.
- Ateliers : brouillons, description, photo, tarif, date, lieu ou visio, public et capacité.
- Accompagnements, photos, modalités, disponibilités sur plusieurs jours et absences.
- Studio de communication en découverte locale : télécharger les créations à conserver.

Le guide `/bienvenue.html` présente ces étapes et permet de préparer un retour pour Laureen. Les exemples de la vidéo restent une démonstration d'interface.

## Verrouillage et sauvegarde

`NAITEA_BETA_SETUP_ONLY=true` est préparé pour la prévisualisation de branche. Le Worker refuse les pages et formulaires des familles, les API de réservation et toutes les API financières avant leurs appels fournisseurs. Seuls Auth/configuration, compte, invitations/assistance, ateliers, aperçu privé et polices restent dans la liste d’API autorisées. `NAITEA_FAMILY_PROFILE_ENABLED=true` autorise séparément la présentation des offres côté familles. La publication d’un atelier en règlement sur place ou gratuit devient disponible pour cette fiche en lecture seule. La réservation et les paiements restent refusés côté serveur. Les anciens liens de réservation restent fermés. Le contrôle des comptes et des données par les politiques Supabase reste actif.

La configuration des accompagnements ne dépend plus de l'activation des réservations publiques. L'agenda garde ses vues et sa configuration des horaires ; la création d'un rendez-vous familial est masquée. Les rubriques Familles et Facturation ont un cadenas. Stripe de test est masqué dans Mon compte. Les coordonnées/photo passent par l'éditeur connecté au lieu de la fiche du prototype enregistrée localement.

Les sauvegardes déjà préparées concernent le projet actuel. Aucun compte n’est déplacé. Une migration additive, `20261202130724_synced_professional_family_page`, ajoute la présentation publique et sa révision sans effacer les anciens champs. Aucun secret, domaine ou réglage Stripe n’est modifié. Le projet de recette indépendant n'est pas une condition d'entrée des testeuses.

## Vérification effectuée

- 383 tests automatisés réussis : Auth, périmètre de configuration, refus des routes de réservation/financières, projection des fiches, bornes et échappement des champs.
- PostgreSQL isolé : migration additive, anciens profils conservés, droits propriétaires, conflits de révision, projection uniquement serveur, consentement et suspension, brouillons exclus, identité privée exclue. Vérification des droits sur la base réelle après migration : anon/authenticated ne peuvent pas appeler la projection publique serveur ; RLS conservé.
- Compilation Wrangler en `--dry-run`, sans upload manuel.
- Navigateur local en 1440, 390 et 320 pixels : fiche enregistrée et relue après navigation, portrait privé réencodé JPEG, accompagnement sauvegardé, disponibilités multijours enregistrées/rechargées, atelier brouillon sauvegardé/rechargé, agenda sans création familiale, Stripe masqué, réservation publique refusée. Deuxième compte distinct. Fournisseurs et données synthétiques ; aucun compte, email, paiement ou donnée de famille réel créé par ces tests.
- Artefacts locaux : `/workspace/artifacts/naitea-beta-preparation/`. Ces tests locaux ne prouvent pas que Cloudflare a publié la dernière révision ; vérifier le bandeau et les fonctions sur l'URL de prévisualisation après le push.

## Accès à préparer avant l’envoi

Laureen fournira les cinq adresses avant les invitations ; elles ne bloquent pas le développement. Ne pas inventer d'adresses, créer des comptes à leur place ou envoyer automatiquement un email.

Le registre vérifié en lecture seule le 1er décembre indique : accès sur invitation actif, capacité cinq hors fondatrice, un compte pilote actif et aucune invitation en attente. Si les cinq testeuses sont de nouvelles personnes, libérer la place du pilote `ldeman.poupischool@gmail.com` via l'administration MFA en conservant ses données. S'il fait partie des cinq, conserver son accès. Ne pas suspendre la fondatrice ni modifier la limite pour contourner cette vérification.

1. La fondatrice ouvre `/administration`, vérifie sa session renforcée et prépare une invitation par adresse exacte.
2. Chaque testeuse ouvre `/connexion.html?mode=signup`, utilise l'adresse invitée et choisit son mot de passe.
3. Elle confirme son email, active son invitation, puis suit `/bienvenue.html`.
4. Faire d'abord ce parcours avec une testeuse : sauvegarde d'une fiche, d'une offre et d'un brouillon ; vérifier après rechargement. Poursuivre les quatre invitations après cette vérification sur le service publié.

Le domaine `naitea.fr` et le paiement réel sont des lots séparés. Pour cette première prise en main, utiliser l'origine de branche déjà configurée et testée par Laureen.

## Message de bienvenue WhatsApp à publier après les invitations

Bienvenue dans la bêta de Naïtea 🌿

Merci de m’aider à construire un outil adapté à votre quotidien de professionnelle de la périnatalité et de la parentalité !

Pour accéder à votre espace :
https://naitea.fr/invitation

Utilisez l’adresse email que vous m’avez communiquée, choisissez votre mot de passe, confirmez votre email puis activez votre invitation. Si vous avez déjà créé votre compte avec cette adresse, connectez-vous simplement.

Vous pouvez dès maintenant :
- Personnaliser votre fiche, vos coordonnées, votre photo, vos réseaux et vos horaires.
- Créer vos accompagnements et vos ateliers.
- Définir vos disponibilités sur plusieurs jours et vos absences.
- Préparer vos informations de facturation, sans émission de facture.
- Vérifier le résultat dans « Aperçu côté familles ».
- Explorer le studio de communication. Pensez à télécharger vos créations : elles restent pour l’instant sur votre appareil.

Je vous laisse volontairement explorer seules au début pour voir si la plateforme est facile à comprendre sans explication de ma part. Si vous hésitez ou ne trouvez pas une fonction, dites-le-moi : c’est justement ce qui m’aidera à l’améliorer.

Pour vos retours ici, indiquez ce que vous vouliez faire, où vous avez bloqué et ce qui s’est passé. Une capture ou une courte vidéo peut aider. Masquez les données personnelles et ne partagez aucune information concernant vos clientes.

Le guide est disponible si besoin :
https://naitea.fr/bienvenue.html

Je poursuis le développement dans les prochains jours. Les rubriques avec un cadenas s’ouvriront progressivement et je vous préviendrai ici. Les réservations des familles, les paiements en ligne et la facturation ne sont pas encore ouverts.

Votre fiche et vos offres enregistrées alimentent l’aperçu familles. Vous pouvez choisir de publier votre fiche ; les brouillons restent privés. Votre configuration professionnelle sera conservée au fil des mises à jour : vous n’aurez pas à tout recommencer.

Merci pour vos retours, même sur les petits détails 💛
Laureen
