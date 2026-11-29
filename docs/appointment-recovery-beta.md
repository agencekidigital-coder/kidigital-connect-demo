# Vérification et abandon des paiements de rendez-vous

## Cas observé

Le compte pilote présentait deux rendez-vous en attente : un paiement avec une session Stripe associée, et un paiement sans session associée. Le second renvoyait `session_missing`. L'interface affichait pourtant le même message générique qu'un règlement en cours, sans expliquer pourquoi l'abandon n'était pas proposé.

## Comportement corrigé

- La synchronisation d'un paiement sans session associée recherche une session **existante** sur son compte Stripe de test, avec une période de création bornée.
- Une session ne peut être rattachée que si elle correspond exactement au rendez-vous, au type `appointment_test`, au montant, à la devise EUR et au mode test. Une recherche incomplète ou plusieurs correspondances bloquent le rattachement.
- Aucun nouvel appel de création de Checkout, aucun nouveau jeton de retour et aucun nouveau débit ne sont effectués par cette récupération.
- Le rattachement utilise le RPC conditionnel existant. Si un webhook a déjà confirmé le paiement entre-temps, le résultat final est relu sans expiration.
- Le bouton d'abandon n'est proposé que lorsque Stripe a confirmé une session ouverte et non payée. L'action explicite vérifie à nouveau le paiement et expire cette session avant de libérer le rendez-vous avec le RPC existant.
- Les situations « paiement non retrouvé », « recherche incomplète », « montant ou réservation incohérents » et « règlement en cours » disposent de messages distincts. Un paiement non retrouvé n'est jamais considéré automatiquement comme impayé : le créneau reste bloqué.
- Le résultat de la vérification est conservé en mémoire pour ce rendez-vous tant que le calendrier est monté, afin qu'une réouverture des détails ne masque pas immédiatement le bouton. Les actions sont désactivées pendant une vérification. Cette mémoire est détruite au changement de compte ou d'écran.

Aucune migration, clé ou configuration de compte Stripe n'est modifiée. Les rendez-vous déjà payés et les règles de validation du webhook sont conservés.

## Vérification

`tests/appointment-recovery.test.mjs` couvre le rattachement d'une session existante, son expiration explicite, la répétition de l'action, les paiements déjà terminés ou en cours, les erreurs Stripe, les recherches incomplètes ou ambiguës et l'isolation du propriétaire. Les fournisseurs sont intégralement simulés.

Le scénario navigateur privé couvre sur ordinateur et mobile le diagnostic d'une session manquante, l'apparition du bouton après vérification, sa conservation à la réouverture des détails, puis la disparition du rendez-vous en attente après abandon simulé. Aucun paiement réel ni email n'est déclenché par ces tests.

Pour le pilote en ligne, reprendre la tentative existante et utiliser **Synchroniser Stripe**. Ne pas créer une autre réservation pour retester ce parcours. Si aucun paiement n'est retrouvé, relever le message affiché pour poursuivre la vérification sans forcer la libération du créneau.
