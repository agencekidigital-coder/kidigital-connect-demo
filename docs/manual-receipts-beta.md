# Règlements déclarés sur place dans la bêta

La fondatrice a validé le suivi financier le 29 novembre 2026. Cette étape ajoute un registre de déclarations **de test**, distinct des paiements Stripe et des factures fiscales.

## Parcours

Dans **Facturation > Soldes à recevoir**, sélectionner le mois de la prestation et choisir **Enregistrer un règlement**. Le formulaire identifie la famille, la prestation et sa date, puis propose le solde restant. Un paiement partiel est possible.

La professionnelle saisit le montant, la date et le mode : espèces, virement, chèque ou carte sur terminal externe. La date ne peut pas être future. Aucune opération bancaire, requête Stripe ou notification email n'est déclenchée. Le montant déclaré apparaît dans une carte distincte, pour le mois de sa date de règlement, et réduit le solde de la réservation.

L'onglet d'historique permet de **corriger cette déclaration** en indiquant un motif. La correction annule l'effet de l'écriture erronée et conserve les deux opérations. Pour modifier une date, un montant ou un mode, corriger puis enregistrer une nouvelle déclaration. Cette action ne rembourse aucun argent.

Après ajout des [documents de facturation de test](test-invoices-beta.md), une déclaration déjà documentée produit également un avoir de test lors de sa correction. Le document initial reste conservé. Une déclaration sans document ne génère pas d'avoir.

Exemple : pour une séance de 50 € avec un acompte Stripe de 15 €, déclarer 35 € sur place ramène le solde à zéro. Les 15 € Stripe restent un acompte et ne sont jamais réécrits ou comptés une deuxième fois. L'agenda, les inscriptions et le solde des notifications affichent le montant actualisé. Une réservation avec un règlement déclaré ne propose plus l'annulation ordinaire tant que ce règlement reste actif.

## Données et droits

- Deux nouvelles tables : `naitea_manual_payment_targets` fige le total convenu et son agrégat ; `naitea_manual_receipts` conserve les écritures et leurs corrections liées. Les deux imposent `is_test = true`.
- RLS activée et forcée, lecture uniquement par propriétaire authentifiée non anonyme. Aucun droit d'écriture directe des rôles navigateur ou serveur sur ces tables.
- Les RPC publiques sont `SECURITY INVOKER`. Elles délèguent aux fonctions privilégiées du schéma interne `naitea_manual_private`, hors des schémas exposés par PostgREST. Recherche de schéma vide, `auth.uid()` vérifié, refus des sessions anonymes et vérification de propriété dans chaque fonction.
- API POST limitée à l'origine configurée, JSON strict, corps de 4 Kio maximum et jeton vérifié auprès de Supabase Auth. Les RPC utilisent le jeton de l'utilisatrice, jamais la clé serveur pour écrire.
- Verrou d'agenda commun, solde relu dans la transaction, comparaison au solde affiché, refus du trop-perçu et identifiant de requête unique par professionnelle. Une réponse perdue peut être vérifiée avec la même requête sans doublon.
- Les détails et devis sont immuables. Une correction ajoute une écriture et marque l'originale. Une contrainte différée vérifie l'égalité entre l'agrégat et les déclarations actives à la fin de chaque transaction. Aucune suppression d'historique.
- Pour les anciens ateliers sans instantané, le total estimé est signalé puis figé à la première déclaration. Les montants Stripe et les colonnes financières des réservations existantes restent inchangés.
- Le nom de l'adulte est renvoyé dans ce suivi privé pour identifier le règlement. Aucun email, téléphone, adresse, renseignement d'enfant ou commentaire libre n'est ajouté au registre. Aucun stockage financier local dans le navigateur.
- Limite de 100 nouvelles déclarations par professionnelle sur 24 heures. Les corrections et la vérification d'une requête déjà enregistrée restent disponibles à cette limite.

## Déploiement et désactivation

Les migrations `naitea_manual_test_receipts` puis `naitea_manual_receipts_private_rpc` ont été appliquées au projet bêta existant. Le registre compte désormais **54 migrations**. Les fichiers `docs/sql/manual_test_receipts.sql` et `docs/sql/manual_receipts_private_rpc.sql` documentent leur contenu ; **ne pas les rejouer**.

L'indicateur `NAITEA_MANUAL_RECEIPTS_ENABLED` est activé uniquement dans les variables de prévisualisation Cloudflare. Il reste désactivé dans la configuration de base. Il dépend aussi des gardes du parcours de paiement de test. Une désactivation retire les actions d'écriture et ferme leur API ; le suivi financier continue à lire les déclarations et les soldes existants. Ne pas supprimer les tables pour désactiver le parcours.

Les factures fiscales, remboursements, bons cadeaux payés côté serveur et paiements réels restent des étapes distinctes. Aucun domaine de production, prix d'abonnement, paramètre Stripe ou nouvel abonnement fournisseur n'est modifié.

## Vérifications du 29 novembre

- **311 tests automatisés** et compilation Wrangler `--dry-run` réussis.
- `tests/manual-receipts-db.cjs` : **27 contrôles** sur PostgreSQL jetable PGlite 0.6.1 / PG19 avec données artificielles. Acomptes, paiements partiels, ateliers, droits, corrections, idempotence, solde concurrent périmé, quotas, agrégats, historique et blocage des annulations vérifiés.
- Transaction de vérification sur le PostgreSQL 17 du projet bêta : déclaration, répétition, agenda, refus d'un autre compte, correction et contraintes, puis **ROLLBACK**. Aucun règlement de développement n'a été conservé.
- `tests/browser-manual-receipts.cjs` : véritables handlers API et SQL sur données artificielles, Chromium en 1440 et 390 px. Réponse perdue puis nouvelle vérification sans doublon, trop-perçu, solde d'agenda et d'atelier, notification d'acompte, correction et changement de compte pendant une réponse tardive.
- Régressions des écrans financier, agenda/ateliers et notifications : ordinateur/mobile, sans erreur JavaScript ni appel fournisseur non simulé.
- Contrôle distant final : tables nouvelles vides, 4 paiements de rendez-vous pour 130 € et 3 paiements d'ateliers pour 50 € inchangés. Les empreintes des champs financiers des réservations sont identiques avant et après migrations.
- L'avertissement sur les fonctions privilégiées exposées a été résolu par le schéma interne ([règle 0029](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)). L'audit conserve les alertes antérieures, dont la [protection contre les mots de passe compromis désactivée](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). L'index de lecture mensuelle neuf est encore signalé inutilisé sur ce registre vide ([règle 0005](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)). Aucun forfait n'a été changé.

Pour reproduire le test SQL hors des dépendances de l'application : installer `@electric-sql/pglite@0.6.1` dans un répertoire temporaire avec `npm install --prefix /tmp/naitea-pg-tests --no-save --package-lock=false @electric-sql/pglite@0.6.1`, puis lancer `node tests/manual-receipts-db.cjs`. Un autre emplacement est possible avec `NAITEA_PGLITE_PATH`. Le scénario navigateur utilise la même base jetable ; lancer le serveur Wrangler local puis `BASE_URL=http://127.0.0.1:4197 node tests/browser-manual-receipts.cjs`. Il refuse une URL distante et intercepte les appels fournisseurs.

## Prochain test accompagné

1. Ouvrir l'aperçu professionnel et **Facturation > Soldes à recevoir**, au mois de la prestation.
2. Choisir une séance existante de 50 € avec 15 € d'acompte et 35 € restant à recevoir.
3. Déclarer **35 € de test**, à la date du jour, par espèces.
4. Vérifier que le solde de cette réservation passe à zéro et que la carte des déclarations du mois affiche 35 €. Le total Stripe de novembre reste **180 € pour 7 paiements**.
5. Vérifier l'historique et le solde dans l'agenda. La correction peut ensuite être testée si souhaité.

La validation de ce nouveau parcours par la fondatrice reste à recueillir. Aucun nouvel achat Stripe n'est nécessaire.

La fondatrice a ensuite confirmé ce parcours et demandé l'étape suivante. Une déclaration de règlement est présente dans la base ; les essais techniques ultérieurs n'en ont ajouté aucune de façon persistante.
