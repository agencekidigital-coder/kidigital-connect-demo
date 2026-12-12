# Suivi et documents d’achat des bons cadeaux en test

La page professionnelle **Bons cadeaux** lit `/api/gift-booking-payments` avec la session vérifiée. Les compteurs portent sur tous les achats Stripe de test confirmés du compte, même lorsque seuls les 30 derniers achats sont affichés. Les remboursements sont indiqués séparément. Le [parcours de réservation avec un bon de test](gift-reservation-redemption-test.md) relie les utilisations confirmées au calendrier et au solde stocké ; elles alimentent le troisième indicateur.

L’identité connectée et les réponses tardives sont contrôlées avant affichage. Un changement de compte efface immédiatement la liste et les compteurs. Les achats, les liens privés de suivi et les données de facturation ne sont pas copiés dans le stockage local de la démo.

## Activer le PDF automatique

1. Compléter l’identité professionnelle dans `/parametres-facturation` : identité légale, adresse, SIREN, statut et régime de TVA applicable.
2. Dans **Bons cadeaux → Le PDF avec la confirmation d’achat**, choisir le traitement fiscal des bons et activer l’envoi automatique pour les prochains achats de test.
3. Le formulaire familial demande alors l’adresse de facturation de l’acheteur, ou son opposition explicite en tant que particulier.

Un bon à usage unique, dont le lieu et la TVA sont connus à l’émission et confirmés par la professionnelle, produit une facture de bon cadeau de test avec le calcul HT/TVA applicable. Un bon à usages multiples produit un reçu d’achat de test sans TVA facturée à l’émission. Le choix n’est pas présumé par Naïtea. Les documents restent marqués **sans valeur fiscale** tant que les paiements sont en test.

## Émission et envoi

La préparation de Checkout fige l’identité de l’émettrice, sa version, le traitement fiscal et l’adresse de l’acheteur. Les données de facturation restent privées et ne sont transmises ni au modèle partagé ni aux métadonnées Stripe. Une notification signée ou la vérification serveur du paiement déclenche la création du document dans la même transaction que le bon payé. Un simple retour sur le site ne suffit pas.

La séquence `TEST-AAAA-NNNNNN` est celle des documents de test de cette professionnelle, avec l’année de Paris et une numérotation transactionnelle. Le PDF généré avec le moteur existant est archivé avec une empreinte SHA-256 avant la prise en charge de l’email. Il est joint à l’unique confirmation Brevo, et non envoyé dans un second message. Les montants, identités et PDF archivés ne changent pas après modification du profil.

Si l’archivage échoue avant l’envoi, aucune requête email n’est faite ; une nouvelle vérification du même achat peut terminer la préparation. Après une tentative de livraison, le mécanisme de réservation d’envoi et la clé d’idempotence existants empêchent une réexpédition automatique, y compris si la réponse du prestataire est incertaine.

Un remboursement intégral confirmé produit un avoir numéroté lié au document initial, conservant son identité et son traitement fiscal. Il est joint à l’email de remboursement existant. Les anciens achats sans document ne sont ni refacturés ni réexpédiés automatiquement.

Les nouvelles tables sont privées, avec RLS et sans accès direct même pour `service_role`. Le paramétrage utilise un RPC invoker et un contrôle de session/membre/testeur ; l’émission et l’archivage passent par des fonctions privées au `search_path` vide. Les ventes réelles, les abonnements Naïtea, l’extension de la liste de testeurs et la consommation réelle des bons restent fermés.

## Vérification

Tests SQL et HTTP avec identités, paiements et emails fictifs : profil incomplet, prix et paiement vérifiés, adresses, snapshots immuables, facture/reçu/avoir, exactitude des centimes, archive et empreinte, une seule livraison, panne avant envoi et reprise, isolation entre comptes, permissions privées, agrégation au-delà de 30 achats.

Tests navigateur sur les formats importé original, A6 paysage et portrait et les modèles natifs, avec écrans 1440, 390 et 320 pixels. Le tableau professionnel vérifie aussi l’actualisation, la configuration du PDF, les réponses tardives, un propriétaire incohérent et la déconnexion. Aucun paiement, remboursement ou email réel n’est créé par ces tests.
