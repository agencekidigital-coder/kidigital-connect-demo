# Démarrage des testeuses, 30 novembre 2026

## Version de référence

- Branche : `feature/naitea-workshops-persistence`.
- Accueil : `https://feature-naitea-workshops-persistence-naitea-beta.agence-kidigital.workers.dev/bienvenue.html`.
- Application connectée : même origine, `/pro` ; compte : `/compte`.
- Callback : même origine, `/connexion.html`. Les anciens alias Vercel et le Worker racine ne sont plus les liens à envoyer pour cette campagne.

L'accueil est une aide à la prise en main. Il ne valide pas une invitation et ne remplace ni les contrôles d'API ni les droits de base. Le dispositif d'accès limité aux cinq testeuses reste à préparer avant l'envoi des accès.

## Parcours livré

Une connexion ou un retour de confirmation valide ouvre `/bienvenue.html`. La récupération de mot de passe reste sur `/connexion.html` jusqu'au changement de mot de passe. Le SDK vérifie l'identité avec `getUser()` ; un drapeau local, une session anonyme ou des métadonnées de profil ne donnent aucun droit.

Six étapes présentent une action, son résultat attendu et un accès direct :

1. `/compte` : enregistrer le nom et l'activité, puis recharger.
2. `/pro?section=offers` : créer un accompagnement, au départ gratuit ou réglé sur place.
3. `/pro?section=disponibilites` : ouvrir directement l'onglet Disponibilités, cocher plusieurs jours et vérifier les horaires.
4. `/pro?section=ateliers` : préparer et modifier un brouillon ; une publication expose les informations choisies par lien.
5. `/pro?section=familles` puis `/pro?section=rendezvous` : famille fictive et rendez-vous manuel lié.
6. `/pro?section=facturation` : réservation publique et paiement seulement après autorisation du compte ; vérifier notification, agenda, fiche familiale et facture de test.

Le routeur accepte une rubrique connue uniquement sur `/pro`, sans fragment ni autre paramètre, et retire ensuite la query de l'historique courant. Il ne transmet aucun identifiant privé ou destination externe. Le lien disponibilités ouvre le bon sous-onglet, pas seulement la page Agenda.

Le guide et le formulaire de retour sont accessibles depuis le menu professionnel et le menu mobile « Plus ». Ils s'ouvrent dans un nouvel onglet pour conserver un formulaire professionnel en cours.

## Ce qui est connecté et ce qui reste en démonstration

- Enregistrés : nom et activité du compte, ateliers, accompagnements, disponibilités, agenda, CRM, paiements et factures de test.
- Réservations publiques, paiements Stripe de test et emails : comptes/offres/adresses autorisés uniquement. Les emails sont réellement envoyés lorsqu'ils sont activés. La fondatrice confirme maintenant la réception de la facture automatique.
- Studio de communication et contenu de la fiche fictive : stockage local, sans synchronisation entre appareils. La fiche de démonstration `/familles` ne représente pas les données du compte ; le vrai lien d'offre se copie dans l'espace professionnel.
- Google, réseaux sociaux connectés, SMS et communauté : non raccordés. Bons cadeaux : démonstration.

L'accueil demande des familles et coordonnées fictives, aucune donnée de santé ni dossier réel. Il donne l'adresse `contact@naitea.fr` pour les questions/suppressions. Ce rappel ne remplace pas une politique de confidentialité complète ni une validation juridique.

La vidéo existante avec voix et sous-titres est conservée et explicitement décrite comme une présentation de l'interface de démonstration. Le guide écrit présente la bêta connectée actuelle.

## Retours des testeuses

Le formulaire demande rubrique, objectif, résultat observé, étapes facultatives et appareil. Il construit un texte local à relire, copier ou télécharger, avec un horodatage Europe/Paris. Le lien email prépare un brouillon vers `contact@naitea.fr` ; l'utilisatrice valide elle-même son envoi dans sa messagerie.

Aucune collecte automatique d'email de compte, URL, stockage local, fiche familiale, console ou jeton. Des formats usuels de clés et jetons sont masqués dans le texte saisi ; cette aide n'est pas une garantie d'anonymisation. Le formulaire demande explicitement des exemples fictifs. Sans JavaScript, ses contrôles sont désactivés pour empêcher une soumission accidentelle. Aucun service supplémentaire ou coût d'envoi n'est ajouté.

Les champs et l'aperçu sont effacés à la sortie de page et au changement de compte. Les réponses d'identification tardives sont ignorées ; une déconnexion externe masque le contenu connecté. Le retour depuis le cache de navigation revérifie l'identité. Le choix commercial `fiche`/`complet`, limité à sept jours, reste une préférence et n'active aucun abonnement.

## Vérification

```sh
npm test
npm run check:cloudflare
npm run dev:cloudflare
```

Sur l'origine locale du serveur :

```sh
BASE_URL=http://127.0.0.1:4194 node tests/browser-onboarding.cjs
BASE_URL=http://127.0.0.1:4194 node tests/browser-beta-guide.cjs
```

Les scénarios navigateur utilisent le vrai front et des fournisseurs/données substitués, à 1440, 390 et 320 pixels. Inscription, confirmation, récupération, sessions expirées/anonymes, réponse tardive d'un ancien compte, déconnexion et retour local sont couverts. Les raccourcis sont vérifiés avec des données vides jusqu'au chargement effectif des modules. Aucun compte réel, email, invitation ou écriture fournisseur n'est créé. Les essais de facturation et la réception réelle confirmée par la fondatrice sont des validations distinctes.

Les rapports de cette passe sont dans `/workspace/artifacts/naitea-beta-guide/`. Le contrôle public après déploiement n'utilise aucun compte privé.
