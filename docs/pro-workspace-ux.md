# Organisation de l’espace professionnel

La passe d’ergonomie porte sur les parcours privés `/pro`. Les pages familles, le moteur de réservation, les contrôles de paiement, les emails et les droits Supabase gardent leurs interfaces et règles existantes.

## Problèmes traités

- La page Rendez-vous empilait l’agenda, le formulaire de saisie, les horaires récurrents, leur édition et les absences.
- Les cartes d’ateliers présentaient la publication, les inscriptions, le partage, les rappels et l’annulation au même niveau, sans recherche ni filtre.
- Le calendrier des rendez-vous ne proposait qu’une semaine et développait toutes les coordonnées et actions dans chaque case.
- Certains textes annonçaient encore des fonctions « à raccorder » alors que le pilote de réservation les utilise déjà.
- L’agenda n’avait pas d’accès direct dans la navigation mobile.

## Parcours retenus

**Agenda** : vues mois, semaine et jour, filtre par type d’événement, navigation par date, annulations masquées par défaut. Les paiements en attente restent visibles. Les détails, actions de synchronisation et conditions d’annulation existantes sont accessibles en sélectionnant un événement. La création manuelle s’ouvre à la demande et utilise toujours les créneaux vérifiés par le serveur.

**Disponibilités** : horaires hebdomadaires par accompagnement et modalités possibles. Le formulaire n’apparaît qu’à l’ajout ou la modification d’une plage. Les sélections lundi-vendredi, tous les jours et aucun complètent la sélection individuelle des jours.

**Absences** : blocage d’une journée ou d’une période, séparé des horaires habituels. Les rendez-vous existants restent conservés.

**Ateliers** : recherche sur titre, catégorie et lieu, filtres À venir / Brouillons / Passés / Annulés / Tous, tri chronologique et pagination de 12 cartes sur les données chargées. Les inscriptions, la modification d’un brouillon et le partage sont prioritaires. Les autres actions restent dans un menu dépliable. Le formulaire regroupe informations, lieu, tarifs et présentation sans changer ses noms de champs ni sa validation.

**Vue d’ensemble** : accès direct à l’agenda et indicateurs d’ateliers effectivement calculés, à la place des grands compteurs indisponibles. Les données fictives restent séparées des objets privés.

## Architecture et performances

- `pro-appointments.js` possède le calendrier et le formulaire manuel. Les périodes restent limitées aux 42 jours acceptés par `naitea_my_agenda`, en heure de Paris.
- `pro-services.js` organise les trois rubriques et détruit explicitement le calendrier lors d’un changement d’écran ou de compte.
- Un cache en mémoire de six périodes, valable 30 secondes, évite les relectures rapprochées. Un filtre de type ne déclenche aucune requête. L’actualisation manuelle force une lecture ; une actualisation automatique est possible chaque minute si la page est visible et sans saisie en cours.
- Le calendrier invalide ses réponses tardives à sa destruction et après un changement de compte. Aucune donnée de famille n’est ajoutée au stockage local.
- Les formulaires privés modifiés demandent confirmation avant une navigation vers une autre rubrique.
- `pro-workspace.css` cible uniquement les composants concernés. Le raccordement reste dans la compilation Cloudflare, sans dépendance supplémentaire.

## Validation

Les tests unitaires couvrent les périodes, les fins de mois, les dates de Paris autour des changements d’heure, la recherche sans accents et les statuts des ateliers et rendez-vous. Le scénario navigateur `tests/browser-workspace-ux.cjs` utilise exclusivement un SDK et des API simulés sur un serveur local. Il couvre ordinateur et mobile, la création manuelle, l’édition d’un brouillon avec conservation du tarif par duo et du mode de paiement, la synchronisation d’un paiement en attente, la sélection de plusieurs jours, les formulaires non enregistrés et une réponse tardive après changement de compte.

Aucune migration, modification de clé Stripe, transaction ou réservation réelle n’est nécessaire pour cette passe. Les limites du pilote de paiement et d’email restent applicables.
