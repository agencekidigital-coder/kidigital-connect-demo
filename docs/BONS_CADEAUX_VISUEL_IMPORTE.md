# Bons cadeaux : importer son propre visuel

Dans **Bons cadeaux → Personnaliser mes bons cadeaux → Mon visuel**, la professionnelle peut importer une image PNG, JPG ou WebP, puis positionner les informations du bon sur son modèle. Le visuel entier est conservé, sans recadrage. Un PDF ou un modèle Canva doit d’abord être exporté en image.

Les champs disponibles sont l’expéditeur, le bénéficiaire, la prestation, le montant, le message, le code et la date de validité. Chaque champ se déplace dans l’aperçu ou avec les flèches du clavier. La poubelle, Suppr et Retour arrière permettent de le supprimer ; Annuler permet de le retrouver. Sa zone, sa police, sa taille, son alignement et ses couleurs sont réglables. Un fond opaque peut couvrir un montant déjà imprimé dans l’image.

Le visuel importé reste une image : ses textes, photos et logos ne deviennent pas des calques modifiables. Utiliser de préférence un modèle vierge, sans informations personnelles d’une famille. Les montants et durées imprimés doivent être compatibles avec le bon, ou être masqués avec les champs correspondants.

Le montant, la prestation, le code et la validité proviennent du bon émis. Ces informations sont également affichées dans un récapitulatif sous le visuel et dans le PNG téléchargé. Un champ trop petit déclenche un avertissement ; le téléchargement est refusé tant que son texte ne tient pas. Le modèle est copié dans chaque bon émis pour conserver son apparence après une modification du modèle général.

## Portée de cette version

- Les brouillons et les bons fictifs utilisent le stockage local existant du navigateur. Le partage en ligne décrit ci-dessous est une action distincte ; un refus ou un dépassement de capacité du stockage empêche d’annoncer un enregistrement réussi.
- L’image est décodée et réencodée localement. Aucun envoi n’a lieu avant une action explicite de publication. Les SVG, URL externes et formats actifs sont refusés. Les limites sont de 12 Mo à l’import, 40 millions de pixels, un rapport largeur/hauteur de 0,5 à 2,5, puis un grand côté de 1 600 pixels maximum.
- Les liens autonomes de démonstration ne transportent pas les images importées locales. Le nouveau partage hébergé est préparé pour les comptes connectés, après activation (voir `gift-models.md`). Si le modèle en contient, aucun lien incomplet n’est proposé : le téléchargement PNG reste disponible. Les photos du catalogue sont conservées dans les liens.
- Les bons restent fictifs, avec la mention de démonstration visible. Cette modification n’active ni la vente réelle de bons cadeaux, ni les paiements, ni leur envoi par email.

## Validation

`tests/gift-template.test.cjs` vérifie les sources autorisées, les positions bornées, les valeurs du bon, l’échappement, les débordements et l’exclusion du visuel des liens partagés.

`tests/browser-gift-template.cjs` exerce l’interface construite à 1 440, 390 et 320 pixels : import intégral, refus d’un fichier actif, déplacement souris/clavier, enregistrement et réouverture, émission locale d’un bon fictif de 30 € depuis un modèle affichant 90 €, et téléchargement PNG. Les appels aux fournisseurs et les écritures distantes sont bloqués dans cette vérification.

## Formats et création sur mesure

Le sélecteur propose A6 paysage (148 × 105 mm), A6 portrait (105 × 148 mm), carré (148 × 148 mm), allongé (210 × 99 mm) et dimensions libres (50 à 250 mm par côté). Le format d’origine reste disponible pour un visuel importé. Les formats en millimètres produisent un PNG aux dimensions calculées à 300 ppp, avec sa densité enregistrée ; le code, la validité et la mention de démonstration sont intégrés dans la zone réservée en bas du document. La qualité d’une photo reste limitée par sa définition d’origine.

Cinq modèles originaux s’ajoutent aux trois existants : Ruban tendre, Feuillage, Instants en famille, Fêtes, Cadre délicat. Soleil doux est retiré du sélecteur ; les anciennes créations enregistrées sont préservées. Feuillage utilise une vraie photographie d’eucalyptus, dont la source et la licence sont documentées dans `assets/gift-art/SOURCES.md`. Ils s’inspirent d’ambiances usuelles, sans reprendre les fichiers ou éléments payants Canva. Les formats réorganisent les modèles prédéfinis. Un modèle personnalisé conserve les positions proportionnelles choisies lors d’un changement de format.

« Personnaliser ce modèle sur mesure » reprend un modèle de départ ; « Créer sur mesure » permet de commencer une création. L’éditeur propose texte libre, champs du bon, photos, formes, ordre des éléments, fond, polices, couleurs, taille, cadrage des photos et déplacement au pointeur ou au clavier, avec annuler/rétablir. Limite : 24 éléments et texte borné. Les images actives et les URL externes sont refusées.

La photothèque commune contient 19 photos, dont 11 ajouts Pexels documentés dans `assets/photos/SOURCES.md`, répartis entre bébés, enfants, parents, femmes enceintes, futurs parents et jeunes parents. Les fichiers sont hébergés avec Naïtea : aucun chargement Pexels/Unsplash n’est nécessaire au navigateur. Les photos privées ne sont pas ajoutées au catalogue partagé.

## Correction du partage

Le lien cible désormais `/bon-cadeau.html`, une page autonome du modèle, avec son format, sa mise en page et les photos du catalogue. Le code iframe contient une balise HTML complète et un paramètre `embed=1`, et possède son propre bouton de copie. L’iframe utilise le rapport largeur/hauteur du format choisi ; son affichage ne contient que la carte et son récapitulatif intégré, sans second défilement. Cette page ne charge aucun SDK de compte, traceur, API de paiement ou stockage de données de famille. Elle fonctionne dans un navigateur vierge, indépendamment du stockage local de la professionnelle.

Le modèle partagé est une copie publique au moment de l’enregistrement ; il faut recopier le lien après une modification. Il ne contient aucun bon émis, nom de bénéficiaire réel, code utilisable, email, téléphone ni jeton de compte. Les noms d’essai saisis dans la page ne sont ni stockés ni envoyés.

Un modèle utilisant une image importée locale ne peut pas produire un lien conservant cette image sans hébergement. Au lieu de générer un lien vers un modèle incomplet, les boutons de partage sont désactivés avec une explication et le téléchargement PNG reste disponible. Un modèle trop volumineux pour un lien autonome suit la même règle. Le partage hébergé, préparé avec authentification et isolation par professionnelle, est documenté dans `docs/gift-models.md` : il permet d’enregistrer ces images et de produire une URL et un iframe stables, après validation et activation en production. Les drapeaux restent désactivés pendant la prévisualisation. La vente réelle de bons reste hors de cette version.
