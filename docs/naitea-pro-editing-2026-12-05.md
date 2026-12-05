# Édition professionnelle et rédaction des ateliers — 5 décembre 2026

## Comportement

- Agenda : « Connecter à Google Agenda », avec un groupe d’actions espacé de la navigation et de « Créer un atelier ».
- Accompagnements : cartes alignées sur les ateliers, état de publication, résumé, modalités, boutons directs Modifier et Publier/Dépublier. Le menu secondaire conserve les détails, le partage et les archives. La dépublication modifie uniquement le statut de la prestation et conserve les rendez-vous.
- Éditeurs professionnels : écrans intégrés au document, sans fond bloquant ni défilement vertical secondaire. La liste reste montée mais masquée pendant l’édition ; fermeture et navigation rétablissent la liste et le focus. Les anciens outils qui ont conservé la fonction de dialogue d’origine sont aussi convertis. Une saisie non enregistrée demande confirmation avant fermeture ; la sauvegarde d’un atelier en cours bloque la fermeture.
- Formulaire d’accompagnement : suppression de la limite héritée de 65vh. L’aperçu de la fiche professionnelle adapte aussi sa hauteur au contenu pour laisser défiler la page.

## Aide à la rédaction IA des ateliers

L’éditeur propose une aide dans le champ Description. La professionnelle voit une proposition séparée, peut la conserver ou l’écarter, puis doit choisir explicitement de remplacer sa description et enregistrer l’atelier. L’appel et l’insertion ne sauvegardent ni ne publient d’atelier.

`POST /api/workshop-description` accepte exactement `title`, `category`, `audiences`, `consent`. Aucun identifiant de famille, détail de réservation, contenu de la description existante ou donnée Google n’est envoyé au modèle. L’identité de la session est vérifiée auprès de Supabase, puis `naitea_access_state` doit retourner le même compte avec un accès actif. Réponses privées sans cache, corps borné, origine stricte et contrôle de session côté navigateur, y compris si le compte change pendant la génération.

Le Worker utilise le binding natif Cloudflare `AI`, avec `@cf/mistralai/mistral-small-3.1-24b-instruct`, 700 tokens de sortie maximum et un délai d’attente de 25 secondes. Aucune clé fournisseur supplémentaire n’est envoyée au navigateur. Les erreurs ne dévoilent pas de détails du fournisseur et la saisie reste disponible. Aucun texte n’est ajouté aux journaux de l’application.

`NAITEA_WORKSHOP_AI_ENABLED=true` active uniquement cette aide en production. La prévisualisation de configuration conserve `false`. `WORKSHOP_AI_RATE_LIMITER` limite les demandes par compte et collectivement à 6/minute ; comme documenté par Cloudflare, ces limites sont approximatives et locales à chaque emplacement Cloudflare, et ne constituent pas un plafond de facturation global. Les autres intégrations IA et les fonctionnalités financières gardent leurs propres verrous.

`/api/deployment` expose `workshopDescriptionAI` et `remoteAI` selon la disponibilité effective de la configuration et des bindings. Ce diagnostic ne prouve pas qu’une inférence réelle a réussi. Le contrôle final depuis le compte de la propriétaire reste nécessaire après publication. La notice professionnelle datée du 5 décembre décrit ce traitement facultatif et lie la politique de données de Workers AI.

Références : [binding AI](https://developers.cloudflare.com/workers-ai/configuration/bindings/), [modèle](https://developers.cloudflare.com/workers-ai/models/mistral-small-3.1-24b-instruct/), [limitation](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), [données](https://developers.cloudflare.com/workers-ai/platform/data-usage/), [tarifs](https://developers.cloudflare.com/workers-ai/platform/pricing/).

## Complément : mise en forme et accompagnements

Le formulaire d’accompagnement a une marge intérieure de 28 px sur ordinateur et 18 × 16 px sur mobile. Les cases de modalités sont alignées et espacées. Ces marges remplacent l’ancienne surcharge `padding:0`.

Les champs Description des ateliers et accompagnements utilisent un éditeur avec un bouton Gras. `offer-description.js` partage un rendu limité aux paragraphes, gras et listes entre éditeurs, propositions IA, aperçus et pages publiques. Les anciens textes contenant `**Titre**` sont présentés en gras sans réécriture automatique des lignes en base. Le stockage reste textuel ; aucun HTML fourni par un utilisateur ou par le modèle n’est interprété. Le collage accepte uniquement du texte et passe par le même échappement. Les limites de longueur sont vérifiées avant sauvegarde, et le champ visible est désactivé pendant l’enregistrement.

`NAITEA_SERVICE_AI_ENABLED=true` active `POST /api/service-description` sur la bêta familles. Ce point d’entrée utilise le même modèle, la même vérification de session et d’admission, les mêmes limites partagées et la même validation explicite de la proposition que les ateliers. Il reçoit uniquement `title`, `audiences`, `consent`, sans la description existante. Le mode de prévisualisation conserve ce drapeau à `false`. `/api/deployment` expose aussi `serviceDescriptionAI`.

Le prompt prévoit des titres courts en gras et interdit explicitement les tranches d’âge, l’expérience, les qualifications ou les origines historiques inventées. Cela guide la génération ; la relecture professionnelle reste nécessaire.

## Vérification

`npm run check:cloudflare` exécute la suite Node, construit les assets puis valide le bundle et les nouveaux bindings sans déployer. `tests/workshop-description.test.mjs` utilise uniquement des fournisseurs fictifs et couvre accès refusé, origine, taille et schéma, entrée non fiable, données minimales, limites, erreurs et sortie vide.

Les parcours navigateur locaux avec comptes fictifs sont dans `browser-pro-editing.cjs`, `browser-workspace-ux.cjs`, `browser-profile-workspace.cjs`, `browser-family-bookings.cjs` et `browser-google-calendar.cjs`. Ils vérifient les petits écrans, les actions directes, les champs conservés, l’absence de défilement interne, la proposition IA sans sauvegarde automatique, les réponses tardives après changement de compte, la sauvegarde de fiche, les réservations et l’agenda. Les suites qui reconstruisent `dist` doivent être exécutées avant ou après les autres suites navigateur pour éviter d’effacer leurs ressources pendant le test. Aucune inférence, réservation, invitation, transaction ou livraison d’email réelle n’est déclenchée par ces tests.
