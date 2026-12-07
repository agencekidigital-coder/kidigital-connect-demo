# Chantier RGPD — état de travail, 5 décembre 2026

## Mandat et limites de livraison

Le cahier des charges transmis demande un audit et des corrections sur le périmètre complet pros/familles (paiements, agenda, emails, IA, fichiers, sauvegardes, iframes inclus). Branche dédiée : `audit/rgpd-full-platform-2026-12-05`, issue de `7f7d5167277bb7591845b2a9ed2f18500f8d823f`. Aucun changement de production, déploiement ou suppression destructive sans validation. Les migrations sont préparées et testées localement, avec retour arrière. Les écarts ne peuvent pas être déclarés résolus sur la seule base d’un texte juridique.

## Informations confirmées par l’exploitante

- Laureen DEMAN, entrepreneur individuel KIDIGITAL ; SIREN 943 666 222 ; SIRET 94366622200014.
- 31 rue Verte, 59710 Ennevelin ; contact@naitea.fr.
- Fiche professionnelle gratuite ; Naïtea PRO 9,90 €/mois ; PRO+ 19,90 €/mois.
- Abonnements mensuels sans engagement ; franchise en base de TVA déclarée : « TVA non applicable, article 293 B du CGI ». Conditions de prise d’effet de résiliation, règlement, remboursement et révision de prix encore à valider.
- Les testeuses actuelles ne proposent pas de consultations de santé ; un tel usage est envisagé à l’avenir. La demande actuelle exige des protections effectives et la fermeture du périmètre médical/HDS tant qu’il n’est pas validé.

## Constat initial vérifié

- Projet Supabase `eedbpqawsrkopoonqpbx`, actif, PostgreSQL 17.11, région `eu-central-1` (Francfort).
- Métadonnées inspectées sans lire les dossiers des familles : 41 tables Naïtea, dont 19 publiques ; RLS activée partout. Les politiques d’admission `naitea_cohort_gate` sont **restrictives**. 224 fonctions ; chemins de recherche des fonctions privilégiées bornés. Une fonction publique SECURITY DEFINER est le déclencheur d’inscription, non exécutable par anon/authenticated.
- Aucun droit direct anon sur les tables publiques Naïtea. Les RPC anonymes existants exposent des projections d’ateliers publiés ; leur code et leurs filtres restent à examiner dans la matrice d’accès.
- Trois buckets de photos privés, JPEG, 2 Mo maximum. Les photos publiées disposent de projections publiques explicites.
- Conseillers Supabase : couverture sécurité/performance/santé complète ; aucune alerte critique retournée ; protection contre mots de passe compromis désactivée ; 16 avertissements d’optimisation RLS. Les tables privées sans politique sont fermées par conception, pas à ouvrir pour faire disparaître les informations du conseiller.
- L’export de compte existant couvre la configuration, pas la réversibilité de l’ensemble des familles/réservations/documents.
- Les formulaires CRM/import contiennent des champs libres `children` et `notes` : un avertissement seul ne bloque pas la collecte de santé. Les imports manuels sont actuellement limités aux contacts de test ; les réservations réelles constituent un autre parcours.
- Stripe : métadonnées d’identifiants techniques, mais titre de prestation envoyé comme libellé de paiement ; risque de révélation indirecte de santé à réduire. Les flux présents restent en mode TEST : l’hypothèse d’une application complète est le périmètre cible, pas la preuve que LIVE/Meta/marketing sont effectivement raccordés.
- IA : seuls titre/catégorie/publics publics sont envoyés, pas de lecture du CRM par le modèle ; quotas partagés et contrôle d’admission actifs. Données Google/familles exclues des paramètres autorisés.
- Consentement cookies actuel : aucune catégorie facultative activable, pas de traceur facultatif constaté. Le consentement marketing est distinct des messages transactionnels.
- Dépôt privé de sauvegarde examiné en lecture ; rapports de restauration SQL isolée (70 tables, 77 relations, 19 contrôles) et de déchiffrement de six objets vérifiés. Reprise Auth/Storage complète et copies téléchargées encore à valider. Patch d’ajout du schéma RGPD préparé hors dépôt public, non appliqué à distance.
- Recherche de secrets : les quatre résultats `sb_secret_…` proviennent de fixtures de tests ; aucune entrée `.env`/clé privée dans l’archive de démonstration examinée. Cela n’est pas un audit de tout l’historique Git.

Les métadonnées détaillées et inventaires sont conservés hors dépôt dans `/workspace/artifacts/naitea-rgpd-2026-12-05/` (`database-metadata.json`, `function-definitions.json`, `function-grants.json`, `storage-grants.json`, `advisors.json`, `source-audit-inventory.json`). Aucune donnée familiale n’y est copiée. Le texte du cahier des charges est attaché dans `/workspace/attachments/e13ccc4a-0585-4364-a90f-59a9e548834c/Texte collé.txt`.

## Vérification de référence

`npm test` : 488 tests réussis au début du chantier. Moteur PostgreSQL local PGlite disponible dans `/tmp/naitea-pg-tests`. Helpers historiques `tests/helpers/access-database.cjs`, migrations `supabase/migrations/`, définition d’admission `docs/sql/cohort_access.sql`. Le script de matrice d’admission est `tests/access-db.cjs`.

CLI Supabase 3.4.0 disponible dans `/tmp/naitea-supabase-bin/supabase` ; utiliser `SUPABASE_HOME=/tmp/naitea-schema-cli SUPABASE_TELEMETRY_DISABLED=1`. Cinq migrations CLI préparées et compilées dans le moteur SQL local ; aucune appliquée au projet distant. La migration fondation est complète. PGlite 0.6.1 est désormais épinglé comme devDependency et le build exécute la suite Node puis la matrice SQL.

## Travaux à concrétiser

1. Dossier `/docs/rgpd` demandé, risques prouvés séparés des contrôles non vérifiés, cartographie et sources CNIL/ANS/RGPD.
2. Espace Confidentialité & RGPD pro/famille/fondatrice ; demandes typées, vérification d’identité proportionnée, délais calendaires, décisions et traçabilité, exports contrôlés, consentements marketing distincts.
3. Contrats/notices versionnés et acceptations vérifiables ; DPA téléchargeable, projets signalés comme tels, sans publier un contrat non validé ; registres de traitement/violation et modèles.
4. Conservation configurable, gel juridique, simulations, purges bornées et auditables, réversibilité ; aucune purge destructive activée sans approbation.
5. Fermer techniquement les champs cliniques/non structurés du parcours non médical ; empêcher l’import de notes médicales et la fuite dans IA/Stripe/analytics ; maintenir les usages non médicaux et les fonctionnalités métier.
6. Isoler les aperçus/tests de la base réelle ; renforcer la chaîne d’accès et la minimisation, compléter les tests inter-tenant, consentements, droits, rétention et non-régression.

Sources initiales : [RGPD complet](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX%3A32016R0679), [CNIL responsable/sous-traitant, art. 28/32/33/35](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4), [CNIL AIPD](https://www.cnil.fr/fr/gerer-les-risques), [ANS HDS](https://esante.gouv.fr/labels-certifications/hebergement-des-donnees-de-sante), [L1111-8 CSP](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049577902/2026-06-30).

## État de reprise, 6 décembre 2026

Implémentation en place : `server/privacy-rights.mjs`, `server/privacy-documents.mjs`, `assets/privacy-workspace.*`, deux pages dédiées, raccordement Worker/compte/admin/nav ; portail famille sécurisé, droits, contrats/notices et preuves atomiques de réservation, admin MFA, files transactionnelles, réglages/notice pro, limitation et effacement contrôlé. CRM en mode RGPD utilise des RPC journalisées et des notes fermées ; imports sans mapping de notes/enfants ; motifs d’annulation contrôlés ; Stripe libellé générique ; IA filtre de coordonnées ; aperçus déconnectés du réel.

Les suppressions sont désactivées à trois niveaux. Un effacement opérationnel conserve le dossier en cours pour examen des prestataires et purge les payloads d’emails métier en attente ; les envois en vol, finance et gels imposent une revue. Une clôture finale exige une décision expliquée avec référence de preuve. Les photos et éléments historiques écartés font l’objet d’un complément d’export, pas d’une fausse copie complète.

Tous les documents demandés existent, plus huit projets juridiques, modèles, seed de brouillons, plan de déploiement et rollback non destructif. Lire `README.md`, `VALIDATION.md`, `DEPLOIEMENT.md`. Les étapes juridiques/fournisseurs/HDS ne sont pas déclarées achevées.

Vérifications : 501 tests Node, matrice SQL complète (schéma historique + cinq migrations), matrice admission, navigateurs confidentialité 1440/390/320, non-régression édition pro 1440/390, build Cloudflare dry-run passés. Les non-régressions réservations et Google sont également passées à 1440/390/320 ; résultats dans /tmp/naitea-rgpd-*.log. Les 18 groupes de matrice SQL incluent le chargement effectif des huit brouillons et l’effacement d’une réservation annulée avec sa file d’emails. Aucun email réel, paiement, migration distante ni déploiement de ce chantier. Ne pas lancer de test contre des familles réelles.

Artifacts : `/workspace/artifacts/naitea-rgpd-2026-12-05/` contient les preuves et `backup-privacy-schema.patch` (une ligne basée sur le script privé actuel). Aucune donnée familiale copiée. Le livrable est prêt pour un commit local dédié et une archive de relecture, sans push ni déploiement non validé. Aucun agent délégué utilisé dans cette reprise.

## Étape du 6 décembre après validation du parcours WhatsApp

Contrats publics vérifiés et références actualisées, sans acceptation nouvelle ni présomption de DPA Workspace pour le Drive personnel. Cycles DB/objets/configuration des 4 au 6 décembre constatés réussis. Correctif du backup privé testé et préparé en PR n° 1 (brouillon, sans fusion). Recette PostgreSQL 17/GPG fictive : 107 contrôles, plus matrice de 605 prérequis. Copies lisibles ordinateur/Drive personnel confirmées ; procédure de remplacement préparée, aucun accès ou effacement sur ces supports.

Version applicative 9dd6f85 intégrée à la branche locale de préparation. Migration additive de droits sur les liens Meet/WhatsApp : exports isolés, effacement des URLs et de l’association familiale, empreinte anti-réutilisation, rétention bornée avec simulation/flags/gels. Tests de réservations futures, liens inter-tenant et maintien des gels. Aucun envoi réel ni activation RGPD/purge. Les garanties des comptes, durées des copies et staging hébergé restent à finaliser avant activation.

## Préparation fondatrice du 7 décembre

Règles 12 mois / 7 jours / 15 jours confirmées. Backups privés fusionnés et nouveau cycle complet réussi. Source 42c8bfd intégrée. Six textes sans placeholders préparés, CGV payantes et marketing général non publiés. Ajout d’un mode de préparation strictement fondatrice/MFA, catalogue de versions et validation par empreinte. Portails métier/public, incidents et tâches planifiées restent fermés en préparation. Tests Node, PGlite, PostgreSQL 17 natif et navigateur ; aucune publication ou purge en production.
