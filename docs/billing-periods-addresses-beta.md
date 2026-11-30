# Facturation : périodes et adresses, 30 novembre 2026

La fondatrice a validé les documents de test et demandé des périodes personnalisables, des références légales de TVA, « facture » dans l'email, la date de paiement sous la date d'émission et une adresse réutilisable.

## Périodes

Facturation propose Jour, Semaine, Mois, Année, 30 derniers jours et Période libre. Le dernier jour est inclus, les semaines vont du lundi au dimanche, les limites suivent `Europe/Paris`, y compris les jours de 23/25 heures. Les plages libres acceptent au plus 366 jours.

La carte principale affiche les **encaissements bruts de test** : paiements Stripe vérifiés et déclarations sur place actives. TVA comprise si applicable ; frais, remboursements et cotisations non déduits. Ce montant n'est pas un CA HT fiscalement qualifié. Les imports historiques restent séparés. Les autres cartes distinguent date de règlement et date de prestation.

L'API `?month=AAAA-MM` reste compatible. Les nouvelles vues utilisent `?from=AAAA-MM-JJ&to=AAAA-MM-JJ`, avec jusqu'à 2 000 lignes/source, en pages de 500 et avec comptage exact. Une variation du compte, un doublon ou une page incomplète empêche l'affichage de totaux partiels. Les six sources représentent au plus 24 lectures de données, plus la vérification d'identité. Les listes affichent les 100 premières lignes et signalent les suivantes. La mensualité d'origine conserve sa limite historique.

## Références et documents

Choix commentés : franchise de l'article **293 B du CGI**, exonérations conditionnelles de l'article **261, 4, 1°** (soins éligibles), **261, 4, 4° a** (formation professionnelle éligible), **261, 4, 4° b** (cours particuliers éligibles), et saisie libre. Le choix met le régime de TVA en cohérence. Les conditions et un lien officiel sont affichés ; l'application ne certifie pas l'éligibilité de la professionnelle.

Sources : [293 B, Légifrance](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000048826700), [261, Légifrance](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000054374042/2026-07-30), [formation/enseignement, BOFiP](https://bofip.impots.gouv.fr/bofip/943-PGP.html/identifiant=BOI-TVA-CHAMP-30-10-20-50-20180607), [conditions d'enseignement, Service Public](https://entreprendre.service-public.gouv.fr/vosdroits/F32231). Mention de franchise appliquée au rendu : « TVA non applicable, article 293 B du Code Général des Impôts. »

Le PDF place la date de paiement sous la date d'émission. Pour un avoir, il précise la date du règlement d'origine, sans suggérer un remboursement. L'email commence par « Voici votre facture de test… », ou « votre avoir de test » pour une correction. Le rendu de démonstration évolue conformément à la demande ; les instantanés de coordonnées et montants restent immuables. L'email reste un aperçu sans envoi, les documents restent sans valeur fiscale.

## Adresse privée réutilisable

Mes familles propose l'ajout et la modification d'une adresse de facturation. La préparation d'une facture reprend les coordonnées les plus récentes entre cette fiche et les documents antérieurs de la famille. Modifier une adresse ne réécrit aucune facture existante. Une adresse saisie sur une nouvelle facture est disponible pour le document suivant sans ressaisie.

Le rapprochement utilise les identifiants de famille/réservation appartenant au compte connecté. Aucune correspondance n'est devinée par nom ou email. Une ancienne inscription sans famille liée ne reprend que les documents de la même réservation. L'adresse de visite à domicile n'est jamais copiée. L'opposition du particulier est reprise seulement si déjà enregistrée ; elle n'est pas inventée sur une première saisie et vide les champs de l'adresse réutilisable. Aucune donnée d'enfant, de santé ou de marketing n'est ajoutée.

Migration `naitea_family_billing_addresses` **appliquée**, soit **56 migrations**. `docs/sql/family_billing_addresses.sql` conserve son contenu, à ne pas rejouer. RLS forcée, clé étrangère incluant la propriétaire, mutations directes interdites aux rôles navigateur et serveur. RPC publiques invoker, fonctions dans le schéma privé existant, propriétaire dérivée de `auth.uid()` et refus des sessions anonymes.

`GET /api/billing-address` accepte `family_id` ou `source_kind`/`source_id`. `POST` accepte seulement l'identifiant familial, les cinq champs d'adresse et la révision attendue. La révision inclut la version familiale et la dernière facture, pour détecter un autre onglet ou un nouveau document. Reprise idempotente après réponse perdue. Origine et identité vérifiées, réponses privées sans cache, aucun stockage de coordonnées dans le navigateur. Navigation, famille/compte et `pagehide` effacent les vues et ferment les formulaires. Désactiver les écritures préserve la lecture.

## Vérifications

- **330 tests automatisés**, compilation Wrangler et régressions du suivi financier/règlements réussis.
- **17 contrôles PostgreSQL jetables** d'adresses et 20 contrôles de documents : rapprochements canoniques, dernière facture, concurrence, opposition, anciennes inscriptions, RLS, immutabilité.
- Chromium en **1440 et 390 px**, véritables handlers et PostgreSQL jetable : toutes les périodes, références de TVA, email, ordre des dates du PDF, modification dans Mes familles et préremplissage du complément. Aucun appel fournisseur réel.
- Vérification PG17 puis **ROLLBACK** : reprise d'une facture existante, sauvegarde temporaire, répétition, révision périmée et autre compte. Aucune adresse technique conservée. Empreintes des deux factures, du profil légal et du registre identiques à l'état initial ; 180 € de paiements Stripe de test préservés.
- Aucune nouvelle alerte de sécurité liée à cet ajout. Les avis antérieurs restent présents : [mots de passe compromis](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), [tables serveur sans politique client](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).

Reproduction : `node tests/billing-address-db.cjs` avec le PGlite temporaire documenté dans `manual-receipts-beta.md`, puis `BASE_URL=http://127.0.0.1:4200 node tests/browser-test-invoices.cjs` avec Wrangler local. Aucun paiement, email, abonnement, domaine de production ou réglage Stripe n'est activé ou modifié.
