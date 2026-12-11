# Bons cadeaux : charte et achat Stripe de test

Le lot du 11 décembre 2026 conserve les deux polices de la charte sur les champs de « Mon visuel », dans le partage public et le PNG. Les cinq couleurs (principale, secondaire, troisième, fond, textes) sont proposées dans la barre d’outils sur tous les modèles. « Appliquer ma charte » vise l’éditeur actuellement sélectionné ; il conserve les champs variables et leur disposition. Les textes imprimés dans une image restent des pixels : leurs polices ne peuvent pas être remplacées comme celles des champs ajoutés.

## Parcours et périmètre

Depuis le lien du modèle publié, la professionnelle de recette personnalise les prénoms et le message, choisit un montant dans les limites publiées ou un accompagnement actif, puis utilise son adresse Auth confirmée et accepte l’essai. Le récapitulatif présente la protection Turnstile et ouvre Checkout dans la même page. La valeur d’un accompagnement est relue dans le catalogue actif de la propriétaire, avec comparaison du tarif publié. Le montant libre est validé côté serveur ; les sélecteurs d’identité, de prix ou de compte Stripe ne sont pas acceptés.

Le modèle partagé et ses champs sont figés dans la commande. Après confirmation Stripe, le serveur crée une fois un code `TEST-…`, sa valeur et son échéance. Le bon et son téléchargement restent disponibles après actualisation, modification ou retrait du modèle. La confirmation et le remboursement utilisent la présentation Naïtea et le transport Brevo validés pour les réservations. Les emails sont uniquement adressés au compte professionnel vérifié ; aucune adresse de bénéficiaire n’est demandée.

Ce circuit reste réservé à la liste de recette existante, actuellement la fondatrice. Il n’ouvre ni encaissement réel, ni abonnement Naïtea, ni paiement par bon dans les réservations réelles. L’étape « Utiliser » simule l’application du bon dans la page : elle ne réserve aucune prestation et ne débite pas le bon conservé. Sans activation du paiement de test pour le modèle, le précédent circuit local `DEMO-…` reste disponible, sans paiement ni email.

## Installation et retrait

1. Appliquer `20261210130639_gift_brand_fonts.sql` puis `20261211114407_gift_checkout_test.sql`. Le premier validateur conserve la compatibilité des anciens documents. Le nouveau registre de paiements est désactivé par défaut ; aucune offre ni aucun modèle n’est publié automatiquement.
2. Déployer avec `NAITEA_GIFT_CHECKOUT_TEST_ENABLED=true` sur le Worker principal, false en preview. Réutiliser les secrets Stripe de test et webhook existants, ainsi que Supabase, Turnstile et Brevo. Connect conserve Accounts v2 marchand, Dashboard complet, frais et pertes gérés par Stripe, paiements directs sans commission Naïtea.
3. Après vérification de la révision publiée, activer `naitea_gift_checkout_private.settings.enabled`. La liste `naitea_payment_test_private.testers` reste inchangée.
4. Sur `/paiements-test#giftCheckoutSection`, ouvrir « Tester mon bon cadeau ». Depuis l’éditeur, enregistrer le modèle pour mettre à jour son lien avec les polices ; aucun brouillon privé n’est republié par la migration. Après achat avec une carte Stripe de test, vérifier email, personnalisation, PNG et remboursement.

Le webhook `/api/family-payment-test-webhook` est conservé : mêmes événements Checkout et remboursement des comptes connectés, charge utile instantanée. Le nouveau type est `naitea_gift_purchase_v1`. Aucun nouvel endpoint Stripe, secret ou compte connecté n’est nécessaire.

Pour fermer les nouveaux achats, désactiver le registre et `NAITEA_GIFT_CHECKOUT_TEST_ENABLED`. Garder les anciennes clés et le circuit Stripe de test actifs tant que des sessions sont à rapprocher. Le suivi, les remboursements et les notifications existants continuent à fonctionner ; ne pas supprimer le schéma ni réinitialiser les états d’envoi.

## Vérification et données

Le retour `/bon-cadeau.html?suivi=…#modele=…` lit uniquement l’état enregistré ; une visite ne marque pas le bon payé. Un événement signé ou une action explicite relit Stripe sur le bon compte, en mode test, avec le montant, la devise et les identifiants attendus. Un paiement encore en cours ne donne ni code ni téléchargement de bon confirmé. Les liens de suivi utilisent un jeton HMAC distinct des réservations, stocké sous forme de condensat. Ils donnent accès au bon nominatif et sont privés, sans cache, sans indexation ni iframe.

Les réponses incertaines conservent le même identifiant de commande et la clé Stripe de déduplication. La reprise recherche la session existante ; une recherche incomplète ou ambiguë ne permet pas de clôturer l’essai. L’abandon d’une session impayée vérifie son expiration réelle. Sans session associée, la clôture exige l’échéance initiale, une minute de grâce et deux recherches complètes confirmant son absence. Le remboursement intégral est vérifié puis suspend/annule le bon ; il ne crée ni annulation de réservation ni mouvement d’argent réel.

Les tables sont privées avec RLS et sans privilège direct, y compris pour service_role. Les fonctions publiques sont invoker et les fonctions privées definer avec search_path vide. Le suivi professionnel utilise le JWT effectif et l’adhésion active. Le modèle public ne contient jamais les commandes ni leurs codes. La commande comprend une copie du visuel, les prénoms fictifs, le message, l’adresse du compte et les références de paiement de test. Le lien de suivi est borné à deux ans ; la suppression du compte Auth supprime ses essais par cascade. Aucun nouveau contact famille n’est créé. Toute ouverture aux familles réelles ou conservation comptable nécessitera le circuit de production correspondant.

Validation : suite Node/RGPD/construction/dry-run Cloudflare, base PostgreSQL 17 locale avec deux connexions concurrentes (une commande en attente, un code, une prise d’envoi), navigateurs 1440/390/320 px sur vrais gestionnaires et SQL avec Stripe/Brevo/Turnstile simulés. Les scénarios couvrent « Mon visuel » original/paysage/portrait, modèles natifs, polices importées, cinq couleurs, montant 60→100 €, persistance, PNG, paiement interrompu, tarif forgé/périmé, compte étranger, signatures, notifications répétées, remboursement et email incertain. Aucun paiement, remboursement ou email de production n’est déclenché par ces contrôles.
