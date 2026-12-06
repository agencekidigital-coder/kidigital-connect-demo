# Déploiement réversible — validation requise

Ce plan prépare une opération concrète ; il n’a pas été exécuté sur les services distants. La consigne de Laureen dans le cahier des charges est « Travailler sur une branche dédiée, avec migrations réversibles, sans suppression destructive de données ni déploiement en production non validé. »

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
