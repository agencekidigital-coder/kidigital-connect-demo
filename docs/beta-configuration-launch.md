# Ouverture de la bêta de configuration

Objectif demandé : cinq professionnelles dès le 2 décembre 2026 pour prendre en main l'outil et préparer leur activité. Les réservations des familles et les paiements seront ouverts ensuite.

## Périmètre préparé

- Compte : nom et nom professionnel.
- Fiche connectée : coordonnées, site et photo professionnelle. La présentation détaillée, les réseaux et la charte du prototype ne sont pas encore des champs synchronisés de cette fiche.
- Ateliers : brouillons, description, photo, tarif, date, lieu ou visio, public et capacité.
- Accompagnements, photos, modalités, disponibilités sur plusieurs jours et absences.
- Studio de communication en découverte locale : télécharger les créations à conserver.

Le guide `/bienvenue.html` présente ces étapes et permet de préparer un retour pour Laureen. Les exemples de la vidéo restent une démonstration d'interface.

## Verrouillage et sauvegarde

`NAITEA_BETA_SETUP_ONLY=true` est préparé pour la prévisualisation de branche. Le Worker refuse les pages et formulaires des familles, les API de réservation et toutes les API financières avant leurs appels fournisseurs. Seuls Auth/configuration, compte, invitations/assistance, ateliers et polices restent dans la liste d'API autorisées. La publication d'un atelier est refusée par l'API pendant cette phase. Le contrôle des comptes et des données par les politiques Supabase reste actif.

La configuration des accompagnements ne dépend plus de l'activation des réservations publiques. L'agenda garde ses vues et sa configuration des horaires ; la création d'un rendez-vous familial est masquée. Les rubriques Familles et Facturation ont un cadenas. Stripe de test est masqué dans Mon compte. Les coordonnées/photo passent par l'éditeur connecté au lieu de la fiche du prototype enregistrée localement.

Les sauvegardes déjà préparées concernent le projet actuel. Aucun compte n'est déplacé, aucune migration de base n'est nécessaire pour ce lot, et aucun secret, domaine ou réglage Stripe n'est modifié. Le projet de recette indépendant n'est pas une condition d'entrée des testeuses.

## Vérification effectuée

- 375 tests automatisés réussis, notamment refus des routes financières/publiques et absence de publication en configuration.
- Compilation Wrangler en `--dry-run`, sans upload manuel.
- Navigateur local en 1440, 390 et 320 pixels : fiche enregistrée et relue après navigation, portrait privé réencodé JPEG, accompagnement sauvegardé, disponibilités multijours enregistrées/rechargées, atelier brouillon sauvegardé/rechargé, agenda sans création familiale, Stripe masqué, réservation publique refusée. Deuxième compte distinct. Fournisseurs et données synthétiques ; aucun compte, email, paiement ou donnée de famille réel créé par ces tests.
- Artefacts locaux : `/workspace/artifacts/naitea-beta-preparation/`. Ces tests locaux ne prouvent pas que Cloudflare a publié la dernière révision ; vérifier le bandeau et les fonctions sur l'URL de prévisualisation après le push.

## Accès à préparer demain

Laureen fournira les cinq adresses le 2 décembre ; elles ne bloquent pas le développement. Ne pas inventer d'adresses, créer des comptes à leur place ou envoyer automatiquement un email.

Le registre vérifié en lecture seule le 1er décembre indique : accès sur invitation actif, capacité cinq hors fondatrice, un compte pilote actif et aucune invitation en attente. Avant les cinq invitations, libérer la place du pilote `ldeman.poupischool@gmail.com` via l'administration MFA : suspendre son accès en conservant ses données. Ne pas suspendre la fondatrice ni modifier la limite pour contourner cette vérification.

1. La fondatrice ouvre `/administration`, vérifie sa session renforcée et prépare une invitation par adresse exacte.
2. Chaque testeuse ouvre `/connexion.html?mode=signup`, utilise l'adresse invitée et choisit son mot de passe.
3. Elle confirme son email, active son invitation, puis suit `/bienvenue.html`.
4. Faire d'abord ce parcours avec une testeuse : sauvegarde d'une fiche, d'une offre et d'un brouillon ; vérifier après rechargement. Poursuivre les quatre invitations après cette vérification sur le service publié.

Le domaine `naitea.fr` et le paiement réel sont des lots séparés. Pour cette première prise en main, utiliser l'origine de branche déjà configurée et testée par Laureen.

## Texte prêt à transmettre après création de l'invitation

Bonjour,

Ton accès à la bêta Naïtea est prêt. Tu peux commencer à préparer tes informations professionnelles, tes ateliers, tes accompagnements et tes disponibilités.

Crée ton compte avec l'adresse email invitée :
https://feature-naitea-workshops-persistence-naitea-beta.agence-kidigital.workers.dev/connexion.html?mode=signup

Confirme ton email puis active ton invitation. Tu retrouveras ensuite un guide pour démarrer.

Les réservations des familles, les paiements et la facturation ouvriront dans une prochaine étape. Pour le studio créatif, pense à télécharger tes visuels : ils restent sur l'appareil utilisé.

Pour me faire un retour, utilise le lien « Faire un retour » dans ton espace.

Laureen
