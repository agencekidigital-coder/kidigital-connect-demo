# Modèles de bons cadeaux partagés

La fondatrice a validé la publication sur naitea.fr le 8 décembre 2026. La configuration de production active le partage des visuels importés et la sauvegarde de la charte pour les professionnelles connectées. Les environnements de prévisualisation restent fermés et isolés de la base de production.

## Fonctionnement

« Enregistrer mon modèle » conserve le brouillon dans le navigateur, comme auparavant. « Créer mon lien » publie explicitement une copie du modèle : mise en page, texte public de la professionnelle et images réencodées. Le lien et le véritable élément HTML iframe ouvrent `/bon-cadeau.html#modele=<identifiant aléatoire>`. Les images ne sont plus encodées dans l’adresse. « Mettre à jour mon lien » remplace cette copie en conservant la même adresse. « Désactiver mon lien » efface le contenu partagé et révoque définitivement l’ancienne adresse ; une publication ultérieure reçoit une nouvelle adresse.

Sans activation du circuit Stripe de test décrit dans [gift-checkout-test.md](gift-checkout-test.md), cette page est un aperçu personnalisable, sans paiement ni email. Le montant, le code et la validité affichés restent ceux d’un exemple fictif. Les modifications saisies dans cet aperçu restent dans sa page. Le modèle public ne contient aucun bon émis, compte, dossier famille ou rendez-vous.

Une seule version partagée est conservée par professionnelle, sans historique d’images. Le document complet est limité à 4 Mio, chaque image à 1 500 000 caractères, avec 24 éléments maximum. Les images PNG/JPEG/WebP sont préparées dans le navigateur ; aucun SVG ni URL externe n’est accepté. Les polices de la charte (fichiers validés ou proxy de polices du même site) sont reprises dans le rendu et le PNG. Les images et logos restent chez le prestataire Supabase existant, dans une table privée dont seule la projection explicitement publiée est accessible par son identifiant aléatoire. Une personne possédant le lien peut voir les éléments du modèle : réserver cet espace aux contenus publics.

## Activation après validation

1. Revoir les migrations `supabase/migrations/20261207215624_gift_model_publication.sql` puis `supabase/migrations/20261208133819_professional_brand_workspace.sql`, les résultats des tests et l’aperçu de l’éditeur.
2. Après autorisation de la mise en production, appliquer ces deux migrations, dans cet ordre, au projet existant puis déployer le code. Les migrations installent la fonction désactivée ; la configuration serveur de production l’autorise après la validation de la fondatrice. Aucune donnée existante n’est transformée.
3. Activer `naitea_gift_private.settings.enabled` et la variable serveur `NAITEA_GIFT_MODELS_ENABLED=true` pour la production uniquement. Ne pas connecter une prévisualisation Vercel au projet Supabase de production. Les drapeaux Auth et accès bêta restent requis ; le mode préparation refuse le partage.
4. Avec un compte professionnelle de recette autorisé, publier un visuel sans données de famille ; ouvrir son URL depuis une session privée, tester l’iframe sur un site HTTPS, modifier puis désactiver le lien. Vérifier également l’isolation avec un second compte.

Les contrôles utilisent le JWT vérifié par Auth, puis la session effective et l’adhésion active en base. L’identité qui autorise la lecture ou l’écriture vient de la session en base. La commande de charte reçoit aussi l’identité attendue : il s’agit d’une assertion, refusée si elle diffère de la session, pour empêcher qu’un changement de compte ne transfère un brouillon. Les écritures refusent une révision périmée ; une répétition identique après une réponse perdue ne crée pas de deuxième modèle. La suspension d’une professionnelle masque immédiatement son modèle. Les tables et les réponses sont privées et sans cache ; la page partagée n’a ni suivi d’audience ni SDK de compte. Les liens ne sont pas indexables.

Le contenu partagé est conservé jusqu’à désactivation/remplacement ou suppression du compte. La suppression d’`auth.users` efface également son modèle par contrainte de référence. La politique de sauvegardes de la plateforme continue de s’appliquer aux copies techniques. Le script `docs/sql/gift_model_publication_disable.sql` coupe l’accès sans supprimer les enregistrements métiers. L’éventuelle suppression ultérieure du schéma exige une décision distincte.

## Validation locale

`npm run check:cloudflare` exécute la suite Node, les tests RGPD sur la base synthétique et la compilation Cloudflare sans déployer. Les tests `gift-models.test.mjs` et `gift-models-db.test.cjs` contrôlent notamment l’identité distante, les sessions révoquées, les comptes étrangers, les révisions, les documents et images interdits et la désactivation.

`tests/browser-gift-refinements.cjs` utilise le HTML compilé, le vrai gestionnaire HTTP et la vraie migration sur PGlite avec des comptes fictifs, aux largeurs 1440, 390 et 320 px. Seule l’identité de connexion est simulée : la publication et la lecture du modèle utilisent réellement les fonctions SQL. Le test ouvre le visuel importé dans un deuxième contexte de navigateur vide, puis vérifie la révocation. Aucun fournisseur externe ni donnée de production n’est utilisé. Les rapports et captures vont dans `artifacts/gift-refinements/` et ne sont pas exposés comme ressources du site.

## Charte privée et studios

Les quatre rubriques du profil connecté sont « Profil public », « Ma charte graphique », « Réseaux sociaux » et « Importer mon site ». Les coordonnées et réseaux conservent leur sauvegarde automatique avec révision. La charte (palette, deux polices, logo et pictogrammes) utilise une table privée distincte, sous le même interrupteur d’activation que le partage des modèles. Elle n’est pas rendue publique par son enregistrement ; seuls les éléments inclus dans un modèle explicitement publié le deviennent. Le studio de communication et les nouveaux bons lisent la même charte ; « Appliquer ma charte » met à jour une carte existante sans remplacer sa composition.

Un brouillon de charte est conservé par identifiant de professionnelle, avec sa révision. Les changements de compte effacent immédiatement la charte et son historique d’annulation de la mémoire active. Les écritures en ligne utilisent la session courante et refusent les conflits. Sans activation serveur et SQL, l’interface indique que la charte reste sur l’appareil. Les fichiers de charte sont supprimés avec le compte ; les sauvegardes techniques conservent la politique de la plateforme.

L’import de site reste une analyse locale de texte ou HTML fourni. Après relecture explicite, les accompagnements sélectionnés sont enregistrés dans le catalogue privé du compte, en brouillon. Le contrôle des doublons et la relecture des lignes enregistrées utilisent le même compte ; une reprise après une réponse perdue conserve les identifiants de l’import. Aucune publication, réservation ou collecte financière n’en résulte.

## Édition directe et personnalisation

Sur une carte native, un double clic ouvre le texte directement à sa place. Photos, formes, pictogrammes et informations de commande s’ajoutent depuis l’aperçu en conservant le modèle choisi. Les quatre coins redimensionnent la photo ; un double clic passe au cadrage et un glisser déplace son contenu. La barre d’outils se déplace par sa poignée et se range par double clic sur cette poignée. Sur téléphone, elle se place par défaut au-dessus de la navigation du bas pour laisser la carte visible.

Les valeurs modifiées dans l’éditeur général restent des exemples ; les champs demeurent reliés à la commande. La page du lien public propose un montant libre de 5 à 1 000 € ; choisir un accompagnement affiche son tarif et bloque le champ jusqu’au retour à un montant libre. Les bons émis reprennent les informations de la commande et une copie de leur modèle. La personnalisation manuelle d’un bon émis change sa présentation, son message ou ses prénoms, sans changer sa valeur, son solde, sa prestation, son code, sa validité ou le modèle général. Le circuit local conserve son périmètre de démonstration. Le circuit Stripe de test est décrit dans [gift-checkout-test.md](gift-checkout-test.md) ; aucun paiement réel n’est activé.

Une image importée est un visuel aplati : ses textes imprimés ne deviennent pas des objets éditables. Les champs variables ajoutés au-dessus sont déplaçables et éditables directement. Pour remplacer un texte imprimé, utiliser un export vierge ou le fond opaque d’un champ.

`tests/browser-gift-direct-editing.cjs` couvre les gestes, le montant de 100 €, les commandes et la personnalisation unitaire. `tests/browser-brand-profile.cjs` couvre les rubriques connectées, une police importée, la récupération de la charte dans un navigateur vide, l’import relu et l’isolation des comptes. `tests/brand-workspace-db.test.cjs` utilise réellement les fonctions SQL de charte, les rôles et les sessions synthétiques.

## Correction du parcours familles — 8 décembre 2026

Le bouton « Enregistrer et créer mon lien » enregistre le modèle et lance sa publication avec les images importées. Le lien et le code d’intégration sont affichés dans « Partager mon modèle ». Le code contient un véritable iframe et un lien vers le parcours en page complète. L’iframe affiche uniquement la carte pour conserver ses proportions et éviter un second défilement.

Les accompagnements partagés proviennent des offres actives du compte connecté, vérifiées par RLS ; un échec de lecture du catalogue bloque sa publication. Les informations du modèle sont publiques, jamais les bons nominatifs créés pour un essai.

La migration `20261208204503_gift_family_journey.sql` conserve les anciens documents et ajoute les réglages publics (activation, montant libre, limites). Elle ajoute le lien du modèle publié à la projection existante de la fiche publique, uniquement si le compte est actif, la fiche publique, les bons activés et le modèle publié. Aucun nouveau droit de lecture des tables n’est accordé.

Le parcours `/bon-cadeau.html` permet de personnaliser un montant ou un accompagnement, vérifier le récapitulatif, créer un bon `DEMO-…`, le télécharger et simuler l’utilisation partielle ou totale de son solde. Les bons de ce parcours restent en mémoire dans la page : actualiser ou fermer la page les efface. Aucun paiement, réservation, email ou écriture de données familles sur le serveur. Les codes de test ne sont pas acceptés comme moyen de paiement réel. Le parcours de démonstration intégré à l’application utilise également la page principale, en conservant ses formulaires lors des rendus de l’interface.

Pour retirer cette présentation, restaurer uniquement `naitea_private.read_routed_professional_page(text)` depuis la migration `20261205123424_hyphenated_professional_profile_slugs.sql`. Le validateur élargi peut rester : il est compatible avec les anciens documents et ne donne aucun droit supplémentaire. Aucune suppression de modèle, compte ou donnée n’est nécessaire. Le retrait individuel d’un modèle reste possible via « Désactiver mon lien ».
