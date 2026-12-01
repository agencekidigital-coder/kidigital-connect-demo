# Environnements de Naïtea

État vérifié le 1er décembre 2026.

## Projet existant et recette indépendante

| Usage | Projet Supabase | État effectif |
| --- | --- | --- |
| Pilote actuel, destiné à la bêta après validation du parcours réel | `eedbpqawsrkopoonqpbx` | PostgreSQL 17.11 ; comptes, MFA, invitations et sauvegardes déjà préparés. Réservations et emails limités au pilote, paiements et factures de test. |
| Recette technique des prochaines modifications | `naitea-recette`, `yeigmyugwtpcepdefioz` | Créé dans l'organisation Naïtéa, `eu-central-1`, PostgreSQL 17.12. `ACTIVE_HEALTHY`, aucune table publique, contrôles security/performance/health terminés sans finding warning/critical. Aucun raccordement de l'application. |

L'organisation reste Free. Le devis fournisseur préalable indique un montant mensuel de zéro pour le second projet. Les deux projets occupent désormais les deux places actives de l'offre gratuite ; ne pas créer un troisième projet ni une branche payante sans vérifier le coût. Cela ne garantit pas la gratuité de tous les autres fournisseurs ou des besoins futurs.

## Règles de préparation

- Conserver les comptes existants et la MFA de la fondatrice sur le projet actuel. Ne pas recopier utilisateurs, sessions, familles, factures, paiements, objets Storage ou clés vers la recette.
- Préparer en recette la structure et les règles nécessaires avec des données fictives. Respecter les schémas gérés Auth/Storage et les différences de version ; la restauration PostgreSQL isolée déjà réalisée ne justifie pas un import brut sur le nouveau service Supabase.
- Donner à la recette ses propres clés et réglages. Ne pas remplacer les variables Cloudflare actuelles par le nouvel identifiant de projet. Aucun email réel, cron ou paiement ne doit être raccordé pendant cette installation.
- Identifier explicitement le projet cible avant chaque migration et chaque test distant. Les nouvelles migrations doivent être relues et testées sur `yeigmyugwtpcepdefioz` avant une proposition d'application au projet actuel.
- Garder les documents et règlements TEST dans leur historique ; aucune conversion en facture ou paiement réel.

## Lot suivant

Le projet de recette est seulement provisionné. Il faut encore y installer une structure contrôlée, des fixtures et les adaptations du code avant d'y tester le SaaS. Le code comporte notamment des gardes sur le projet actuel et l'email pilote ; leur remplacement doit couvrir tous les appels et fonctions, pas seulement la configuration publique.

Pour ouvrir la bêta, adapter ensuite réservations/confirmations/rappels aux professionnelles autorisées et aux coordonnées de leurs familles. Les protections anti-robot, droits d'accès, contrôle du prix et des places, idempotence et rapprochement des familles restent obligatoires. La facturation et Stripe réels constituent le lot suivant ; Google, Meta et SMS restent bloqués.

Ce projet de recette ne constitue pas un déploiement de la bêta réelle. Aucun domaine n'est raccordé, aucun compte de testeuse ou paiement réel n'est créé par cette préparation. Le plan global reste [beta-real-client-activation.md](beta-real-client-activation.md).

Sources : [facturation Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase), [limites des projets gratuits](https://supabase.com/docs/guides/platform/billing-faq).
