# Vérification et abandon des paiements de rendez-vous

## Cas observé

Le compte pilote présentait deux rendez-vous en attente : un paiement avec une session Stripe associée, et un paiement sans session associée. Le second renvoyait `session_missing`. L'interface affichait pourtant le même message générique qu'un règlement en cours, sans expliquer pourquoi l'abandon n'était pas proposé.

## Comportement corrigé

- La synchronisation d'un paiement sans session associée recherche une session **existante** sur son compte Stripe de test, avec une période de création bornée.
- Une session ne peut être rattachée que si elle correspond exactement au rendez-vous, au type `appointment_test`, au montant, à la devise EUR et au mode test. Une recherche incomplète ou plusieurs correspondances bloquent le rattachement.
- Aucun nouvel appel de création de Checkout, aucun nouveau jeton de retour et aucun nouveau débit ne sont effectués par cette récupération.
- Le rattachement utilise le RPC conditionnel existant. Si un webhook a déjà confirmé le paiement entre-temps, le résultat final est relu sans expiration.
- Pour une session existante, le bouton d'abandon n'est proposé que lorsque Stripe la confirme ouverte et non payée. L'action explicite vérifie à nouveau le paiement et expire cette session avant de libérer le rendez-vous avec le RPC existant.
- Pour une tentative sans session, l'absence doit être confirmée par une recherche Stripe complète et valide. Le créneau reste bloqué jusqu'à l'échéance originale du Checkout, augmentée d'au moins une minute et arrondie à la minute supérieure. L'heure de nouvelle vérification apparaît dans l'interface, en heure de Paris.
- Après ce délai, une synchronisation sans session retrouvée propose l'abandon. Le clic effectue une **nouvelle recherche complète** avant d'appeler `naitea_abort_unstarted_appointment_checkout`. Ce RPC serveur existant ne libère que les rendez-vous encore en attente, sans session associée. Aucun email de confirmation ou notification de paiement n'est créé. Le paiement prend l'état `failed` et le rendez-vous l'état `cancelled`.
- Si une session ou un paiement est associé entre la recherche et l'abandon, le RPC refuse la libération. Le serveur relit l'état final et conserve le créneau si la vérification reste incertaine. Une réponse Stripe incomplète, invalide ou incohérente, une erreur réseau ou des dates invalides ne permettent jamais cet abandon.
- Le retour parent et la simple synchronisation ne libèrent pas automatiquement une tentative sans session. L'abandon nécessite l'action de la professionnelle authentifiée, propriétaire du rendez-vous, et reste limité à l'adresse de test autorisée.
- Les situations « paiement non retrouvé », « recherche incomplète », « montant ou réservation incohérents », « tentative expirée sans session » et « règlement en cours » disposent de messages distincts.
- Le résultat de la vérification est conservé en mémoire pour ce rendez-vous tant que le calendrier est monté, afin qu'une réouverture des détails ne masque pas immédiatement le bouton. Les actions sont désactivées pendant une vérification. Cette mémoire est détruite au changement de compte ou d'écran.

Aucune migration, clé ou configuration de compte Stripe n'est modifiée. Les rendez-vous déjà payés et les règles de validation du webhook sont conservés.

## Vérification

`tests/appointment-recovery.test.mjs` couvre le rattachement d'une session existante, son expiration explicite, la répétition de l'action, les paiements déjà terminés ou en cours, les erreurs Stripe, les recherches incomplètes ou ambiguës et l'isolation du propriétaire. Il vérifie aussi l'échéance et sa marge, les dates invalides, l'absence confirmée par deux recherches successives, une session payée retrouvée à la seconde recherche et les conflits lors de la libération conditionnelle. Les fournisseurs sont intégralement simulés.

Le scénario navigateur privé couvre sur ordinateur et mobile le diagnostic d'une session manquante, l'affichage de l'heure de nouvelle vérification, l'apparition du bouton après vérification, sa conservation à la réouverture des détails, puis la disparition du rendez-vous en attente après abandon simulé. Il couvre les deux issues, `expired` pour une session existante et `failed` pour une tentative sans session. Aucun paiement réel ni email n'est déclenché par ces tests.

Validation locale : 283 tests réussis, compilation Cloudflare en mode `--dry-run` réussie, scénarios Chromium en 1440 px et 390 px réussis sans erreur de page ni appel fournisseur réel. La lecture de la définition du RPC en base confirme que son exécution est interdite aux rôles `anon` et `authenticated`, et réservée au serveur.

## Vérification du pilote du 29 novembre 2026

La lecture de la base confirme que le rendez-vous du 4 décembre à 12 h a été abandonné par la professionnelle : rendez-vous `cancelled`, paiement `expired`. Celui de 10 h reste en attente, sans session associée. Son échéance de Checkout est le 29 novembre à 16 h 19 min 16 s, heure de Paris. Avec la marge de sécurité, la nouvelle vérification permettant un abandon est disponible à partir de **16 h 21**.

Après le déploiement de cet aperçu, reprendre cette tentative existante, utiliser **Synchroniser Stripe** après l'heure indiquée, puis **Abandonner le paiement de test** si le serveur le propose. Ne pas créer une autre réservation pour retester ce parcours. Aucun abandon de cette tentative n'a été exécuté directement dans la base pendant la correction.

Validation finale : la professionnelle confirme l'abandon réussi de la tentative de 10 h. La lecture de la base du 29 novembre en soirée confirme les deux issues : 10 h = rendez-vous `cancelled`, paiement `failed`, date de clôture présente ; 12 h = rendez-vous `cancelled`, paiement `expired`, date de clôture présente. Ces rendez-vous sont masqués par défaut dans l'agenda parce qu'ils sont annulés.
