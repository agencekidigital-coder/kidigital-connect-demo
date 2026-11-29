# Notifications de paiement de la bêta

La cloche de `/pro` affiche les paiements Stripe de test vérifiés pour les ateliers et les rendez-vous individuels du compte connecté. Elle remplace les notifications fictives de la démonstration sur cette page uniquement.

## Source des notifications

`GET /api/payment-notifications` vérifie le jeton auprès de Supabase Auth, puis lit les tables privées de paiements. Seules les lignes `paid` avec une date `settled_at` sont retenues. Les relations vers les réservations et les ateliers ou accompagnements vérifient le propriétaire avant la limite de résultats. Les réponses sont privées, sans cache.

L'identifiant de notification dépend du type et de la réservation. Les répétitions du webhook, une actualisation de la page de retour ou une synchronisation manuelle ne créent donc pas de notification supplémentaire. Le règlement et l'envoi d'email gardent leur fonctionnement existant.

La création du flux n'a nécessité aucune table, migration, configuration Stripe ou dépense de fournisseur. Il lit maintenant aussi l'agrégat du [registre distinct des déclarations sur place](manual-receipts-beta.md) pour actualiser le solde. Les identifiants Stripe, jetons de retour, noms, emails, téléphones et adresses des familles ne sont pas inclus dans le flux.

## Utilisation

- La cloche affiche le nombre de notifications non lues.
- Le centre présente le montant reçu, le titre de la prestation, la date du paiement et le solde éventuel. Les paiements sont indiqués comme tests.
- Les actions permettent de marquer une notification ou toute la liste comme lue, d'actualiser et d'accéder aux ateliers ou au jour du rendez-vous.
- Le flux est actualisé à l'ouverture, au retour sur l'onglet et toutes les 60 secondes lorsque l'espace professionnel est visible.
- Une déclaration ou sa correction provoque aussi une actualisation du solde. Un acompte Stripe garde son montant et son identité même lorsque le solde déclaré passe à zéro. Une déclaration ne crée pas de nouvelle notification Stripe.
- Les erreurs de lecture ne sont pas présentées comme une absence de paiements.

Seuls les identifiants de notifications lues sont mémorisés sur l'appareil, dans une clé distincte par compte professionnel. La lecture n'est pas synchronisée entre appareils. Aucune donnée financière du flux n'est persistée dans le navigateur par ce module.

La liste présente les 100 paiements les plus récents et indique lorsque des paiements plus anciens existent. Elle ne remplace pas un registre financier. Les règlements sur place non vérifiés, réservations gratuites et sessions non payées ne produisent pas de notification de paiement. Les bons cadeaux restent hors de ce flux tant que leur paiement serveur n'est pas raccordé.

## Vérification

La suite racine couvre le filtrage, l'authentification, l'isolation entre comptes, les données corrompues et les doublons. Le scénario `tests/browser-payment-notifications.cjs` utilise uniquement un serveur local et des données fictives pour vérifier l'interface sur ordinateur et mobile, le changement de compte et les réponses tardives. Aucun paiement ni email réel n'est déclenché par ces tests.

La fondatrice a validé les notifications des paiements de test, y compris l'acompte de 15 € pour une prestation de 50 €. Le scénario de déclaration sur place vérifie maintenant en navigateur que le complément de 35 € actualise le solde sans modifier l'acompte ni ajouter une notification de paiement en ligne.
