# Audit RGPD et sécurité — Naïtea

État du 6 décembre 2026. Branche `audit/rgpd-full-platform-2026-12-05`, base `7f7d516`. Ce rapport distingue le service réellement observé de la cible commerciale complète demandée. Il ne constitue pas une certification juridique, un audit HDS ou un test d’intrusion exhaustif.

## Méthode et preuves

Examen des sources serveur/API, des configurations Worker et des parcours de collecte, de l’authentification, des politiques et fonctions PostgreSQL, du stockage, des emails, des paiements de test, de Google, des iframes et de l’IA. Inspection distante limitée aux métadonnées et rapports techniques : aucun dossier famille ni export réel de production lu ou restauré dans cet environnement.

Le relevé initial comprend 41 tables Naïtea (19 publiques, 22 privées), 224 fonctions, les politiques et privilèges, et les conseillers Supabase sécurité/performance/santé. Les inventaires et résultats détaillés sont hors ressources publiques dans `/workspace/artifacts/naitea-rgpd-2026-12-05/`. La base locale reproduit le schéma historique avec des personnes synthétiques. Le dépôt privé de sauvegarde a été examiné en lecture ; aucune modification de sa planification ou de ses secrets n’a été faite.

## Constats et traitements

| Sujet | Preuve / risque | Réponse et limite |
|---|---|---|
| Isolation professionnelle | RLS sur toutes les tables ; admission restrictive ; fonctions privilégiées à search_path borné | Préservée, nouvelle matrice droits/exports/consentements ; ne dispense pas de tests sur la migration distante |
| Administration | AAL2, session serveur et TOTP vérifié exigés | Réutilisés pour le RGPD ; vue globale sans coordonnées des familles ; intervention support limitée à 20 minutes et à un propriétaire |
| Données de santé | Champs CRM/import `notes` et `children` libres ; intitulés potentiellement révélateurs | Notes limitées à des choix logistiques ; contrôles DB sur les nouvelles valeurs ; anciennes notes non réécrites et masquées dans la nouvelle projection ; revue historique et périmètre médical bloquants |
| Droits | Procédure surtout manuelle, export initial limité à la configuration | Dossiers typés, échéances calendaires, preuve email, sessions 15 minutes, export borné, rectification/limitation et effacement contrôlé ; copie automatique partielle clairement signalée |
| Marketing | Anciennes déclarations non prouvées | Preuves séparées, liées à une adresse vérifiée, une professionnelle et un texte publié ; retrait immédiat ; aucun envoi marketing activé |
| Conservation | Pas de politique complète ni de purge opérationnelle validée | Règles par professionnelle, gels, simulation, lots bornés, marqueur de non-restauration ; suppression désactivée par défaut |
| Contrats | Conditions bêta et notices datées, sans dossier juridique complet | Projets CGU/CGV/DPA/notices, empreintes et versions immuables après publication ; nouveaux contrats familles enregistrés dans la transaction de réservation |
| Stripe | Métadonnées techniques mais intitulé de prestation dans le produit | Libellé Stripe neutralisé ; coordonnées de transaction à justifier séparément ; flux LIVE et abonnements réels non validés |
| IA | Aucun accès au CRM ; paramètres publics bornés | Coordonnées évidentes et certains secrets cliniques rejetés avant appel ; une détection textuelle ne garantit pas l’absence de données personnelles |
| Aperçus techniques | Configuration historique d’aperçu vers la base réelle | Flags et URL retirés des aperçus ; lecture de config refusée pour un projet réel en preview/test ; garde des hôtes d’aperçu avant les routes métier |
| Fichiers | 3 buckets privés, JPEG, 2 MiB maximum | Pas d’import de dossier patient/PDF ; publicisation explicite des seules photos publiées ; revue humaine des photos d’enfants nécessaire |
| Mots de passe | Conseiller Supabase : protection contre mots de passe compromis désactivée | Action de configuration à valider sur le plan courant, sans achat ni changement distant automatique |
| Performance | 16 avertissements d’optimisation RLS, informations d’index | Aucun affaiblissement des règles pour faire disparaître les avertissements ; optimisation ultérieure mesurée |

## Réserves avant ouverture complète

La région Supabase observée est `eu-central-1`, Francfort, PostgreSQL 17.11. Cette localisation ne couvre pas tous les accès de support, sous-traitants, CDN ou transferts. Les contrats, SCC éventuelles et évaluations de transfert restent à collecter. Aucun certificat HDS applicable à toute la chaîne n’a été vérifié.

Les tests ne démontrent pas la sécurité de tous les navigateurs, de l’historique Git entier, des postes des professionnelles, ni de la configuration réelle de tous les prestataires. Le projet de conformité ne déclenche ni encaissement LIVE, ni facturation électronique réglementaire, ni marketing, ni usage médical.

Les fonctionnalités, contrats et purges de ce chantier sont préparés sur une branche dédiée, pas activés en production. Voir CHECKLIST_LANCEMENT.md et VALIDATION.md pour les vérifications, limites et décisions restantes.
