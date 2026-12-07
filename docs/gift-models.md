# Modèles de bons cadeaux partagés

Cette livraison prépare le partage des visuels importés pour les professionnelles connectées. Elle reste sur une branche de travail. Aucune migration ni activation en production n’a été effectuée pendant sa préparation.

## Fonctionnement

« Enregistrer mon modèle » conserve le brouillon dans le navigateur, comme auparavant. « Créer mon lien » publie explicitement une copie du modèle : mise en page, texte public de la professionnelle et images réencodées. Le lien et le véritable élément HTML iframe ouvrent `/bon-cadeau.html#modele=<identifiant aléatoire>`. Les images ne sont plus encodées dans l’adresse. « Mettre à jour mon lien » remplace cette copie en conservant la même adresse. « Désactiver mon lien » efface le contenu partagé et révoque définitivement l’ancienne adresse ; une publication ultérieure reçoit une nouvelle adresse.

Cette page est un aperçu personnalisable. Elle ne vend pas de bon cadeau, ne déclenche aucun paiement et n’envoie aucun email. Le montant, le code et la validité affichés restent ceux d’un exemple fictif. Les modifications saisies dans cet aperçu restent dans sa page. Le modèle public ne contient aucun bon émis, compte, dossier famille ou rendez-vous.

Une seule version partagée est conservée par professionnelle, sans historique d’images. Le document complet est limité à 4 Mio, chaque image à 1 500 000 caractères, avec 24 éléments maximum. Les images PNG/JPEG/WebP sont préparées dans le navigateur ; aucun SVG ni URL externe n’est accepté. Les images et logos restent chez le prestataire Supabase existant, dans une table privée dont seule la projection explicitement publiée est accessible par son identifiant aléatoire. Une personne possédant le lien peut voir les éléments du modèle : réserver cet espace aux contenus publics.

## Activation après validation

1. Revoir la migration `supabase/migrations/20261207215624_gift_model_publication.sql`, les résultats des tests et l’aperçu de l’éditeur.
2. Après autorisation de la mise en production, appliquer cette migration au projet existant puis déployer le code. L’activation est désactivée par défaut à ces deux niveaux ; aucune donnée existante n’est transformée.
3. Activer `naitea_gift_private.settings.enabled` et la variable serveur `NAITEA_GIFT_MODELS_ENABLED=true` pour la production uniquement. Ne pas connecter une prévisualisation Vercel au projet Supabase de production. Les drapeaux Auth et accès bêta restent requis ; le mode préparation refuse le partage.
4. Avec un compte professionnelle de recette autorisé, publier un visuel sans données de famille ; ouvrir son URL depuis une session privée, tester l’iframe sur un site HTTPS, modifier puis désactiver le lien. Vérifier également l’isolation avec un second compte.

Les contrôles utilisent le JWT vérifié par Auth, puis la session effective et l’adhésion active en base. Aucun identifiant de propriétaire fourni par le navigateur n’est utilisé. Les écritures refusent une révision périmée ; une répétition identique après une réponse perdue ne crée pas de deuxième modèle. La suspension d’une professionnelle masque immédiatement son modèle. Les tables et les réponses sont privées et sans cache ; la page partagée n’a ni suivi d’audience ni SDK de compte. Les liens ne sont pas indexables.

Le contenu partagé est conservé jusqu’à désactivation/remplacement ou suppression du compte. La suppression d’`auth.users` efface également son modèle par contrainte de référence. La politique de sauvegardes de la plateforme continue de s’appliquer aux copies techniques. Le script `docs/sql/gift_model_publication_disable.sql` coupe l’accès sans supprimer les enregistrements métiers. L’éventuelle suppression ultérieure du schéma exige une décision distincte.

## Validation locale

`npm run check:cloudflare` exécute la suite Node, les tests RGPD sur la base synthétique et la compilation Cloudflare sans déployer. Les tests `gift-models.test.mjs` et `gift-models-db.test.cjs` contrôlent notamment l’identité distante, les sessions révoquées, les comptes étrangers, les révisions, les documents et images interdits et la désactivation.

`tests/browser-gift-refinements.cjs` utilise le HTML compilé, le vrai gestionnaire HTTP et la vraie migration sur PGlite avec des comptes fictifs, aux largeurs 1440, 390 et 320 px. Seule l’identité de connexion est simulée : la publication et la lecture du modèle utilisent réellement les fonctions SQL. Le test ouvre le visuel importé dans un deuxième contexte de navigateur vide, puis vérifie la révocation. Aucun fournisseur externe ni donnée de production n’est utilisé. Les rapports et captures vont dans `artifacts/gift-refinements/` et ne sont pas exposés comme ressources du site.
