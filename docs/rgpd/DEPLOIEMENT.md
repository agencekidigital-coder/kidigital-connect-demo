# Déploiement réversible — préparation fondatrice autorisée

Les sections initiales ci-dessous conservent le plan historique. Le 7 décembre, Laureen a explicitement autorisé la préparation réservée à son compte fondatrice. Cette autorisation ne porte pas sur l’ouverture des droits professionnels/familles ni sur les suppressions. La consigne du cahier des charges reste « Travailler sur une branche dédiée, avec migrations réversibles, sans suppression destructive de données ni déploiement en production non validé. »

## Préparer et vérifier

1. Revoir la branche et le dossier juridique ; maintenir la production actuelle. Aucun secret à copier dans le chat ou le dépôt.
2. Préparer dans le dépôt privé de backup, après revue, le correctif `backup-privacy-schema.patch` : inclure `naitea_privacy_private` dans SCHEMAS (DATA_SCHEMAS le reprend). Valider le contrôle de liste et une restauration synthétique. Vérifier la sauvegarde du périmètre existant et toutes les copies avant migration réelle. Coordonner la bascule : créer le schéma inactif, inclure ce schéma dans le backup avec les droits de lecture appropriés, vérifier le nouveau périmètre puis seulement autoriser ses premières écritures fonctionnelles. Ne pas déclencher un dump exigeant un schéma encore absent.
3. Configurer un projet de staging distinct, avec personnes synthétiques, clés dédiées et intégrations simulées. Les aperçus actuels sont volontairement privés de base réelle. Ne pas réactiver leur ancienne URL de production pour faciliter un test.
4. Exécuter `npm ci`, `npm run test:privacy`, puis `npm run check:cloudflare` en dry-run et les tests navigateur synthétiques ; ne pas passer une URL distante aux fixtures locales.

## Migrations et revue des textes

Les cinq migrations de ce chantier sont additives et classées par timestamp dans `supabase/migrations`. Elles créent un schéma privé et des RPC, sans réécriture des dossiers historiques ni activation par défaut. Réaliser leur revue puis leur application en staging ; vérifier grants, RLS et résultats. Le nouveau schéma doit figurer dans le backup dès la première écriture.

`node scripts/privacy-drafts.cjs` génère `SEED_DRAFTS.sql`, qui n’insère que des brouillons. Il n’ouvre aucun contrat. Après accord de l’exploitante et du conseil, compléter les textes, les enregistrer dans l’interface et publier une version complète avec fondatrice MFA, empreinte exacte et référence d’approbation. La publication bloque les placeholders connus ; ce filtre ne remplace pas l’examen humain.

L’activation doit être planifiée : les flags serveur et l’état DB doivent être cohérents, les réservations publiques restant suspendues pendant la préparation des nouveaux contrats. Prévenir les professionnelles, conserver les réservations existantes et leur faire confirmer les versions applicables et le périmètre non médical avant de rouvrir les nouveaux parcours. Une nouvelle réservation doit enregistrer atomiquement contrat et notice. Une ancienne page devenue obsolète doit demander la relecture plutôt qu’enregistrer une autre version.

## Activation autorisée

Après autorisation explicite et vérification du staging seulement : déployer le code approuvé, appliquer les migrations revues, contrôler le schéma et les backups, puis activer l’espace et ses nouveaux parcours avec les textes publiés. `NAITEA_PRIVACY_ENABLED` est false dans la configuration livrée ; le booléen `enabled` DB est également false par défaut. La ligne de build exécute la suite Node et la matrice SQL avant le build.

Ne pas activer `destructive_enabled`, `purges_enabled` ou `NAITEA_PRIVACY_PURGES_ENABLED` lors de cette première bascule. L’effacement réel exige une décision séparée, une simulation, `backup_max_days` et une date de vérification couvrant toutes les copies. Le mode médical ne peut pas être activé par ce schéma.

## Contrôle après bascule et retour arrière

Vérifier deux comptes pro distincts, un compte suspendu, MFA admin, portail email et réception, export/tiers, retrait marketing, version de contrat obsolète, réservation atelier/accompagnement, Google et motifs d’annulation. Contrôler les notifications incertaines plutôt que les renvoyer en boucle.

En cas de retour arrière : désactiver les flags serveur, appliquer `ROLLBACK.sql` et restaurer l’application précédente. Ce retour conserve les dossiers, les acceptations, preuves et identifiants ; il ne supprime pas le schéma privé. Ne jamais annuler une migration en effaçant les demandes réelles ou les preuves pour retrouver une base « vide ».

## Préparation intégrée du 6 décembre

Branche locale historique `audit/rgpd-integrated-2026-12-06` : les cinq migrations RGPD initiales et la migration additive `privacy_conference_links` sont à tester ensemble avec la version WhatsApp déjà publiée. Ne pas rejouer le lot WhatsApp déjà appliqué. Le correctif de sauvegarde reconnaît le schéma RGPD uniquement lorsqu’il existe ; son état final est décrit dans la section du 7 décembre.

Les espaces de rate limiting sont distincts : rédaction 194101, liste de lancement 194102, droits RGPD 194103. Revalider ces identifiants si une autre intégration les utilise. Conserver les purges et suppressions fermées tant que la durée des copies ordinateur/Drive et les preuves de récupération ne sont pas arrêtées. Ne pas pointer un preview sur les données de production pour remplacer cette recette.

## Lot concret du 7 décembre

La version 42c8bfd du site est intégrée à la préparation, avec ses métadonnées et IndexNow. Le correctif des sauvegardes est fusionné et les trois nouveaux workflows ont réussi. Les six textes prêts pour la relecture finale sont cgu_pro, cgu_famille, dpa, privacy, cookies et mentions_legales, version 2026-12-07-candidate1. Les CGV des abonnements et la prospection générale restent en projet et ne sont pas publiées par ce lot. Les publications passent par le contrôle de version/empreinte et la validation fondatrice MFA ; le seed n’insère toujours que des brouillons.

La bascule complète doit expliciter son effet : les professionnelles doivent accepter CGU, DPA et notice avant de nouvelles réservations sous ces versions. Les réservations existantes sont conservées. Les flags de suppression restent faux ; les choix de durée ne constituent pas une autorisation de suppression. La recette native PostgreSQL utilise Auth/Storage synthétiques et ne constitue pas un essai complet des services hébergés.

## Première bascule proposée sur le compte fondatrice

La première bascule ouvre uniquement `/confidentialite-rgpd?administration=documents`, après connexion fondatrice et double authentification. Appliquer les sept migrations RGPD préparées, insérer les huit brouillons de `SEED_DRAFTS.sql`, puis exécuter `ACTIVER_PREPARATION.sql`. La configuration serveur active seulement `NAITEA_PRIVACY_ADMIN_PREPARATION_ENABLED` ; `NAITEA_PRIVACY_ENABLED` et les flags de suppression restent faux. Les previews restent fermés et ne doivent pas accéder à la production.

Le catalogue d’administration montre les six textes relus et les deux projets futurs, sans exposer de dossiers familles en préparation. La fondatrice lit puis valide une version par son empreinte. Les documents déjà publiés sont immuables. Les projets CGV payantes et prospection ne peuvent pas être publiés tant qu’ils contiennent des éléments à compléter. Le registre d’incidents, les droits professionnels/familles et les tâches planifiées restent fermés dans ce mode. Les parcours existants de réservation sont conservés. Une bascule publique distincte sera préparée après cette validation, avec l’acceptation des textes par les professionnelles.

Contrôle : source applicative 42c8bfd intégrée, 529 tests Node, 23 groupes SQL sur PGlite et 23 sur PostgreSQL 17 natif avec Auth/Storage synthétiques, 9 groupes WhatsApp en mode préparation, 9 parcours navigateur à 1440/390/320 px, build et dry-run. Ce mode ne constitue ni une certification de conformité complète, ni une activation de paiements LIVE ou d’usages médicaux.

## Exécution autorisée du 7 décembre 2026

Les sept migrations sont appliquées sur le projet existant, dans cet ordre : `20261207095254_privacy_rights_foundation`, `20261207095301_privacy_family_rights`, `20261207095441_privacy_minimization_retention`, `20261207095513_privacy_administration_mail`, `20261207095519_privacy_contracts_gate`, `20261207095539_privacy_conference_links`, `20261207095544_privacy_founder_document_preparation`. Les fichiers locaux portent désormais les versions générées par le service distant, sans modification de leur SQL.

Le contrôle des 14 nouvelles tables confirme RLS et l’absence de droits directs pour anon/authenticated. Le workflow de sauvegarde chiffrée `47795123972`, exécuté après création du schéma sur le correctif `e36b02c`, a réussi. Le seed a inséré huit brouillons non publiés : six textes complets et deux projets futurs. Seul `admin_preparation_enabled` est activé dans la base ; `enabled`, `destructive_enabled`, `purges_enabled` et `medical_processing_enabled` restent faux.

La page `/confidentialite-rgpd?administration=documents` utilise une connexion fondatrice distincte, sans persistance du token dans le navigateur : mot de passe puis vérification du facteur TOTP déjà configuré, avant toute lecture privée. La session professionnelle existante ne suffit pas à ouvrir les documents. Le lien depuis l’administration mène à cette page. Le test navigateur vérifie le refus d’un code erroné, l’accès après le code valide, la validation d’une empreinte et la fermeture de session à 1440/390/320 px.

Après la mise en ligne, contrôler la révision Cloudflare, les refus d’accès sans authentification et le maintien des formulaires publics. La validation réelle des six textes reste une action de Laureen avec son propre compte et son code. Aucune publication, acceptation au nom des professionnelles, notification ni suppression n’est effectuée par ce déploiement.

Le rapport des tests SQL est écrit par défaut dans `artifacts/privacy` à l’intérieur du dépôt, et non dans un chemin propre à l’environnement de développement. `NAITEA_PRIVACY_REPORT_DIR` permet de choisir explicitement un autre dossier local. Les rapports restent ignorés par Git ; la suite SQL complète continue d’être exécutée avant le déploiement Cloudflare.

Le journal Cloudflare transmis par Laureen confirme un refus `EACCES` sur l’ancien dossier `/workspace/artifacts`, après réussite des 529 tests Node. La panne est reproduite dans un checkout relocalisé avec ce dossier rendu indisponible. Après correction, le même environnement exécute la suite complète, les 23 groupes SQL et le build Wrangler en dry-run avec succès. Aucun test ni contrôle de sécurité n’a été retiré pour permettre le déploiement.
