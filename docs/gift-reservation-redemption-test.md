# Réserver un accompagnement avec un bon cadeau de test

« Utiliser ce bon cadeau » ouvre le catalogue actuel des accompagnements actifs de la même professionnelle pour un bon en montant libre. Un bon associé à un accompagnement ouvre directement son calendrier public canonique. Le parcours reste dans la même page du navigateur, sans fenêtre supplémentaire.

Le code est transmis dans le fragment du lien puis dans le corps du formulaire, jamais dans les paramètres de recherche de l’URL, les métadonnées Stripe ou le stockage local. Les liens de changement de date, d’horaire et de modalité conservent le bon. La réservation utilise le calendrier et les protections existants : disponibilités, identité de la professionnelle, tarif courant, politique d’annulation, confidentialité, coordonnées du parent et protection Turnstile.

Le formulaire applique le bon automatiquement. Il affiche la part couverte, le solde restant du bon et le complément éventuel. Le parent peut retirer un bon et en appliquer un autre.

- Si le bon couvre toute la séance, aucun Checkout n’est créé. La réservation de test est confirmée, le solde du bon est débité et une confirmation est envoyée une seule fois.
- S’il reste un complément, le parent choisit son règlement intégral en ligne ou sur place. Ce choix s’applique uniquement à la part non couverte par le bon ; il ne modifie pas les modalités ordinaires des réservations sans bon.
- En ligne, Stripe reçoit seulement le complément. Le montant couvert par le bon et le créneau sont réservés pendant la vérification. La confirmation signée, ou la vérification serveur de la même session, valide l’utilisation. Un simple retour sur le site ne suffit pas.
- Un complément inférieur au minimum Stripe de 0,50 € se règle sur place.

## Solde et annulation

Les allocations privées distinguent les montants réservés (`held`), utilisés sur un rendez-vous confirmé (`used`) et restitués (`released`). Un verrou du planning de la professionnelle puis un verrou du bon sérialisent les demandes. Le montant affiché doit encore correspondre au solde lors de la confirmation ; une modification concurrente demande une nouvelle vérification au parent.

Le code, la validité, le statut du paiement d’achat, le périmètre du bon et le propriétaire de l’accompagnement sont vérifiés dans la base. Les demandes répétées conservent la même réservation et le même paiement. Un abandon ou un échec ne restitue le bon qu’après une vérification terminale du paiement ou de son absence, comme pour les réservations Stripe existantes.

L’agenda professionnel distingue la part réglée par bon, le complément payé en ligne et le reste à recevoir sur place. Sans complément en ligne, « Annuler et recréditer le bon » annule le rendez-vous et restitue une seule fois le montant utilisé. Avec un complément payé en ligne, le remboursement Stripe vérifié précède l’annulation et la restitution du bon. Un bon déjà utilisé ou réservé ne peut pas être remboursé depuis l’écran d’achat ; les réservations correspondantes doivent être résolues d’abord. Un remboursement externe du bon ferme les nouvelles utilisations et signale les réservations concernées pour vérification.

Les compteurs de Bons cadeaux intègrent les utilisations confirmées. Le solde disponible exclut aussi les montants réservés pendant un paiement. Un rendez-vous annulé n’est plus compté comme une utilisation. La validité initiale du bon est conservée.

## Portée et déploiement

Le parcours reste en **TEST**, sous `NAITEA_GIFT_REDEMPTION_TEST_ENABLED`, le réglage privé `naitea_gift_redeem_private.settings.enabled` et les autorisations existantes du testeur. Le parent utilise l’adresse de connexion confirmée de la professionnelle pour ces essais. Les rendez-vous portent `is_test=true` et occupent réellement leur créneau dans son agenda. Aucun paiement réel ni abonnement Naïtea n’est activé.

La migration laisse le réglage privé désactivé jusqu’au déploiement du code compatible. Les tables ont RLS et aucun accès direct pour les rôles applicatifs. Les lectures avec code et la préparation sont réservées au serveur ; l’annulation professionnelle passe par une session, une appartenance active et une vérification du propriétaire.

Validation : tests SQL/HTTP, reprise et remboursement, montants exacts, portée du bon, tarif ou solde modifié, expiration, isolation des comptes et annulation idempotente. PostgreSQL 17 vérifie aussi deux réservations concurrentes d’un même bon. Le navigateur vérifie les quatre parcours (montant libre couvert, accompagnement pré-sélectionné, complément sur place et complément en ligne) sur 1440, 390 et 320 pixels, sans appel de prestataire réel.
