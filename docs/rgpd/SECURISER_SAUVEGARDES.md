# Sécuriser les copies sur ordinateur et Drive

Le 6 décembre 2026, Laureen confirme être seule administratrice et conserver des copies lisibles sur son ordinateur et un Drive personnel. Les archives automatiques GitHub sont chiffrées ; les copies lisibles téléchargées restent un traitement distinct à sécuriser. Cette déclaration n’établit pas à elle seule une fuite de données.

## Marche à suivre pour Laureen

1. **Garder les copies actuelles pendant la vérification.** Relever les emplacements et dates des exports SQL, CSV, archives décompressées, fichiers téléchargés et synchronisés, et leurs éventuels partages. Ne pas les envoyer sur WhatsApp, par email ou dans cette conversation.
2. **Conserver les archives chiffrées correspondantes.** Récupérer les lots récents base, fichiers et configuration depuis le dépôt privé, avec leurs empreintes. Dans les lots, les sauvegardes portent une extension `.gpg` ; un ZIP de téléchargement peut seulement les contenir et n’est pas, par lui-même, chiffré. Renommer une extension ne chiffre aucun contenu.
3. **Vérifier la récupération avant de remplacer les originaux.** Vérifier les empreintes et tester l’ouverture avec la clé sur un poste maîtrisé, hors dossier synchronisé. Vérifier que le jeu couvre les données à conserver : une ancienne copie peut contenir des éléments absents du jeu récent. Ne jamais restaurer sur la production. La recette fictive effectuée par Codex ne teste pas ta clé réelle.
4. **Protéger l’accès.** Limiter le dossier Drive aux personnes nécessaires, retirer un partage public éventuel et activer la double authentification du compte. Sur Mac, vérifier FileVault dans Réglages Système → Confidentialité et sécurité. Conserver la clé de récupération des sauvegardes séparément des archives, dans un emplacement protégé, avec un moyen de secours accessible à Laureen.
5. **Après vérification, remplacer les copies lisibles sans motif de conservation.** Garder uniquement les archives chiffrées nécessaires. Traiter aussi les copies locales synchronisées, corbeilles, anciennes versions et sauvegardes du poste selon leur cycle. Déplacer un raccourci ne supprime pas les copies. La suppression définitive intervient seulement après confirmation de la récupération et du périmètre à conserver.
6. **Fixer une durée et la consigner.** Règle confirmée par Laureen le 7 décembre 2026 : rotation de 7 jours pour les copies courantes téléchargées, cohérente avec les artifacts GitHub. Une exception doit avoir une raison et une date de revue. Les documents comptables à conserver ne doivent pas dépendre de ces seules sauvegardes tournantes. Tant que les durées maximales de toutes les copies ne sont pas connues, les purges automatiques Naïtea restent désactivées.

Le compte Drive personnel n’est pas automatiquement interdit, mais sa qualification et son cadre contractuel doivent être vérifiés pour cet usage professionnel. Le chiffrement avant téléversement réduit l’exposition et ne prouve pas, à lui seul, qu’un DPA est applicable. Le choix éventuel d’une offre professionnelle reste une décision distincte ; aucun abonnement n’a été commandé.

## Relevé sans données de familles

| Emplacement | Nature | Protection à vérifier | Durée maximale |
|---|---|---|---|
| GitHub privé | DB, objets, configuration en `.gpg` | Chiffrement asymétrique ; clé privée hors GitHub | Artifacts : 7 jours |
| Ordinateur de Laureen | Copies chiffrées et lisibles déclarées | FileVault, dossiers et récupération sur place | 7 jours, règle confirmée par Laureen |
| Drive personnel | Copies lisibles déclarées ; versions/corbeille à inclure | Partages, MFA et remplacement dans le compte | 7 jours, règle confirmée par Laureen |

Aucune copie de l’ordinateur ou du Drive n’a été supprimée ici. Après restauration, appliquer les marqueurs d’effacement avant réouverture et vérifier les demandes traitées depuis la sauvegarde. Réexaminer les emails, calendriers et liens de visio déjà transmis : une restauration SQL ne les efface pas chez leurs fournisseurs.

Sources : [CNIL — sauvegarder](https://www.cnil.fr/fr/securite-sauvegarder), [Apple — FileVault](https://support.apple.com/fr-fr/guide/mac-help/mh11785/27/mac/27), [Google Drive — suppression et corbeille](https://support.google.com/drive/answer/14933051?hl=fr). Le poste et le Drive de Laureen n’ont pas été ouverts ni modifiés pendant ces tests.
