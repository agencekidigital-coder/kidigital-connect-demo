# Suivi financier privé de la bêta

L'entrée **Facturation** de `/pro` présente maintenant les ateliers et les rendez-vous du compte connecté. Elle remplace les montants de la démonstration locale sur cet écran. Les autres parcours de démonstration sont conservés.

## Périmètre

- L'API de synthèse reste en lecture seule. Les déclarations sur place passent par des API distinctes, documentées dans [Règlements déclarés sur place](manual-receipts-beta.md). Aucune émission de facture, création ou remboursement de paiement Stripe, ni aucun envoi d'email par ce suivi.
- Paiements Stripe **de test** explicitement indiqués. Aucun chiffre ne représente un encaissement bancaire réel.
- La première étape financière n'a nécessité aucune migration. L'ajout des déclarations a ensuite introduit deux migrations additives, sans modifier les champs financiers des réservations ni les paiements Stripe. Déploiement sur la branche et l'aperçu bêta existants uniquement, sans activation payante.

## Calculs

Le mois suit `Europe/Paris`, y compris les changements d'heure.

Depuis le 30 novembre, les vues jour, semaine, année, 30 derniers jours et période libre sont disponibles. Une carte totalise les **encaissements bruts de test**, paiements vérifiés et déclarations actives, TVA comprise si applicable, hors imports. Les dates de fin sont incluses ; la différence règlement/prestation est conservée. Les plages acceptent 366 jours et paginent jusqu'à 2 000 lignes/source avec contrôle de complétude ; la mensualité d'origine reste compatible. Voir [Périodes et adresses](billing-periods-addresses-beta.md).

| Indicateur | Source et date |
| --- | --- |
| Paiements Stripe confirmés | Lignes `paid` avec date de règlement dans les tables privées des paiements de test, relations et montants vérifiés. Mois du **paiement**. Montants bruts avant frais et remboursements. |
| Dont acomptes | Sous-ensemble des mêmes paiements ayant couvert une partie du total convenu. Le paiement reste un acompte après une déclaration du complément sur place. Il n'est pas ajouté une deuxième fois au total reçu. |
| Déclaré sur place | Déclarations de test actives pour le mois de leur date de règlement. Les écritures corrigées sont exclues ; leurs originaux et corrections restent dans l'historique. Ce total est distinct de Stripe. |
| Réservations confirmées | Prestations confirmées du mois de la **prestation**. Les attentes et annulations sont exclues. |
| Reste à recevoir | Montant de ces prestations moins leur paiement en ligne vérifié et les déclarations sur place actives. Détail après acompte / sans paiement en ligne. Une somme non déclarée n'est pas présentée comme déjà reçue. |
| Historique importé | Montants déclarés pour le mois, présentés séparément. Les montants sans date restent hors des totaux mensuels. |

Pour les rendez-vous, le prix enregistré sur la réservation est conservé. Pour les ateliers payés, le montant payé et le solde enregistré constituent le total convenu, indépendamment des changements du tarif courant. Certaines anciennes inscriptions sur place n'ont aucun tarif historique : leur prévision utilise alors le tarif actuel × les places et porte une mention d'estimation. Une inscription avec solde déjà enregistré conserve ce montant. La première déclaration sur place fige le total utilisé pour les anciens ateliers concernés.

Les remboursements, frais Stripe, transferts bancaires de Stripe et factures fiscales restent hors de cette étape. Ils ne sont pas remplacés par des zéros supposés. Les factures portent un cadenas « Bientôt disponible ». Les virements déclarés par la professionnelle sont des déclarations de test, sans rapprochement bancaire.

Étape suivante du 29 novembre : le cadenas de l'émission fiscale reste applicable, mais l'aperçu dispose maintenant de [documents connectés de test](test-invoices-beta.md), d'informations légales privées et de PDF préparés à partir des règlements vérifiés. La préparation de ces documents ne modifie pas les totaux financiers. L'email est un aperçu sans envoi.

## Accès et complétude

`GET /api/financial-summary?month=AAAA-MM` exige les fonctionnalités de l'aperçu de paiement de test, l'origine configurée et un jeton utilisateur vérifié auprès de Supabase. Aucun identifiant de professionnelle ni filtre de base de données fourni par l'appelant n'est accepté.

Chaque lecture est filtrée par la propriétaire vérifiée. Les relations `!inner` limitent les paiements à cette propriétaire avant toute limite de résultats. Le serveur revérifie les propriétaires, relations, états et montants, puis renvoie les champs financiers, titres et noms d'adultes utiles pour identifier la famille qui règle. Aucun email, téléphone, adresse, renseignement d'enfant, identifiant Stripe, hash de retour ou secret n'est renvoyé.

Les six lectures demandent un comptage exact : réservations et paiements des deux types, imports et registre de déclarations. Une lecture tronquée, non comptée, incohérente ou indisponible empêche l'affichage de totaux partiels. Limite conservatrice de l'aperçu : 500 lignes par source et par mois. Les listes affichent au plus 100 lignes chacune ; les totaux portent sur la totalité des lignes vérifiées. Les liens entre déclarations corrigées et corrections sont vérifiés avant de limiter l'affichage. La lecture du registre reste active quand son indicateur d'écriture est désactivé.

Les réponses sont `private, no-store` et varient selon l'autorisation. Le navigateur ne conserve les données qu'en mémoire pendant l'ouverture de l'écran. Les montants sont effacés à l'actualisation en cours, en cas d'erreur, à la sortie de l'écran, au changement de compte et à la fermeture. Les réponses tardives sont rejetées. Aucune donnée financière n'est écrite dans le stockage local.

## Vérifications

- Tests unitaires : séparation des mois de paiement/prestation, changement d'heure, acompte et solde, prix d'atelier modifié, gratuité, règlement sur place, imports, authentification, filtres de propriétaire, états invalides et refus des résultats incomplets.
- Scénario navigateur `tests/browser-finance.cjs` : Chromium en 1440 et 390 px, interface complète utilisant le véritable handler financier avec Supabase simulé, filtres, navigation vers l'agenda, erreurs, réponse appartenant à un autre compte, changement de compte avec réponse tardive, absence du flux financier sur la page parents et aucune écriture fournisseur.
- Audit distant en lecture seule le 29 novembre : aucune incohérence des montants et relations de paiement sur les réservations confirmées du pilote. Les droits SELECT serveur existent déjà sur les cinq tables.

Résultat initial : 299 tests automatisés réussis. Après ajout des règlements déclarés : **311 tests réussis**, 27 contrôles PostgreSQL jetables et compilation Wrangler `--dry-run` réussie. Les scénarios financier, déclarations, notifications et agenda/ateliers passent sur ordinateur et mobile sans erreur JavaScript ni requête externe non simulée. Le scénario financier vérifie aussi l'effacement du contenu lors de `pagehide` avant une éventuelle restauration du navigateur.

## Validation et suite

La professionnelle a confirmé les deux abandons de rendez-vous du 4 décembre. La base les donne annulés, avec leurs paiements respectivement `failed` et `expired`.

Le relevé serveur du 29 novembre trouve **7 paiements de test, 180 €**, tous réglés en novembre : 4 rendez-vous pour 130 € et 3 ateliers pour 50 €. Les prestations correspondantes se répartissent sur plusieurs mois : il ne faut pas comparer directement ce total aux prestations du seul mois de novembre.

1. Ouvrir l'aperçu `/pro`, puis **Facturation**.
2. Sélectionner **novembre 2026** et actualiser les montants.
3. Vérifier **7 paiements Stripe confirmés et 180 € de test**. Ouvrir la liste et vérifier qu'un acompte montre son montant reçu et son solde séparément.

La fondatrice a confirmé que ce suivi était correct. La suite est le [test de déclaration du solde d'un acompte existant](manual-receipts-beta.md#prochain-test-accompagné), sans nouvel achat Stripe.
