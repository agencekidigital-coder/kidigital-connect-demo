# Réservations des familles : lot préparé le 3 décembre 2026

## Périmètre confirmé

Laureen confirme que les testeuses actuelles ne proposeront pas de consultations de santé. Des professionnelles de santé pourront rejoindre Naïtea ultérieurement : étudier leurs données, leurs finalités et les exigences d’hébergement avant de les ouvrir. Cette phase est limitée aux ateliers et accompagnements non médicaux, sans dossier ni information de santé.

Le lot prépare la réservation sans compte parent, avec règlement directement auprès de la professionnelle. Aucune offre avec paiement en ligne obligatoire, choix de paiement ou acompte n’est convertie en règlement sur place. Les réservations, règlements et factures TEST restent historiques et ne sont pas transformés en opérations réelles. Les fonctionnalités non livrées conservent leurs restrictions.

## Résultat développé

- `/parametres-reservations` : coordonnées du responsable de traitement, contrôle de la publication et de la politique d’annulation, acceptation versionnée des conditions non médicales, ouverture volontaire ou suspension par professionnelle. Une suspension conserve les offres, créneaux, familles et réservations existantes.
- `/conditions-beta-familles` et `/professionnelle/<slug>/confidentialite` : périmètre, responsabilités, données, sous-traitants, conservation, demandes de droits et coordonnées. Les garanties des fournisseurs doivent être vérifiées avant activation ; ces pages ne constituent pas une certification générale de conformité.
- La fiche publique propose les boutons de réservation uniquement pour les offres admissibles de la professionnelle qui a ouvert ses réservations. Les formulaires demandent prénom, nom, téléphone, email et acceptation des conditions d’annulation. Le tarif et la version des conditions sont revérifiés en base. Aucune prospection n’est activée.
- Les rendez-vous à domicile exigent une adresse de visite privée, distincte de la facturation. L’agenda permet de la lire avec les droits de la professionnelle.
- Les RPC de réservation sont limités au serveur. Les paramètres publics ne choisissent pas le propriétaire ; l’offre canonique et la cohorte active le déterminent. Les réglages privés utilisent le JWT vérifié et les droits du compte.
- Places, créneaux et demandes répétées sont contrôlés transactionnellement. Une réservation retrouve la famille de la même professionnelle par email, sans écraser ses coordonnées déjà enregistrées. Un autre compte professionnel conserve son propre fichier.
- Les emails de confirmation et d’annulation sont préparés dans la transaction de réservation ou d’annulation. Le destinataire, le contenu et l’adresse de réponse viennent des enregistrements canoniques. Une erreur de livraison ne supprime pas la réservation.
- Une clé d’idempotence Brevo par événement est conservée ; au plus trois tentatives, à au moins deux minutes d’intervalle et dans une fenêtre de douze minutes, inférieure aux fenêtres documentées de déduplication. Les confirmations devenues obsolètes après annulation sont ignorées. L’acceptation par Brevo n’est pas assimilée à la réception par la famille.
- Une tâche Cloudflare toutes les cinq minutes traite au plus cinq emails. Elle n’appelle aucun fournisseur quand le mode familles n’est pas ouvert. Les travaux terminés ou incertains âgés de trente jours sont purgés par lots. Les échecs restent visibles dans les réglages de la professionnelle.

L’inscription manuelle, la liste d’attente et les rappels du pilote ne sont pas ouverts aux vraies familles par ce lot. Les formulaires et boutons correspondants sont masqués dans cette phase. Le CRM conserve la création et la modification des contacts ; l’import en masse reste masqué. Les paiements, documents fiscaux et encaissements sont gérés hors de Naïtea pour cette étape.

## Migration autorisée et appliquée

Fichier : `supabase/migrations/20261203143530_controlled_family_bookings.sql`. Le nom a été aligné sur la version réellement attribuée par Supabase : `20261203143530`, migration `controlled_family_bookings`. Le contenu SQL autorisé est inchangé ; son fichier initial de préparation était daté `20261203133456`.

SHA-256 : `673338d47db16ef25214d4e6a7a708286bc994b82e5ab0945abff33bb3338497`.

La migration ajoute deux tables privées (`settings`, `mail_jobs`), des fonctions et déclencheurs, et des colonnes sur les réservations et rendez-vous. Les lignes historiques reçoivent `is_test=true` ; seuls les nouveaux RPC familles créent des opérations marquées réelles. Les fonctions pilotes et leurs gardes sont conservées. Aucune offre, coordonnée, facture, numérotation ou ligne d’historique n’est supprimée ou remplacée. Les accès bruts aux tables privées sont révoqués ; aucun rôle anonyme ne peut appeler les nouvelles fonctions.

**État : appliquée le 3 décembre, après l’autorisation explicite de Laureen « oui je t’autorise ».** L’outil Supabase a confirmé le succès. La validation distante volumineuse sur recette et la première application sur le projet existant avaient été refusées par la revue automatique ; la reprise a suivi l’accord précis de la fondatrice, sans contournement par SQL direct ni CLI. La validation technique préalable a été effectuée dans PostgreSQL 17 local, sur socket Unix uniquement. La recette distante reste sans données applicatives.

Avant la tentative refusée sur le projet existant : 10 profils, 6 accompagnements, 9 ateliers, 11 inscriptions et 13 rendez-vous ; cohorte appliquée, fonctions historiques de réservation non exécutables par `anon`. Aucun contenu personnel de ces lignes n’a été lu pour ce contrôle.

**Audit après application réussi.** Effectifs inchangés : 10 profils, 6 accompagnements, 9 ateliers, 11 inscriptions et 13 rendez-vous. Aucune réservation marquée réelle, aucun réglage rempli et aucun travail d’email créé par la migration. Les deux tables privées ont RLS activée et forcée ; leurs accès bruts sont refusés à `anon`, `authenticated` et `service_role`. Aucun rôle anonyme ne peut appeler les nouvelles fonctions. Les wrappers publics sont `SECURITY INVOKER`, les fonctions privilégiées restent dans le schéma privé avec un `search_path` vide et des droits ciblés. Des appels réels sous les rôles `anon` et `authenticated` sans session ont confirmé les refus attendus, dans une transaction annulée.

La préparation des réglages professionnels est maintenant activée dans la configuration source : `NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED=true`. Les deux verrous de réservation restent fermés : `NAITEA_BETA_SETUP_ONLY=true`, `NAITEA_FAMILY_BOOKINGS_ENABLED=false`, ainsi que `NAITEA_BOOKINGS_ENABLED=false`. Le nouveau formulaire permet uniquement d’enregistrer les coordonnées de la professionnelle ; sa case d’ouverture est désactivée. Les accès et données déjà ouverts aux testeuses sont conservés. Une publication Cloudflare du commit et la vérification humaine de `/parametres-reservations` restent nécessaires avant d’annoncer la disponibilité sur le domaine officiel.

Pour suspendre une ouverture ultérieure : remettre `NAITEA_BETA_SETUP_ONLY=true` et désactiver les deux indicateurs familles. Garder la structure et les données pour permettre la reprise ; ne pas supprimer la migration ou ses tables pour faire un retour arrière.

## Vérification réalisée

- Suite Node : 420 tests, incluant la séparation pilote/familles, l’origine, Turnstile, entrées répétées, conditions/tarif, adresses, propriétaires, réglages, refus des anciens endpoints financiers/manuels et gestion des résultats email incertains.
- PGlite avec le schéma historique complet, fonctions, politiques et permissions : réglages, révision, invitation, isolation, formulaire, capacité, créneau, CRM, conservation des instructions, annulations rendez-vous et ateliers, destinataires canoniques et file d’envoi.
- PostgreSQL 17.12 local : reconstruction à partir du schéma sans données, application de la migration et assertions métier dans une transaction annulée. Deux connexions simultanées : la première réservation est confirmée, la deuxième reçoit `FULL`, pour la dernière place d’atelier puis pour le même créneau de rendez-vous. Une seule place et un seul créneau sont occupés.
- Navigateur Chromium, Worker et pages réellement construits, fournisseurs synthétiques, largeurs 1440/390/320 : réglages enregistrés et rechargés, changement de compte, boutons publics, atelier confirmé, adresse à domicile obligatoire, notice lisible, suspension et absence de débordement horizontal.
- Construction Cloudflare et `wrangler deploy --dry-run` avec répertoire de configuration temporaire, sans déploiement direct ni nouvelle authentification fournisseur.

Les rapports et captures sont dans `/workspace/artifacts/naitea-family-bookings/`. Aucun email réel, paiement, compte client réel ni réservation familiale réelle n’a été créé pendant les tests. La recette locale ne valide pas à elle seule une publication Cloudflare ou la réception de Brevo sur le domaine officiel.

## Ordre de mise en service après autorisation

1. **Fait :** migration additive appliquée et contrôles des effectifs, cohorte, ACL et absence d’opérations réelles réussis.
2. **Préparé dans le dépôt :** `NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED=true`, configuration professionnelle seule maintenue. Valider la publication Cloudflare et l’enregistrement/rechargement des coordonnées sur le compte de Laureen, sans modifier la case d’ouverture.
3. Vérifier les contrats et garanties des fournisseurs, la notice, le traitement des demandes de droits et la conservation des sauvegardes. Vérifier le domaine autorisé dans Turnstile et l’expéditeur Brevo. Les clés serveur restent dans les secrets Cloudflare, jamais dans le chat ni le dépôt public.
4. Vérifier sur l’environnement final les secrets runtime `NAITEA_BOOKING_SUPABASE_SECRET`, `NAITEA_TURNSTILE_SECRET_KEY`, `NAITEA_BOOKING_BREVO_KEY`, les valeurs publiques `NAITEA_TURNSTILE_SITE_KEY`, `NAITEA_BOOKING_SENDER=contact@naitea.fr`, `NAITEA_BOOKING_ORIGIN=https://naitea.fr`, et les indicateurs Auth/profil/cohorte/ateliers/publication/fiche familles existants. Ne pas recopier une clé de recette ou un secret live Stripe.
5. Après vérification : `NAITEA_BETA_SETUP_ONLY=false`, `NAITEA_BOOKINGS_ENABLED=true`, `NAITEA_FAMILY_BOOKINGS_ENABLED=true`, `NAITEA_FAMILY_TERMS_VERSION=family-beta-2026-12-03`. Conserver les indicateurs financiers fermés. Reporter les indicateurs publics dans la configuration source avant le push suivant, pour éviter un retour involontaire aux valeurs du dépôt.
6. `/api/deployment` doit annoncer `familyBeta=true`, `familyBookingSetup=true`, `realBookings=true`, `familyProfileReadOnly=false`, `workshopCheckoutConfigured=false`, `payments=false`, `invoices=false` sur l’origine officielle. Chaque professionnelle choisit ensuite elle-même l’ouverture dans ses réglages. Ne pas activer les cinq comptes par une mise à jour SQL globale.
7. Recette avec Laureen : fiche publiée, conditions renseignées, offre sur place, prise de rendez-vous et atelier, réception email réelle sur son adresse, agenda/CRM, annulation et libération du créneau. Aucun vrai débit. Après validation, les professionnelles peuvent transmettre leur propre lien aux familles.

Sources Brevo pour la déduplication : [send-transac-email](https://developers.brevo.com/reference/send-transac-email), [batch emails](https://developers.brevo.com/docs/heterogenous-versions-batch-emails), [historique de l’idempotence](https://developers.brevo.com/changelog/2021/11/10). Une reprise après une incertitude en dehors de la fenêtre n’utilise pas une nouvelle clé : vérifier la livraison avec le support avant tout nouvel envoi.

## Avis de sécurité après migration

Le contrôle Supabase signale deux informations supplémentaires « RLS activée sans politique » pour les nouvelles tables privées. Le refus par défaut est volontaire : aucun accès brut n’est accordé, seules les fonctions privées explicitement autorisées y accèdent. Ne pas ajouter de politique permissive pour effacer cet avis. Voir [le diagnostic Supabase](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy). L’avertissement préexistant sur la [protection contre les mots de passe compromis](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) est inchangé ; aucun changement d’abonnement ni de configuration Auth effectué.

## Vérification des connexions préparée le 3 décembre

Laureen confirme avoir ajouté `naitea.fr` et `www.naitea.fr` dans son widget Turnstile, puis les secrets runtime Production `NAITEA_TURNSTILE_SECRET_KEY` et `NAITEA_BOOKING_BREVO_KEY`. La clé Brevo est restreinte aux emails transactionnels. Aucune valeur secrète n’a été transmise au chat ni enregistrée dans le dépôt. La clé publique `0x4AAAAAAGTHf55e8Mb1ah3c` a été confirmée par Laureen ; elle est maintenant déclarée en Production avec `NAITEA_BOOKING_SENDER=contact@naitea.fr` et l’origine officielle déjà configurée. L’enregistrement et la relecture des coordonnées dans la nouvelle page ont été validés réellement par Laureen.

La page `/parametres-reservations` ajoute « Vérifier les connexions ». Le widget anti-spam n’est chargé qu’au clic. Son résultat est validé au serveur sur le domaine courant et avec l’action distincte `family_setup_check`. L’endpoint `/api/family-booking-check` vérifie le jeton via Supabase Auth et l’accès actuel de la cohorte avec le même JWT avant tout appel à Turnstile ou Brevo. Les comptes suspendus, anonymes, sans session, les origines étrangères, les méthodes et champs supplémentaires sont refusés.

Le contrôle Brevo utilise uniquement `POST /v3/smtp/email` avec `headers: {"X-Sib-Sandbox":"drop"}` imposé au serveur, une adresse de destination fixe `contact@naitea.fr` et un texte technique sans donnée familiale. Le client ne choisit ni destinataire, ni contenu, ni mode d’envoi. Selon la [documentation Brevo du mode sandbox](https://developers.brevo.com/docs/using-sandbox-mode), cette opération valide la requête sans envoyer d’email. Un succès indique donc que le formulaire et l’accès à l’API sont vérifiés, pas qu’un email a été reçu. La livraison réelle, l’expéditeur et la réception seront contrôlés séparément. Aucune migration, réservation ni écriture de file d’emails n’est déclenchée par ce diagnostic.

La configuration publique de ce contrôle n’expose que la clé de site Turnstile et des booléens ; les clés privilégiées ne sont jamais renvoyées. Seule la page des réglages de réservation autorise les scripts et cadres de `challenges.cloudflare.com` dans sa CSP, les autres pages de compte conservent leurs restrictions. Le contrôle fonctionne pendant la préparation avec `NAITEA_BETA_SETUP_ONLY=true`, `NAITEA_BOOKINGS_ENABLED=false` et `NAITEA_FAMILY_BOOKINGS_ENABLED=false` ; aucune ouverture n’est déclenchée.

Vérification : 428 tests Node réussis ; diagnostic, sauvegarde et relecture testés dans le Worker local à 1440, 390 et 320 pixels avec fournisseurs synthétiques, sans débordement horizontal et sans modification des verrous. Le payload Brevo conserve systématiquement le mode sandbox. Construction et déploiement à blanc Cloudflare validés. L’essai réel de ce bouton sur `naitea.fr` reste à faire par Laureen après publication Cloudflare : aucun secret ni jeton de son compte n’a été utilisé par les tests locaux.
