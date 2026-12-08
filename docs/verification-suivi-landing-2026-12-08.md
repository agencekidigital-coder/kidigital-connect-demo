# Vérification du suivi de la landing — 8 décembre 2026

Vérification directe de `https://naitea.fr/`, dans un navigateur neuf, sans compte ni formulaire rempli. Les fichiers de suivi sont déjà publiés. Aucun redéploiement ni ajout de balise n’a été nécessaire.

| Contrôle | Résultat observé |
| --- | --- |
| Avant le choix de confidentialité | Aucune requête Google ou Microsoft |
| Après « Tout accepter » | Conteneur `GTM-W6W9FDNS` chargé, HTTP 200 |
| Analytics | Événement `page_view` envoyé pour `G-SQR4PKSBR8`, réponse HTTP 204 du collecteur |
| Clarity | Projet `zov01du57y` et script chargés, HTTP 200 ; deux envois au collecteur, HTTP 204 |
| Console et politique de sécurité | Aucun blocage CSP ni erreur JavaScript observé |
| Publicité et données fournies par les utilisateurs | Stockages publicitaires et données utilisateur refusés dans le consentement transmis |

Le collecteur Analytics a répondu 204 ; Chromium a également signalé l’annulation de la lecture de cette réponse sans contenu (`ERR_ABORTED`). La requête a bien été envoyée et la réponse du collecteur observée. Cela ne permet pas de confirmer l’affichage dans une interface d’administration Analytics à laquelle ce test n’accède pas.

L’écran d’installation peut rester présent côté Clarity. La capture de la fondatrice indiquait déjà une personne en ligne. Pour vérifier visuellement : ouvrir directement la landing dans une fenêtre privée, autoriser l’outil concerné via les préférences cookies, puis consulter Analytics → Rapports → Temps réel, ou Clarity → Tableau de bord / Enregistrements. Les pages de compte et de réservation et les aperçus ne portent pas ces outils. Les bloqueurs de suivi peuvent empêcher leur chargement. Les tableaux de bord ordinaires ont un délai de traitement distinct du temps réel.

Le test ne conserve ni identifiant de visiteur, ni cookie, ni charge d’enregistrement Clarity dans le dépôt. La visite technique de vérification peut apparaître dans les statistiques autorisées.
