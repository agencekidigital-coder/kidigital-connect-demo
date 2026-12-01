# Naïtéa — mémoire du projet et décisions

Dernière mise à jour : 21 novembre 2026.

## Cadre permanent

- Dépôt : `agencekidigital-coder/kidigital-connect-demo`.
- Branche de travail : `feature/naitea-supabase-auth-foundation`.
- Ne pas fusionner dans `main` ni déployer en production sans accord explicite.
- Ne pas modifier les données/configurations Supabase ou Stripe pour ces passes d’interface.
- L’utilisatrice a confirmé le 16 novembre 2026 qu’elle souhaite une **démonstration complète pour l’instant** : réservations locales, emails non envoyés, paiements simulés, services IA distants non activés.
- Toujours identifier les données et actions de démonstration ; ne pas les présenter comme réelles.
- Identité actuelle depuis le 20 novembre : **Berceau**, fichiers officiels fournis sur Drive. Pourpre `#590425`, corail `#BF5B45`, moutarde `#D89328`, ivoire `#FEF8ED`. Naitea Titres SemiBold pour les titres et Source Sans 3 pour l’interface. Logo Berceau avec deux parents et un bébé, 24 pictogrammes 3D. Cette demande remplace la palette Naïtéa initiale et les choix Lora/DM Sans de l’interface. Conserver les créations personnalisées déjà enregistrées.

## Stories et facturation du 20 novembre 2026

- Deux séries de trois stories pour recruter les testeuses : Berceau Naïtea et version personnelle neutre, en « je », signée **Laureen · Kidigital**, sans logo ni nom Naïtea. Mettre en avant les bénéfices métier, pas seulement des captures. Ne pas inventer tarif, gratuité ou places limitées.
- Supports et PNG détourés (logo + agenda, familles, atelier) : `/workspace/artifacts/naitea-stories-v2/`. Les 24 pictogrammes originaux du SaaS ne sont pas tous détourés ; les originaux restent préservés.
- Nouvel onglet **Facturation** : PDF et email préparés après nouvel achat payé dans la démonstration ; atelier/séance = facture fictive, bon cadeau = justificatif. Règlement sur place confirmé séparément ; gratuité et liste d’attente sans facture. Identifiants anti-doublons, numéros `DEMO-`, instantané vendeur/acheteur et centimes.
- Avoir intégral après confirmation, document d’origine conservé. Aucun remboursement réel. Email avec pièce jointe PDF disponible mais jamais envoyé. Ne pas mélanger la facture de la professionnelle pour sa famille avec l’abonnement SaaS.
- Identité légale, adresse complète, TVA, mentions, numérotation/stockage serveur, paiements vérifiés et fournisseur d’email restent à préparer avant usage réel. Les PDF sont marqués sans valeur fiscale. Source Sans 3 intégrée aux PDF pour conserver les accents et la lisibilité.
- Détails et tests : `docs/naitea-billing-demo.md`. Supabase et Stripe restent inchangés ; aucune fusion dans main ni production.

## Nouveaux parcours Berceau du 20 novembre 2026

- Sources, licences et détails dans `assets/berceau/SOURCES.md` et `docs/naitea-berceau-workflows.md`.
- Menu latéral professionnel, en-tête et barre mobile fixes ; pictogrammes 3D disponibles dans le studio. Icônes simples dans la navigation, conformément à la charte.
- Bons cadeaux locaux : configuration professionnelle, achat fictif par montant ou accompagnement, bénéficiaire/message, code `DEMO-`, téléchargement PNG, notification et email préparé. Solde partiel et complément de réservation, restrictions et expiration, recrédit unique après annulation. Pas de valeur monétaire ni de partage des soldes entre appareils.
- Fiche : actions appeler/écrire, réseaux LinkedIn et TikTok aussi dans Réseaux sociaux, spécialités/publics/langues par mots clés sélectionnables, formations en champs structurés. Galerie et horaires existants conservés.
- L’utilisatrice a confirmé **email et SMS, en démonstration**. Canaux et délais réglables ; SMS uniquement avec numéro valide et demande distincte de la famille. Téléphone facultatif dans l’inscription à un atelier, réutilisé pour éviter une double saisie. Annulations et délais passés pris en compte ; aucun envoi réel.
- Google Agenda : ajout manuel avec validation dans Google et export ICS des ateliers et rendez-vous, sans coordonnées de familles. **La synchronisation automatique n’est pas connectée** ; les occupations Google ne bloquent pas encore les créneaux Naïtea.
- Avis : assistant de rédaction, ton/longueur, brouillon et copie, sans publication automatique. Démo par modèles locaux ; adaptateur IA serveur préparé, inactif sans activation, authentification et comptes explicitement autorisés. Ne pas prétendre que la génération IA distante ou l’import des avis individuels est actif.
- Aucun secret ou accès Google/SMS/IA configuré, aucune modification de données Supabase/Stripe, aucun paiement ni message réel. Prévisualisation uniquement, sans fusion dans main.

## Travail déjà livré

- Dashboard réellement recomposé et visible à l’ouverture ; logo cliquable vers la vue d’ensemble.
- Notifications locales avec compteur et suivi des lectures ; calendrier mois/semaine/jour avec ateliers et rendez-vous.
- Navigation : activité, ateliers, accompagnements, rendez-vous, familles, Communication, Personnaliser mon profil, automatisations, communauté.
- Espace parents dédié ; ateliers, réservations, accompagnements, réseaux et liens publics.
- Disponibilités, exclusions, durée et pauses ; absence de chevauchement avec les ateliers et rendez-vous confirmés ; annulation libérant un créneau ; Europe/Paris.
- Liens d’atelier autonomes et iframe de démonstration transportant uniquement des champs publics, sans coordonnées de participantes. Les places et réservations ne sont pas synchronisées entre appareils.
- Communication regroupée ; flyers génériques ou d’événement et agenda visuel séparés. Sauvegarde locale, export PNG et impression/PDF.
- Photos Unsplash servies depuis le site, avec sources dans `assets/photos/SOURCES.md`.

## Demandes du 17 novembre 2026

- Permettre la modification des fiches familles.
- Cocher plusieurs jours de disponibilité à la fois.
- Agrandir catégorie, date, heure, durée et lieu des ateliers côté parent ; poser l’étiquette sur la photo.
- Fiche professionnelle : avis Google avec étoiles/note/nombre, icônes Instagram/Facebook/WhatsApp, ville plus grande, lien « Découvrir mon site ».
- Réservation individuelle avec agenda mensuel visible et prochaine date disponible sélectionnée ; formulaires lisibles, sans débordement.
- Libellés : « Voir les accompagnements individuels » et « Prendre rendez-vous ».
- Bienfaits placés après « Au programme » dans les textes générés à partir de modèles.
- Préparation d’un email aux contacts avec consentement marketing ; aucune diffusion automatique dans cette démo.
- Studio simple inspiré des interactions usuelles des éditeurs visuels : texte directement modifiable, photos et textes redimensionnables à la souris/au toucher, import de plusieurs photos, corbeille et suppression au clavier avec annulation.
- La touche Espace supprime seulement un objet sélectionné hors édition de texte. En édition, elle conserve sa fonction normale ; Suppr et Retour arrière sont aussi disponibles hors saisie.
- Retirer « Grandir, bien entourés » des créations ; conserver l’identité du logo de l’application.
- Catalogue recherchable des familles libres Google Fonts, import de fichiers de police autorisés ; éviter les appels du navigateur vers Google Fonts.
- Retirer les illustrations originales de la photothèque et des outils affichés ; garder et compléter les photos.
- Aperçu visuel + texte à confirmer avant partage Instagram/Facebook ; brouillons récupérables dans Publications.
- Confidentialité : collecte minimale, consentement marketing séparé, destinataires en Cci pour les brouillons, suppression locale des données de réservation de test, pas de traqueur/iframe Google pour afficher les avis.

## Google : état vérifiable

- Lien fourni par l’utilisatrice : https://share.google/X81gdGiWr4vr4Hmvu.
- Ce lien redirige vers la fiche **Kidigital** (`/g/11xms04th4`).
- Google bloque la lecture automatique par une vérification anti-robot. **Aucune note et aucun nombre d’avis réels n’ont pu être relevés. Ne pas en inventer.**
- La note et le nombre peuvent être saisis dans le profil après vérification, avec date du relevé et nom de l’établissement. Ne pas attribuer les avis de Kidigital au profil fictif Camille Martin.
- Une synchronisation réelle nécessite un accès/API approprié et reste hors de la démonstration autorisée.

## Préférence d’interface du 17 novembre 2026

- Retirer les surtitres (« eyebrows »), les tirets cadratins, les emojis décoratifs, les slogans, les conseils génériques et les introductions qui répètent les titres.
- Donner la priorité aux informations et aux actions : statistiques, calendrier, ateliers, formulaires et outils de création.
- Garder la palette Naïtéa, Lora et DM Sans ; privilégier des cartes simples, des boutons sobres et une hiérarchie lisible sur ordinateur et mobile.
- Garder les mentions utiles de démonstration, de consentement et de confidentialité. Ne pas transformer les contenus enregistrés, les brouillons ou les créations du studio lors du nettoyage de l’interface.
- La passe allège également Communication, la page parents, la communauté et la connexion. Elle ne modifie ni Supabase ni Stripe.
- Vérification dans Chromium : navigation des rubriques et des outils Communication, trois vues du calendrier, préparation d’email, aperçu de publication, nouvelle discussion et ouverture de réservation mensuelle. Aucun débordement constaté à 1440 et 390 pixels sur les vues contrôlées ; aucune erreur JavaScript.

## Limites à préserver dans les explications

- La préparation d’un brouillon email ou social n’est pas un envoi ou une publication réelle. L’envoi effectif doit être effectué par l’utilisatrice dans son outil, ou faire l’objet d’une future intégration autorisée.
- Un annuaire de polices ne signifie pas que tous les fichiers sont préchargés. Les familles sont chargées à la demande via Naïtéa ; la disponibilité des glyphes dépend de la police.
- Les mesures de confidentialité de la démo ne constituent pas une certification juridique de conformité RGPD. Le vrai SaaS nécessitera contrôles d’accès, stockage serveur, politiques de conservation et services de production revus séparément.

## Ajustements du 18 novembre 2026

- Familles : filtres par ateliers/accompagnements, choix d’une prestation, tri alphabétique et export des résultats. Les liens reposent sur les inscriptions, demandes et rendez-vous, avec identifiants locaux stables lors d’une correction d’email ; un centre d’intérêt seul n’est pas une inscription.
- Remplacer le nom produit historique par Naïtéa dans l’interface, les textes générés, les brouillons existants et les noms de fichiers exportés. Conserver les clés de stockage historiques et les URL techniques pour éviter toute perte de données. Le nom réel de la fiche Google « Kidigital » reste une attribution de source.
- Profil : aperçu réactif pendant la saisie, email et téléphone professionnel publics, bouton « Enregistrer et voir côté parents ». Les changements restent provisoires jusqu’à l’enregistrement.
- Polices : remplacer le datalist du navigateur par un catalogue recherchable, avec chargement progressif de la liste et sélection indépendante de la recherche précédente. Catalogue commun au studio et à la charte, avec import de polices autorisées.
- PNG/WebP : conserver le canal alpha à l’import et dans l’export. Une ancienne image déjà aplatie en JPEG doit être réimportée depuis l’original ; ses pixels transparents ne peuvent pas être reconstruits automatiquement.
- Création : six modèles modifiables (Rencontre, Éditorial, Conseil, Présentation, Accompagnements, Agenda), formes/couleurs éditables, cadrage des photos, application de la charte professionnelle.
- Importer un visuel prêt en PNG/JPEG/WebP depuis Publications ou le studio ; conserver ses proportions et ouvrir directement l’aperçu visuel + texte, sans ajouter de logo ou de décoration.
- Historique du studio : boutons Revenir/Rétablir, Ctrl/Cmd Z et Ctrl/Cmd Maj Z. Les sélections seules ne consomment pas d’étape utile ; la saisie dans les champs garde son annulation native. Historique de session, limité à 50 états.
- « Ma charte graphique » : logo, quatre couleurs, polices, pictogrammes importés et réutilisables dans le studio. Annulation des imports/suppressions de fichiers de charte pendant la session.
- Avis Google : adaptateur officiel en lecture seule dans `api/google-reviews.js`, pour une fiche configurée côté serveur. Il demande uniquement les informations nécessaires, ne stocke pas les notes réelles dans localStorage et ne contient aucune clé dans le navigateur. Il reste **inactif sans configuration Google Places**. Ne pas annoncer une synchronisation réelle tant que cette configuration n’est pas faite et vérifiée.
- La configuration future nécessite `GOOGLE_PLACES_API_KEY` et `GOOGLE_PLACES_PLACE_ID`, avec API/budget Google autorisés par l’administratrice. Aucune clé, facturation ou intégration de production n’a été activée pendant cette passe.

## Documents associés

- `docs/naitea-dashboard-redesign.md` : diagnostic initial et premières passes.
- `docs/naitea-workspace-v8.md` : parcours professionnels/familles et limites de démonstration.
- `docs/naitea-refinements-v9.md` : détails et vérifications de la passe du 17 novembre.
- `docs/naitea-refinements-v10.md` : corrections du 18 novembre, tests et activation optionnelle des avis Google.
- `docs/naitea-refinements-v11.md` : texte enrichi, cadrage, partage, modalités, horaires et filtre par date.

## Ajustements du 19 novembre 2026

- Personnaliser une partie ou une ligne dans un même bloc texte : gras, italique, souligné, police, taille, couleur et espacement des lettres. Interligne réglable pour le bloc. Stocker des segments structurés et conserver les styles dans le PNG exporté, sans enregistrer de HTML brut.
- Barre de mise en forme G/I/S ; supprimer le contrôle « Graisse » et sa liste. Conserver la sélection quand on utilise la barre ou le catalogue de polices.
- Le changement d’événement actualise les informations du visuel et le texte de publication associé. Conserver les textes personnalisés par événement ; l’annulation et le rétablissement doivent garder visuel et légende cohérents.
- Transformer les anciens traits décoratifs en formes sélectionnables et supprimables. Un panneau « Éléments du visuel » permet d’atteindre les petites formes.
- Les images conservent leurs proportions lors du redimensionnement du cadre ; déplacement dans le cadre, zoom, recentrage et débordement optionnel. La prévisualisation et l’export suivent les mêmes coordonnées.
- Ctrl/Cmd C et V pour les objets du studio, en conservant les styles ; copie normale dans les champs. Palette de la professionnelle proposée pour les couleurs des textes, formes et fonds.
- Partage Instagram : JPEG compatible préparé avant le clic ; transfert du fichier seul via le menu natif pour les appareils compatibles, copie de la légende séparée. Sur ordinateur, téléchargement du JPEG, copie du texte et ouverture d’Instagram avec étapes explicites. Ne pas annoncer une publication automatique ni prétendre qu’un simple lien web importe le fichier dans Instagram.
- Ajouter le pictogramme téléphone sur la fiche parents.
- Accompagnements : détails par modalité. Domicile = zone + frais facultatifs (€/km, forfait, distance incluse) ; visio = outil ; cabinet = adresse ; téléphone = numéro facultatif. Afficher ces informations côté parents. Aucun calcul de trajet ni débit automatique des frais.
- Horaires et lieux publics par groupes de jours, heures fixes ou sur rendez-vous, modalité et lieu. Ces horaires de présentation restent distincts des disponibilités réservables.
- Familles : type d’atelier puis date ou « Tous », filtrés sur les inscriptions liées au même atelier. L’export suit la sélection.
- Google Places : activation côté administration technique Naïtéa. La responsable du compte Google Cloud autorise l’API et la facturation ; l’administratrice/développeuse configure les variables serveur Vercel. Les professionnelles fournissent uniquement leur fiche ; ne jamais demander de coller une clé dans la conversation. Aucune activation ni clé ajoutée pendant cette passe.
- Les modèles Canva de l’utilisatrice seront intégrés ultérieurement, après réception. **Rappel créé à sa demande pour le 26 novembre 2026 à 13 h 34, Europe/Paris**, après son choix explicite « Dans une semaine ».

## Audit concurrentiel et fiches du 20 novembre 2026

- Materneo étudié sur ses pages publiques : annuaire, deux fiches, agenda, offres, charte et Village. Voir `docs/naitea-materneo-benchmark.md` pour les sources, limites et axes différenciants.
- Materneo annonce déjà un agenda intégré en option, Stripe, rappels email, synchronisation Google et communauté. Ne pas présenter ces fonctions comme exclusives à Naïtéa. Aucun compte payant ni envoi réel testé chez la concurrente.
- Positionnement recommandé : relier les offres, les familles et la communication dans l’espace de travail des professionnelles. Le studio, la charte réutilisable, les filtres familles et les scénarios métier sont les principales différences à rendre exploitables ; l’annuaire public et le référencement sont des forces actuelles de Materneo.
- Fiche professionnelle enrichie : navigation, spécialités/publics/langues, approche, formations déclarées sans faux badge, informations pratiques, jusqu’à 12 photos avec droits et descriptions, FAQ, liens complémentaires, favoris locaux et recherche des accompagnements par texte/modalité.
- Prochaine disponibilité calculée à partir des règles existantes. Calendrier mensuel et réservations précédentes conservés. Les horaires publics restent distincts des créneaux réservables.
- Contact de démonstration : message fictif enregistré dans le navigateur et affiché dans le profil professionnel, notification locale, aucun email ni abonnement marketing automatique. Aucun champ de santé.
- Le lien `/?vue=parents` ouvre le profil fictif. Les modifications locales ne sont pas partagées entre appareils ; le dialogue de partage l’indique explicitement.
- Les coordonnées, réseaux, Google et horaires gardent leurs formulaires. Le nouveau contenu se règle dans Profil public > Le contenu de ma fiche, avec aperçu et enregistrement explicite.
- Le travail de naming/logo Malamae reste une exploration graphique. La plateforme conserve Naïtéa dans cette passe.
- Aucun changement des données Supabase, aucune configuration Stripe, aucun déploiement de production ni fusion dans main.

## Nouvelle passe plateforme et factures du 20 novembre 2026

- La charte actuelle est Berceau, fournie par l’utilisatrice : pourpre/corail/moutarde/ivoire et typographies du kit officiel. Elle remplace l’ancienne palette de travail rose/sauge. Logo et 24 pictogrammes détourés ; usage renforcé dans les interfaces pro/familles.
- Les pictogrammes Naïtea ne sont plus proposés aux professionnelles dans leur studio ou leur charte. Elles importent leurs propres éléments. Conserver leurs anciens visuels et personnalisations.
- Bons cadeaux personnalisables, modèles Épuré/Arche/Photo, lien et iframe d’une boutique ou d’une prestation. Le bon doit identifier clairement l’accompagnement et la professionnelle. Liens publics sans familles/codes émis/tokens, espace d’aperçu isolé.
- Exiger prénom + nom et téléphone pour les réservations/inscriptions. La famille choisit une modalité disponible ; à domicile, elle fournit son adresse personnelle privée. Cette demande remplace l’ancien téléphone facultatif.
- Ateliers : 71 catégories documentées plus choix libre, dont danse/chant prénatals et cercles futures/jeunes mamans/jeunes parents ; publics, tranche d’âge, modalité, adresse ou outil visio, description assistée selon le titre avec les bienfaits après le programme.
- Contacts orientés vers l’email de la professionnelle, tout en conservant une copie locale dans cette démo. Chatbot pratique désactivable, pas de santé ni de stockage des échanges. Horaires/lieux au début du contenu de profil.
- Google Business Profile, distinct de Google Places, pour les avis sans réponse et la publication après validation ; OAuth/PKCE, tokens serveur chiffrés, actualisation pendant l’ouverture de l’espace. Pas d’activation réelle : client OAuth/autorisation Google absents du projet. Supprimer les instructions d’installation technique du produit ; garder la documentation technique dans le dépôt.
- Agenda : liste privée des inscrits, invitations distinctes et confirmées, protection contre le partage de la liste de coordonnées. Aucun envoi Google réel pendant les tests.
- Demande ajoutée après réinitialisation : le justificatif de bon cadeau doit avoir une présentation de facture et les mentions françaises adaptées. Nouveau modèle A4 avec identité légale, coordonnées, numérotation, dates, prestation, HT/TVA/totaux, paiement et mentions. Configurer le régime par pro ; ne jamais inventer SIREN/SIRET ou régime de TVA.
- Bon à usage unique : facture selon régime, sans deuxième TVA à l’utilisation ; complément seul facturé. Bon à usages multiples : reçu sans TVA à l’émission, traitement lors de la prestation. Franchise : mention CIBS actuelle. Ne pas présenter les documents locaux/simulés comme des factures fiscalement valables ni un service de facturation électronique activé.
- Le rappel du 26 novembre à 13 h 34 Europe/Paris inclut maintenant les modèles Canva de publications, flyers et cartes cadeaux.
- Voir `docs/naitea-platform-v12.md`, `docs/naitea-workshop-research.md` et `docs/naitea-invoices.md`. Aucune fusion main ni mise en production, aucune modification Supabase/Stripe.

## Landing professionnelle du 20 novembre 2026

- Demande : créer une landing marketing avec une promesse immédiatement compréhensible, des textes concis et les mots clés périnatalité, parentalité et petite enfance. Pas d’eyebrow, de tiret cadratin, de remplissage ou de témoignage inventé.
- L’utilisatrice a choisi **Créer un compte professionnel** pour l’action principale. Les boutons ouvrent le formulaire existant directement en mode inscription ; la démo reste accessible en second choix.
- `/decouvrir` porte la landing ; `/` conserve la plateforme pendant sa vérification. Charte Berceau officielle, pictogrammes transparents, photos locales avec licences et captures réelles de la démonstration.
- SEO rendu côté serveur, métadonnées de partage, données structurées, sitemap. Les previews restent noindex, l’indexation est préparée pour une future publication approuvée.
- Aucun service de paiement/email activé, aucune donnée réelle de famille ni compte créé pendant les tests. Supabase et Stripe inchangés. Voir `docs/naitea-landing.md`.

## Landing, présentation et tarifs du 21 novembre 2026

- H1 demandé : logiciel tout en 1 des pros de la périnatalité et parentalité ; les deux mots sont en couleur. Valeur : communiquer, trouver des clients, gérer, organiser et développer son activité dans un même espace.
- Remplacer la mère/le petit calendrier du premier écran par un aperçu plus complet du produit. Deux vraies vidéos silencieuses Pro/Familles avec textes explicatifs et ancres dédiées. Titres et sous-titre des fonctionnalités sur une ligne sur ordinateur, responsive conservé.
- Fiche : mettre en avant référencement, spécialités et ville sans promettre de classement. Prise de rendez-vous intégrée ; paiements/facturation présentés avec les limites de la démo. Avant/avec Naïtea sans nombre de demandes ni économies inventés. FAQ toujours ouverte.
- Prix validés : Ma fiche gratuite ; Naïtea Complet à 14,90 € TTC/mois ; lancement à 9,90 € TTC/mois pour les 50 premières abonnées. L’utilisatrice a explicitement confirmé 12 mois, puis 14,90 €. Essai de 30 jours avant les mois payants. Aucun faux compteur de places. La configuration, les droits d’accès et la facturation réels restent à implémenter côté serveur ultérieurement ; aucun changement Supabase/Stripe.
- Présentation validée : Laureen, maman entrepreneure d’un garçon de 2 ans, fondatrice de Kidigital, agence de communication spécialisée périnatalité et parentalité. Elle travaille avec ces professionnelles au quotidien et connaît leurs problématiques.
- Aucun témoignage disponible à ce stade. L’utilisatrice a demandé des faux en attendant : les exemples de maquette sont explicitement qualifiés de fictifs dans l’aperçu, sans identité, portrait, note ni chiffre de satisfaction inventé. Le serveur les retire en production. Les remplacer par des avis authentiques autorisés avant publication comme preuve sociale.
- Source technique, médias et tests : `docs/naitea-landing.md`, `assets/landing/SOURCES.md`, `tests/create-landing-media.cjs`. Branche de travail uniquement, aucun déploiement de production ni fusion main.

## Landing aérée et lecture en Z du 21 novembre 2026

- Demande ajoutée : TL;DR en haut de page pour faciliter la lecture par les IA, suppression de la vignette « Vos visuels, à votre image », H1 sur trois lignes maximum, davantage d’espace et une capture par avantage. Remplacer les six petites cartes par six encarts alternant texte et aperçu.
- Références fournies : `https://posipin.com/`, `https://mooddish.fr/`, `https://cozzly.fr/`. Conserver la charte Naïtea ; reprendre le rythme, les grandes démonstrations et la hiérarchie, sans recopier les contenus ni les créations de ces marques.
- Résumé natif dépliable avant la hero, texte initial côté serveur identique au champ `abstract` du schema. Il reste lisible sans JavaScript et décrit honnêtement les prix prévus et les limites de la démonstration.
- Titre raccourci en trois lignes : « Le logiciel tout en 1 / périnatalité et / parentalité. » La cible professionnelle reste explicite dans le résumé et le contenu. Tester la limite de trois lignes aux largeurs de 320 à 1920 px.
- Six captures réelles issues d’un navigateur isolé : ateliers, fiche publique avec disponibilités, familles, studio, bons cadeaux et facture de démonstration. Alternance gauche/droite sur ordinateur, texte puis image sur mobile, agrandissement natif avec fermeture clavier. Données fictives uniquement.
- Les deux vidéos, FAQ ouverte, présentation de Laureen, tarifs et conditions de lancement restent présents. Témoignages de maquette toujours signalés fictifs et exclus du rendu en production. Supabase/Stripe inchangés, branche de travail et prévisualisation uniquement.

## Landing visible, humaine et commentée, 21 novembre 2026

- Le TL;DR est désormais une vraie liste de bénéfices ouverte dans la hero, entre présentation et CTA, lisible sans JavaScript. H1 conservé sur trois lignes maximum. Ateliers : paiements en ligne et intégration au site/lien partagé. Familles : CRM et historique client. Studio : offres et évènements, partage natif depuis l’appareil sans prétendre à une publication automatique via API. Bons cadeaux : paiement, facture par email, code d’utilisation, toujours en démonstration.
- Portrait de banque distinct pour Camille dans les captures et les vidéos. Fiche capturée en entier avec marges. Vraie photo de Laureen retrouvée dans son Drive et ajoutée dans sa présentation. Davantage de photos parent/bébé dans les bénéfices.
- Nouveaux cadeau et cookie 3D à fond transparent, favicon détouré. Pictogrammes réservés à l’interface Naïtea, pas à la bibliothèque des pros. Sources documentées.
- Lecture automatique de la vidéo visible uniquement, sans son ; activation explicite de la voix, sous-titres plus visibles. Pause hors écran, en arrière-plan, au changement d’onglet ; respect du mouvement réduit.
- Bandeau de choix de confidentialité et réglages accessibles depuis le footer. Aucun traceur facultatif n’est présent ; aucune mesure/publicité activée par les boutons. Préférence conservée localement 180 jours, sans identifiant personnel.
- Travail limité à la branche feature et à la prévisualisation. Aucun compte de test réel, aucun email/paiement réel, aucune modification Supabase/Stripe, fusion principale ou production.

## Retour SaaS et préparation testeuses, 22 novembre 2026

- Landing : « Communication, bons cadeaux et facturation » dans le résumé ; nouvelle adaptation du vrai portrait Laureen aux couleurs Berceau, source conservée. Arrêter ensuite les retouches de landing pour cette passe. Favicon à fond transparent sur landing, application, connexion et accueil testeuses.
- Parcours : connexion validée par Supabase getUser puis accueil /bienvenue.html avec tutoriel commenté et accès /pro /familles. La démo reste publique, avec données métier locales non partagées par compte. L’ancien Site URL documenté dans README et l’allowlist de redirection peuvent expliquer l’ancienne production après confirmation ; configuration effective non consultée ni modifiée.
- Studio : taille numérique et taille par coins corrigées, huit poignées dont un axe, multisélection clavier/tactile, copie/collage groupés, puces, surlignage, ombre/contour, retournements. SVG Feather MIT séparés de la banque propriétaire. Historique/export/transparence préservés et vérifiés.
- Fiche : Facebook, Instagram, TikTok, WhatsApp et LinkedIn visibles dans présentation si renseignés. URL facultative de conditions d’annulation/report validée et affichée avant réservation, sans conditions inventées. Chatbot local d’information contextualisé aux offres et FAQ publiques, horaires et vrais créneaux du moteur : salutations, remerciements, suivi d’offre, inconnu vers RDV/contact, pas de diagnostic ni persistance/transfert de conversations. Icône messagerie3D et cadeau3D aux endroits concernés.
- Facturation : trois types d’achat simulé vérifiés ; attente règlement sur place avant facture. Gratuité/liste d’attente sans adresse de facturation. Données des enfants et de déplacement retirées des paiements en attente. Complément après bon cadeau cohérent entre liste, email préparé et PDF. Aucun envoi ni valeur fiscale réelle.
- Statistiques sociales : import réel de rapports CSV Facebook/Instagram/TikTok, lecture locale, dédoublonnage, dates et valeurs absentes distinctes de zéro, vues/impressions et likes/réactions séparés. Aucun compteur fictif ni accès Meta activé.
- Import site : privilégier une importation locale HTML/texte réellement lue et validée par la professionnelle ; aucune prétendue analyse universelle d’URL. Le futur accès serveur exige un contrôle anti-SSRF et un quota.
- Accès Google/Meta : seules les variables Supabase publiques sont présentes dans Vercel. Aucun Google OAuth/Places, Meta ou envoi configuré. Préparation réelle des connexions et du backoffice : docs/naitea-beta-readiness.md. Backoffice fondateur exige RBAC serveur, isolation par compte et journal d’assistance ; ne pas simuler des autorisations admin depuis localStorage.
- Domaine conseillé : naitea.fr unique, puis /pro et /familles ; fiches publiques par slug lors du raccordement serveur, beta.naitea.fr possible pour test stable. Aucun domaine acheté/raccordé ni production modifiée.

## Budget, domaine et première préparation Cloudflare, 24 novembre 2026

- La fondatrice confirme avoir acheté `naitea.fr` et une offre email chez IONOS. Adresse exacte de la boîte non précisée. Elle possède un compte Cloudflare et souhaite l’utiliser avec un budget minimal. Conserver les MX/SPF/DKIM/DMARC IONOS avant tout futur changement de serveurs de noms.
- Objectif discuté : première vague fermée de cinq testeuses dès le 1er décembre, avec données de familles et réservations fictives. La date est une cible soumise aux tests. Les réservations réelles attendent persistance serveur, isolation par compte et contrôle des conflits. Les paiements/factures réels forment un lot supplémentaire.
- Besoin confirmé : back-office fondatrice pour consulter/corriger les espaces des professionnelles. Prévoir rôle serveur non modifiable par la cliente, MFA vérifiée au serveur et journal des interventions. Aucun back-office métier opérationnel à ce stade.
- Micro-entreprise libérale existante : possibilité d’ajouter l’activité SaaS via une modification INPI, classement BNC/BIC à confirmer. Les propositions tarifaires à 12,90/24,90 € ont été discutées, sans modification des prix du produit ni activation d’abonnement.
- Première étape technique préparée sur la branche existante : Worker Cloudflare `naitea-beta`, compilation sur liste blanche vers `dist/public`, landing à la racine et démonstrations `/pro` et `/familles`. Les archives, dossiers serveur/SQL/tests/docs, notes sources et audios de travail ne sont pas publiés.
- Cadenas « Bientôt disponible » sur automatisations, communauté, Google et SMS ; notice de données fictives locales. Les routes de fournisseurs et de métier réel sont aussi bloquées au serveur. Authentification désactivée par défaut sur le nouvel aperçu jusqu’à validation SMTP/callbacks. La configuration Vercel historique est conservée.
- Garde des clés Supabase publiques partagé : refuser une clé secrète ou un JWT privilégié même s’il a été placé dans la variable publique. Aucun secret consulté, aucune modification Supabase/Stripe/DNS, aucun déploiement de production.
- Correctif de sécurité des liens d’atelier : identifiants stricts avant import, limites des champs et correction du décodage du hash. Adaptation des polices au runtime Workers, utilisation locale des familles déjà présentes et cache du catalogue complémentaire.
- Procédure complète et critères avant ouverture réelle : `docs/naitea-cloudflare-etape-1.md`. La préparation d’un aperçu ne fournit pas encore de stockage métier synchronisé et isolé par professionnelle.
- Vérifications de cette première étape : 107 tests unitaires réussis, compilation Wrangler sans déploiement, audit npm sans vulnérabilité signalée, tests navigateur sous workerd sur ordinateur/mobile, parcours d’authentification avec fournisseur simulé uniquement. Aucun compte ni email réel créé ; catalogue distant à revérifier sur l’URL Cloudflare effective.
- Cloudflare : Worker Hello World créé par la fondatrice sur `https://naitea-beta.agence-kidigital.workers.dev/`. Capture Settings → Builds confirmant dépôt, branche feature, compilation `npm run build:cloudflare`, déploiement `npx wrangler deploy`, racine `/`. Le bandeau demande un nouveau push pour lancer le premier build : mise à jour de la documentation et déclenchement sur cette seule branche, sans modification du domaine IONOS ou des services externes.
- Aperçu Cloudflare désormais en ligne et vérifié : landing, `/pro`, `/familles`, images, vidéos avec plages et contrôles desktop/mobile en 1440/390 px. Aucune erreur JavaScript, aucun appel d’écriture ou compte créé. Fichiers privés 404, services réels 423, connexion fermée 503 ; mode `preview`, données locales fictives. Chargement distant de Grandiflora One vérifié. Le test navigateur utilise les certificats de l’environnement et son propre réseau, avec un rapport distinguant une exécution locale de l’URL réellement déployée.
- Préparation de la suite : `supabase/03-beta-audit-readonly.sql`, une unique requête SELECT de métadonnées renvoyant un JSON. Aucun accès aux lignes de familles/utilisateurs, aucune écriture, aucune exécution distante réalisée. L’audit effectif doit précéder les migrations et l’activation des vraies données.

## Reprise technique et suivi financier, 29 novembre 2026

- La branche de travail actuelle est `feature/naitea-workshops-persistence`. L'aperçu de référence est `https://feature-naitea-workshops-persistence-naitea-beta.agence-kidigital.workers.dev/pro`. Le socle a progressé depuis les notes du 24 novembre : profils, ateliers, CRM, accompagnements, disponibilités, réservations et paiements de test sont désormais persistés. Le registre compte 52 migrations appliquées ; ne pas rejouer les fichiers de fondation.
- Les parcours individuels au choix sur place/en ligne et avec acompte, les notifications de paiement, le webhook automatique et les deux types d'abandon ont été validés avec la fondatrice. Le 4 décembre à 12 h : rendez-vous annulé, paiement `expired`. À 10 h : tentative sans session, rendez-vous annulé après échéance et nouvelle vérification Stripe, paiement `failed`. Les lectures de base confirment ces états. Voir `docs/appointment-recovery-beta.md` et `docs/payment-notifications-beta.md`.
- Étape suivante préparée : onglet **Facturation** connecté à un modèle financier privé en lecture seule. Séparer mois du paiement et mois de la prestation, montants bruts Stripe de test, réservations confirmées, acomptes, soldes et historique importé. Pas de montant fictif local sur cet écran. Les anciens ateliers sur place sans prix historique sont indiqués comme estimations.
- Le contrôle SQL en lecture seule relève 7 paiements de test pour 180 € réglés en novembre. Le premier test manuel de cet écran consiste à retrouver ce total dans Facturation, novembre 2026, puis vérifier le détail reçu/solde d'un acompte. La validation de l'écran connecté par la fondatrice reste à recueillir.
- Factures fiscales, remboursements, enregistrement de règlements sur place, synchronisations Google/Meta et back-office de support sécurisé restent des lots distincts. Aucun paiement réel, modification de configuration Stripe/Supabase, nouvelle migration ou raccordement de domaine dans cette étape. Voir `docs/financial-summary-beta.md`.

## Règlements sur place et solde des acomptes, 29 novembre 2026

- La fondatrice confirme que le suivi financier est correct et demande l'étape suivante. Ajout d'un registre **de test** pour déclarer un règlement sur place, total ou partiel, et le complément d'un acompte Stripe existant. Formulaire dans Facturation > Soldes à recevoir, avec montant, date et mode. Carte distincte des sommes déclarées, historique et correction conservant l'opération initiale. Aucun paiement bancaire ou email déclenché.
- Deux migrations additives appliquées, `naitea_manual_test_receipts` puis `naitea_manual_receipts_private_rpc` : **54 migrations** au total. Ne pas rejouer ces fichiers. RLS propriétaire forcée, aucune écriture directe des rôles navigateur ou serveur, RPC publiques invoker et corps privilégiés dans un schéma interne non exposé. Verrou, idempotence, solde attendu, refus du trop-perçu, historique et agrégat contrôlés en transaction. Limite de 100 nouvelles déclarations de test par compte / 24 h.
- Activation prévue uniquement sur l'aperçu existant `feature/naitea-workshops-persistence`, indicateur de base désactivé. Couper cet indicateur doit conserver les lectures et les soldes des écritures déjà enregistrées. Les champs Stripe des réservations restent inchangés. Le solde dérivé est utilisé par l'agenda, les inscriptions et les notifications. Une annulation ordinaire est bloquée lorsqu'un montant sur place reste déclaré.
- Vérifications : 311 tests et compilation Wrangler réussis, 27 contrôles sur PostgreSQL jetable, puis transaction de vérification sur le PG17 bêta annulée par ROLLBACK. Quatre scénarios navigateur passent en 1440 et 390 px, dont réponse perdue sans doublon, atelier/acompte, correction et changement de compte. Aucun règlement de développement conservé dans la base.
- Contrôle après migrations : 4 paiements de rendez-vous pour 130 € et 3 paiements d'ateliers pour 50 €, tables du registre encore vides. Empreintes financières inchangées : rendez-vous `9964ed110450fde215c461b792181728`, inscriptions `6102c72c2447f716599c6389e739ab20`.
- Prochain test accompagné : sur une séance de 50 € avec acompte de 15 €, déclarer 35 € de test en espèces, vérifier le solde de cette réservation à zéro et l'historique, sans nouveau paiement Stripe. La validation de cette étape par la fondatrice reste à recueillir. Factures fiscales, remboursements, production et domaine ne sont pas activés. Voir `docs/manual-receipts-beta.md`.

## Documents de facturation connectés de test, 29 novembre 2026

- La fondatrice confirme le règlement sur place (« c'est parfait ») et demande la prochaine étape. Une déclaration est présente dans le registre. La suite ajoute une identité légale privée et des documents de facturation de test à partir des paiements persistés, avec téléchargement PDF et aperçu d'email. Aucun envoi d'email, paiement réel, abonnement payant, domaine de production ou fusion principale.
- Migration `naitea_test_invoices` appliquée : **55 migrations**. Tables privées par propriétaire pour les profils de facturation et documents, compteur interne par professionnelle/année, RLS forcée, aucune écriture directe des rôles navigateur/serveur. RPC publiques invoker, corps privilégiés dans `naitea_invoice_private`, origine et jeton vérifiés. Ne pas rejouer `docs/sql/test_invoices.sql`.
- Numérotation `TEST-AAAA-NNNNNN`, informations et montants figés, document unique par règlement et requête rejouable. Acompte de 15 € et complément de 35 € documentés séparément pour une prestation de 50 €. La correction d'une déclaration documentée ajoute un avoir de test, sans suppression ni remboursement. Les champs Stripe restent inchangés.
- Informations légales sans entreprise ou régime inventé. Adresse de facturation adulte explicitement fournie ou opposition non précochée ; aucune reprise d'adresse de domicile/visite ou donnée d'enfant. PDF accessible uniquement par requête authentifiée, sans lien public. Liste de 100 documents récents et détail privé. La désactivation de l'indicateur d'écriture préserve les lectures.
- Vérifications : 320 tests, compilation Wrangler, 20 contrôles PostgreSQL jetables, parcours navigateur 1440/390 px et régressions financier/règlements. Vérification PG17 du projet annulée par ROLLBACK : aucun profil légal, document ou compteur d'essai conservé. Empreintes inchangées des rendez-vous `30c4beecc524d09a97be7fd963bf2773`, inscriptions `79af1f2bb61d6ed75f22493a12c6cd0d` et déclaration existante `296025c504a78b75277681772ccd1e79` (nouvelle formule d'empreinte documentée par le contrôle SQL de cette passe).
- Prochain test : Facturation > Mes informations de facturation, puis préparer le document d'un paiement Stripe existant et télécharger le PDF. Vérifier montant/destinataire/mentions de test. L'envoi automatique par achat, la collecte préalable dans le parcours parents, les bons cadeaux serveur, l'archivage/version du PDF, l'émission fiscale et les obligations d'e-reporting sont des étapes distinctes. Voir `docs/test-invoices-beta.md`.

## Retours sur la facturation, 30 novembre 2026

- La fondatrice valide les factures de test et demande les vues jour/semaine/mois/année/période libre, des références de TVA dont l'article 293 B, « facture » dans l'email, la date de paiement sous la date d'émission et la reprise de l'adresse.
- Sélecteur avec 30 derniers jours en plus, dates inclusives Paris et plafond de 366 jours. Encaissements bruts de test (Stripe + déclarations actives), TVA comprise si applicable, imports séparés. Nouvelle plage API paginée jusqu'à 2 000 lignes/source ; la mensualité existante reste compatible. Aucun CA HT, frais ou cotisation inventés.
- Références officielles commentées : franchise article 293 B ; article 261, 4, 1° pour les soins éligibles ; 261, 4, 4° a pour la formation professionnelle sous conditions ; 261, 4, 4° b pour les cours éligibles ; saisie libre. Choix cohérent avec le régime, sans certification d'éligibilité. Date du règlement d'origine pour les avoirs. Email toujours prévisualisé, sans envoi.
- Adresse privée dans Mes familles, reprise depuis la fiche ou la dernière facture de la même famille. Aucun rapprochement par email ni copie d'adresse de visite. Anciennes inscriptions non liées : reprise limitée à la réservation. Révision contre les modifications concurrentes, opposition enregistrée et formulaires effacés au changement de compte/navigation.
- Migration additive `naitea_family_billing_addresses` appliquée : **56 migrations**. RLS propriétaire forcée, mutations directes interdites, RPC invoker publiques et fonctions privées. Ne pas rejouer `docs/sql/family_billing_addresses.sql`.
- Vérifications : 330 tests et compilation, 17 contrôles PostgreSQL d'adresses et 20 contrôles de documents, parcours 1440/390 px et régressions financier/règlements. Vérification PG17 annulée par ROLLBACK, aucune adresse technique conservée. Empreintes avant/après : factures `65fd5edda57b362a763f04ab3d036404`, profil légal `cbb20587d4f6f0363d3e8b3ae6150507`, règlements `c2441a961d0ff950f346f404a9bdc098`. Les deux factures existantes et les 180 € Stripe de test ne sont pas réécrits.
- Branche et aperçu bêta existants uniquement. Aucun réglage Stripe, email fournisseur, abonnement, domaine ou production modifié. Détails : `docs/billing-periods-addresses-beta.md`.

## Collecte de l'adresse pendant la réservation, 30 novembre 2026

- La fondatrice valide la passe précédente et demande l'étape suivante. Préparer la facturation après chaque achat en collectant l'adresse du parent dans les nouveaux ateliers/rendez-vous payants, sur place/en ligne/avec acompte. Les gratuits, listes d'attente et iframes ne la collectent pas. Opposition explicite non cochée, France/particuliers pour la bêta. Aucune reprise d'adresse de visite ou lecture publique de coordonnées existantes.
- Migration additive `naitea_reservation_billing` appliquée : **57 migrations**. Capture privée dans la même transaction que les moteurs existants ; échec = rollback des deux écritures. RPC publique invoker et serveur seulement, propriétaire canonique, RLS forcée et table non exposée sans accès direct. Ne pas rejouer `docs/sql/reservation_billing.sql`.
- Préparation de la facture : adresse préremplie de la réservation concernée. La saisie publique n'écrase ni la fiche familiale ni une facture existante. Aucun contenu de facturation transmis à Stripe ou aux confirmations Brevo. Indicateur `NAITEA_BOOKING_BILLING_ENABLED` de l'aperçu uniquement, base désactivée. Génération/envoi automatiques non activés ; paiements et documents toujours de test.
- Vérifications : **337 tests**, compilation, **15 contrôles PostgreSQL** de capture/lecture avec adaptateurs des moteurs antérieurs, navigateur 1440/390 avec véritables handlers et composant facture, puis vrai moteur atelier sur PG17 dans une transaction **ROLLBACK**. Aucune réservation ni adresse technique conservée ; empreintes de tous les paiements, réservations, profil légal, déclarations et deux documents identiques. Avis informatif attendu pour la table privée sans politique ; aucune nouvelle alerte de niveau avertissement.
- Prochain test accompagné : nouvelle réservation payante de test avec adresse fictive et email autorisé, puis reprise dans la préparation de facture. Aucune nouvelle facture envoyée par le développement, aucun réglage Stripe/abonnement/domaine/production/fusion principale. Détails : `docs/reservation-billing-beta.md`.

## Génération et email des factures de test, 30 novembre 2026

- La fondatrice valide la reprise de l'adresse et demande l'étape suivante. Facturation propose l'activation explicite des factures/emails automatiques après vérification du profil légal. Option désactivée par défaut, version légale approuvée enregistrée, nouveaux règlements uniquement ; aucune reprise des trois documents historiques. Modifier les coordonnées demande une nouvelle confirmation pour les préparations suivantes.
- Migration additive `naitea_invoice_automation` appliquée : **58 migrations**. Réglages, file d'envoi et archives dans le schéma privé, RLS forcée et aucun accès direct des rôles navigateur/serveur. RPC publiques invoker séparant utilisatrice et traitement serveur. Le helper de création à propriétaire explicite reste interne sans droit d'exécution client/serveur ; aucune fabrication de JWT ni autorisation via user_metadata. Ne pas rejouer `docs/sql/invoice_automation.sql`.
- Cron réutilisé sur `naitea-reminders-beta`, un PDF par passage de cinq minutes, uniquement vers contact@naitea.fr. Création canonique après paiement Stripe de test ou déclaration active, complément et avoir distincts. PDF archivé avec SHA-256 et version, identique au fichier joint et au téléchargement privé. Une préparation interrompue peut reprendre ; un envoi commencé, refusé ou incertain n'est jamais réessayé automatiquement. L'acceptation Brevo n'est pas présentée comme une preuve de livraison.
- Interface : activation/désactivation, revalidation légale et suivi des vingt derniers envois, reprise des seuls blocages avant tentative email. L'aperçu ne prétend plus qu'aucun email n'a été envoyé ; il ne déclenche lui-même aucun départ. Indicateurs de base désactivés et aperçu activé, réglages par compte désactivés par défaut. Archives lisibles après désactivation. Secrets existants réutilisés ; aucun réglage Stripe/abonnement/domaine/production/fusion principale.
- Vérifications : **345 tests**, compilation des deux Workers, **21 contrôles PostgreSQL** de file/archive, **20 contrôles** de facturation antérieurs avec le nouveau helper, et navigateur 1440/390 avec véritable interface/API/SQL/worker et Brevo simulé. PDF ouvert et empreinte identique à la pièce jointe ; envoi unique, inconnus non réessayés, arrêt, archive et changement de compte vérifiés.
- PG17 : activation temporaire sans reprise historique, test du dernier règlement avec un début décalé dans la transaction, archivage d'un faux PDF SQL et résultat simulé, droits/isolation, puis **ROLLBACK**. Les trois factures, paiements, réservations, adresse capturée et déclarations sont inchangés ; zéro réglage, job ou archive technique conservé. Aucun email de développement envoyé. Trois avis informatifs supplémentaires portent sur les tables privées sans politique directe ; aucune nouvelle alerte de niveau avertissement.
- Prochain test : Facturation > Factures et emails automatiques, activer après relecture du profil, effectuer un nouveau paiement de test avec contact@naitea.fr, attendre le prochain passage puis vérifier la facture créée et son PDF reçu par email sans création manuelle. La réception réelle reste à confirmer. Détails : `docs/invoice-automation-beta.md`.

## Préparer l'accueil des cinq testeuses, 30 novembre 2026

- La fondatrice confirme la **réception réelle de l'email de facture**. Elle n'a pas encore les adresses des cinq testeuses et demande d'avancer sur les étapes indépendantes avant les invitations.
- Accueil `/bienvenue.html` réécrit : guide de six étapes avec actions/résultats attendus et liens directs compte, accompagnements, disponibilités, ateliers, familles, agenda et facturation. L'onglet Disponibilités s'ouvre directement. Correction d'un titre débordant à 320 px. Vidéo conservée, présentée comme une démonstration d'interface.
- Suppression des anciennes affirmations « tout local » et « tous les emails simulés ». Les modules connectés sont distingués du studio/fiche fictive locaux, des fonctions bloquées et du pilote de réservations/paiements/emails réservé aux comptes autorisés. Familles fictives et paiements de test uniquement.
- Guide et retour accessibles depuis les menus ordinateur/mobile. Rapport local à relire/copier/télécharger ou brouillon email volontaire, sans collecte automatique d'identité/URL/console ni envoi. Champs effacés à la sortie/changement de compte, formats usuels de secrets masqués. Sans JavaScript, aucune soumission du texte n'est possible. Revalidation de l'identité au retour de navigation et exclusion des réponses tardives d'un ancien compte.
- Aucun nouveau compte, invitation, email de développement, SQL ou modification de configuration Supabase/Stripe/DNS. Les **58 migrations** appliquées restent inchangées. Le pilote reste limité, notamment à `contact@naitea.fr` pour les emails de réservation/facture. L'accès sur invitation côté serveur, l'extension aux cinq comptes, le back-office de support, les règles de conservation/sauvegarde et une recette réelle sur compte neuf restent à traiter avant ouverture.
- Documentation à jour : `docs/naitea-tester-onboarding.md` et `docs/beta-five-testers-launch.md`. Branche/aperçu `feature/naitea-workshops-persistence` uniquement ; aucune fusion principale ou production.
- Vérifications : **351 tests** et compilation Wrangler réussis. Parcours navigateur 1440/390/320 px : six raccourcis jusqu'aux états vides chargés, bon sous-onglet Disponibilités, menus d'aide, rapport copié/téléchargé et masquage de formats de secrets. Authentification simulée : récupération, session anonyme/expirée, réponse tardive de l'ancien compte, déconnexion et revalidation au retour de navigation. Zéro compte créé, email envoyé ou écriture fournisseur par ces essais.

## Objectif corrigé : bêta avec de vraies familles, 30 novembre 2026

- La fondatrice précise que les cinq testeuses doivent pouvoir travailler avec **leurs propres clientes sur tout le parcours**. Préparer une bêta fermée opérationnelle, pas seulement des répétitions avec familles fictives. Les anciennes restrictions décrivent l'état du pilote ; elles ne définissent plus l'objectif de lancement.
- Audit de lecture code et métadonnées Supabase : projet actif, **58 migrations**, RLS activée sur les **24 tables inspectées**, aucun registre dédié d'invitation/membre/assistance trouvé. Cette lecture ne certifie pas les politiques ni la révocation. Avertissement de sécurité : protection des mots de passe compromis désactivée ; vérifier les possibilités et coûts avant toute activation payante.
- Connect existe déjà en test : compte professionnel avec Dashboard complet, frais et responsabilité des soldes négatifs gérés par Stripe, paiements directs sans commission applicative. Conserver ce modèle pour préparer le réel ; ne pas annoncer un nouveau raccordement déjà réalisé. Sessions, clés, comptes et événements sont contrôlés comme de test. Les réservations et envois restent limités à l'adresse pilote et certaines offres seulement.
- Les factures sont volontairement sans valeur fiscale, contraintes `is_test` et `TEST-AAAA-NNNNNN` en base. Une facturation réelle exige un lot propre, une numérotation cohérente avec l'activité existante de chaque professionnelle, ses informations légales/TVA et le traitement des avoirs/remboursements. Ne jamais retirer les mentions de test pour convertir des documents.
- Plan concret dans `docs/beta-real-client-activation.md` : accès sur invitation et assistance contrôlée ; isolation test/réel et sauvegardes ; fiche publique/réservation/emails réels ; paiements et factures ; information des familles ; recette complète avant activation. Adresse d'intervention à domicile et conséquences des annulations/reports doivent aussi être couvertes. Le développement du registre d'accès peut commencer sans les cinq emails.
- Passe documentaire uniquement : aucune famille ni donnée personnelle lue, aucune écriture Supabase/Stripe, aucun email/invitation, activation réelle ou changement de domaine. Le guide de l'aperçu conserve ses avertissements jusqu'à livraison et validation du parcours réel. Ne pas annoncer que les liens existants acceptent déjà les clientes réelles. Google/Meta/SMS/communauté et bons cadeaux serveur peuvent rester bloqués tant que leur parcours réel n'est pas livré.

## Accès sur invitation et assistance préparés, 30 novembre 2026

- La fondatrice autorise le premier lot (« go on y va ») puis confirme `contact@naitea.fr` pour son administration. Cette adresse ne correspond à aucun utilisateur enregistré ; elle choisit de créer un nouveau compte. Ne pas attribuer le rôle à un ancien identifiant par supposition.
- Code et recette locale livrés : invitations nominatives de sept jours, cinq places incluant les invitations en attente, confirmation email et activation, session admin distincte non persistante avec TOTP, autorisations serveur et base, assistance liée au compte/session et bornée à vingt minutes, corrections limitées aux coordonnées et textes avec révision et journal. Pas d'opération financière ni de copie de dossier médical dans le support.
- Proposition `docs/sql/cohort_access.sql` : neuf tables privées, vingt politiques restrictives (dix-neuf tables publiques plus Storage) et contrôles sur 62 fonctions historiques ; signatures/droits et définitions originales conservés. Fermeture globale volontairement désactivée au départ. Retour arrière conservant les données préparé dans `docs/sql/cohort_access_rollback.sql`.
- **APPLICATION DISTANTE REFUSÉE par le contrôle automatique d'autorisation.** Motif : changement Supabase persistant et large (RLS/réécriture de fonctions), risque de bloquer ou altérer des parcours ; l'accord général ne vaut pas validation ciblée de cette migration. Ne pas contourner par SQL découpé ou autre outil. Recueillir l'accord explicite pour cette migration avant de réessayer.
- Le registre consulté après le refus contient toujours **58 migrations** ; ce lot n'est pas appliqué. `NAITEA_COHORT_ACCESS_ENABLED=false` en base et dans la prévisualisation. API nouvelles fermées, pages en préparation. Aucune réservation fondatrice, invitation, attribution de rôle, création de compte, email, configuration Stripe ou donnée cliente modifiée par ce développement.
- Un contrôle d'empreintes sur les tables clientes a aussi été refusé (données potentiellement personnelles). Il n'a pas été exécuté et n'a pas été remplacé par une autre extraction. Vérifications distantes limitées aux métadonnées et paramètres publics d'Auth. Confirmation email réellement obligatoire, email actif, connexions anonymes/téléphone désactivés.
- Vérifications : 361 tests et compilation ; PostgreSQL isolé reconstruit avec le schéma/fonctions/permissions actuels, personnes fictives, tests de toutes les entrées authentifiées historiques, révocation avec ancien JWT, MFA/facteur/session, invitations et limite, support/révision et retour arrière ; navigateur 1440/390/320 avec vrai handler + SQL et fournisseur Auth simulé. Détails et procédure dans `docs/cohort-access-beta.md`, preuves dans `/workspace/artifacts/naitea-access/`.
- Après accord : appliquer, vérifier métadonnées/avis, réserver l'accès fondatrice pour l'email confirmé par Laureen, activer le seul aperçu puis guider création/confirmation et MFA. La fermeture des anciens comptes attend la revue des comptes à autoriser. La bêta avec vraies familles, encaissements et factures réels reste un lot suivant.

## Migration des accès autorisée et appliquée, 1er décembre 2026

- Après présentation du SQL concret et du risque, la fondatrice répond **« Oui je t'autorise »**. Le refus précédent n'a pas été contourné : la même migration a été appliquée via le fournisseur après cet accord ciblé.
- Migration gérée `20261201080724_naitea_closed_beta_access` : **59 migrations** au registre. Source inchangée SHA-256 `1fe94cd86a8b4cfa21aa1844af5b916640a28c110235cb1006d80b69a47a5acd`. Ne pas rejouer `docs/sql/cohort_access.sql`.
- Contrôles distants : neuf tables privées/RLS forcée, vingt politiques restrictives, 62 définitions historiques sauvegardées et protégées, sept entrées publiques invoker restreintes, zéro droit direct des rôles applicatifs sur les tables internes. La fermeture globale reste `enforced=false`, capacité cinq. Zéro membre/fondatrice/invitation au contrôle suivant l'installation ; aucun rôle attribué avant inscription vérifiée.
- Réservation fondatrice pour **contact@naitea.fr** créée, valable jusqu'au **8 décembre 2026 à 09:08 heure de Paris**. L'adresse n'a toujours pas de compte Auth au contrôle ; Laureen doit le créer, confirmer l'email puis activer l'accès depuis `/invitation`. Ne pas créer de mot de passe ni lui demander de le transmettre.
- `NAITEA_COHORT_ACCESS_ENABLED=true` sur le seul aperçu, false en base. Administration distincte avec TOTP, assistance temporaire journalisée. Ne pas activer la fermeture globale avant revue des comptes par la fondatrice. Ne pas envoyer d'invitations automatiquement.
- Avis de sécurité : aucune nouvelle alerte WARN ; tables internes volontairement sans politique directe, protection des mots de passe compromis toujours désactivée. Aucun service payant activé, paiement/compte Stripe, domaine, production ou donnée métier modifié. Les vraies familles et factures restent un lot séparé.
- L'étape accompagnée suivante est l'inscription/confirmation de `contact@naitea.fr`, l'activation fondatrice puis la double authentification. Guide technique : `docs/cohort-access-beta.md`.

## Reprise de la configuration MFA, 1er décembre 2026

- Laureen a créé/confirmé son compte `contact@naitea.fr` et activé son accès ; ces trois états ont été vérifiés en lecture seule. La MFA n'est pas encore vérifiée. Elle signale l'échec du bouton « Configurer mon application ».
- Diagnostic ciblé des journaux Auth et des seuls métadonnées de ses facteurs : un TOTP non vérifié « Administration Naïtea » existe ; les reprises échouent en 422 `mfa_factor_name_conflict`. Aucun secret, QR réel, mot de passe ou jeton lu, aucune intervention manuelle sur les facteurs Auth.
- Correction de l'interface : reprise via le SDK utilisateur des seuls facteurs TOTP non vérifiés portant le nom de cette interface ; conservation de tous les facteurs vérifiés et des autres applications. QR SVG littéral du SDK encodé correctement en URL d'image, borne 512 Ko à la place des 20 Ko ; contrôle périodique sans effacer l'installation en cours. Autorisation et TOTP réels restent obligatoires pour les API d'administration.
- **369 tests** et compilation ; régression navigateur en 1440/390/320 avec le vrai SDK Supabase 2.119.2, endpoints Auth synthétiques et QR de 36 Ko décodé par Chromium. Reprise d'installation abandonnée, contrôle périodique, codes invalide/valide et prochaine connexion avec facteur vérifié testés. Zéro écriture fournisseur par les tests.
- Le registre reste à **59 migrations**, fermeture globale désactivée, aucune nouvelle migration, invitation, activation de paiement réel, modification Stripe, domaine, production ou fusion principale. Après publication de la correction sur l'aperçu, Laureen doit actualiser `/administration`, relancer la configuration puis saisir dans Naïtea le code de son application. Ne pas demander le code ou le secret dans la conversation.

## Correction du préambule SVG de la MFA, 1er décembre 2026

- Laureen signale encore l'erreur d'affichage du QR. Le premier test avait omis le préambule du générateur réel. Le endpoint public `/auth/v1/health` indique **GoTrue v2.199.0** ; le code public de cette version utilise SVGo, dont le préambule contient XML + `<!-- Generated by SVGo -->`. Cette forme valide était refusée par notre contrôle. Reproduction exacte du rejet avec le préambule public et une image synthétique, sans lire le secret ou le QR réels.
- Le rendu accepte maintenant ce préambule. Si le format change ou si le navigateur n'arrive pas à décoder l'image, la clé de configuration manuelle et la saisie du code restent utilisables. Toujours le même facteur et la vérification TOTP réelle ; aucune suppression de protection ou modification SQL. Clé non persistée, effacée à la sortie/changement de compte.
- **371 tests** et compilation ; navigateur avec vrai SDK 2.119.2, préambule SVGo en 1440/390/320, format non reconnu et image cassée en mobile, codes invalide/valide et réutilisation du facteur vérifié. Aucun facteur réel modifié par les tests. La validation personnelle de Laureen reste à confirmer après publication sur l'aperçu.

## MFA et assistance validées, revue des comptes, 1er décembre 2026

- Laureen a configuré son application d'authentification puis validé son code. Lecture ciblée : fondatrice active, TOTP vérifié, session AAL2 et véritable consultation de l'administration. Elle confirme ensuite le succès du parcours d'assistance ; le journal montre les lectures puis `support_ended`. Ne pas recommencer ni réinitialiser sa configuration MFA.
- État de la cohorte : `enforced=false`, capacité cinq hors fondatrice, un membre actif, zéro invitation en attente, sept autres anciens comptes confirmés. Les contrôles portent sur l'identité des comptes, leur statut et l'existence des ressources nécessaires à la revue, pas sur le contenu des familles ou les secrets.
- Point critique : **ldeman.poupischool@gmail.com** possède les ateliers, accompagnements et compte Stripe **de test**. `contact@naitea.fr` est le nouveau compte fondatrice sans ces ressources. Fermer tous les anciens comptes immédiatement interromprait la recette du pilote ; aucune fermeture n'a été exécutée et aucune donnée déplacée.
- Prochaine étape guidée : depuis son administration MFA, Laureen prépare une invitation nominative pour son compte historique, l'accepte via sa connexion existante dans une fenêtre privée, puis vérifie « Accès autorisé ». Pas de création de compte en double ni d'email d'invitation automatique. Ce compte utilise temporairement une place ; la libérer avant les cinq invitations externes, en conservant ses données.
- Après revue, la fermeture sur invitation doit être activée par l'action prévue dans l'interface de la fondatrice. Les étapes test/réel, sauvegarde/restauration, destinataires des familles, paiements et factures réels restent distinctes. Passe courante : lectures et documentation seulement, aucune nouvelle migration, invitation, attribution, paiement, envoi ou modification de configuration.

## Accès sur invitation activés par Laureen, 1er décembre 2026

- L'invitation du pilote `ldeman.poupischool@gmail.com` a été acceptée ; son accès actif et celui de la fondatrice `contact@naitea.fr` ont été confirmés. Aucun autre membre actif ni invitation en attente au contrôle.
- Laureen a ensuite activé les accès sur invitation depuis son administration MFA et confirme le texte de réussite. Lecture ciblée : **`settings.enforced=true`**, journal `admission_enforced` du 1er décembre à **13:50:52 heure de Paris**, deux comptes autorisés. Six autres anciens comptes sont conservés sans accès aux données/liens publics. Ne pas désactiver la restriction ni rejouer l'activation.
- Le garde `owner_allowed` renvoie false pour `contact@kidigital.fr` (non invité), true pour le pilote conservé. Ce contrôle en base est effectif ; l'essai de connexion dans une session privée non invitée reste une vérification navigateur distincte à recueillir.
- Prochaine étape guidée : nouvelle session privée, connexion à un ancien compte non invité, affichage « Accès à la bêta fermé ». Ensuite poursuivre séparation test/réel et sauvegarde/restauration. Les familles et encaissements réels ne sont pas encore ouverts. Le pilote occupe temporairement une des cinq places hors fondatrice, à libérer avant les cinq testeuses.
- Aucune mutation de développement dans cette passe, en dehors de la documentation ; aucune nouvelle migration, donnée déplacée/supprimée, invitation, paiement, email, configuration Stripe, domaine ou production.

## Contrôle non invité validé et préparation des sauvegardes, 1er décembre 2026

- Laureen valide le contrôle de connexion non invitée dans une nouvelle session privée. L'accès sur invitation est activé et ses parcours fondatrice/pilote/compte non invité sont confirmés. Ne pas refaire la MFA, l'invitation du pilote ou la fermeture globale.
- Lecture du fournisseur : organisation **Naïtéa**, offre **Free** ; PostgreSQL 17.11, projet actif. Documentation Supabase actuelle : sauvegardes quotidiennes accessibles sur les offres payantes ; Free nécessite des exports réguliers et une conservation hors projet. Un dump de base n'inclut pas les fichiers Storage. Les réglages serveur/secrets se récupèrent séparément.
- Le dépôt applicatif est **public**, branche par défaut `main`. Ne jamais y déposer les sauvegardes en clair ou une clé de récupération et ne pas modifier/fusionner la branche principale pour installer des tâches planifiées sans autorisation. Préparer l'automatisation dans un dépôt privé distinct, puis sauvegarde manuelle/restauration isolée avant planification et ouverture aux familles.
- Cible proposée : **agencekidigital-coder/naitea-backups**, privé, README initial. Outils connectés : pas de création de dépôt dans le plugin ; accès CLI GitHub présent, mais la tentative `gh repo create ... --private` a échoué avec **`Resource not accessible by integration (createRepository)`**. Aucun dépôt créé, aucune autre méthode utilisée pour contourner ce refus du fournisseur. Ce n'est pas un rejet du contrôle automatique d'approbation. La création depuis le compte GitHub de Laureen est nécessaire ; vérifier l'accès après sa réponse.
- Aucun export de données, clé de récupération, secret/connexion de sauvegarde, workflow, archive ou planification n'a été créé. Aucun abonnement/frais activé. La sauvegarde et la restauration ne sont pas encore validées. Prochaine action utilisateur : créer le dépôt privé GitHub avec README ; ensuite reprendre la préparation des scripts/chiffrement et la configuration sécurisée de la connexion. Voir `docs/beta-real-client-activation.md`.
