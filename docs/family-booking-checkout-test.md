# Stripe de test dans les réservations habituelles des familles

Ce lot du 9 décembre 2026 raccorde les accompagnements et ateliers publiés au compte Stripe de test déjà associé à la professionnelle. Depuis la fiche publique, la famille choisit son créneau ou ses places, renseigne le formulaire habituel, accepte les conditions et continue vers Checkout. Le paiement peut être intégral ou un acompte défini par la professionnelle. Le mode « au choix » conserve aussi le règlement sur place. Les bons cadeaux et abonnements Naïtea ne font pas partie de ce lot.

L’ouverture reste limitée à la liste de recette existante, actuellement la fondatrice. Un paiement en ligne exige son adresse Auth confirmée et l’acceptation explicite du test. Aucun argent réel n’est débité. Le code refuse les clés réelles et conserve la configuration Connect validée : Accounts v2 marchand, Dashboard complet, frais et responsabilité des pertes gérés par Stripe, paiement direct sur le compte connecté sans commission Naïtea. Aucun compte n’est remplacé ou associé automatiquement.

## Activation

1. Appliquer `20261209152554_family_booking_checkout_test.sql`. Le nouveau registre est désactivé par défaut. La migration conserve les contraintes des anciens pilotes et ne publie ni ne modifie aucune offre existante.
2. Déployer le code avec `NAITEA_FAMILY_CHECKOUT_TEST_ENABLED=true` sur le Worker principal. Les previews restent à false. Les clés `NAITEA_STRIPE_TEST_SECRET_KEY` et `NAITEA_STRIPE_TEST_WEBHOOK_SECRET` déjà configurées sont réutilisées. Les connexions Supabase, Turnstile et Brevo restent requises.
3. Vérifier la révision déployée et les accès, puis activer uniquement le nouveau registre :

```sql
update naitea_family_checkout_private.settings set enabled=true where singleton;
```

La liste `naitea_payment_test_private.testers` reste inchangée. Le webhook existant `/api/family-payment-test-webhook` reçoit les mêmes événements Checkout et remboursement ; les nouveaux paiements sont distingués par `naitea_kind=naitea_family_booking_v1`. Utiliser les événements des comptes connectés, avec charge utile instantanée. Une clé de signature présente ne prouve pas à elle seule une livraison effective.

## Recette depuis une offre

Dans les accompagnements ou ateliers de son espace, la professionnelle autorisée choisit le paiement intégral, l’acompte ou « au choix », enregistre puis publie son offre avec des disponibilités futures. Les tarifs et publications existants ne sont jamais changés automatiquement. Ouvrir ensuite `/paiements-test#familyCheckoutSection`, section « Depuis mes offres », puis le lien « Tester » de l’offre. Le même lien est accessible depuis la fiche publique de la professionnelle.

Renseigner son adresse de connexion confirmée, choisir les conditions et confirmer le test. Checkout accepte la carte de test `4242 4242 4242 4242`, une date future et trois chiffres. Les créneaux ou places sont réellement occupés dans l’agenda pendant le test, avec `is_test=true`. Les réservations gratuites et sur place conservent leur circuit habituel. La limitation existante de cinq réservations individuelles par adresse et par jour s’applique aussi aux tests.

La section de suivi affiche les trente dernières réservations issues de ce parcours, leurs montants et le solde prévu sur place. Elle propose une vérification explicite, l’abandon d’un paiement non réalisé et le remboursement intégral du montant effectivement débité en test. Un remboursement réussi annule la réservation et libère la disponibilité ; un remboursement encore en cours conserve la réservation. Après un acompte, le solde reste dû sur place : aucun second paiement automatique n’est créé.

Les confirmations et annulations de test sont envoyées uniquement à l’adresse Auth confirmée ayant explicitement accepté le test. Elles utilisent le transport Brevo validé et une clé de déduplication propre à chaque événement. Un résultat incertain n’entraîne aucun second envoi automatique. Ces tests sont exclus des files ordinaires d’emails, rappels et synchronisation Google des familles.

L’option [facture dans la confirmation](family-booking-purchase-documents-test.md) joint maintenant le PDF du règlement aux prochains paiements autorisés. Elle reprend l’identité connectée et conserve une archive identique au téléchargement professionnel ; l’avoir accompagne le remboursement confirmé.

## Réservations et rapprochement

La base garde les mêmes verrous de planning et de capacité que le parcours sur place. La préparation, les conditions, l’information de confidentialité et le montant d’origine sont enregistrés atomiquement. Le tarif, l’acompte et la quantité viennent de l’offre relue côté serveur. Un devis ou des conditions devenus obsolètes imposent de rouvrir le formulaire.

Le retour `/reservation/paiement-famille?t=…` lit l’état conservé. Un événement Stripe signé ou une action de vérification relit la session sur le bon compte connecté et contrôle mode test, montant, devise et identifiant de réservation. Une simple visite, un paramètre d’URL ou une réponse navigateur ne peut pas confirmer le paiement. Le jeton de retour est opaque, conservé uniquement sous forme de condensat en base ; la page est privée, sans cache ni indexation. Les formulaires intégrés restent des sélecteurs : coordonnées, protection et paiement se terminent en page complète.

Une réponse réseau incertaine garde la réservation et son identifiant. La vérification recherche la session existante ; une recherche incomplète ou ambiguë ne libère rien. L’abandon explicite expire la session impayée puis vérifie son état terminal. Sans session associée, la libération exige l’expiration initiale, une minute de grâce et deux recherches Stripe complètes confirmant son absence. Aucun simple délai local ne libère une réservation liée à un paiement non vérifié. Si un paiement inattendu apparaît après une libération, il est signalé à vérifier sans reprendre une place déjà attribuée.

Les tables privées n’accordent aucun accès direct aux rôles navigateur ou serveur. Les fonctions publiques sont invoker et appellent des fonctions privées à privilèges limités. Le suivi professionnel utilise le JWT effectif et l’adhésion active ; un changement de compte efface les données affichées. Les identifiants Stripe et diagnostics fournisseur ne sont pas inclus dans le modèle navigateur.

## Retrait et vérification

Pour fermer les nouvelles réservations de test, désactiver le registre ci-dessous et `NAITEA_FAMILY_CHECKOUT_TEST_ENABLED`. Garder les clés existantes et `NAITEA_FAMILY_STRIPE_TEST_ENABLED` tant que des sessions sont à rapprocher : les liens de suivi et webhooks continuent à traiter leurs paiements. Ne pas supprimer le schéma ni réinitialiser les états d’envoi.

```sql
update naitea_family_checkout_private.settings set enabled=false where singleton;
```

Validation locale : suite Node complète, contrôles de confidentialité en base, construction et simulation de déploiement Cloudflare ; tests de concurrence PostgreSQL 17 dans une base locale jetable ; navigateur à 1440, 390 et 320 pixels sur le Worker et les formulaires réels avec Stripe/Brevo simulés. Les tests couvrent acompte, places multiples, confirmation unique, abandon, remboursement, compte étranger, signatures, devis modifié, réponse incertaine et paiement tardif. Aucun paiement, email ou rendez-vous de production n’est créé par ces contrôles locaux. La validation finale de réception Stripe/Brevo se fait ensuite avec la fondatrice depuis son offre.
