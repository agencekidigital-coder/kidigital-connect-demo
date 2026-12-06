# Rendez-vous en visio WhatsApp

Le choix WhatsApp est disponible dans les accompagnements et les modalités des disponibilités. Le réglage d’une disponibilité existante détermine l’outil du créneau ; vérifier ce réglage lors du changement de l’outil de l’accompagnement. Google Agenda reste une connexion d’agenda, Google Meet et WhatsApp sont des outils de visioconférence distincts.

## Fonctionnement

Dans Agenda → Configurer WhatsApp, la professionnelle ajoute jusqu’à 20 nouveaux liens vidéo par opération, créés le jour même dans son application WhatsApp. Le stock est limité à 100 liens disponibles. Une réservation confirmée reçoit un lien privé distinct, attribué en transaction avant l’email. Un lien consommé n’est jamais remis en stock, même après annulation. La date, l’heure et le fuseau Europe/Paris sont ceux du rendez-vous réservé.

Le lien arrive dans la confirmation et dans le détail du rendez-vous via « Rejoindre WhatsApp ». Avec Google Agenda connecté, il figure dans l’événement privé du calendrier Naïtea. Aucun nom, email ou téléphone familial n’est ajouté à l’événement Google et aucune invitation Google supplémentaire n’est envoyée.

La professionnelle peut ajouter ou remplacer un lien depuis le détail du rendez-vous. Si la confirmation est déjà partie, un email complémentaire idempotent transmet le lien. Le traitement conserve le statut réel d’envoi : un email préparé ne prouve pas sa réception. Le complément est sauté si la confirmation contenait déjà le même lien. Les emails en cours empêchent une modification concurrente du lien.

Une conférence vidéo créée avec l’extension officielle WhatsApp dans l’événement Naïtea est importée à la synchronisation. Un lien préparé ou saisi dans Naïtea reste prioritaire. La synchronisation ne crée pas de Google Meet pour un rendez-vous WhatsApp et ne remplace pas une conférence d’un fournisseur inconnu.

## Limites des liens et du fournisseur

La documentation publique consultée décrit la création par l’application WhatsApp ou par une action dans l’extension officielle Google Workspace. Aucune API officielle de génération de liens WhatsApp utilisable par Naïtea n’a été identifiée. L’installation de l’extension ne garantit pas la création automatique d’une conférence lors d’une insertion par l’API Google Calendar. Aucune automatisation d’une session WhatsApp Web ou API privée n’est utilisée.

WhatsApp indique que les liens inutilisés expirent après 30 jours et peuvent être révoqués par le fournisseur. Naïtea applique une fenêtre prudente de 28 jours à partir de leur ajout, sous réserve qu’ils viennent réellement d’être créés. Cette fenêtre ne vérifie pas leur disponibilité chez WhatsApp et ne garantit pas qu’un lien n’a pas été révoqué. Les rendez-vous plus lointains ou sans stock restent confirmés ; leur lien doit être ajouté plus près de la date. La création automatique de nouveaux liens à partir du compte WhatsApp demeure indisponible.

Le rendez-vous est planifié ; l’appel commence au clic des participantes. Aucune sonnerie automatique ni notification native WhatsApp à heure fixe n’est programmée par Naïtea. Un retrait ou une annulation dans Naïtea ne révoque pas la capacité chez WhatsApp. Activer l’approbation des participantes dans WhatsApp ; cette option n’est ni paramétrable ni vérifiable par Naïtea.

## Confidentialité

Les URL sont des capacités privées : HTTPS, hôte exact `call.whatsapp.com`, chemin `/video/` uniquement, sans requête, fragment, identifiants ou redirection. Les liens de chat `wa.me` et d’appel vocal sont refusés. Aucune URL soumise n’est contactée par le serveur. Les tables et fonctions internes sont inaccessibles aux rôles clients ; les RPC autorisés déduisent le compte de la session et vérifient son accès à la cohorte.

Le stock, les URL attribuées et les états de mail sont à inclure dans les procédures de conservation, restitution et effacement. Aucun enregistrement de conversation ni contenu WhatsApp n’est importé. La notice publique professionnelle et la notice familiale décrivent ce fournisseur et ses conditions. La version familiale du 6 décembre 2026 est enregistrée avec les nouvelles réservations ; un ancien formulaire WhatsApp est refusé avant réservation pour permettre sa relecture. Le dossier RGPD reste en relecture ; cette fonctionnalité n’en constitue pas une validation.

## Installation et vérification

La migration additive `20261206143632_whatsapp_video_appointments.sql` doit être appliquée avant le code client. Elle ne contient aucune URL réelle, n’envoie aucun email et ne déclenche aucun appel. Le code est préparé séparément des migrations du dossier RGPD. La migration a été appliquée sur Supabase le 6 décembre 2026 après autorisation de l’exploitante. La publication du code fait l’objet du lot WhatsApp séparé ; les tests de développement n’ont envoyé aucun email ni déclenché d’appel réel.

Vérifications locales : `npm test`, `node tests/whatsapp-db.cjs`, `npm run build:cloudflare`, `node tests/browser-whatsapp.cjs`, `node tests/browser-google-calendar.cjs` et `npm run check:cloudflare`. Les tests SQL utilisent le véritable moteur de réservation avec des identités fictives ; les fournisseurs des tests navigateur sont interceptés.

Après déploiement autorisé, préparer un lien réel avec approbation, réserver avec une adresse de test appartenant à l’exploitante, vérifier la réception de l’email, l’heure Paris dans les deux agendas et l’accès à l’appel depuis le rendez-vous. Terminer l’appel et annuler le rendez-vous de test. L’interopérabilité réelle de l’extension, la réception et l’appel à deux appareils restent à valider séparément.

Sources officielles consultées le 6 décembre 2026 :

- https://faq.whatsapp.com/456694046556486/
- https://faq.whatsapp.com/1347972457279865/
- https://workspace.google.com/marketplace/app/whatsapp_for_google_workspace/23110099688
- https://developers.google.com/workspace/calendar/api/v3/reference/events
- https://developers.google.com/workspace/add-ons/calendar/conferencing/create-conference
