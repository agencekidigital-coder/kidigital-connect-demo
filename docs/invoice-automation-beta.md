# Factures et emails automatiques de test, 30 novembre 2026

Validation complémentaire de la fondatrice : **réception de l'email confirmée** après retour du webmail IONOS. Cela valide la réception de son essai ; l'état « Pris en charge par email » reste une acceptation fournisseur et n'est pas renommé en preuve de livraison générale. Les cinq destinataires de la future campagne ne sont pas encore autorisés.

La fondatrice a validé la collecte de l'adresse pendant la réservation et demandé l'étape suivante. Cette passe raccorde la génération, l'archivage du PDF et son email pour les nouveaux règlements de test, après activation explicite dans Facturation. Les bons cadeaux serveur et l'émission fiscale restent hors de ce parcours.

## Activation professionnelle

Dans Facturation, sous les informations légales, **Factures et emails automatiques** propose une case de vérification des coordonnées et du régime de TVA, puis **Activer les factures et emails de test**. Le serveur enregistre la version approuvée du profil légal. Un profil incomplet bloque l'activation. Une modification ultérieure des coordonnées met les nouvelles préparations en pause jusqu'à confirmation de la nouvelle version.

L'option est désactivée pour tous les comptes à la livraison. L'activation ne reprend pas les règlements enregistrés avant son horodatage. Elle couvre les paiements Stripe de test vérifiés des ateliers/rendez-vous, les nouvelles déclarations sur place actives, ainsi que les nouveaux avoirs de test créés lors d'une correction. Elle ne débite ni ne rembourse personne. Une déclaration sur place reste une déclaration, sans rapprochement bancaire.

L'adresse vient de la réservation, ou, si absente, des coordonnées privées/dernière facture de la même famille identifiée par ses liens canoniques. Pas de rapprochement deviné par nom ou email. Une opposition explicitement enregistrée est conservée. Si les coordonnées manquent, la préparation s'arrête avant numérotation ; la professionnelle complète la fiche ou prépare la facture depuis le règlement, puis utilise **Reprendre la préparation**. Une facture manuelle déjà présente pour le règlement est réutilisée.

## Traitement et états

Le Worker de rappels existant exécute également la file de factures, toutes les cinq minutes. Une facture maximum par passage limite les ressources de la bêta. Un carnet de plusieurs envois demande donc plusieurs passages. Le destinataire et l'expéditrice sont strictement **contact@naitea.fr** dans le code et dans les fonctions de traitement de la base.

| État visible | Sens |
| --- | --- |
| En attente / Préparation | Traitement à venir ou revendiqué par le Worker. |
| À compléter | Coordonnées, confirmation du profil ou préparation à reprendre ; aucun appel email commencé. |
| Transmission en cours | L'autorisation d'un unique appel email a été enregistrée. |
| Pris en charge par email | Brevo a renvoyé un identifiant de message. Cela ne constitue pas un suivi de remise dans la boîte. |
| Envoi refusé | Réponse de rejet explicite ; aucune répétition automatique. |
| Envoi à vérifier | Réponse ambiguë, réponse d'acceptation invalide ou traitement interrompu après autorisation d'envoi. Ne pas renvoyer avant vérification. |
| Envoi annulé | Désactivation, correction ou règlement devenu indisponible avant l'envoi. |

Un crash avant l'autorisation d'envoi permet de reprendre une revendication après cinq minutes avec un nouveau jeton. L'ancienne revendication ne peut plus envoyer. Après le passage à `sending`, aucune reprise automatique n'est possible : délai réseau, HTTP 5xx, réponse malformée ou crash conduisent à un état à vérifier, au plus tard lors d'un passage après dix minutes. Une réponse perdue lors de l'enregistrement du résultat ne redéclenche pas l'appel. Le bouton de reprise n'est autorisé que pour une préparation bloquée sans tentative email.

Il s'agit d'une protection contre la répétition des **tentatives d'envoi**, pas d'une garantie de remise exactement une fois par le fournisseur. L'état d'acceptation n'est pas nommé « livré ». Aucun webhook de suivi de livraison Brevo n'est ajouté dans cette passe.

La désactivation empêche les nouveaux départs et annule les préparations non transmises. Un appel déjà en cours ne peut pas être retiré. Réactiver fixe un nouveau début d'automatisation ; les anciens envois ne sont pas rejoués. Les PDF existants restent téléchargeables.

## PDF et email

Le PDF conserve les mentions de test, la numérotation `TEST-AAAA-NNNNNN`, l'identité, les montants et les dates du règlement. Ses premiers octets générés sont archivés dans une table privée, avec SHA-256 calculé et vérifié dans le serveur et PostgreSQL, et une version de rendu. Ni une reprise ni une modification future du modèle ne remplacent ce fichier.

Le téléchargement professionnel authentifié donne le même PDF que la pièce jointe. L'archive n'a pas d'URL publique. Sa lecture survit à la désactivation de l'automatisation. La limite est de 3 Mo par fichier. Les pièces jointes sont envoyées en base64 à l'API transactionnelle Brevo. Le HTML reprend la charte des confirmations, avec texte échappé, référence, montant et présentation de l'offre. Réponse vers l'email de la professionnelle ; expédition par contact@naitea.fr. L'adresse de facturation reste dans le PDF, pas dans le corps de l'email.

Ouvrir l'aperçu d'un email ne déclenche aucun envoi. Son libellé renvoie maintenant vers le suivi de Facturation et ne prétend plus qu'un document n'a jamais été envoyé. Les documents demeurent sans valeur fiscale ; cet archivage de bêta n'est pas une certification de conservation réglementaire, ni un service de facturation électronique.

## Accès et déploiement

Migration additive **`naitea_invoice_automation` appliquée**, soit **58 migrations**. `docs/sql/invoice_automation.sql` conserve son contenu, à ne pas rejouer. La CLI Supabase est absente ; l'outil connecté a appliqué la migration après validation PostgreSQL jetable.

Trois tables sont dans `naitea_invoice_private` : paramètres par professionnelle, file d'envoi, archives. RLS forcée, aucune lecture/mutation directe pour les rôles navigateur ou serveur. Le navigateur utilise son JWT vérifié pour ses seuls réglages, son suivi et ses PDF. API `GET/POST /api/invoice-automation`, origine et JSON stricts, réponses privées sans cache. Aucun propriétaire ni destinataire n'est fourni dans une requête d'activation. Les données et requêtes sont effacées au changement de compte/navigation.

Les fonctions publiques sont invoker, avec des droits séparés : réglages/reprise/lecture d'archive pour l'utilisatrice authentifiée, revendication/archivage/autorisation/résultat pour le serveur seul. Les corps privilégiés sont dans le schéma non exposé avec chemin vide. Le helper de création à propriétaire explicite n'est exécutable ni par une cliente ni par le rôle serveur ; seuls les corps contrôlés le joignent. La création manuelle continue de dériver la propriétaire d'`auth.uid()` et refuse les sessions anonymes. Le traitement serveur dérive la propriétaire des réglages et sources canoniques, sans fabriquer de JWT utilisateur.

La découverte est bornée à 20 comptes activés et 30 nouveaux éléments par type/compte/passage, puis un seul traitement. Une clé unique par source et par document, le verrou de traitement et le verrou métier commun empêchent les préparations concurrentes en double. Les sommes et dates proviennent des sources vérifiées. Une correction est revérifiée juste avant le départ ; un avoir éventuel reste un document distinct, sans remboursement.

Les indicateurs `NAITEA_INVOICE_AUTOMATION_ENABLED` et `NAITEA_INVOICE_ARCHIVE_ENABLED` sont faux dans la configuration principale et vrais sur l'aperçu. Le Worker `naitea-reminders-beta` active le premier et conserve ses secrets Supabase/Brevo existants, sans nouvelle clé. Il utilise désormais `nodejs_compat` pour le générateur PDF. Couper l'automatisation technique exige de couper son indicateur dans les deux Workers ; garder l'indicateur d'archive permet les téléchargements. Chaque compte conserve son propre interrupteur serveur.

Les rappels restent indépendants : une erreur de rappel n'empêche pas le traitement des factures. Les journaux n'incluent que des compteurs, jamais emails, coordonnées, contenu PDF, jetons ou réponses du fournisseur. Aucun abonnement, réglage Stripe, domaine de production ou fusion principale n'est effectué.

## Vérifications

- **345 tests automatisés** et compilations Wrangler du Worker principal et du Worker de rappels réussis. Vérification de la route POST avant le filtre des pages statiques, portes fermées par défaut, validation d'API et envois refusés/ambigus/archives corrompues.
- **21 contrôles PostgreSQL jetables** : activation sans reprise historique, numérotation, répétition, archive figée, empreinte, erreur avant envoi, revendication périmée, un seul départ, arrêt et reprise, coordonnées manquantes, réponse incertaine sans nouvelle tentative, isolation, acompte/complément/avoir et nouvelle confirmation du profil légal. Véritable worker connecté à ce PostgreSQL via une passerelle de test et Brevo substitué.
- **20 contrôles antérieurs de facturation** réexécutés avec la migration et le helper refactoré : régimes, centimes, droits, numérotation, immutabilité et champs financiers préservés.
- Chromium **1440 et 390 px** dans le dashboard réel, API privées et PostgreSQL : activation explicite, paiement de test, traitement, email simulé unique, PDF téléchargé identique à la pièce jointe, désactivation, archive conservée, réponse incertaine sans bouton de renvoi et changement de compte. Régression complète de facturation sur les deux tailles ; aucun appel fournisseur réel.
- PG17 de la bêta : activation temporaire sans reprise historique, décalage de début limité à la transaction pour exercer le dernier règlement de test, reprise du document existant, **faux PDF de vérification SQL**, hash, unique autorisation d'envoi et résultat simulé, refus d'un autre compte, puis **ROLLBACK**. Aucun appel Brevo. Après vérification : zéro réglage, job ou archive de développement ; les trois documents, réservations, paiements, adresse capturée et déclarations sont inchangés.
- Avis de sécurité : aucune nouvelle alerte de niveau avertissement. Trois informations supplémentaires concernent les tables privées volontairement sans politique d'accès direct, dont les refus sont testés. L'avertissement antérieur sur la protection des mots de passe compromis reste présent.

Commandes : `node tests/invoice-automation-db.cjs`, `NAITEA_VERIFY_INVOICE_AUTOMATION=true node tests/test-invoices-db.cjs`, puis avec Wrangler local `BASE_URL=http://127.0.0.1:4201 node tests/browser-invoice-automation.cjs`. PGlite temporaire identique aux tests financiers existants. Le nouveau serveur local a dû être lancé pour enregistrer les nouvelles ressources dans le manifeste d'assets. Captures, PDF et rapport : `/workspace/artifacts/naitea-invoice-automation/`.

Sources : [fonctions et privilèges Supabase](https://supabase.com/docs/guides/database/functions), [API transactionnelle et pièces jointes Brevo](https://developers.brevo.com/reference/sendtransacemail).

## Validation à réaliser par la fondatrice

Activer dans Facturation après relecture des informations légales. Faire un nouveau paiement Stripe de test avec contact@naitea.fr et des coordonnées fictives. Ne pas créer sa facture manuellement. Après le prochain passage, actualiser les documents et le suivi : la facture doit apparaître et l'email doit contenir son PDF. La réception réelle de cette pièce jointe reste à confirmer par la fondatrice ; les essais de développement n'ont envoyé aucun email.
