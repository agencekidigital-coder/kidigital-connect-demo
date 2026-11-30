# Accès sur invitation et assistance fondatrice

## État de cette livraison

Code préparé sur `feature/naitea-workshops-persistence`, tests locaux réussis. **Migration non appliquée : une validation ciblée de la fondatrice est requise.** Le contrôle automatique d'autorisation a refusé la mutation persistante large de Supabase, malgré les validations locales. Ne pas contourner ce refus par des requêtes SQL découpées ou un autre outil.

Les **58 migrations existantes** ont été vérifiées après le refus ; `naitea_closed_beta_access` n'apparaît pas au registre. L'indicateur `NAITEA_COHORT_ACCESS_ENABLED` reste **false** en base et en prévisualisation. Les nouvelles API répondent 423 et les pages indiquent « Accès en préparation ». Les anciens parcours de test restent disponibles.

Le contrôle d'intégrité par empreintes des données clientes a également été refusé automatiquement. Il n'a pas été exécuté ; les contrôles distants de cette passe portent sur métadonnées, paramètres publics d'authentification et droits. Aucun enregistrement de famille, réservation, paiement ou facture n'a été lu/exporté par ces vérifications.

## Résultat préparé

- `/invitation` : compte correspondant exactement à l'email invité, confirmation de l'email puis activation volontaire. Le lien partagé est générique et ne contient aucun secret ; le lien seul n'autorise rien.
- `/administration` : connexion distincte du compte pro, mémoire de page uniquement, sans session privilégiée dans le stockage local ni reprise des jetons d'URL. Double authentification TOTP et vérification de la session/du facteur au serveur.
- Invitations valables sept jours ; jusqu'à cinq professionnelles actives ou ayant une invitation en attente, hors fondatrice. Révocation et réactivation sur nouvelle invitation nominative. Les demandes répétées n'ajoutent pas de doublon.
- Suspension du membre : ancienne session et nouveau JWT ne suffisent plus à obtenir les données ; fermeture des nouvelles réservations et projections publiques du compte. La réconciliation des règlements déjà engagés est conservée.
- Assistance de vingt minutes, liée à l'administratrice, à sa session et au compte choisi, avec motif et journal. Lecture : profil, contacts des familles, accompagnements, ateliers, rendez-vous et liste de factures de test, cent éléments maximum par rubrique.
- Corrections du nom/coordonnées publiques du profil, coordonnées des familles et titres/descriptions des offres. Vérification de la version système de la ligne avant écriture, sans empreinte du contenu familial ; aucun changement de propriétaire, consentement marketing, note privée, réservation, tarif, paiement ou document financier. Normalisation des téléphones français/internationaux.
- Journal d'actions sans copie des valeurs personnelles corrigées. Les tables internes sont sans accès direct des rôles navigateur et serveur ; les autorisations sont contrôlées dans les fonctions privées.

## Proposition de migration à approuver

Source : `docs/sql/cohort_access.sql`. La migration :

1. Crée un schéma privé et neuf tables de configuration, membres, réservation fondatrice, invitations, interventions, journal, requêtes idempotentes et définitions originales sauvegardées.
2. Ajoute vingt politiques restrictives : dix-neuf tables métier publiques et les objets Storage des trois banques privées Naïtea. Les politiques de propriété existantes sont conservées.
3. Ajoute des contrôles dans **62 fonctions existantes**, y compris les fonctions privilégiées, les projections publiques et les anciennes entrées de réservation. Les signatures et droits d'exécution existants sont conservés ; les fonctions liées à l'accès courant deviennent volatiles si nécessaire.
4. Garde la fermeture globale **désactivée par défaut**. Une suspension explicitement enregistrée reste restrictive. L'activation des accès sur invitation exige une action fondatrice avec MFA et confirmation des effets.

Les données métier et champs Stripe ne sont ni modifiés, ni supprimés, ni convertis. Aucun argent réel, invitation email ou document fiscal n'est activé par ce SQL. Les fonctions de préparation du support contiennent leurs propres mises à jour autorisées, exécutées uniquement à la demande ultérieure de l'administratrice vérifiée.

Le risque principal concerne la compatibilité des nouvelles règles avec les anciennes sessions et fonctions. Le contrôle automatique demande donc une autorisation explicite portant sur **cette migration et ce projet Supabase bêta**, pas une nouvelle approbation générale de la feuille de route.

## Fondatrice et activation après accord

L'adresse demandée et confirmée par Laureen est `contact@naitea.fr`. Aucun compte Supabase ne correspondait à cette adresse lors du contrôle ; elle a choisi de créer un nouveau compte. Aucun compte n'a été créé à sa place et aucun mot de passe n'est demandé dans la conversation.

Les réglages publics du fournisseur ont été vérifiés : email activé, confirmation obligatoire (`mailer_autoconfirm=false`), connexions anonymes et téléphone désactivés. Ne pas désactiver la confirmation : l'invitation nominative repose sur l'identité email vérifiée par le fournisseur.

Après autorisation ciblée :

1. Appliquer le SQL via une migration gérée ; relever l'identifiant généré. Ne pas inventer d'identifiant ni rejouer les fondations. La CLI 3.4.0 a été essayée mais ne peut créer son dossier global dans le répertoire personnel en lecture seule ; utiliser le registre géré pour produire l'identifiant réel à conserver.
2. Vérifier les règles, les droits et les avis de sécurité par métadonnées. Préparer une seule réservation fondatrice privée pour `contact@naitea.fr`, valable sept jours, sans attribuer de rôle à un compte non vérifié. Cette réservation n'est pas encore créée.
3. Activer `NAITEA_COHORT_ACCESS_ENABLED` sur le seul aperçu autorisé puis vérifier les pages et API sans compte. Aucune fusion principale ou activation de production.
4. Laureen crée son compte depuis `/invitation`, confirme l'email et active son accès. Le rôle fondatrice est lié à l'identifiant canonique du compte vérifié, jamais à `user_metadata` ou à un champ navigateur.
5. Dans `/administration`, elle se reconnecte, configure son application TOTP puis vérifie son code. Les comptes existants peuvent être consultés en assistance ; autoriser les comptes à conserver avant de fermer les autres accès.
6. Préparer les cinq invitations quand leurs emails sont disponibles ; les professionnelles créent ou utilisent leur compte correspondant, confirment l'email et activent l'accès. Le partage du lien reste manuel et volontaire.
7. Activer explicitement les restrictions de cohorte après revue des comptes. Cette action ne remplace pas les lots restant pour les familles, encaissements et factures réels.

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

La protection contre les mots de passe compromis reste l'avertissement de sécurité antérieur à ce lot. Aucun abonnement Supabase ou service payant supplémentaire n'a été activé.
