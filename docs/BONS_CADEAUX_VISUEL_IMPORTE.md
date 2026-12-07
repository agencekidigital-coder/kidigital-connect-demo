# Bons cadeaux : importer son propre visuel

Dans **Bons cadeaux → Personnaliser mes bons cadeaux → Mon visuel**, la professionnelle peut importer une image PNG, JPG ou WebP, puis positionner les informations du bon sur son modèle. Le visuel entier est conservé, sans recadrage. Un PDF ou un modèle Canva doit d’abord être exporté en image.

Les champs disponibles sont l’expéditeur, le bénéficiaire, la prestation, le montant, le message, le code et la date de validité. Chaque champ se déplace dans l’aperçu ou avec les flèches du clavier. Sa zone, sa police, sa taille, son alignement et ses couleurs sont réglables. Un fond opaque peut couvrir un montant déjà imprimé dans l’image.

Le visuel importé reste une image : ses textes, photos et logos ne deviennent pas des calques modifiables. Utiliser de préférence un modèle vierge, sans informations personnelles d’une famille. Les montants et durées imprimés doivent être compatibles avec le bon, ou être masqués avec les champs correspondants.

Le montant, la prestation, le code et la validité proviennent du bon émis. Ces informations sont également affichées dans un récapitulatif sous le visuel et dans le PNG téléchargé. Un champ trop petit déclenche un avertissement ; le téléchargement est refusé tant que son texte ne tient pas. Le modèle est copié dans chaque bon émis pour conserver son apparence après une modification du modèle général.

## Portée de cette version

- Les modèles et bons utilisent le stockage local existant du navigateur. Ils ne sont pas synchronisés entre appareils ; un refus ou un dépassement de capacité du stockage empêche d’annoncer un enregistrement réussi.
- L’image est décodée et réencodée localement, sans envoi à un service externe. Les SVG, URL externes et formats actifs sont refusés. Les limites sont de 12 Mo à l’import, 40 millions de pixels, un rapport largeur/hauteur de 0,5 à 2,5, puis un grand côté de 1 600 pixels maximum.
- Les liens de démonstration partagés n’embarquent ni le visuel importé ni ses champs. Ils conservent le modèle classique sans image.
- Les bons restent fictifs, avec la mention de démonstration visible. Cette modification n’active ni la vente réelle de bons cadeaux, ni les paiements, ni leur envoi par email.

## Validation

`tests/gift-template.test.cjs` vérifie les sources autorisées, les positions bornées, les valeurs du bon, l’échappement, les débordements et l’exclusion du visuel des liens partagés.

`tests/browser-gift-template.cjs` exerce l’interface construite à 1 440, 390 et 320 pixels : import intégral, refus d’un fichier actif, déplacement souris/clavier, enregistrement et réouverture, émission locale d’un bon fictif de 30 € depuis un modèle affichant 90 €, et téléchargement PNG. Les appels aux fournisseurs et les écritures distantes sont bloqués dans cette vérification.
