# Premier lot : paiements familles avec Stripe en mode test

Priorité validée le 8 décembre 2026 : paiements familles d’abord ; abonnements Naïtea en dernier avant le lancement de janvier 2027. Le premier parcours est réservé aux professionnelles de recette autorisées, avec une copie d’un accompagnement, un créneau fictif, paiement intégral ou acompte et suivi Stripe. Les rendez-vous familles actuels restent dans leur circuit : les essais utilisent un registre privé distinct, sans créer de rendez-vous dans l’agenda réel.

Configuration reprise : Accounts v2 marchand, accès au Dashboard complet, Stripe facture les frais au compte professionnel et gère sa responsabilité pour les soldes négatifs ; paiements directs Checkout, sans commission Naïtea. Les remboursements et exigences de vérification se gèrent depuis le compte professionnel. Les comptes déjà associés sont conservés. Une professionnelle ayant déjà un compte indépendant non associé nécessitera un parcours de rattachement vérifié avant généralisation ; la création d’un compte ne doit jamais remplacer silencieusement une association existante.

Mise en place : schéma privé avec accès serveur pour les identifiants Stripe et fonctions SQL vérifiant session effective, membre actif et liste des professionnelles de recette ; montants copiés depuis la prestation du compte. Tous les appels Stripe refusent les clés réelles. Préférer une clé restreinte de test avec uniquement les droits requis, conservée dans les Secrets Cloudflare. Le mode de test existant est repris pour compatibilité avec l’intégration ; créer des environnements Stripe de recette et CI séparés pour les nouveaux essais autonomes.

Le retour navigateur lit l’état conservé ; le webhook signé ou une vérification serveur de la session Stripe constate le paiement. Ni un paramètre d’URL ni le navigateur ne peuvent marquer un essai payé. Les appels répétés conservent le même identifiant et la même clé d’idempotence. Une session créée mais non associée reste à vérifier, sans nouvelle commande automatique. Les emails sont uniquement des confirmations de test à l’adresse de compte vérifiée et sur choix explicite de la professionnelle.

Avant le lancement réel : raccordement au parcours public de réservation et gestion atomique des créneaux, réception des webhooks et rapprochement, gestion des remboursements et litiges, validation du compte pour cartes et versements, informations contractuelles de paiement. Prévoir les composants Stripe account_onboarding, notification_banner et account_management lorsque l’inscription intégrée est retenue ; le premier lot utilise l’inscription hébergée et une alerte de configuration avec lien de reprise.

Le [deuxième lot](family-booking-checkout-test.md) raccorde maintenant les formulaires habituels des accompagnements et ateliers à Stripe **en mode test**. Il utilise de vraies disponibilités avec des réservations explicitement marquées comme tests ; le premier parcours fictif reste indépendant. Les paiements réels et les abonnements Naïtea restent fermés.

L’outil externe de planification Stripe a refusé la transmission d’un message contenant des détails internes d’architecture, de sécurité et de calendrier. Aucun contournement : implémentation à partir des sources locales et des références Stripe disponibles.

## Activation contrôlée

La page `/paiements-test` est accessible depuis Mon compte lorsque la configuration serveur est prête. L’accès aux données et opérations exige une session professionnelle vérifiée, une adhésion bêta active et une inscription dans la liste de recette. Première ouverture limitée au compte de la fondatrice ; les autres professionnelles ne sont pas ajoutées automatiquement.

1. Appliquer la migration `20261208212403_family_payment_sandbox.sql` (désactivée par défaut).
2. Revoir les tests puis déployer le code. `NAITEA_FAMILY_STRIPE_TEST_ENABLED=true` est réservé au déploiement principal ; les previews restent à false.
3. Dans les Secrets Cloudflare existants, conserver une clé **de test** (`rk_test_` de préférence, ou la clé `sk_test_` compatible avec le prototype), `NAITEA_STRIPE_TEST_SECRET_KEY`. La clé doit autoriser les comptes v2, les liens d’inscription, Checkout et les remboursements. Aucune clé réelle n’est acceptée. Ne jamais transmettre de clé dans un message ou dans Git.
4. Le webhook de test utilise `NAITEA_STRIPE_TEST_WEBHOOK_SECRET`. Le nouvel endpoint est `/api/family-payment-test-webhook` ; l’ancien `/api/stripe-test-webhook` reçoit aussi les essais isolés lorsque cette fonction est activée. Événements : checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired, refund.created, refund.updated et refund.failed. Vérifier la réception effective et la clé de signature dans Stripe avant le paiement. La présence d’une clé n’est pas une preuve de livraison.
5. Ouvrir le registre uniquement pour la fondatrice active :

```sql
begin;
insert into naitea_payment_test_private.testers(professional_id)
select f.user_id from naitea_access_private.founders f
join naitea_access_private.members m on m.professional_id=f.user_id and m.status='active'
where f.revoked_at is null on conflict(professional_id) do update set enabled=true;
update naitea_payment_test_private.settings set enabled=true where singleton;
commit;
```

La première professionnelle configure elle-même Stripe depuis la page. Le contrôle automatique des cartes de test ne constitue pas une garantie de versement réel. Le premier paiement et le webhook doivent ensuite être validés avec une carte de test. Un paiement encore ouvert peut être repris ou expiré après vérification ; un paiement effectué peut être remboursé intégralement en mode test. Un remboursement reçu par webhook ou relu depuis Stripe conserve le même identifiant.

Les emails sont désactivés par défaut pour chaque essai. Cocher « M’envoyer la confirmation de test » autorise un envoi unique à l’adresse de compte vérifiée, avec la clé de déduplication du fournisseur. Une réponse incertaine ne provoque aucun nouvel envoi automatique. Le solde d’un acompte reste théorique : ce lot n’encaisse pas son complément.

La confirmation de paiement reprend le transport JSON de l’email fondatrice validé en réception : en-tête `Accept: application/json`, HTML avec encodage explicite et entités pour les caractères accentués. Le contenu utilise la ligne effectivement revendiquée, son adresse de compte et sa clé de déduplication. L’accusé Brevo 201 et la reconnaissance d’une demande déjà connue sont distingués des refus, limites de crédit et réponses incertaines. Le dernier résultat est conservé dans `trials.mail_diagnostic` : étape, code fixe, statut HTTP et message limité à 300 caractères après masquage des secrets et coordonnées. Cette donnée reste privée, sans accès navigateur ni direct au rôle serveur. Une fonction à enveloppe publique invoker vérifie l’accès de recette et le propriétaire via le registre existant avant de terminer l’envoi une seule fois. La migration additive ne remet aucun ancien envoi en attente. En cas de retour au code précédent, la colonne peut être conservée ; ne pas réinitialiser `mail_state`.

Un échec de connexion indique désormais l’étape atteinte (accès, création Stripe, enregistrement ou ouverture de l’inscription), le statut HTTP Stripe et une référence `req_…` strictement validée lorsqu’ils existent. Les messages 401 et 403 distinguent une clé refusée d’autorisations insuffisantes ; aucun corps de réponse fournisseur, clé ou identifiant de compte n’est renvoyé. Un échec de stockage efface le diagnostic de l’appel Stripe précédent pour ne pas lui attribuer cette erreur. Le bouton de configuration ne relance jamais une autre création automatiquement et conserve la clé d’idempotence existante. La capacité publique `available` confirme uniquement la présence d’une configuration au format attendu, pas l’acceptation effective de la clé par Stripe.

Lorsque Workbench ne permet pas de lire le refus, la page indique aussi le code Stripe documenté et le paramètre connu, avec une explication statique lorsqu’elle existe. Le serveur conserve uniquement le dernier résultat de connexion par professionnelle de recette dans `naitea_payment_test_private.connection_diagnostics` : étape, statut, code, paramètre, référence et message limité à 600 caractères après masquage des secrets et coordonnées. Cette table n’est accessible à aucun rôle navigateur ni directement au rôle serveur ; seule une fonction serveur autorise son écriture pour une professionnelle de recette active. Le message fournisseur reste privé et n’est jamais renvoyé au navigateur. Une ouverture de connexion réussie remplace le dernier échec ; aucun historique supplémentaire ni donnée famille n’est ajouté. Un échec de journalisation ne bloque pas la connexion et conserve le diagnostic original.

Le refus réel « Accounts v2 is not enabled for your sandbox merchant » est reconnu même en l’absence de code structuré. Pour ce seul refus, le diagnostic privé conserve les chemins de réglages ou de présentation Connect sur `https://dashboard.stripe.com`, après suppression de toute requête, fragment ou identifiant d’authentification. Les liens externes, liens de connexion et chemins pouvant contenir une clé restent masqués. Ces liens ne sont pas injectés dans la page : ils permettent de retrouver l’activation précise sans orienter la professionnelle vers la vérification générale du compte.

Le connecteur Stripe accessible dans cette session ne dispose pas des droits pour relire le compte professionnel déjà associé au prototype. Cette limitation ne justifie ni remplacement ni nouvelle association automatique. La vérification réelle passe par la connexion de la fondatrice et le parcours de test autorisé.

## Emails de paiement et de remboursement

Les deux parcours de test réutilisent désormais l’habillage de `server/workshop-email.mjs` : logo, pictogramme, carte, récapitulatif et bouton, avec une présentation adaptée au mobile. Le transport Brevo validé, l’adresse Auth confirmée et les clés de déduplication sont conservés. Une confirmation déjà envoyée n’est pas renvoyée lors du changement de modèle.

La migration additive `20261210123041_payment_refund_email.sql` ajoute un état d’email distinct pour les remboursements des essais fictifs. L’action de remboursement dans Naïtea demande cet email ; il est envoyé uniquement après vérification serveur du remboursement intégral réussi sur le bon compte Stripe. Un remboursement encore en cours conserve l’email en attente. L’incertitude d’envoi ne réinitialise pas cet état et ne déclenche aucun deuxième envoi automatique. Le résultat de l’email ne modifie pas le résultat financier du remboursement.

Les anciens essais remboursés restent sans envoi automatique. Depuis leur carte, « Recevoir la confirmation du remboursement » relit le remboursement existant puis demande un envoi unique à l’adresse de connexion confirmée. Cette action ne crée aucun remboursement et ne permet de choisir ni destinataire ni contenu. L’API n’expose que l’état d’envoi ; identifiant de déduplication et diagnostic restent privés. Les emails du parcours habituel continuent à confirmer aussi l’annulation de la réservation et la libération de la disponibilité.

## Retrait sans suppression

Désactiver `NAITEA_FAMILY_STRIPE_TEST_ENABLED`, puis `update naitea_payment_test_private.settings set enabled=false where singleton;`. Aucun compte Stripe ni rendez-vous n’est supprimé. Pour retirer un accès individuel : `update naitea_payment_test_private.testers set enabled=false where professional_id=…;`. Les états déjà confirmés restent dans le registre privé. Un événement de règlement vérifié est conservé même si l’adhésion est ensuite suspendue ; la suspension empêche de démarrer ou consulter de nouveaux essais.
