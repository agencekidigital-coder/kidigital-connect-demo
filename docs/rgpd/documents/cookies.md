# Cookies, stockage local et préférences

Version du 7 décembre 2026.

## Fonctionnement nécessaire
La session professionnelle et les mécanismes de sécurité nécessitent des données techniques, dont le stockage de session du navigateur. Les brouillons locaux servent à ne pas perdre une saisie et ne doivent pas contenir de dossiers de familles. Turnstile protège les formulaires publics contre les abus. Son usage dans Naïtea sert la sécurité des formulaires ; il n’active pas de ciblage publicitaire.

## État constaté
Aucun traceur facultatif analytics ou publicitaire actif n’a été constaté dans le périmètre audité. Les catégories facultatives restent désactivées. L’absence de bandeau de choix publicitaire n’autorise pas l’ajout d’un outil facultatif sans mécanisme préalable de choix. Le SDK professionnel chargé depuis jsDelivr implique une requête technique au distributeur, ce qui doit être indiqué même sans cookie publicitaire.

## En cas d’ajout futur
Le refus doit être aussi accessible que l’acceptation, sans case précochée. Les scripts facultatifs doivent rester bloqués avant un choix positif, et après son retrait. Un choix doit être spécifique, daté, prouvable et renouvelé selon la politique justifiée. Le paramétrage du navigateur ne remplace pas ce mécanisme. Aucun outil Meta ou analytics ne doit recevoir d’information familiale ou sensible.

Le choix local de confidentialité utilise la clé naitea-consent-v1, avec une durée de validité maximale de 180 jours ; les catégories analytics et publicité restent désactivées. Le stockage de session professionnelle est géré par la bibliothèque Supabase selon la session du compte et sa révocation. L’identifiant d’onglet naitea:profile-tab reste dans le stockage de session. Les brouillons de fiche sont isolés par compte et onglet, puis nettoyés selon leur date de validité. Le cookie sécurisé de connexion à Google Agenda est HttpOnly, SameSite=Lax et limité à dix minutes pour terminer le parcours OAuth. Le portail famille ne conserve pas son secret de droits dans le stockage local du navigateur. Les informations nécessaires au contrôle anti-abus sont traitées selon la configuration de sécurité de Cloudflare.
Contact : contact@naitea.fr.
