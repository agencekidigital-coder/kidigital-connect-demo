# Google Agenda pour la bêta Naïtea

Implémentation : 3 décembre 2026. Laureen confirme le 4 décembre 2026 la configuration du projet Google Cloud, du client OAuth, des deux scopes et des utilisateurs de test, puis l’ajout des trois secrets de production Cloudflare. Après correction du rejet des paramètres supplémentaires de réponse OAuth, elle confirme la connexion Google réelle ; les métadonnées serveur confirment son enregistrement. La première synchronisation échoue avant la sauvegarde des disponibilités, sans erreur des appels en base. La lecture annuelle unique est remplacée par des fenêtres de 30 jours ; la réussite de la synchronisation réelle reste à confirmer. Les essais automatisés utilisent exclusivement des fournisseurs simulés, sans connexion Google réelle, email ni invitation de famille.

## Parcours professionnel

Dans Agenda, « Google Agenda » ouvre `/parametres-agenda`. Chaque professionnelle autorise son propre compte. Un calendrier secondaire « Naïtea » contient ses rendez-vous familiaux confirmés et ses ateliers publiés. Les modifications et annulations se font dans Naïtea puis se répercutent dans Google. Le calendrier principal Google fournit uniquement ses plages occupées pour bloquer les nouveaux rendez-vous individuels et la publication d’un atelier en conflit.

Cela ne permet pas de déplacer une réservation familiale en faisant glisser l’événement dans Google. Une indisponibilité ajoutée dans Google ne doit jamais annuler silencieusement une réservation Naïtea existante. Les autres calendriers Google partagés ne sont pas inclus dans cette première version.

Le titre, les horaires et des identifiants techniques sont exportés, sans coordonnées des familles, participants Google, adresse de visite à domicile ni invitation. Les événements personnels restent dans Google ; seuls les intervalles occupés sont stockés. Les événements externes du calendrier Naïtea et ses événements historiques ne sont pas supprimés par la réconciliation. La déconnexion supprime immédiatement les accès chiffrés et les plages occupées en base, en conservant les événements déjà exportés. L’utilisatrice peut aussi révoquer l’autorisation dans son compte Google.

La préparation serveur est répartie en trois migrations successives : fondation privée, synchronisation serveur et blocage des disponibilités. Elles reprennent exactement le SQL déjà testé, en étapes plus courtes pour fiabiliser son application distante. Les trois migrations ont été appliquées le 4 décembre 2026 : `20261204084048` (fondation), `20261204084321` (synchronisation), `20261204084355` (disponibilités). Les métadonnées confirment les tables privées protégées, les appels serveur réservés et l’absence de connexion Google. Le drapeau Google est activé dans la configuration de production après confirmation des trois secrets par Laureen. Les prévisualisations gardent le drapeau désactivé. L’activation réelle exige toujours une configuration complète, une session professionnelle autorisée et le consentement Google de chaque professionnelle.

## Configuration externe

Utiliser le compte Google Cloud de la propriétaire du service. Aucun accès Google de l’assistante ou compte de service ne doit servir d’agenda partagé aux professionnelles.

1. Dans `https://console.cloud.google.com/`, sélectionner ou créer un projet Naïtea. Activer **Google Calendar API**. Conserver le niveau Standard gratuit ; aucun compte de facturation ni carte bancaire n’est nécessaire pour commencer dans ce niveau.
2. Configurer Google Auth Platform : application Naïtea, public externe, site `https://naitea.fr`, confidentialité `https://naitea.fr/confidentialite`, contact de support approprié. Ajouter `naitea.fr` aux domaines autorisés ; valider sa propriété si Google le demande. Ne pas modifier les MX/DKIM de la messagerie.
3. Ajouter uniquement ces deux scopes :
   - `https://www.googleapis.com/auth/calendar.app.created`
   - `https://www.googleapis.com/auth/calendar.freebusy`
4. En mode Testing, ajouter les comptes **Google** qui serviront aux essais comme utilisateurs de test. L’adresse Google d’une professionnelle peut être différente de son adresse de connexion Naïtea.
5. Créer un client OAuth **Application Web** et déclarer exactement cette URI de redirection : `https://naitea.fr/api/google-calendar/callback`. Aucun joker, URI de prévisualisation ou ancien domaine Vercel.
6. Dans Cloudflare → Workers & Pages → naitea-beta → Production → Variables et secrets, ajouter directement :
   - `GOOGLE_CALENDAR_CLIENT_ID` : **Secret**, identifiant du client Web. Ce stockage conserve la valeur lors des déploiements, même si cet identifiant n’est pas confidentiel.
   - `GOOGLE_CALENDAR_CLIENT_SECRET` : **Secret**, jamais dans GitHub ou le navigateur.
   - `GOOGLE_CALENDAR_ENCRYPTION_KEY` : **Secret**, clé aléatoire de 32 octets encodée en base64url sans remplissage, soit 43 caractères. La générer localement ou avec un gestionnaire sûr et la conserver dans le gestionnaire de mots de passe. Ne pas la partager dans une conversation.
7. Une fois la migration Google confirmée en base et les paramètres vérifiés, activer `NAITEA_GOOGLE_CALENDAR_ENABLED=true` en Production puis publier ces réglages. Le réglage de production est versionné dans `wrangler.jsonc` afin de conserver l’activation lors des publications suivantes ; les secrets restent uniquement dans Cloudflare et le gestionnaire de mots de passe. Le code calcule `googleCalendarConfigured` ; aucune valeur de clé ou jeton n’apparaît dans `/api/deployment` ou l’API de statut.

Une commande possible sur le Mac de Laureen, qui copie la clé directement dans son presse-papiers sans l’afficher :

```sh
openssl rand -base64 32 | tr '/+' '_-' | tr -d '=\n' | pbcopy
```

Le mode Google Testing entraîne généralement l’expiration des autorisations au bout de sept jours pour ces scopes : prévoir une reconnexion pendant la bêta. Une mise à disposition publique peut nécessiter la publication et la vérification OAuth par Google. Ne pas promettre une validation instantanée. La synchronisation reste indisponible tant que ces réglages externes et la première autorisation ne sont pas vérifiés.

## Garanties techniques et limites

- Vérification Supabase de la session et des droits de la cohorte avant chaque action. Les callbacks vérifient une demande serveur liée à une session encore valide.
- OAuth avec state aléatoire, PKCE S256, cookie HttpOnly/Secure/SameSite=Lax, expiration de dix minutes, consommation unique et limite de cinq démarrages en quinze minutes.
- Les paramètres supplémentaires de réponse Google sont ignorés, sans pouvoir modifier le compte, les scopes demandés ou les destinations serveur. Les paramètres utilisés ne peuvent pas être répétés ou ambigus ; un émetteur `iss` explicite doit être `https://accounts.google.com`. Le retour d’échec contient uniquement une catégorie fixe, jamais les paramètres Google, les erreurs fournisseur brutes, les codes d’autorisation ou les jetons. L’interface retire ces paramètres de son adresse dès son chargement.
- Chiffrement AES-GCM des accès et refresh tokens avec contexte propriétaire et usage. Tables privées avec RLS, sans accès direct des rôles navigateur. Aucune clé OAuth dans les fichiers publics.
- Identifiants Google déterministes et contrôle de propriété avant mise à jour ou suppression. `sendUpdates=none`. Réconciliation limitée à 500 événements et six écritures par passage ; un résultat partiel est repris au passage suivant.
- Les changements acceptés déclenchent une synchronisation en arrière-plan ; le cron existant toutes les cinq minutes reprend un compte par passage. Avec cinq comptes, une reprise peut prendre jusqu’à environ 25 minutes. Le bouton de synchronisation reste disponible. Les simples rafraîchissements des disponibilités ne repoussent pas cette file d’export.
- Les disponibilités sont vérifiées à l’affichage public, puis à nouveau avant la transaction de réservation. La transaction PostgreSQL vérifie le cache sous le verrou du planning. Si une connexion existe et que les plages occupées ne peuvent plus être vérifiées, les nouveaux créneaux concernés restent bloqués. Un compte sans connexion Google garde son fonctionnement habituel.
- La couverture annuelle des disponibilités est lue en 13 fenêtres contiguës d’au plus 30 jours, avec au plus quatre requêtes Google simultanées. Les intervalles qui traversent leurs frontières sont réunis. Le cache n’est remplacé qu’après vérification de toutes les fenêtres ; une erreur ou une réponse partielle conserve l’ancien cache et n’autorise pas des créneaux non vérifiés. Un identifiant résolu par Google pour l’unique agenda principal demandé est accepté sans être stocké. Les erreurs visibles distinguent lecture des disponibilités, sauvegarde, export des événements, autorisation expirée et synchronisation concurrente, sans exposer les réponses Google brutes.
- Google et Naïtea n’ont pas de transaction distribuée : un changement externe exactement simultané ne peut pas offrir une garantie absolue de zéro conflit. Aucune réservation existante n’est déplacée automatiquement pour le résoudre.
- Les trois nouvelles tables utilisent le schéma `naitea_private`, déjà couvert par les sauvegardes. Le chiffrement des archives ne remplace pas la sauvegarde séparée des secrets Google et de la clé de chiffrement dans le gestionnaire de mots de passe.

## Recette réelle après configuration

Avec le compte fondatrice et une prestation fictive : connecter son propre Google, synchroniser, vérifier le calendrier secondaire ; ajouter une indisponibilité future dans l’agenda principal et vérifier la disparition des horaires qui la chevauchent sur la réservation publique. Retirer cette indisponibilité et vérifier la réapparition des horaires. Réserver puis annuler depuis Naïtea et contrôler le reflet dans Google, sans invitation envoyée à une famille. Les outils n’ont effectué aucune de ces actions réelles.

## Références

- https://developers.google.com/workspace/guides/quota-usage-tiers
- https://developers.google.com/workspace/calendar/api/auth
- https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query
- https://developers.google.com/workspace/calendar/api/v3/reference/calendars/insert
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2
