# Suivi financier privé de la bêta

L'entrée **Facturation** de `/pro` présente maintenant les ateliers et les rendez-vous du compte connecté. Elle remplace les montants de la démonstration locale sur cet écran. Les autres parcours de démonstration sont conservés.

## Périmètre

- Lecture des données persistées uniquement, sans émission de facture, enregistrement de règlement sur place, création ou remboursement de paiement, envoi d'email ou modification de réservation.
- Paiements Stripe **de test** explicitement indiqués. Aucun chiffre ne représente un encaissement bancaire réel.
- Aucune migration, modification de clé, configuration Stripe ou activation payante. Déploiement sur la branche et l'aperçu bêta existants uniquement.

## Calculs

Le mois suit `Europe/Paris`, y compris les changements d'heure.

| Indicateur | Source et date |
| --- | --- |
| Paiements Stripe confirmés | Lignes `paid` avec date de règlement dans les tables privées des paiements de test, relations et montants vérifiés. Mois du **paiement**. Montants bruts avant frais et remboursements. |
| Dont acomptes | Sous-ensemble des mêmes paiements avec un solde restant. Il n'est pas ajouté une deuxième fois au total reçu. |
| Réservations confirmées | Prestations confirmées du mois de la **prestation**. Les attentes et annulations sont exclues. |
| Reste à recevoir | Montant de ces prestations moins leur paiement en ligne vérifié. Détail après acompte / à régler sur place. Le paiement sur place n'est pas présenté comme déjà reçu. |
| Historique importé | Montants déclarés pour le mois, présentés séparément. Les montants sans date restent hors des totaux mensuels. |

Pour les rendez-vous, le prix enregistré sur la réservation est conservé. Pour les ateliers payés, le montant payé et le solde enregistré constituent le total convenu, indépendamment des changements du tarif courant. Certaines anciennes inscriptions sur place n'ont aucun tarif historique : leur prévision utilise alors le tarif actuel × les places et porte une mention d'estimation. Une inscription avec solde déjà enregistré conserve ce montant.

Les remboursements, frais Stripe, virements, règlements manuels sur place et factures fiscales restent hors de cette étape. Ils ne sont pas remplacés par des zéros supposés. Les factures portent un cadenas « Bientôt disponible ».

## Accès et complétude

`GET /api/financial-summary?month=AAAA-MM` exige les fonctionnalités de l'aperçu de paiement de test, l'origine configurée et un jeton utilisateur vérifié auprès de Supabase. Aucun identifiant de professionnelle ni filtre de base de données fourni par l'appelant n'est accepté.

Chaque lecture est filtrée par la propriétaire vérifiée. Les relations `!inner` limitent les paiements à cette propriétaire avant toute limite de résultats. Le serveur revérifie les propriétaires, relations, états et montants, puis renvoie seulement les champs financiers et titres utiles. Aucun nom, email, téléphone, adresse, identifiant Stripe, hash de retour ou secret n'est renvoyé.

Les cinq lectures demandent un comptage exact. Une lecture tronquée, non comptée, incohérente ou indisponible empêche l'affichage de totaux partiels. Limite conservatrice de l'aperçu : 500 lignes par source et par mois. Les listes affichent au plus 100 lignes chacune ; les totaux portent sur la totalité des lignes vérifiées.

Les réponses sont `private, no-store` et varient selon l'autorisation. Le navigateur ne conserve les données qu'en mémoire pendant l'ouverture de l'écran. Les montants sont effacés à l'actualisation en cours, en cas d'erreur, à la sortie de l'écran, au changement de compte et à la fermeture. Les réponses tardives sont rejetées. Aucune donnée financière n'est écrite dans le stockage local.

## Vérifications

- Tests unitaires : séparation des mois de paiement/prestation, changement d'heure, acompte et solde, prix d'atelier modifié, gratuité, règlement sur place, imports, authentification, filtres de propriétaire, états invalides et refus des résultats incomplets.
- Scénario navigateur `tests/browser-finance.cjs` : Chromium en 1440 et 390 px, interface complète utilisant le véritable handler financier avec Supabase simulé, filtres, navigation vers l'agenda, erreurs, réponse appartenant à un autre compte, changement de compte avec réponse tardive, absence du flux financier sur la page parents et aucune écriture fournisseur.
- Audit distant en lecture seule le 29 novembre : aucune incohérence des montants et relations de paiement sur les réservations confirmées du pilote. Les droits SELECT serveur existent déjà sur les cinq tables.

Résultat local : 299 tests automatisés réussis et compilation Wrangler `--dry-run` réussie. Les scénarios financier et agenda/ateliers passent sur ordinateur et mobile sans erreur JavaScript ni requête externe non simulée. Le scénario financier vérifie aussi l'effacement du contenu lors de `pagehide` avant une éventuelle restauration du navigateur.

## Prochain test manuel

La professionnelle a confirmé les deux abandons de rendez-vous du 4 décembre. La base les donne annulés, avec leurs paiements respectivement `failed` et `expired`.

Le relevé serveur du 29 novembre trouve **7 paiements de test, 180 €**, tous réglés en novembre : 4 rendez-vous pour 130 € et 3 ateliers pour 50 €. Les prestations correspondantes se répartissent sur plusieurs mois : il ne faut pas comparer directement ce total aux prestations du seul mois de novembre.

1. Ouvrir l'aperçu `/pro`, puis **Facturation**.
2. Sélectionner **novembre 2026** et actualiser les montants.
3. Vérifier **7 paiements Stripe confirmés et 180 € de test**. Ouvrir la liste et vérifier qu'un acompte montre son montant reçu et son solde séparément.

Cette lecture de base et les tests simulés ne remplacent pas encore la validation de l'écran connecté par la professionnelle. Aucun achat supplémentaire n'est nécessaire pour ce contrôle.
