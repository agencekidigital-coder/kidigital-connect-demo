# Bêta fermée avec de vraies clientes

## Objectif confirmé le 30 novembre 2026

La fondatrice souhaite que les cinq professionnelles utilisent Naïtea pour leur activité et leurs propres familles. Le résultat attendu est un parcours réel : offre publiée, créneau ou place réservé, paiement encaissé par la professionnelle, notification, agenda, fiche familiale, emails et facture. Une répétition avec des familles fictives ne répond pas à cet objectif.

L'aperçu actuel reste un environnement de test jusqu'à validation et activation du parcours réel. Son guide et ses avertissements sont donc conservés. Le changement de cible n'autorise pas à convertir les documents TEST, à débiter une carte, à migrer les données ou à modifier une configuration de production sans une livraison concrète vérifiée.

## Priorité d'ouverture précisée le 1er décembre

**Décision la plus récente :** Laureen souhaite ouvrir la prise en main professionnelle dès le **2 décembre**, pendant que le paiement en ligne sera finalisé dans les jours suivants. Ce premier accès concerne la configuration de l'activité ; l'ouverture aux familles et les encaissements restent un lot distinct. Voir [beta-configuration-launch.md](beta-configuration-launch.md), le périmètre réellement sauvegardé, les verrous et le parcours d'invitation. Les cinq adresses seront fournies demain ; ne pas retarder la préparation pour les attendre. Les paragraphes suivants conservent le contexte de la discussion précédente sur le paiement.

La fondatrice demande le chemin le plus rapide et sûr vers une utilisation par ses cinq testeuses et leurs familles. Conserver les comptes, invitations, MFA et réglages de connexion validés ; concentrer le développement sur réservation, confirmation, agenda/famille et règlement. Le projet de recette est un outil technique, pas un nouveau parcours d'installation à imposer à la fondatrice ou aux testeuses.

Une ouverture avec règlement direct auprès de la professionnelle a été proposée pour réduire le délai. **Cette réduction de périmètre n'est pas acceptée à ce stade** : la fondatrice demande combien de temps prendrait le paiement en ligne. L'estimation communiquée est de **3 à 5 jours de travail technique et vérification** pour le parcours réel avec paiements/factures, à confirmer selon le raccordement des comptes et la recette. Ce n'est pas une date garantie ; les vérifications Stripe de la plateforme et des professionnelles ont leur propre délai. Ne pas traiter la question de délai comme un accord pour des paiements hors plateforme.

La base réutilisable est Checkout/Connect Accounts v2, paiement direct sur le compte de la professionnelle, signatures et rapprochement des montants/devise/mode, idempotence, abandon et notification. Travaux restants identifiés dans le code : gardes email/projet/pilote, comptes et événements live distincts, factures actuellement forcées TEST, remboursements réels non implémentés. Ne pas présenter ces points comme déjà activés ni demander des clés live dans le chat. Les autres intégrations peuvent garder leur cadenas.

## Lot réservations préparé le 3 décembre

Laureen a précisé que les testeuses actuelles ne proposent pas de consultations de santé. Le parcours non médical de réservation, les réglages d’ouverture, le CRM et les emails sont développés et validés localement. La migration distante est appliquée après l’autorisation précise de Laureen le 3 décembre, et ses droits ont été contrôlés. Les réglages professionnels sont préparés pour publication ; les réservations restent fermées. Voir [beta-family-bookings.md](beta-family-bookings.md) pour le résultat concret, les tests, les limites et la reprise.

## Audit effectué

Lecture du code et des métadonnées Supabase du projet existant, sans données de familles ni clés secrètes. Aucun changement de base, de Stripe, d'email, de domaine ou de déploiement dans cette passe.

- Projet Supabase actif, PostgreSQL 17 ; **58 migrations appliquées**. Ne pas rejouer les fondations.
- **24 tables inspectées avec RLS activée**, dont les tables privées de facturation. Ce constat ne remplace pas les tests des politiques, des fonctions et de la révocation d'accès.
- Aucun dispositif dédié d'invitation, de membre de cohorte ou d'accès d'assistance trouvé dans les tables inspectées. Les clients utilisent aussi directement Supabase : fermer une page web ne protège donc pas les données.
- Avis de sécurité signalé : protection contre les mots de passe compromis désactivée. Évaluer une réponse adaptée et son éventuel coût ; ne pas activer un abonnement payant automatiquement.
- Stripe Connect existe déjà : comptes professionnels avec Dashboard Stripe complet, frais et responsabilité des soldes négatifs gérés par Stripe, paiements directs sur le compte connecté, sans commission applicative. L'audit ne propose pas de changer ce modèle.
- Les comptes connectés, sessions et événements traités sont **de test**. Le code rejette le mode réel ; les identifiants et secrets de test ne constituent pas une configuration de production.
- Les réservations et envois sont limités à l'adresse pilote. Cette restriction existe à plusieurs niveaux, pas seulement dans un formulaire.
- La facturation impose `is_test` et une numérotation `TEST-AAAA-NNNNNN`. Les emails et PDF précisent l'absence de valeur fiscale. Ces documents ne doivent jamais être réétiquetés comme des factures réelles.
- Le catalogue public et certaines coordonnées/photos sont enregistrés au serveur. Le contenu complet de la fiche de démonstration et le studio local ne forment pas une fiche professionnelle synchronisée.

## Parcours à livrer

| Étape | Comportement attendu en bêta réelle | Point à compléter ou à vérifier |
| --- | --- | --- |
| Accès professionnel | Chaque testeuse active son compte autorisé et retrouve ses données sur un autre appareil. | Invitations, révocation, accès aux API et politiques des appels Supabase directs. |
| Présentation et offres | La famille voit la bonne professionnelle, ses coordonnées, prix, modalités, lieux et conditions. | Projection publique cohérente, aucun prénom, portrait, avis ou contenu de démonstration hérité. |
| Réservation | Les places/créneaux sont contrôlés, la bonne famille est liée au rendez-vous. | Ouverture aux emails des familles des seules professionnelles autorisées, quotas, adresse d'intervention à domicile distincte de la facturation. |
| Paiement | La famille paie la professionnelle choisie, intégralement ou avec acompte selon l'offre. | Comptes Stripe réels vérifiés, clés serveur et webhooks réels distincts, contrôle du compte, montant, devise et mode. |
| Confirmation | Agenda, fiche famille, notification et confirmation concordent. | Envoi transactionnel au destinataire de la réservation, réponse vers la bonne professionnelle et état d'envoi fiable. |
| Rappels | La famille reçoit les informations utiles avant son atelier ou rendez-vous. | Couvrir les deux types d'événements, fuseau Paris, arrêt après annulation, absence de doublons et quota du fournisseur. SMS maintenu bloqué. |
| Annulation et report | La professionnelle applique ses conditions sans perte de place, double réservation ou montant trompeur. | Replanification, conséquences sur acompte/solde, remboursement réel et avoir si nécessaire, notifications. Les corrections de test ne remboursent pas un paiement. |
| Facture | Le bon document est émis au nom de la professionnelle et transmis à la famille. | Identité réelle et TVA, série chronologique tenant compte des factures déjà émises ailleurs, acompte/complément/avoir, PDF figé et archivage. |
| Assistance | Laureen intervient dans le compte concerné pour résoudre un problème. | Rôle serveur protégé, authentification renforcée, motif, durée, périmètre et journal d'actions. Aucun mot de passe cliente partagé. |

## Premier lot livré

Les invitations et le back-office d’assistance sont développés et testés. Après son premier refus automatique, la migration Supabase a reçu l'autorisation ciblée de la fondatrice et a été appliquée le 1er décembre 2026 : **59 migrations**. Le compte `contact@naitea.fr` est créé, confirmé et actif comme fondatrice. **MFA et assistance validées réellement par Laureen**, avec vérification ciblée de la session renforcée et du journal de fin d'intervention. **Les restrictions sur invitation sont désormais activées**, après acceptation de l'invitation du compte historique `ldeman.poupischool@gmail.com` qui porte le pilote Stripe et les offres de test. Les deux membres sont autorisés, les autres anciens comptes sont conservés sans accès métier/public. Le garde d'accès a été contrôlé en base ; **Laureen valide aussi l'essai de connexion non invitée dans une session privée**. Le pilote utilise une place à libérer avant les cinq invitations externes. Le parcours avec de vraies familles demeure fermé jusqu'à livraison des lots suivants. Voir `docs/cohort-access-beta.md` avant toute reprise.

## Ordre de réalisation

### 1. Accès des professionnelles et assistance

Créer le registre serveur des professionnelles autorisées et le parcours d'invitation/activation/révocation. L'autorisation doit être vérifiée par les politiques de données et les opérations privilégiées, y compris les appels directs depuis le navigateur. Les rôles ne viennent ni du stockage local ni de `user_metadata`.

Préparer l'assistance de la fondatrice avec une identité distincte, des droits contrôlés, un motif et une traçabilité. Les tests doivent couvrir compte A contre compte B, compte désactivé avec un ancien jeton, session expirée et tentative d'auto-attribution d'un rôle. Ce lot peut être développé sans connaître les cinq adresses ; leur association sera faite ensuite.

### 2. Séparer l'environnement réel et la démonstration

Choisir et vérifier l'isolation des données de travail réelles sans créer automatiquement une infrastructure payante. Conserver le pilote de test, son historique et ses archives. Ne pas transformer les réservations, règlements ou factures fictifs en données réelles.

**Recette indépendante créée le 1er décembre :** après confirmation du devis fournisseur à montant mensuel nul, le projet Free `naitea-recette` (`yeigmyugwtpcepdefioz`, `eu-central-1`) est créé et vérifié `ACTIVE_HEALTHY`. Il est vide, sans table publique ; contrôles fournisseur security/performance/health terminés sans finding warning/critical. Le projet actuel conserve ses comptes, la MFA et les invitations ; les futures migrations seront préparées/testées sur la recette avec des données fictives avant proposition sur le projet actuel. **Aucune structure métier ni application n'est encore raccordée à la recette.** Voir [beta-environments.md](beta-environments.md). Les réservations/factures du projet actuel restent en mode pilote TEST ; la création du projet ne les ouvre pas aux familles.

Fixer l'origine publique, ses callbacks d'authentification et son HTTPS. Le raccordement du domaine acheté doit préserver les enregistrements email IONOS. Préparer une procédure de sauvegarde/restauration vérifiée et un arrêt contrôlé des nouvelles réservations en cas d'incident, sans supprimer les réservations existantes.

**État de la préparation des sauvegardes, 1er décembre :** le fournisseur confirme que l'organisation Naïtéa est sur l'offre **Free**. Les sauvegardes quotidiennes accessibles concernent Pro/Team/Enterprise ; pour Free, Supabase recommande des exports réguliers via la CLI et une conservation hors du projet. Les fichiers Storage ne sont pas inclus dans le seul export de base ; les photos et autres objets nécessitent une copie distincte. Les paramètres serveur, clés, SMTP et DNS ont aussi leur procédure de récupération propre. Ne pas annoncer une sauvegarde complète ou une restauration validée avant les essais effectifs.

Le dépôt applicatif `agencekidigital-coder/kidigital-connect-demo` est **public**. La préparation utilise le dépôt **privé distinct** `agencekidigital-coder/naitea-backups`, créé par Laureen puis ajouté à l'installation GitHub de Codex après le refus initial de création par l'intégration. L'accès et le caractère privé sont maintenant vérifiés. Les sauvegardes iront uniquement dans des artefacts chiffrés, avec aucune donnée/clé privée commise dans Git. Faire d'abord une exécution manuelle et une restauration isolée avant toute planification ; vérifier les quotas disponibles sans activer de paiement.

Le dispositif est préparé dans ce dépôt privé, commit `fa7eed1e2d6564a693289838daf441afbeb48c0c` : workflow manuel reconnu par GitHub, CLI Supabase 3.4.0 vérifiée par empreinte, client PostgreSQL 17 léger épinglé par digest, TLS `verify-full` avec certificat, exports en lecture, chiffrement GnuPG asymétrique et déchiffreur local sans restauration automatique. La clé publique seule est dans GitHub ; le kit privé de récupération est remis séparément à la fondatrice. Ne pas régénérer cette clé lors d'une reprise ; conserver les anciennes clés en cas de rotation. Conservation prévue sept jours, limite 20 Mio par archive chiffrée ; pas de planification active.

**26 contrôles réels sur deux PostgreSQL 17 locaux jetables avec données fictives** : exports, chiffrement avec la clé de récupération, restauration, Auth/métadonnées Storage, données multilignes, séquences, relations, RLS, droits, cohorte fermée, documents de test, mauvais certificat, archive altérée, traversée de chemins, clé publique incapable de déchiffrer et erreurs sans publication ni fuite de mot de passe. Le rapport est dans le dépôt privé ; aucun enregistrement du projet Supabase réel n'a été exporté et aucune restauration de ce projet n'a été effectuée. Cette recette ne valide pas les paramètres Auth chiffrés ou les fichiers Storage du fournisseur.

Laureen a conservé le kit privé et téléchargé la première archive de 16 h 19. Le test de récupération a révélé que cette archive devait aussi inclure les définitions Auth/Storage et le déclencheur d'inscription pour reconstruire une base vierge. Le périmètre a été complété sans changer la clé : `auth`, `storage`, `supabase_migrations`, déclencheurs et règles personnalisées, attributs publics des rôles et versions gérées sont maintenant chiffrés avec le reste. **Nouvelle archive complète à conserver : exécution privée `46688587814`, artefact `15511187970`, créée le 1er décembre à 17 h 15 (Paris), expiration le 8 décembre à 17 h 15.** TLS verify-full et empreintes validés ; **33 contrôles sur données fictives et restauration réelle SQL isolée validée : 70 tables, 77 relations, compteurs, rôles, création de fiche à une inscription, cohorte fermée, administration refusée sans second facteur et isolation de deux comptes**. Aucune écriture du vérificateur sur le projet en service ; conteneur et fichiers en clair supprimés. Rapport technique uniquement dans le dépôt privé `reports/real-isolated-restoration.json`, aucun identifiant de famille, session ou clé publié. Cette validation porte sur PostgreSQL : **les services Auth/Storage, leurs clés et les réglages serveur ne sont pas encore validés en récupération**. Inventaire de l'archive initiale : 3 buckets et 6 objets Storage à sauvegarder séparément. Prochaines étapes : conservation indépendante de la nouvelle archive par Laureen, objets Storage, paramètres serveur/Auth puis planification validée ; l'accès vraies familles reste fermé. Sources : [sauvegardes Supabase](https://supabase.com/docs/guides/platform/backups), [sauvegarde/restauration officielle](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), [téléchargement des objets Storage](https://supabase.com/docs/guides/storage/management/download-objects).

### 3. Fiabiliser le parcours public et les emails

**Point sauvegardes fichiers/configuration au 1er décembre :** le dépôt privé dispose de workflows manuels Storage et configuration, avec **22 contrôles fictifs réussis**. Après ajout du secret serveur par Laureen, **les 6 objets privés (662 225 octets, 3 buckets) sont réellement copiés, chiffrés et récupérés avec tailles/empreintes/métadonnées vérifiées**, run `46745846413`, artefact `15539979064` ; expiration le 8 décembre à 22 h 10 Paris. La dernière configuration versionnée a été archivée et déchiffrée : run `46747434337`, artefact `15540528745`, 11 fichiers et paramètres Auth publics observés ; expiration le 8 décembre à 22 h 19 Paris. Cette copie remplace la précédente `46713132335`. Clé GPG et secrets DB/Storage déjà configurés, ne pas les refaire. La clé serveur n'est pas conservée dans les fichiers déchiffrés ; la confirmation d'email reste requise. Les valeurs secrètes et réglages privés des fournisseurs ne sont pas dans l'archive de configuration ; récupération complète du service Auth/Storage non validée. Les lectures automatiques `/api/public-config` et `/api/deployment` ont reçu HTTP 403 depuis le Cloud et GitHub. **Laureen confirme ensuite que la page `/connexion.html` s'affiche normalement en navigation privée** : ce contrôle d'affichage humain est validé. Cela ne vérifie pas les deux endpoints refusés ni une nouvelle connexion complète ; aucune protection n'est modifiée et la cause du refus automatique reste indéterminée. Procédure et état des accès : dépôt privé `docs/server-recovery.md`, rapports `collection-fixture.json`, `server-configuration-verification.json` et `real-storage-verification.json`. Copie indépendante des dernières archives à confirmer avant l'ouverture aux vraies familles.

Servir les vraies coordonnées et offres depuis le compte canonique. Remplacer les limites à l'adresse pilote par une autorisation du compte professionnel, tout en conservant protection anti-robot, validation, quotas et idempotence. Vérifier la création/liaison familiale sans rapprochement hasardeux ni accès à une autre professionnelle.

Collecter uniquement les informations nécessaires. Pour une séance à domicile, demander l'adresse d'intervention ; ne pas la déduire d'une adresse de facturation. Préparer les confirmations, annulations, reports et rappels pour les familles concernées. L'échec d'un email ne doit pas annuler une réservation validée ni suggérer de payer à nouveau.

### 4. Encaissements et factures réels

Conserver le modèle Connect existant : l'accompagnante est l'entreprise payée. Chaque compte réel doit être raccordé ou créé par un parcours pris en charge puis vérifié ; examiner aussi le cas des testeuses qui ont déjà un compte Stripe. Ne pas leur demander de transmettre une clé secrète. Les formalités Stripe et coordonnées bancaires se font dans le parcours sécurisé du fournisseur.

Préparer une configuration serveur réelle distincte, des comptes/ressources de paiement séparés du test, et des événements Connect signés. La confirmation repose sur le paiement vérifié, jamais sur la seule page de retour. Réconcilier aussi paiement incertain, expiration, remboursement et doublon. Le statut d'acceptation des cartes ne garantit pas à lui seul un versement bancaire.

Livrer la facturation réelle séparément des documents TEST : série, identité légale, régime de TVA validé par la professionnelle, dates, détail des acomptes/soldes, avoirs et archives. Prévoir la continuité avec sa numérotation existante ; ne pas repartir automatiquement à 1. Aucune conversion des documents historiques, aucun règlement réel déclenché par le développement.

### 5. Données et conditions d'utilisation réelles

Finaliser les notices et responsabilités Naïtea/professionnelle, sous-traitants, conservation, demandes d'accès/effacement et distinction des emails transactionnels et marketing. Les factures ont des obligations de conservation distinctes des données de prospection. Ne pas transformer la case d'information d'une réservation en accord publicitaire.

Limiter ce premier service à l'organisation et à la réservation. Évaluer les informations réellement collectées dans ce contexte périnatal ; éviter diagnostics, dossiers médicaux et récits de santé dans les notes ou les échanges de support. Le bandeau cookies et l'activation de RLS ne constituent pas seuls une validation RGPD.

### 6. Recette avant ouverture aux familles

Faire le parcours complet sur un compte professionnel neuf autorisé : compte, autre appareil, offre, disponibilités, fiche publique, atelier et rendez-vous, coordonnées familiales, paiement intégral/acompte/sur place, notification, agenda, facture et réception email. Tester aussi simultanéité, place complète, abandon, annulation/report, remboursement/avoir, session expirée et isolation entre deux professionnelles.

Les scénarios de développement restent dans un environnement isolé avec données de test. L'activation réelle et tout paiement réel de contrôle constituent une étape finale distincte avec la fondatrice ; pas de débit de développement ni de coordonnées familiales réelles introduites dans le pilote actuel.

Après validation du lot réel, adapter le guide d'accueil : les instructions « familles fictives » et « paiement de test » ne disparaissent que dans l'environnement effectivement autorisé. Inviter les cinq professionnelles puis ouvrir leurs liens aux familles.

## Fonctions qui peuvent conserver le cadenas

Google, Meta, publication sociale automatique, SMS et communauté peuvent rester bloqués pendant cette bêta. Les bons cadeaux nécessitent leur propre parcours serveur d'achat, utilisation, solde, remboursement et facturation avant une ouverture réelle ; la démonstration actuelle ne suffit pas. Le studio peut conserver son export local si cette limite est clairement indiquée.

## Sources et preuves

- Métadonnées Supabase et migrations consultées le 30 novembre 2026 ; `docs/stripe-connect-beta.md` décrit la configuration existante.
- Réservations : `server/bookings.mjs`, `server/public-appointments.mjs`, `server/booking-config.mjs`.
- Paiements : `server/stripe-test-connect.mjs`, `server/workshop-checkout.mjs`, `server/appointment-checkout.mjs` et contraintes de périmètre pilote de la base.
- Factures : `docs/sql/test_invoices.sql`, `server/test-invoice-model.mjs`, `server/invoice-delivery.mjs` et fonctions de `docs/sql/invoice_automation.sql`.
- [Tests Connect Accounts v2](https://docs.stripe.com/connect/testing?accounts-namespace=v2), [préparation de la mise en service Stripe](https://docs.stripe.com/get-started/checklist/go-live), [webhooks Connect](https://docs.stripe.com/connect/webhooks).
- [Protection des mots de passe Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
