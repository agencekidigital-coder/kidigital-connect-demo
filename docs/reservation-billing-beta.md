# Adresse de facturation dans les réservations, 30 novembre 2026

Étape préalable à la facturation automatique après achat. Le parcours de test demande maintenant l'adresse du parent qui réserve un atelier ou un rendez-vous payant, que le règlement soit prévu sur place, en ligne ou avec acompte. Les ateliers gratuits, listes d'attente et aperçus intégrés n'affichent pas ces champs. France et particuliers uniquement pour cette passe.

La case d'opposition du particulier est décochée à l'ouverture. La cocher masque et désactive les champs d'adresse ; la décocher restaure la saisie provisoire. L'adresse est distincte de celle d'une visite à domicile. Le formulaire ne lit aucune adresse existante depuis un lien public et ne stocke aucune coordonnée dans localStorage ou un cookie.

## Enregistrement et reprise

La nouvelle RPC `naitea_reserve_with_billing` délègue aux quatre moteurs de réservation existants sans en modifier les règles de paiement, disponibilité, confirmation ou abandon. Elle conserve l'adresse dans la même transaction que la nouvelle réservation ou sa retenue de paiement. Une erreur annule les deux écritures. Les réponses de doublon, de créneau indisponible ou de limite ne créent pas d'adresse et ne réécrivent pas une précédente saisie.

La professionnelle est dérivée de la réservation enregistrée, jamais d'un identifiant fourni par le formulaire. Les paramètres et les cinq champs d'adresse sont stricts, l'opposition est explicite. La RPC publique est `SECURITY INVOKER`, exécutable uniquement par le rôle serveur. Son corps privilégié est dans le schéma non exposé `naitea_invoice_private`, avec `search_path` vide. Les protections d'origine, le destinataire de test autorisé et Turnstile restent en place dans les routes publiques.

Les données sont dans `naitea_invoice_private.reservation_addresses`, RLS activée et forcée, sans lecture ni mutation directe pour `anon`, `authenticated` ou `service_role`. Les clés étrangères rattachent chaque ligne à un seul rendez-vous ou à une seule inscription. Les index uniques empêchent les doublons. Aucun champ d'enfant, de santé ou de prospection ne s'y ajoute. Ni les métadonnées Stripe, ni les emails Brevo de confirmation ne reçoivent cette adresse.

La lecture professionnelle `GET /api/billing-address` reprend cette adresse pour la réservation concernée, avec la source `reservation`. Le formulaire de facture indique « Adresse renseignée lors de la réservation ». L'adresse peut être relue et ajustée avant la création du document. Les réservations antérieures conservent la reprise depuis la fiche familiale ou les factures. Une saisie publique ne remplace pas l'adresse générale de la famille, et les factures existantes restent inchangées.

## Activation et limites

Migration additive `naitea_reservation_billing` appliquée : **57 migrations**. Le SQL est conservé dans `docs/sql/reservation_billing.sql`, à ne pas rejouer sur la bêta. La CLI Supabase est absente de cet environnement ; l'application a utilisé l'outil de migration connecté après validation sur PostgreSQL jetable.

`NAITEA_BOOKING_BILLING_ENABLED=true` uniquement dans les variables de prévisualisation Cloudflare. La base reste désactivée. Couper ce drapeau rétablit les formulaires et moteurs de réservation précédents ; les coordonnées déjà capturées restent lisibles par leur propriétaire. Aucun secret ou réglage Stripe, abonnement, domaine ou fusion principale n'est modifié.

La collecte ne crée pas de facture et n'envoie aucun nouvel email. La professionnelle prépare toujours son document depuis Facturation. Les confirmations de réservation conservent leur fonctionnement existant. Les documents restent de test sans valeur fiscale. La génération et l'envoi automatique idempotent, la gestion des données manquantes, l'archivage/version des PDF et l'émission fiscale restent des étapes suivantes.

## Vérifications

- **337 tests automatisés** et compilation Wrangler réussis. Les cas supplémentaires couvrent validation, absence de collecte pour le gratuit/liste d'attente, les quatre parcours, l'opposition, la panne d'enregistrement avant Stripe et l'absence d'adresse dans les appels aux fournisseurs.
- **15 contrôles PostgreSQL jetables** : capture transactionnelle et répétition pour les quatre branches, rollback, opposition, isolation, absence de droits directs, fiche familiale non écrasée et reprise dans une facture immuable. Les moteurs de réservation antérieurs utilisent des adaptateurs de test ; le code SQL de capture et de lecture est réellement exécuté.
- Chromium en **1440 et 390 px** : véritables formulaires publics, handlers, transaction PostgreSQL, masquage et restauration, inscription atelier, rendez-vous avec adresse/opposition, puis vrai composant professionnel et préparation d'une facture à partir de l'adresse capturée. Fournisseurs intégralement substitués, aucun email ou paiement réel. Régression du parcours de facturation existant sur les deux tailles.
- PG17 de la bêta : atelier et réservation temporaires, vrai moteur de réservation sur place et capture dans la même transaction, reprise par la propriétaire et refus d'un autre compte/navigateur, puis **ROLLBACK**. Aucune réservation ni adresse de développement conservée. Empreintes des réservations, paiements, deux documents, profil légal et déclarations identiques avant/après.
- Avis de sécurité : aucune nouvelle alerte de niveau avertissement. Un avis informatif RLS sans politique concerne la nouvelle table privée, volontairement inaccessible directement ; les refus réels sont testés. Les avis antérieurs, dont la protection contre les mots de passe compromis désactivée, restent présents.

Reproduction : `node tests/reservation-billing-db.cjs`, puis avec Wrangler local `BASE_URL=http://127.0.0.1:4200 node tests/browser-reservation-billing.cjs`. Installation PGlite temporaire identique aux tests de facturation existants. Captures et rapport dans `/workspace/artifacts/naitea-reservation-billing/`.

## Prochain test avec la fondatrice

Réserver un rendez-vous payant de test en renseignant une adresse fictive et l'email de test autorisé. Après vérification du règlement, ouvrir Facturation et préparer sa facture : les coordonnées doivent être préremplies sans ressaisie. Un parcours sur place permet de vérifier d'abord la réservation sans passer par Stripe ; le document ne sera disponible qu'après un règlement déclaré. Aucun envoi automatique de facture n'est annoncé à cette étape.
