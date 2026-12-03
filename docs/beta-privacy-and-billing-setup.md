# Confidentialité et préparation de la facturation

## Demande du 3 décembre 2026

La fondatrice ouvre les invitations et souhaite continuer l’ouverture des rubriques pendant que les testeuses préparent leurs comptes. Elle a fourni les coordonnées professionnelles à publier : KIDIGITAL, entrepreneur individuel, SIREN 943 666 222, SIRET 94366622200014, 31 rue Verte, 59710 Ennevelin. Ne pas recopier ces données dans les comptes des autres professionnelles.

## Fonctions livrées

- `/confidentialite` : notice publique sans JavaScript décrivant le périmètre actuel, l’éditeur, les données, les finalités et bases légales, la publication volontaire, les prestataires et le droit de réclamation. Région de la base vérifiée en lecture seule : `eu-central-1`. Les traitements hors EEE et les vérifications contractuelles restant à faire ne sont pas masqués. La notice ne prétend pas à une conformité complète du futur service.
- `/informations-legales` : coordonnées fournies, périmètre de la bêta et contact. Aucun nom civil, immatriculation, numéro de TVA ou statut non fourni n’est inventé.
- Liens depuis inscription, invitation, accueil, compte, fiche publique et guide. Aucune case de consentement global ou de publicité ajoutée à l’inscription.
- Mon compte → Mes données : téléchargement JSON de configuration, coordonnées de facturation comprises ; demande d’effacement par email volontaire. Les fichiers photo, créations locales, paiements et données des familles sont explicitement exclus de cet export. Pour une copie plus large ou une suppression : traitement par le support après vérification d’identité proportionnée. Aucun email envoyé par le code.
- `/parametres-facturation` : formulaire connecté pour l’identité légale, l’adresse, les identifiants, la TVA et les mentions. Une fiche partielle peut être enregistrée. Elle utilise la table et le RPC existants ; aucune migration, remise à zéro ou nouvelle séquence fiscale. Aucun exemple professionnel prérempli.
- La navigation Facturation conduit à cette préparation lorsque `billingProfileSetup` est vrai. Le module d’émission, Stripe et les API financières restent fermés.

## Sécurité et conservation

L’export vérifie le jeton via Supabase Auth, lit l’état actuel de la cohorte avant et après les lectures, choisit le propriétaire vérifié et conserve son JWT avec RLS. Sélection explicite de colonnes, validation du propriétaire sur les réponses, pagination bornée, refus d’un export partiel si la limite est dépassée. Aucune clé serveur utilisée. Réponses privées `no-store`, sans CORS ouvert ; aucun jeton dans le fichier, le nom de fichier ou les paramètres d’URL. Un changement de compte annule le téléchargement précédent.

La préparation de facturation est autorisée seulement pour `NAITEA_BETA_SETUP_ONLY=true` et les indicateurs Auth/profil/cohorte actifs. L’API `/api/billing-profile` réutilise le RPC existant `naitea_save_billing_profile` avec le JWT de la professionnelle ; les protections de cohorte et de session déjà présentes en base restent appliquées. Aucun prix, compte Stripe, numéro de facture ou rôle n’est accepté dans le formulaire. La révision évite l’écrasement d’une modification dans un autre onglet. Une réponse incertaine peut être vérifiée par une reprise identique, sans changer de version ou de contenu.

La demande d’effacement n’est pas une suppression automatique. Avant d’accuser réception : vérifier l’identité via l’adresse du compte, inventorier les données et les obligations de conservation, retirer la publication, révoquer sessions et accès, traiter données et photos puis les copies de sauvegarde identifiables. Ne jamais restaurer un compte effacé depuis une ancienne copie sans appliquer la demande d’effacement. Conserver le suivi des demandes dans un espace privé, jamais dans le dépôt applicatif public. Informer la personne de la réponse dans le délai légal d’un mois et de toute prolongation justifiée.

L’information et les demandes de droits concernent déjà les testeuses. Rester transparent sur les contrats et transferts des fournisseurs, la rétention des journaux, les copies indépendantes des sauvegardes et les procédures qui restent à vérifier. Le bandeau cookies et une notice publiée ne remplacent pas ces travaux. Le contrat de sous-traitance Naïtea/professionnelle et la notice du parcours famille sont nécessaires avant la collecte de vraies réservations.

## Vérification

- Tests API : accès vérifié, sélection du propriétaire, refus des comptes suspendus/non invités, absence d’appel Stripe/email, entrées strictes, pagination et conflit de révision.
- PostgreSQL local PGlite avec le schéma historique complet et ses protections de cohorte : enregistrement partiel et relecture, reprise identique, conflit concurrent, isolation A/B et suspension avec ancien jeton. Aucun document ni numéro créé.
- Navigateur local 1440, 390 et 320 pixels : notices lisibles, accès à l’information avant inscription, téléchargement réel du JSON, changement de compte pendant l’export, saisie/TVA/enregistrement/rechargement de la facturation, second compte vide et absence de débordement horizontal. Fournisseurs et personnes synthétiques ; aucun compte, email, paiement ou enregistrement client réel créé.
- Les métadonnées des colonnes lisibles ont été vérifiées sur le projet existant, sans lecture des fiches de clientes. Le champ `naitea_profiles.created_at`, non autorisé par le GRANT actuel, n’est pas demandé par l’export.
- Artefacts : `/workspace/artifacts/naitea-account-data/`. Une recette locale ne prouve pas la publication Cloudflare : la fondatrice doit vérifier le lot publié.

## Suite pour le parcours réel

Les réservations, paiements et factures réelles ne sont pas activés par ce lot. Le travail de lecture des handlers a confirmé que les restrictions à l’email pilote existent dans les formulaires, les écritures de rendez-vous, les annulations, les rappels et les paiements. Retirer seulement un cadenas ou modifier une variable ne suffit pas.

Prochain lot à réaliser : admission des familles des professionnelles autorisées, données et notices minimales, contrôle des places/créneaux, adresse d’intervention à domicile distincte de la facturation, confirmation/annulation et rapprochement CRM. Puis raccordement des comptes Stripe réels et de leurs événements signés ; factures réelles séparées des archives TEST. Le choix éventuel d’une plateforme agréée pour la réforme de facturation électronique est distinct de l’envoi d’un PDF par email. Conserver les comptes, les offres, l’historique TEST et les verrous actuels jusqu’à validation de ces lots.

Sources : [information des personnes, CNIL](https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence), [responsabilités et sous-traitants, CNIL](https://www.cnil.fr/fr/rgpd-comment-bien-identifier-son-role), [micro-entrepreneur et TVA, impôts](https://www.impots.gouv.fr/professionnel/questions/je-suis-micro-entrepreneur-ou-la-tete-dune-micro-entreprise-ai-je-des). Les références de TVA sont choisies par la professionnelle ; aucun régime n’est déduit automatiquement de son métier.
