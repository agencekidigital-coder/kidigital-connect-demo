# Facture dans la confirmation des réservations de test

Les paiements Stripe du parcours habituel des accompagnements et ateliers peuvent joindre automatiquement leur facture PDF à l’email de confirmation existant. Un remboursement intégral vérifié joint l’avoir à l’email de remboursement et d’annulation. Aucun second email de facturation n’est créé.

## Réglage professionnel

Compléter l’identité légale dans `/parametres-facturation`, puis ouvrir `/paiements-test#familyCheckoutSection`, bloc **La facture avec la confirmation**, et activer les factures automatiques. Le réglage est réservé aux professionnelles déjà autorisées aux paiements de test. L’enregistrement contrôle la version du réglage et celle du profil affiché ; une modification concurrente demande une actualisation.

Le formulaire familial demande alors l’adresse de facturation du parent adulte, ou son opposition explicite en tant que particulier. Cette adresse reste distincte de l’adresse du rendez-vous à domicile. Elle n’est pas demandée pour le paiement sur place, les réservations gratuites ni une réservation entièrement réglée par un bon. Les informations de facturation ne sont pas envoyées à Stripe, au modèle public ou au stockage du navigateur.

Le réglage porte sur les prochains paiements. Les anciens paiements ne produisent pas de documents rétroactifs et les emails déjà traités ne sont pas réexpédiés. Une réservation préparée avec la facturation activée conserve son document et son avoir éventuel après désactivation du réglage.

## Montants et pièces jointes

Un paiement intégral produit une facture de test. Un acompte produit une facture d’acompte portant uniquement sur la somme encaissée, avec le tarif total et le reste dû indiqués séparément. Pour les ateliers, le prix et l’acompte sont multipliés par les places réservées côté serveur. Un complément Stripe après application d’un bon porte uniquement sur ce complément ; ce lot ne refacture pas le montant réglé par bon et n’émet pas de nouvelle facture pour une réservation sans paiement Stripe. La fiscalité complète de la consommation des bons à usages multiples et des règlements ultérieurs reste à traiter avant les ventes réelles.

La préparation de réservation fige l’identité légale, sa version, le nom du parent et son adresse. Seul un règlement confirmé par Stripe déclenche le document numéroté dans la transaction du paiement. Un retour navigateur, un abandon, un paiement encore en cours ou un paiement tardif à vérifier ne produit pas de facture de réservation confirmée.

Les factures et avoirs utilisent le registre existant `naitea_test_invoices`, les calculs HT/TVA en centimes et le compteur commun `TEST-AAAA-NNNNNN` par professionnelle et année de Paris. Les documents restent sans valeur fiscale en mode test. Le remboursement crée un avoir distinct lié à l’original, avec ses identités et sa TVA figées. Il ne modifie pas la facture initiale.

Les octets du PDF sont archivés avec SHA-256 avant la prise en charge de l’email. Le téléchargement depuis la carte du paiement professionnel restitue le même fichier que la pièce jointe. Il exige une session vérifiée du propriétaire et ne donne aucun lien public vers le PDF. Une panne d’archivage avant l’envoi peut être reprise par **Vérifier le paiement**. Une réponse incertaine après une tentative Brevo ne déclenche jamais une nouvelle tentative automatique.

L’ancienne file optionnelle de factures exclut les réservations et avoirs gérés par ce circuit, pour éviter un deuxième email. Ses autres sources restent inchangées.

## Déploiement et contrôle

Appliquer la migration additive `20261212143030_family_booking_purchase_documents.sql`, puis publier le Worker. Les nouveaux réglages sont désactivés par défaut. Les indicateurs et secrets Stripe/Brevo existants sont conservés ; aucun paiement réel, abonnement ou nouvel accès de test n’est activé. La désactivation du réglage arrête les nouveaux documents, sans supprimer les documents et archives existants.

Les tests utilisent des bases jetables, les formulaires et le Worker réels, et des fournisseurs Stripe/Brevo simulés : acompte individuel, atelier avec plusieurs places, TVA, opposition à l’adresse, identité figée, répétition, remboursement en cours puis réussi, fichiers identiques, droits entre comptes, panne d’archivage, réponse email incertaine, absence de reprise historique et exclusion de l’ancienne file. PostgreSQL 17 vérifie aussi deux confirmations simultanées. Le navigateur vérifie 1440, 390 et 320 pixels avec `NAITEA_VERIFY_FAMILY_DOCUMENTS=true node tests/browser-family-checkout.cjs` après construction. Aucun paiement, remboursement ou email réel n’est créé par ces contrôles.
