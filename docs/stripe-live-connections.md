# Préparer les paiements réels des familles

L’espace `/parametres-paiements` prépare les trois catégories d’offres : accompagnements, ateliers et bons cadeaux. Il est réservé à la session courante d’une professionnelle invitée et active. Enregistrer cette préparation ne crée aucune réservation, facture, charge ou demande de remboursement. Les abonnements Naïtea restent une étape distincte.

## Connexion Stripe

Le compte plateforme autorisé est `acct_1Ugf7k6zY9AAE4g0`. Le serveur vérifie cette identité avant de créer un compte professionnel Accounts v2 français. Chaque professionnelle lance elle-même l’inscription hébergée par Stripe. Le compte dispose du Dashboard complet ; Stripe est responsable des frais et pertes ; aucune commission Naïtea n’est définie. Les capacités carte, virements et les exigences sont suivies séparément. Le retour navigateur ne prouve pas l’activation.

Une tentative de création conserve un identifiant durable. Une réponse perdue réutilise la même clé d’idempotence. Une tentative non résolue de plus de 23 heures demande une vérification ; elle ne peut pas recréer silencieusement un compte après l’expiration de l’idempotence Stripe. Un compte associé ne peut pas être remplacé par le navigateur.

Les données réelles sont dans `naitea_live_payments_private`, avec RLS forcée et aucun accès direct aux tables. Les comptes de test et l’ancien registre réel ne sont ni copiés ni modifiés. Les API publiques renvoient uniquement des états et des informations appartenant à la professionnelle, jamais les clés Stripe ou les identifiants de ses comptes connectés.

## Configuration du serveur

Cloudflare → `naitea-beta` → Production → Variables et secrets :

- `NAITEA_STRIPE_LIVE_CONNECT_ENABLED=true` est versionné dans Wrangler ; les aperçus le désactivent.
- `NAITEA_STRIPE_LIVE_SECRET_KEY` est un secret `rk_live_` ou `sk_live_` donnant les droits nécessaires à Accounts v2, Account Links et à la lecture des événements. Pour les ventes, il faut aussi pouvoir créer, relire, lister et expirer des sessions Checkout, lire les PaymentIntents et les paiements, consulter et créer des remboursements sur les comptes connectés. Il doit appartenir à la plateforme ci-dessus. L’autorisation du connecteur Stripe dans ChatGPT ne renseigne pas ce secret serveur.
- `NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET` est le secret de signature de la destination allégée `https://naitea.fr/api/stripe-connect-events`.
- `NAITEA_STRIPE_LIVE_WEBHOOK_SECRET` est distinct : il appartient à la destination instantanée `https://naitea.fr/api/family-payment-webhook`.

Ne pas copier les secrets dans Git ou dans une conversation. Les clés de test ne sont jamais acceptées pour ces routes. Le serveur requiert l’origine canonique `https://naitea.fr` et l’accès professionnel actif.

## Destinations d’événements

La destination allégée écoute **Votre compte** (`events_from=["@self"]`). Les objets Accounts v2 représentant les professionnelles appartiennent à la plateforme. Événements : `v2.core.account.updated`, `v2.core.account.closed`, `v2.core.account[configuration.merchant].updated`, `v2.core.account[configuration.merchant].capability_status_updated`, `v2.core.account[requirements].updated`, `v2.core.account[defaults].updated`.

Chaque notification est vérifiée sur ses octets bruts, avec une tolérance de cinq minutes. Le serveur relit l’événement v2 et l’état actuel du compte ; une ancienne notification ne rétablit pas une capacité supprimée. Les URL présentes dans les événements ne sont jamais suivies. La réception peut mettre à jour un compte dont la professionnelle a été suspendue, sans lui réouvrir l’accès.

La destination instantanée **Naïtea — paiements des familles** écoute les **comptes connectés** (`@accounts`, version `2026-11-18.endive`). Les paiements sont des charges directes sur le compte de la professionnelle. Les onze événements de Checkout, remboursement et litige sont énumérés dans `server/stripe-live-webhooks.mjs`. Les parcours de test gardent leur propre destination. Le serveur refuse le même secret pour plusieurs usages.

Une livraison de test signée par la destination réelle prouve uniquement la réception du webhook. Elle ne modifie aucun paiement réel. Une requête GET renvoie 423 si la configuration serveur est incomplète et 405 si la route attend une notification POST signée. Le second résultat ne garantit ni la signature ni la livraison.

## Vérification des paiements

Chaque commande doit être enregistrée côté serveur avec son compte professionnel, son montant en centimes et son identifiant de session Checkout. La session porte l’identifiant de commande dans `client_reference_id`. La session et son PaymentIntent portent tous deux `naitea_kind=naitea_live_family_v1` et `naitea_order_id` dans leurs métadonnées. Une notification seule ne peut créer ni associer une commande. Les ventes extérieures à Naïtea restent hors du registre.

Le serveur relit la session sur le compte connecté, avec le PaymentIntent et la charge. Il vérifie l’identité, le montant en euros et la capture, puis relit les remboursements de la charge. Les doublons sont filtrés par identifiant d’événement. Une mise à jour concurrente impose une nouvelle lecture. Une donnée incohérente ou indisponible renvoie 503 à Stripe pour une nouvelle tentative. Un paiement tardif, un remboursement partiel ou un litige impose une vérification. La fermeture des ventes ne coupe pas la réception pour les commandes existantes.

Le registre privé conserve pour chaque notification liée à une commande son identifiant, son type, la commande et la date de réception. Il ne conserve ni le corps de la notification ni les informations de carte. L’affichage de la page de retour ne peut valider aucun paiement.

## Facturation et ouverture

La professionnelle choisit sa série, le prochain numéro encore disponible, sa politique de remise à zéro annuelle et les offres à proposer. Aucun prochain numéro n’est présélectionné. La série `TEST` est refusée ; les réglages utilisent une version pour détecter les modifications concurrentes. Le premier document verrouille la série. L’attribution des numéros et la mise à jour de la réservation partagent une transaction.

Les migrations initialisent `preferences.enabled=false` et `settings.enabled=false`. Le Worker de production utilise `NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED=true` pour les paiements des familles. L’ouverture s’applique aux accompagnements, ateliers et boutiques de bons cadeaux sélectionnés par la professionnelle et autorisés dans le registre. L’espace professionnel indique la préparation du compte et l’ouverture effective de chaque offre. Les aperçus gardent les paiements réels désactivés.

Pour une recette limitée, `NAITEA_FAMILY_LIVE_WORKSHOP_ID` cible un atelier précis en complément de l’autorisation en base. `NAITEA_FAMILY_WORKSHOPS_TEST_ONLY=true` permet alors aux autres ateliers éligibles de proposer le parcours Stripe de test. Les deux variables sont absentes de la configuration de production pour permettre l’ouverture des ateliers autorisés.

## Parcours des familles

La migration `20261214213457_family_live_orders.sql` ajoute les ventes, les documents et la file d’envoi des bons. Seul le serveur appelle `naitea_live_checkout`. Chaque commande vérifie l’offre sélectionnée, le tarif, la disponibilité, les conditions acceptées et le profil de facturation. L’acompte ou le prix intégral tient compte du nombre de places pour un atelier. Le retour privé permet de reprendre ou d’abandonner un paiement. Un abandon libère la réservation après confirmation de l’expiration.

Les bons à montant libre donnent accès aux accompagnements éligibles de la professionnelle. Un bon spécifique donne accès à son accompagnement. Le solde est réservé sous verrou. Le parent peut régler la différence sur place ou en ligne. Quand il ne doit rien payer en ligne, la réservation et la consommation du bon sont validées dans la même transaction, sans session Stripe.

Pour vendre des bons, vérifier la qualification fiscale configurée dans les paramètres de facturation des bons. Un bon à usages multiples donne lieu à un reçu à l’achat. Pour un bon à usage unique, le traitement fiscal doit être connu avant la vente. Les justificatifs prennent en compte le montant déjà facturé à l’achat. Les documents sont archivés et joints aux e-mails de confirmation ou de remboursement.

Dans `/parametres-paiements`, la professionnelle peut consulter ses 100 dernières ventes, télécharger les justificatifs et demander un remboursement intégral. La demande reprend la même clé d’idempotence. Seule la vérification Stripe déclenche l’avoir et l’annulation du paiement par carte. L’annulation d’une réservation réglée exclusivement par bon recrédite le bon. Un bon utilisé ou réservé ne peut être remboursé depuis cette page. Les litiges et remboursements partiels nécessitent une vérification manuelle.

## Exploitation

- Avant toute ouverture, contrôler les deux réceptions signées sur les destinations de production, la capacité de paiement et de virement, la série de factures, les offres choisies et le profil vendeur. Ne jamais renseigner les dates de réception à la main. Le HTTP 200 de la destination de test ne valide pas celle de production.
- Chaque nouvelle commande exige le réglage de production du Worker, l’ouverture globale dans la base, l’activation individuelle de la professionnelle et l’autorisation de l’offre. Un échec du parcours réel ne déclenche jamais une commande fictive.
- La migration `20261215155127_live_offer_activation.sql` laisse les autorisations fermées. Seul un opérateur peut positionner `offers.approved` sur les lignes précises de la professionnelle, par catégorie et identifiant d’offre. Vérifier le compte Stripe, la version des préférences et la liste des offres sélectionnées avant d’ouvrir les trois niveaux dans une même transaction. Vérifier ensuite les pages publiques et les offres autorisées via `can_sell`. Ne pas créer de transaction bancaire pour contrôler l’ouverture.
- Dans « Mes paiements », la sélection `offers.enabled` permet à la professionnelle de suspendre et rétablir les offres autorisées. Toute nouvelle offre reste fermée par défaut. La boutique doit conserver au moins un accompagnement éligible. Pour retirer l’autorisation d’une offre, retirer son approbation sans toucher aux commandes existantes.
- Si la création de session reste incertaine, le minuteur recherche la commande sur le compte connecté sans initier de deuxième paiement. Contrôler les commandes encore en attente après les tentatives de rapprochement dans Stripe et dans le registre. Ne jamais relancer une vente pour résoudre une réponse perdue.
- Pour suspendre les nouvelles ventes après ouverture, fermer `settings.enabled` en conservant le Worker, les clés, les webhooks et les envois opérationnels pour les commandes en cours. Ne pas supprimer les tables ou renuméroter les pièces.

## Vérification

`tests/live-payment-connect.test.mjs`, `tests/live-family-payment-events.test.mjs` et `tests/live-family-checkout.test.mjs` vérifient les RPC PostgreSQL sur une base jetable. Ils couvrent les sessions, l’isolation des comptes, la configuration, les notifications signées et la mise à jour de commandes fictives. Tous les appels Stripe et Brevo y sont interceptés. La vérification navigateur couvre l’enregistrement et l’affichage à 1440, 390 et 320 pixels. Les migrations n’effectuent aucune reprise historique.

## Diagnostic du secret serveur

`/api/deployment` renvoie un état fixe `stripeLiveKeyStatus` : `missing`, `test_key`, `publishable_key`, `webhook_secret`, `invalid_format`, `configured` ou `disabled`. Il ne renvoie ni la clé, ni sa longueur, ni un extrait. Les espaces et retours à la ligne autour d’une clé valide sont supprimés ; les retours à la ligne internes et clés masquées sont refusés.

Avant de créer un compte professionnel, le bouton « Vérifier la connexion Stripe » effectue uniquement une lecture de l’identité et de l’état de soumission de l’activation de la plateforme avec la clé serveur. Il exige la session et l’invitation actives de la professionnelle ; aucune tentative de création, réservation ou opération financière n’est enregistrée par cette vérification. La présence d’une clé au bon format ne suffit pas à prouver ses droits.

Une activation non soumise (`details_submitted=false`) est signalée avant de réclamer une tentative de création. La fondatrice doit terminer l’activation du compte **plateforme Naïtea**, en mode réel, dans le Dashboard Stripe (« Vérifier votre entreprise » / « Activer les produits »), avec les informations légales, le compte bancaire et l’acceptation des conditions. Le site ne renvoie aucun détail personnel de ces exigences. La vérification de la clé ne garantit pas que Stripe autorisera une nouvelle création. Les capacités carte et virements de la plateforme ne conditionnent pas les charges directes des professionnelles ; leurs comptes existants peuvent toujours être vérifiés et les notifications continuent d’être traitées.

## Transactions PostgREST du chargement

La fonction publique `naitea_live_payment_workspace` doit rester `VOLATILE` : le contrôle `require_member()` verrouille en lecture partagée la ligne de l’invitation active. [PostgREST exécute les RPC STABLE en transaction READ ONLY, même en POST](https://docs.postgrest.org/en/v13/references/transactions.html#access-mode-on-functions), ce qui interdit ce verrou et provoque `25006`. Cela ne modifie ni les droits ni les données de l’invitation. Les tests de connexion appliquent désormais ce choix de transaction selon la déclaration réelle de chaque RPC.

Les erreurs de chargement, de schéma ou de disponibilité renvoient un état indisponible. Seules les erreurs explicites d’accès renvoient une invitation inactive ; une session révoquée demande une reconnexion. Aucun détail brut du fournisseur n’est renvoyé au navigateur.

## Diagnostic privé des refus Stripe Connect

La dernière erreur de connexion est conservée par professionnelle dans `naitea_live_payments_private.connection_diagnostics` : étape, tentative durable, statut HTTP, code et paramètre autorisés, référence Stripe et message expurgé limité à 600 caractères. Les clés, jetons, e-mails, téléphones et URL sont masqués avant l’enregistrement ; la base refuse aussi les secrets reconnaissables. La table impose RLS et n’accorde aucun accès direct aux rôles navigateur ou serveur. Seul un RPC de service, après vérification de l’accès professionnel, peut enregistrer ce diagnostic. Il n’apparaît jamais dans le modèle de l’espace ou la réponse publique.

Un refus Connect peut persister après la soumission du dossier et l’activation des capacités du compte plateforme ; ce statut ne prouve pas l’autorisation de créer des comptes connectés. Le détail privé permet de vérifier la condition réellement demandée sans répéter les formalités déjà terminées. Une panne de l’enregistrement du diagnostic préserve l’erreur d’origine et ne déclenche aucune nouvelle création, modification de tentative ou opération financière.

## Comparaison des environnements Stripe

Une annulation de test ne prouve la livraison au webhook des familles que si Naïtea enregistre la notification signée sur cette destination. Une sandbox distincte peut avoir sa propre plateforme Stripe.

Avant l’ouverture des encaissements, un opérateur peut demander une comparaison ponctuelle en insérant la ligne unique dans `naitea_live_payments_private.environment_check`. Le site ne propose aucune commande pour déclencher ce contrôle. La demande expire au bout de deux heures. Pendant les quinze minutes suivant la construction du Worker de production, le minuteur existant vérifie toutes les trois minutes si une demande est en attente. Un traitement interrompu peut reprendre après deux minutes.

Le Worker interroge uniquement `GET /v1/account` sur la plateforme réelle puis, si elle correspond à Naïtea, dans l’environnement de test. Il conserve le résultat de la comparaison ou la catégorie d’erreur et les horodatages. Il ne conserve ni les clés, ni les réponses, ni les identifiants Stripe. Ce diagnostic ne modifie aucun statut de livraison, de commande ou de paiement. Une correspondance des comptes laisse la signature du webhook à vérifier séparément.

## Vérifier la réception des notifications de paiement avant l’ouverture

La destination Connect de production doit écouter `checkout.session.expired` pour les comptes connectés, sur `https://naitea.fr/api/family-payment-webhook`. Le secret de cette destination est distinct de ceux des essais et des notifications de compte.

Seul un opérateur de la base peut demander ce contrôle en insérant le `professional_id` du compte de contrôle autorisé dans la ligne unique de `naitea_live_payments_private.delivery_check`. Le déploiement ne crée aucune demande. Le minuteur du Worker de production consulte cette table toutes les deux minutes pendant les vingt premières minutes du déploiement. La demande expire au bout de dix minutes et ne peut être prise en charge qu’une fois. Les encaissements doivent être fermés partout, le compte actif, la notification de connexion déjà reçue et la première notification des paiements encore attendue.

Après vérification de la plateforme, le Worker crée une session Stripe Checkout en mode `setup` sur ce compte, sans montant, client ou commande. Il conserve l’empreinte SHA-256 de son identifiant et demande aussitôt sa fermeture. Aucun lien n’est partagé. Stripe impose aussi une expiration automatique 45 minutes après la demande si la fermeture immédiate échoue.

- `expired_at` indique que Stripe a confirmé la fermeture de la session.
- `received_at` et `event_id` identifient la notification signée dont le compte, la référence et l’empreinte correspondent. Une fermeture seule ne suffit pas.
- Si la réception manque, consulter les livraisons de la destination Connect de production et le diagnostic privé (`failed_stage`, `http_status`, `stripe_reference`) avant toute intervention. Ne pas relancer à l’aveugle.

Ce contrôle ne valide aucun débit ni aucun remboursement. Les réglages d’encaissement restent inchangés.

## Vérifier un lien Checkout existant

Pour une commande bloquée avant l’ouverture de Stripe, vérifier d’abord que la session est déjà enregistrée. Un opérateur peut inscrire uniquement l’identifiant de la commande concernée dans `naitea_live_payments_private.checkout_checks`. Le site ne propose aucune action publique pour demander ce contrôle.

Pendant les vingt premières minutes suivant la construction du Worker de production, le minuteur lit au plus une demande par minute. La demande doit dater de moins de dix minutes et la commande doit toujours être en attente, sans paiement identifié ni vérification manuelle. Le serveur interroge Stripe en lecture seule et contrôle la session, le compte, le montant et la destination. Il ne visite pas le lien, ne crée aucune session et ne modifie aucune vente.

- Les résultats `ready` et `ready_opaque` indiquent un lien Stripe utilisable au moment de la lecture. Le second indique que son chemin ne commence pas par l’ancien préfixe suivi de l’identifiant de session. Le lien doit rester intact, y compris sa partie après le dièse.
- Un résultat différent appelle une vérification avant toute nouvelle commande. Une demande en cours ou sans résultat ne prouve aucun débit. Les notifications signées restent indispensables pour confirmer les paiements.

Le diagnostic conserve la référence interne de la commande, des horodatages et un résultat prédéfini. Ne pas copier de lien privé, d’adresse électronique ou de clé dans les journaux.
