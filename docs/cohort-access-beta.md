# Accès sur invitation et assistance fondatrice

## État de cette livraison

Code préparé sur `feature/naitea-workshops-persistence`, tests locaux réussis. **Migration appliquée le 1er décembre 2026 après autorisation ciblée de la fondatrice (« Oui je t'autorise »).** Le premier refus automatique a été respecté ; l'application n'a été reprise qu'après cette autorisation explicite, avec le même SQL validé.

Le registre contient désormais **59 migrations**, dont `20261201080724_naitea_closed_beta_access`. Source SHA-256 : `1fe94cd86a8b4cfa21aa1844af5b916640a28c110235cb1006d80b69a47a5acd`. Ne pas rejouer ce SQL. L'indicateur `NAITEA_COHORT_ACCESS_ENABLED` est **true uniquement en prévisualisation**, **false dans la configuration de base**. **La fermeture globale sur invitation est activée en base** (`settings.enforced=true`), par la fondatrice dans l'interface MFA le 1er décembre à 13:50, heure de Paris. Les deux comptes autorisés sont `contact@naitea.fr` et `ldeman.poupischool@gmail.com` ; les six autres anciens comptes sont conservés sans accès métier/public.

Contrôle distant après application : neuf tables privées avec RLS forcée, vingt politiques restrictives, 62 définitions historiques sauvegardées/protégées, sept entrées publiques invoker réservées au rôle authentifié, aucun droit direct sur les tables internes pour `anon`, `authenticated`, `service_role` ou `PUBLIC`. Aucune nouvelle alerte de sécurité de niveau avertissement ; les avis informatifs sur les tables internes sans politique directe correspondent à leur fermeture volontaire.

Le contrôle d'intégrité par empreintes des données clientes a également été refusé automatiquement. Il n'a pas été exécuté ; les contrôles distants de cette passe portent sur métadonnées, paramètres publics d'authentification et droits. Aucun enregistrement de famille, réservation, paiement ou facture n'a été lu/exporté par ces vérifications.

## Résultat préparé

- `/invitation` : compte correspondant exactement à l'email invité, confirmation de l'email puis activation volontaire. Le lien partagé est générique et ne contient aucun secret ; le lien seul n'autorise rien.
- `/administration` : connexion distincte du compte pro, mémoire de page uniquement, sans session privilégiée dans le stockage local ni reprise des jetons d'URL. Double authentification TOTP et vérification de la session/du facteur au serveur.
- Invitations valables sept jours ; jusqu'à cinq professionnelles actives ou ayant une invitation en attente, hors fondatrice. Révocation et réactivation sur nouvelle invitation nominative. Les demandes répétées n'ajoutent pas de doublon.
- Suspension du membre : ancienne session et nouveau JWT ne suffisent plus à obtenir les données ; fermeture des nouvelles réservations et projections publiques du compte. La réconciliation des règlements déjà engagés est conservée.
- Assistance de vingt minutes, liée à l'administratrice, à sa session et au compte choisi, avec motif et journal. Lecture : profil, contacts des familles, accompagnements, ateliers, rendez-vous et liste de factures de test, cent éléments maximum par rubrique.
- Corrections du nom/coordonnées publiques du profil, coordonnées des familles et titres/descriptions des offres. Vérification de la version système de la ligne avant écriture, sans empreinte du contenu familial ; aucun changement de propriétaire, consentement marketing, note privée, réservation, tarif, paiement ou document financier. Normalisation des téléphones français/internationaux.
- Journal d'actions sans copie des valeurs personnelles corrigées. Les tables internes sont sans accès direct des rôles navigateur et serveur ; les autorisations sont contrôlées dans les fonctions privées.

## Migration appliquée

Source : `docs/sql/cohort_access.sql`. La migration :

1. Crée un schéma privé et neuf tables de configuration, membres, réservation fondatrice, invitations, interventions, journal, requêtes idempotentes et définitions originales sauvegardées.
2. Ajoute vingt politiques restrictives : dix-neuf tables métier publiques et les objets Storage des trois banques privées Naïtea. Les politiques de propriété existantes sont conservées.
3. Ajoute des contrôles dans **62 fonctions existantes**, y compris les fonctions privilégiées, les projections publiques et les anciennes entrées de réservation. Les signatures et droits d'exécution existants sont conservés ; les fonctions liées à l'accès courant deviennent volatiles si nécessaire.
4. Garde la fermeture globale **désactivée par défaut**. Une suspension explicitement enregistrée reste restrictive. L'activation des accès sur invitation exige une action fondatrice avec MFA et confirmation des effets.

Les données métier et champs Stripe ne sont ni modifiés, ni supprimés, ni convertis. Aucun argent réel, invitation email ou document fiscal n'est activé par ce SQL. Les fonctions de préparation du support contiennent leurs propres mises à jour autorisées, exécutées uniquement à la demande ultérieure de l'administratrice vérifiée.

Le risque principal concerne la compatibilité des nouvelles règles avec les anciennes sessions et fonctions. L'autorisation explicite pour **cette migration et ce projet Supabase bêta** a été obtenue avant l'application ; le retour arrière reste disponible et testé localement.

## Fondatrice et activation après accord

L'adresse demandée et confirmée par Laureen est `contact@naitea.fr`. Aucun compte Supabase ne correspondait à cette adresse lors du contrôle ; elle a choisi de créer un nouveau compte. Une réservation nominative privée a été créée, valable jusqu'au **8 décembre 2026 à 09:08, heure de Paris**. Elle n'attribue aucun droit à un compte non vérifié. Aucun compte n'a été créé à sa place et aucun mot de passe n'est demandé dans la conversation.

Les réglages publics du fournisseur ont été vérifiés : email activé, confirmation obligatoire (`mailer_autoconfirm=false`), connexions anonymes et téléphone désactivés. Ne pas désactiver la confirmation : l'invitation nominative repose sur l'identité email vérifiée par le fournisseur.

État et prochaines étapes :

1. **Fait** : migration gérée appliquée, identifiant serveur `20261201080724`. La CLI 3.4.0 ne peut créer son dossier global dans le répertoire personnel en lecture seule ; le registre géré conserve l'identifiant réel.
2. **Fait** : contrôles des règles, droits et avis par métadonnées ; réservation fondatrice privée pour l'adresse confirmée, sans création d'utilisateur ni attribution anticipée de rôle.
3. **Fait** : `NAITEA_COHORT_ACCESS_ENABLED` activé sur le seul aperçu autorisé, pages/API contrôlées sans compte sur ordinateur/mobile ; les API privées renvoient 401 sans identité. Aucune fusion principale ou activation de production.
4. **Fait** : Laureen a créé son compte `contact@naitea.fr`, confirmé l'email et activé son accès. La présence du rôle fondatrice et du membre actif a été vérifiée. Le rôle est lié à l'identifiant canonique du compte vérifié, jamais à `user_metadata` ou à un champ navigateur.
5. **Fait** : application TOTP vérifiée, session AAL2 et ouverture effective de l'administration confirmées. Laureen valide ensuite le parcours d'assistance ; le journal confirme les consultations puis `support_ended`. Autoriser les comptes à conserver avant de fermer les autres accès.
6. **Compte pilote autorisé** : son invitation nominative a été acceptée. Préparer les cinq invitations externes quand leurs emails sont disponibles et le parcours réel validé ; libérer d'abord la place temporaire du pilote. Le partage du lien reste manuel et volontaire.
7. **Fait** : restrictions de cohorte activées par la fondatrice après revue des comptes. Cette action ne remplace pas les lots restant pour les familles, encaissements et factures réels.

## Reprise de la configuration MFA, 1er décembre 2026

La configuration initiale a été interrompue. Le diagnostic distant confirme un seul facteur TOTP **non vérifié**, nommé « Administration Naïtea » ; les tentatives suivantes échouent avec `mfa_factor_name_conflict` (422). Aucun secret, QR réel, mot de passe ou jeton n'a été lu. Aucune suppression manuelle de facteur ni désactivation MFA n'a été effectuée dans Supabase.

Le bouton « Configurer mon application » vérifie de nouveau l'identité et les facteurs via le SDK utilisateur. Il reprend uniquement les configurations TOTP non vérifiées portant le nom exact de cette interface, puis prépare un nouveau QR. Un facteur vérifié est conservé et conduit directement à la saisie de son code ; les autres applications ne sont pas supprimées. Chaque attente vérifie que le compte/session de page est toujours courant. Les erreurs fournisseur sont traduites en messages contrôlés.

Le SDK 2.119.2 préfixe du SVG littéral par `data:image/svg+xml;utf-8,`. Le rendu échappe maintenant les caractères `#`, `%`, Unicode et sauts de ligne avant l'affectation à un `<img>`, sans insertion de SVG dans le document. La limite arbitraire de 20 Ko est remplacée par une borne de 512 Ko ; le QR de régression de 36 Ko est réellement décodé par le navigateur. La vérification périodique des accès conserve le QR pendant sa configuration, tout en fermant l'administration si la MFA d'une session déjà privilégiée est perdue.

Recette : **369 tests automatisés**, compilation Wrangler, navigateur avec le **vrai SDK 2.119.2** et Auth entièrement synthétique en 1440/390/320 px. Reprise d'un facteur abandonné, préservation d'un facteur étranger, QR SVG littéral supérieur à 20 Ko, maintien après contrôle périodique, code invalide/valide, connexion suivante avec le facteur vérifié et effacement du secret testés. Aucun compte réel, facteur réel ou email n'est créé/modifié/envoyé par ces tests. Rapport : `/workspace/artifacts/naitea-access/mfa-regression/report.json`.

La validation réelle reste à faire par Laureen : actualiser `/administration`, se reconnecter si nécessaire, cliquer sur « Configurer mon application », scanner le nouveau QR puis vérifier son code. Les anciennes installations non terminées ne sont pas des facteurs déjà actifs. La fermeture globale sur invitation reste désactivée.

### Préambule SVG du fournisseur et solution manuelle

Laureen signale ensuite `MFA_QR_INVALID`. La version de son service Auth, lue sur son endpoint public de santé, est **GoTrue v2.199.0**. Cette version utilise [`goqrsvg` et SVGo](https://github.com/supabase/auth/blob/v2.199.0/internal/api/mfa.go#L296). Le [`svgtop` de SVGo](https://github.com/ajstarks/svgo/blob/1546f124cd8b/svg.go#L52) commence par une déclaration XML puis `<!-- Generated by SVGo -->` avant `<svg>`. Le contrôle du premier correctif refusait ce commentaire ; le premier jeu d'essai ne le reproduisait pas. Le rejet a été reproduit avec ce préambule exact et une image de test, sans lecture du QR ou du secret réels de Laureen.

Le contrôle accepte maintenant les déclarations XML et commentaires valides avant la racine SVG. Une image indisponible ne bloque plus une configuration valide : la clé est accessible dans la page pour une saisie manuelle dans l'application d'authentification. Un échec de décodage de l'image dans le navigateur ouvre aussi cette solution. Le même facteur et le même code TOTP restent obligatoires ; aucune autorisation serveur n'est abaissée. La clé reste en mémoire de page et est effacée à la sortie/changement de compte.

La régression utilise le vrai SDK 2.119.2 et le préambule SVGo : rendu en 1440/390/320 px, format image non reconnu et erreur de décodage image en mobile, vérification invalide/valide et prochaine connexion avec facteur vérifié. **371 tests automatisés** et compilation ; aucun compte/facteur fournisseur réel n'est modifié par la recette. La validation de l'application personnelle de Laureen reste à recueillir après publication.

## Validation réelle et revue avant activation, 1er décembre 2026

Laureen confirme la réussite de la MFA puis de l'assistance. Les lectures ciblées confirment le facteur TOTP vérifié, une session AAL2, une consultation effective de l'administration et la fin d'intervention après les consultations du compte. Aucun code TOTP, secret ou jeton demandé ou lu.

Lors de cette revue, la fermeture globale était **désactivée**, avec un seul membre actif (fondatrice), aucune invitation en attente et sept autres anciens comptes confirmés. La lecture minimale destinée à préparer la revue relève que **`ldeman.poupischool@gmail.com`** possède les ateliers/accompagnements et le compte Stripe **de test** ; le nouveau compte fondatrice n'en possède pas. Ne pas déplacer ni convertir ces données.

Étape accompagnée suivante : préparer, depuis l'administration et sa session MFA, une invitation pour ce compte historique ; l'accepter dans une fenêtre privée avec sa connexion existante, puis vérifier son état « Accès autorisé ». Aucun email n'est envoyé automatiquement. Ce compte utilise temporairement une des cinq places hors fondatrice ; libérer sa place avant d'inviter les cinq testeuses. La suspension conserve les données et archives. Cette préparation ne donne pas accès aux nouvelles familles réelles et ne modifie pas les restrictions du pilote.

La fermeture globale a ensuite été activée par l'action fondatrice prévue dans l'interface ; elle n'a pas été activée par SQL. Le travail de séparation test/réel, sauvegarde/restauration, emails, paiements et factures réels reste à effectuer avant l'ouverture aux clientes.

## Restrictions activées et vérifiées, 1er décembre 2026

L'invitation de `ldeman.poupischool@gmail.com` est acceptée et le membre actif. Laureen active ensuite les restrictions depuis son administration MFA. Lecture ciblée : `settings.enforced=true`, journal `admission_enforced` daté du 1er décembre à 12:50:52 UTC, deux membres autorisés (fondatrice et pilote), zéro invitation en attente. `owner_allowed` renvoie false pour l'ancien compte non invité `contact@kidigital.fr`, true pour le pilote conservé. Aucune donnée déplacée/supprimée, aucun paiement ni email déclenché par cette vérification.

**Vérification accompagnée validée par Laureen** : connexion dans une nouvelle session privée à un ancien compte non invité et affichage « Accès à la bêta fermé ». La lecture SQL confirmait déjà la décision du garde ; le parcours utilisateur est maintenant confirmé. Poursuivre les lots de séparation test/réel et sauvegarde/restauration.

## Recette réalisée localement

- **361 tests automatisés** et compilation Wrangler.
- Base PostgreSQL isolée reconstruite à partir des définitions, contraintes, fonctions et droits de la base actuelle, avec identifiants de constantes anonymisés et personnes/session fictives. Aucun fournisseur contacté.
- Tous les points d'entrée authentifiés historiques sont essayés avec une professionnelle non invitée ; contrôle des tables directes, fonctions privées et publiques, anciennes sessions, facteurs MFA supprimés, photos et réservations publiques.
- Invitation destinée à une autre adresse, expiration/révocation, plafond de cinq, demandes répétées, tentative de rôle dans les métadonnées, propriétaire étranger, modification concurrente et intervention expirée testés.
- Navigateur en 1440, 390 et 320 pixels : activation fondatrice simulée, connexion admin non persistante, TOTP invalide/valide, invitation, acceptation pro, copie du lien, correction d'un téléphone par le vrai handler et la vraie fonction SQL, fermeture d'assistance, activation du filtre et changement de compte.
- Rapports/captures : `/workspace/artifacts/naitea-access/`. Les personnes visibles sont des exemples fictifs.

```sh
npm test
npm run check:cloudflare
node tests/access-db.cjs
BASE_URL=http://127.0.0.1:4204 node tests/browser-access.cjs
```

Les tests PostgreSQL manuels utilisent PGlite 0.6.1 déjà installé dans `/tmp/naitea-pg-tests`. S'il manque, l'installer dans ce répertoire temporaire, sans l'ajouter au paquet de production. Les contrôles d'API et de compilation ne dépendent pas de PGlite.

## Retour arrière préparé

`docs/sql/cohort_access_rollback.sql` désactive le filtre et restitue les définitions originales ainsi que les seules politiques précédentes, sans suppression des données et journaux. Désactiver l'indicateur de l'aperçu avant son utilisation. Le scénario de retour arrière est testé dans la base isolée ; il n'a pas été exécuté à distance.

La [protection contre les mots de passe compromis](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) reste l'avertissement de sécurité antérieur à ce lot. Aucun abonnement Supabase ou service payant supplémentaire n'a été activé.

## Capacité ajustée, 5 décembre 2026

À la demande explicite de la fondatrice, la capacité a été portée de cinq à **six professionnelles, hors compte fondatrice**. L’accès sur invitation reste activé. Cette valeur est une configuration conservée en base ; les valeurs initiales de la migration ne doivent pas être réappliquées lors d’une livraison. L’administration affiche désormais la capacité réelle.
