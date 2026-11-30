# Ouverture aux cinq testeuses

État au 30 novembre 2026. La fondatrice recueille encore leurs adresses email. Aucun accès ni invitation n'a été envoyé par cette passe.

**Objectif corrigé après clarification de la fondatrice : bêta en conditions réelles avec les propres clientes des professionnelles.** La liste ci-dessous décrit la préparation du pilote existant ; elle n'autorise pas encore ce parcours réel. Le plan prioritaire est désormais `docs/beta-real-client-activation.md`, notamment pour les encaissements, factures et données de vraies familles. Les avertissements de test restent applicables à l'aperçu tant que ce passage n'est pas livré et validé.

## Validé avec la fondatrice

- Connexion et sauvegarde ; deux profils restent distincts.
- Ateliers, accompagnements, disponibilités, agenda et fiche familiale liée.
- Paiements Stripe de test, acompte, solde sur place, notifications, abandon et libération du créneau.
- Suivi financier, documents de test, reprise de l'adresse de facturation.
- Génération automatique après un nouveau règlement et réception de la facture par email.

Ces validations portent sur le pilote existant, pas encore sur cinq nouveaux comptes autorisés. Les paiements restent en test, les familles doivent être fictives.

## Préparé sans leurs emails

- Accueil à jour : stockage connecté, démonstration locale et fonctionnalités bloquées explicités.
- Guide de six étapes avec liens vers les bons écrans et résultat attendu à vérifier.
- Vidéo existante identifiée comme démonstration d'interface.
- Liens d'aide dans les menus ordinateur/mobile, sans quitter un formulaire en cours.
- Retour local à relire, copier ou télécharger ; brouillon email volontaire, aucun envoi automatique.
- Tests navigateur sur un compte vide simulé et sur les changements de session, ordinateur/mobile.

## Avant d'envoyer les accès

1. **Accès sur invitation côté serveur.** Restreindre l'ouverture aux comptes autorisés, définir activation/révocation et empêcher qu'un rôle ou une autorisation soit obtenu via un champ client. Le guide livré ne réalise pas ce contrôle.
2. **Périmètre des cinq comptes.** Étendre et vérifier les autorisations du pilote et des destinataires email. Les gardes actuelles de réservation et de facture limitent toujours les emails à `contact@naitea.fr` ; ne pas demander aux testeuses d'utiliser leurs adresses dans ce parcours avant adaptation et test.
3. **Support de la fondatrice.** Préparer l'accès d'assistance authentifié, limité et journalisé demandé pour intervenir sur un compte. Aucun back-office d'accès global aux comptes n'est livré dans cette passe ; aucun partage de mot de passe cliente n'est prévu.
4. **Données et exploitation.** Finaliser l'information de confidentialité de la bêta, conservation/suppression, procédure de sauvegarde et restauration, suivi des incidents et contact de support. Confirmer les dispositifs effectivement disponibles avant de les annoncer.
5. **Recette d'un compte neuf autorisé.** Tester invitation/confirmation, récupération de mot de passe, rechargement, autre appareil, séparation entre deux professionnelles et impossibilité d'obtenir les données d'une autre. Refaire le parcours parent de test, facture et notification avec les destinataires autorisés ; vérifier la réception réelle. Les tests à fournisseurs simulés ne remplacent pas cette recette.
6. **Passage en conditions réelles puis envoi.** Appliquer la recette et les étapes de `docs/beta-real-client-activation.md`, puis associer les cinq emails aux bons comptes et envoyer le parcours de démarrage correspondant au service effectivement activé. Le pilote actuel conserve ses paiements/documents de test et ses familles fictives jusqu'à ce basculement.

Les fonctionnalités Google, Meta, SMS, communauté et bons cadeaux serveur n'ont pas besoin d'être activées pour cette campagne. Le raccordement du domaine et la production restent des interventions distinctes.
