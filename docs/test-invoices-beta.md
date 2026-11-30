# Documents de facturation connectés de la bêta

Étape du 29 novembre 2026, après validation du règlement sur place par la fondatrice. Le parcours s'applique aux **paiements de test** des ateliers et rendez-vous, dans l'espace professionnel connecté. Chaque document porte un numéro `TEST-AAAA-NNNNNN` et la mention **Démonstration, sans valeur fiscale**.

## Parcours professionnel

1. Dans **Facturation**, ouvrir **Mes informations de facturation** sous les montants et les listes de règlements.
2. Renseigner l'identité légale, le statut, l'adresse professionnelle, l'email et le SIREN. Le SIRET facultatif est contrôlé s'il est fourni. Une société complète forme, capital et immatriculation. Le régime de TVA est choisi explicitement ; il n'est pas déduit du métier ou de la micro-entreprise. Les brouillons incomplets peuvent être enregistrés, mais ne permettent pas de produire un document.
3. Depuis une ligne **Paiements Stripe** ou une déclaration active de **Règlements déclarés**, cliquer sur **Préparer une facture de test**.
4. Indiquer l'adresse de facturation de l'acheteur adulte, ou son opposition explicite. La case n'est pas précochée. L'adresse de déplacement à domicile n'est jamais reprise automatiquement.
5. Le document apparaît dans la liste privée. Télécharger son PDF, ou ouvrir le document et l'aperçu de son email.

Les coordonnées légales ne modifient pas la fiche publique. Aucun nom, numéro d'identification d'entreprise ou régime fiscal n'est prérempli avec une donnée fictive. Le contrôle du SIREN/SIRET est syntaxique et utilise la clé de contrôle ; il ne certifie pas l'inscription effective au registre.

## Montants et corrections

Le serveur prend le montant et le destinataire dans le règlement d'origine. Le navigateur ne peut fournir ni prix, ni propriétaire, ni numéro, ni bénéficiaire de paiement. Les paiements en attente, gratuits, inconnus ou non vérifiés sont refusés.

Un document couvre **un règlement**, avec son montant, la prestation totale et les règlements antérieurs pris en compte. Exemple : une séance de 50 € donne un document d'acompte de 15 € pour le paiement Stripe, puis un document du complément de 35 € pour la déclaration sur place. Les 50 € ne sont pas facturés une deuxième fois dans le complément. Ces documents testent le raccordement technique ; ils ne constituent pas un moteur fiscal de facturation d'acompte/finale prêt à la production.

La correction d'une déclaration déjà documentée crée automatiquement un **avoir de test** lié à l'original, dans la même transaction que la correction. Il reprend le montant, la TVA et les coordonnées figées du document initial. L'original reste inchangé. Aucun argent n'est remboursé. Une déclaration corrigée sans document ne crée pas d'avoir inutile.

Le total Stripe et le registre des déclarations restent distincts. La préparation d'un document ne modifie aucune réservation, aucun montant Stripe, aucune déclaration existante et aucun état bancaire. L'historique importé n'est pas assimilé à un paiement vérifié.

## Accès, stockage et numérotation

- Migration additive **`naitea_test_invoices` appliquée** : le registre compte **55 migrations**. `docs/sql/test_invoices.sql` en conserve le contenu ; **ne pas le rejouer**. La CLI n'a pas pu s'installer dans cet environnement ; la migration a été appliquée par l'outil Supabase après validation sur PostgreSQL jetable.
- `naitea_billing_profiles` conserve les coordonnées légales et une version. La mise à jour compare cette version pour éviter d'écraser les changements d'un autre onglet. Une réponse perdue peut être vérifiée avec les mêmes informations sans écrasement.
- `naitea_test_invoices` conserve les montants HT/TVA/TTC, l'identité de l'émettrice et de l'acheteur, la prestation et le règlement. Les documents sont immuables, même après modification de la fiche. Les clés étrangères des avoirs incluent la propriétaire.
- Le compteur privé est transactionnel, par professionnelle et année `Europe/Paris`. Un échec ne consomme pas de numéro. La numérotation de test reste séparée d'une future séquence fiscale.
- Une seule facture d'origine par règlement et une seule correction par document. Identifiant de requête unique par compte pour la reprise après réponse incertaine. Limite de 100 nouveaux documents d'origine par compte sur 24 heures ; les répétitions et avoirs ne sont pas bloqués par ce quota.
- RLS activée et forcée. Aucun droit d'écriture directe des rôles navigateur ou serveur. Les RPC publiques `SECURITY INVOKER` délèguent aux fonctions du schéma interne non exposé `naitea_invoice_private`, avec propriétaire dérivée de `auth.uid()`, refus des sessions anonymes et recherche de schéma vide.
- Les API utilisent le jeton utilisateur vérifié auprès de Supabase, jamais la clé serveur pour écrire ou lire les documents. Origine contrôlée, JSON et champs stricts, réponses privées sans cache. Les coordonnées et données financières ne sont pas persistées dans le navigateur.
- PDF téléchargé par requête authentifiée puis URL Blob éphémère. Aucun lien public contenant l'adresse ou l'email. Le changement de compte, la navigation ou `pagehide` effacent le module et ferment les formulaires ; une réponse tardive de l'ancien compte est rejetée.
- La liste expose au plus 100 documents récents et signale les plus anciens. L'adresse et l'email de l'acheteur ne sont renvoyés que pour le détail privé et le PDF. Les enfants, co-parents, adresses de visite, préférences marketing et identifiants Stripe sont exclus.

Routes : `GET/POST /api/billing-profile`, `GET/POST /api/test-invoices`, `GET /api/test-invoices/:id`, `GET /api/test-invoices/:id/pdf`. Les écritures exigent `NAITEA_TEST_INVOICES_ENABLED=true`, uniquement dans la prévisualisation Cloudflare. La configuration de base reste désactivée. Couper cet indicateur bloque les nouvelles écritures et conserve la lecture des documents existants, tant que le socle de paiement de test de l'aperçu reste ouvert.

## PDF et limites

Le PDF A4 reprend le modèle Naïtea, les polices Source Sans 3 intégrées, l'identité légale et EI/forme juridique, les adresses, les identifiants renseignés, les dates, la référence, les montants HT/TVA/TTC, le paiement et les mentions du régime choisi. Les données externes sont encodées dans le PDF et ne deviennent pas des opérateurs actifs.

L'email affiche le destinataire, le texte et le PDF associé, mais **n'est pas envoyé**. L'envoi automatique après chaque achat, les relances, les bons cadeaux payés côté serveur, les remboursements, la facturation électronique/e-reporting, la conservation réglementaire et l'émission fiscale réelle restent des lots ultérieurs. Le raccordement de l'email devra être idempotent et s'appuyer sur les événements de paiement vérifiés, avec l'identité et l'adresse de facturation collectées avant l'achat. Un PDF ne vaut pas à lui seul un service de facturation électronique.

Le modèle PDF réutilise le générateur de la démonstration. Les coordonnées et montants figés sont préservés ; avant une émission fiscale réelle, il faudra aussi figer/versionner le rendu et archiver le fichier original pour conserver des octets identiques à travers les futures évolutions de modèle. Aucun service payant n'est activé pendant cette passe.

Sources : [mentions obligatoires, Service Public](https://entreprendre.service-public.gouv.fr/vosdroits/F31808), [mentions d'une facture, ministère de l'Économie](https://www.economie.gouv.fr/entreprises/gerer-son-entreprise-au-quotidien/gerer-sa-comptabilite-et-ses-demarches/mentions-obligatoires-dune-facture-tout-savoir), [franchise de TVA, impots.gouv.fr](https://www.impots.gouv.fr/professionnel/questions/je-suis-micro-entrepreneur-ou-la-tete-dune-micro-entreprise-ai-je-des). Les documents connectés restent sans valeur fiscale ; les régimes particuliers et internationaux ne sont pas automatisés.

## Vérifications

- **320 tests automatisés** réussis et compilation Wrangler `--dry-run` réussie.
- **20 contrôles PostgreSQL jetables** : identité, mises à jour concurrentes, authentification/RLS, numérotation isolée, données source vérifiées, acomptes/compléments, corrections, immutabilité, centimes de TVA et refus des écritures directes.
- Vérification sur le PG17 du projet bêta : profil éphémère, document de paiement vérifié, répétition sans doublon, refus d'un autre compte, déclaration temporaire de 1 centime, document et avoir, contraintes, puis **ROLLBACK**. Aucun profil légal, document ou compteur de développement conservé.
- Empreintes des réservations, paiements et déclaration déjà validée identiques après migration et tests. La déclaration de la fondatrice reste la seule écriture de règlement existante ; 7 paiements Stripe de test pour 180 € sont préservés.
- Scénario `tests/browser-test-invoices.cjs` sur Chromium 1440/390 px : véritable API et PostgreSQL jetable, réponse perdue puis reprise identique, adresse/opposition, acompte/complément/avoir, PDF avec polices et mention test, même PDF après changement de profil, aperçu d'email, compte différent pendant un téléchargement retardé et aucun appel fournisseur réel.
- Régressions financières et règlements sur place sur ordinateur/mobile réussies. PDF ouvert, texte extrait et première page rendue pour inspection.
- L'audit Supabase conserve les alertes antérieures, sans nouvelle alerte liée à ces tables/fonctions. La [protection contre les mots de passe compromis désactivée](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) reste un point de l'audit existant, sans changement de forfait. Les anciens avis de performance sont décrits par les règles [index de clés étrangères](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys), [plans RLS](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan) et [index inutilisés](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

Reproduction : même installation PGlite temporaire que `docs/manual-receipts-beta.md`, puis `node tests/test-invoices-db.cjs`. Avec Wrangler local, `BASE_URL=http://127.0.0.1:4198 node tests/browser-test-invoices.cjs`. Ce scénario refuse une URL distante et intercepte les fournisseurs.

## Prochain test avec la fondatrice

Renseigner les informations légales privées, puis préparer le document d'un paiement Stripe existant de test et télécharger son PDF. Pour un acompte de 15 €, vérifier que le document porte sur 15 €, avec une prestation totale à 50 €. Vérifier le destinataire dans l'aperçu d'email et la mention d'absence d'envoi. Aucun nouvel achat n'est nécessaire. La validation de ce parcours connecté reste à recueillir.

## Évolutions validées du 30 novembre

La fondatrice confirme que le parcours fonctionne. Les [évolutions suivantes](billing-periods-addresses-beta.md) ajoutent les périodes de suivi, les références de TVA commentées, « facture de test » dans l'email, la date de paiement sous la date d'émission et une adresse familiale réutilisable depuis la fiche ou la dernière facture. Les documents existants conservent leurs coordonnées et montants enregistrés ; le rendu demandé évolue. La migration de coordonnées porte le registre à 56 migrations, sans nouvel email, paiement ou abonnement activé.

Étape suivante : l'[adresse est aussi recueillie lors des nouvelles réservations payantes](reservation-billing-beta.md), sans copie de l'adresse de visite ni écrasement de la fiche familiale. La migration additive porte le registre à 57 migrations. Sa reprise dans la préparation du document est automatique.

La [passe suivante du 30 novembre](invoice-automation-beta.md) ajoute la génération et l'email automatiques de test, après activation explicite par compte, ainsi que l'archive privée du PDF joint. Le registre compte **58 migrations**. Les anciennes sections ci-dessus décrivent l'étape initiale sans envoi ; l'ouverture d'un aperçu continue de ne rien envoyer. Les documents et paiements restent de test, les bons cadeaux serveur et l'émission fiscale restent séparés.
