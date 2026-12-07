# Validation et limites de livraison — 6 décembre 2026

## Implémenté sur la branche dédiée

Espaces pro/famille/fondatrice ; dossiers de droits isolés, échéances calendaires et prolongation notifiée ; portail email à usage unique et sessions de 15 minutes ; copies bornées et limites des tiers signalées ; rectification, restriction avec blocage des nouvelles réservations, retrait marketing, plan d’effacement/gels ; effacement opérationnel laissant le dossier ouvert pour examen des prestataires ; nettoyage des emails métier encore en attente ; conservation et maintenance à activation explicite ; versions juridiques immuables et acceptations distinctes ; preuves contractuelles enregistrées dans la transaction de réservation ; notice pro complémentaire et durée personnalisables.

Notes logistiques fermées, champs participant/âge et motifs d’annulation contrôlés en mode RGPD ; filtres IA et libellé Stripe minimisé ; base réelle retirée des aperçus ; contrôles propriétaire/session/MFA/support conservés. Huit projets juridiques, dix documents d’audit/procédures, modèles, retour arrière et plan d’activation.

## Vérifié localement

- 529 tests Node réussis ; contrôles d’origine, données d’entrée, modèle d’accès, authentification, portail et refus d’abus compris.
- 23 groupes de contrôles SQL isolés sur le schéma historique complet et les sept migrations RGPD préparées, données uniquement synthétiques : isolation, MFA, liens et sessions, consentements/retrait, versions immuables, concurrence des réglages, support temporaire, export/effacement/conservation des liens de visio, prolongation après notification, gels, restrictions et effacement contrôlé, preuves de réservation atomiques, refus de formulaire obsolète, échéances de fin de mois/heure de Paris, retour arrière sans perte de preuve.
- Parcours de confidentialité à 1440, 390 et 320 pixels : lecture échappée des documents, règles accessibles, fragment secret retiré, accord marketing décoché, enregistrement et retrait, absence de token dans les stockages locaux et absence de débordement horizontal.
- Non-régression navigateur : édition/publication/IA des offres (1440/390), réservation et réglages familles (1440/390/320), connexion/déconnexion Google et contrôles de disponibilité (1440/390/320). Build Cloudflare dry-run réussi. Matrice historique d’admission et révocation réussie. Tous les prestataires sont simulés dans les tests.

## Non exécuté sur la production

Aucune migration ni activation du module RGPD, purge, publication de ses contrats, invitation, transaction Stripe, modification Google ni email réel pendant cette étape. La PR privée du correctif de sauvegarde est préparée, non fusionnée. Le parcours WhatsApp a été publié séparément avec l’autorisation de Laureen. Aucun dossier réel téléchargé pour ces tests. Les résultats locaux ne prouvent pas la délivrabilité réelle ni la configuration finale du compte de chaque prestataire.

## Bloquants avant activation complète

1. Relecture juridique des projets et décisions commerciales/fiscales restantes : effet de résiliation, règlement/prorata, responsabilités, hébergeurs exacts, médiation selon champ, restitution et engagements. Franchise 293 B déclarée par Laureen, à confirmer fiscalement. Aucune publication d’un texte avec placeholders.
2. DPA applicables aux comptes, sous-traitants, rôles Google/Stripe, garanties de transfert et durées effectives à documenter. Une base à Francfort n’est pas une garantie de traitement exclusivement européen.
3. Fusion du [correctif du backup privé](https://github.com/agencekidigital-coder/naitea-backups/pull/1), testé avec 107 contrôles synthétiques de restauration/chiffrement/fichiers/configuration et 605 contrôles des prérequis. Les sauvegardes planifiées des 4 au 6 décembre ont réussi. Les copies lisibles ordinateur/Drive personnel doivent être remplacées après récupération vérifiée et leur durée maximale fixée. La branche principale des sauvegardes reste inchangée.
4. Revue des anciennes notes/enfants/intitulés et des usages sensibles. Les valeurs anciennes ne sont pas détruites silencieusement. La nouvelle projection filtre les notes, mais les droits SELECT historiques des propriétaires ne sont pas retirés : couverture d’audit des lectures à compléter avant toute annonce de journalisation universelle.
5. Vérification humaine des droits des tiers/autorité parentale, compléments d’exports et fichiers externes. Le libre-service est borné et ne clôture pas l’accès automatiquement. Les restrictions hors Naïtea, la fin de compte Auth et la purge des preuves liées demandent un traitement supervisé ; les paramètres proposés ne démontrent pas leur exécution intégrale.
6. Les contrôles locaux isolés et le build intègrent WhatsApp et les nouvelles routes. Validation d’un staging hébergé distinct, puis des migrations, flags et parcours réels (réception email comprise). Activation des suppressions seulement après autorisation distincte, simulation revue et backup vérifié.
7. Usage médical/HDS, AIPD définitive et hébergement adapté restent fermés. Stripe LIVE, abonnements réels, marketing et facturation électronique réglementaire nécessitent leurs validations fonctionnelles et contractuelles séparées.

Ce chantier fournit une base concrète à relire et déployer par étapes. Il ne justifie aucune déclaration de conformité RGPD ou HDS à 100 %.

## Complément du 6 décembre

L’intégration sur la version applicative `9dd6f85` conserve WhatsApp, la liste d’attente de lancement et les nouvelles routes. Les limiteurs du formulaire de lancement et des droits RGPD ont des espaces distincts. Les 9 groupes SQL WhatsApp et le navigateur confidentialité à 1440/390/320 pixels sont vérifiés en données fictives. Les services et contrats de compte restant à vérifier sont détaillés dans PREUVES_PRESTATAIRES.md ; les étapes ordinateur/Drive dans SECURISER_SAUVEGARDES.md. La preuve synthétique ne valide pas la clé privée de récupération de Laureen ni une reprise complète des services Auth/Storage hébergés.

## État de préparation du 7 décembre

Le correctif privé des sauvegardes est fusionné (e36b02c) et les nouveaux cycles base/fichiers/configuration ont réussi. Laureen confirme les règles 12 mois / 7 jours / 15 jours. La version d’application 42c8bfd est intégrée ; les six textes destinés à la bêta ne contiennent plus de champs à compléter, mais restent des brouillons non publiés dans la base. Les CGV des abonnements et la prospection générale restent en projet.

Une ouverture réservée à la fondatrice est préparée pour les documents, avec contrôle du rôle et de la double authentification en base. Les tests de ce mode vérifient que le portail public/pro, les incidents et les tâches planifiées restent fermés et que les réservations WhatsApp existantes fonctionnent. Les 23 groupes passent aussi sur PostgreSQL 17 natif, avec Auth/Storage synthétiques ; cela ne valide pas les services hébergés complets. La migration, les brouillons et ce mode ne sont pas encore appliqués à la production. La première bascule à autoriser est détaillée dans DEPLOIEMENT.md et ACTIVER_PREPARATION.sql.

L’advisor de sécurité de production consulté avant bascule conserve un avertissement : protection des mots de passe compromis désactivée. Aucun abonnement ni réglage de compte payant n’a été modifié. La revue des preuves de compte et des transferts reste distincte des tests techniques ; aucune attestation RGPD/HDS globale n’est produite.
# Alerte de dépendance de développement relevée au déploiement du 7 décembre

Le journal npm signale trois occurrences de sévérité haute provenant d’un même avis `ws` relayé par Miniflare puis Wrangler : https://github.com/advisories/GHSA-37g9-w4hg-h9qr. Elles concernent les dépendances de développement ; le code du Worker publié n’expose pas le serveur WebSocket de développement. L’audit npm ne propose pas de correction automatique compatible. Ce point reste à suivre pour la chaîne de développement ; aucun `npm audit fix --force` n’a été lancé et aucune certification globale de sécurité n’est déduite des tests.
