# Cartographie des données et flux

Laureen DEMAN / EI KIDIGITAL est responsable des traitements propres de Naïtea. Chaque professionnelle détermine les finalités de sa relation avec les familles ; Naïtea traite les données métier pour son compte, selon un DPA à valider. Une responsabilité conjointe éventuelle doit être analysée pour tout nouveau produit qui déterminerait des finalités communes ; elle n’est pas présumée.

| Ensemble | Données et finalité | Base proposée / responsable | Destinataires / stockage |
|---|---|---|---|
| Compte professionnel | Nom, activité, email confirmé, session, MFA, admission, contrats | Contrat ; sécurité sur intérêt légitime et obligations propres / KIDIGITAL | Auth Supabase, DB UE ; support habilité |
| Fiche publique | Nom professionnel, métier, ville, présentation, photo, coordonnées choisies, slug | Service de publication demandé / pro et KIDIGITAL selon finalité | Public sur naitea.fr ; photo privée rendue publique explicitement |
| Ateliers / accompagnements | Titre, texte, tarif, modalités, lieu, capacité, horaires | Organisation et contrat / professionnelle | Compte isolé ; projection publique des offres publiées |
| Familles | Prénom/nom, email, téléphone ; coparent/enfant facultatifs ; indications logistiques contrôlées | Précontrat/contrat, autre base à justifier pour un prospect / professionnelle | DB et CRM de cette professionnelle ; aucun accès d’une autre pro |
| Réservations | Offre, date, place, statut, prix, preuve de conditions et notice | Exécution demandée, preuve / professionnelle | DB, email Brevo, support exceptionnel |
| Adresse | Domicile pour visite, facturation si nécessaire | Contrat / obligation applicable | Professionnelle, DB, facture si émise ; non publiée |
| Paiement | Identifiants opaques, montant, statut, coordonnées strictement nécessaires | Paiement et obligations / rôles Stripe à analyser | Stripe ; DB pour références ; aucune carte bancaire dans Naïtea |
| Factures | Identité/adresse nécessaires, lignes, dates, numéro, montant | Obligations comptables et contrat | DB/archives ; documents TEST actuels séparés des factures légales |
| Google Agenda / Meet | Tokens chiffrés, agenda applicatif, titre public d’offre, horaires, ID opaque, lien Meet | Instruction d’intégration de la pro ; rôles Google à valider | Google ; import de seuls intervalles occupés, sans titres personnels ou invités |
| WhatsApp visio | Lien vidéo privé, rendez-vous associé, date d’expiration ; compte et appel chez WhatsApp | Organisation du rendez-vous à la demande ; rôle du fournisseur selon le compte | Stock privé Naïtea, email Brevo, calendrier Google si connecté ; pas d’API Business ni d’import des messages |
| IA rédaction | Titre/catégorie/publics publics, suggestion relue | Fonction demandée ; qualification/base à valider | Cloudflare Workers AI ; aucune lecture CRM, pas d’email/nom famille, ni description clinique |
| Droits / preuves | Identifiant de demande, type, délai, email vérifié, décision, référence de réponse, hash de document | Obligation légale et défense des droits | Schéma privé ; vue admin minimisée ; sessions et liens hachés |
| Cookies / sécurité | Session et préférences nécessaires, IP pour Turnstile/rate-limit transitoire, journaux minimisés | Nécessité technique / intérêt légitime ; exemption à examiner | Navigateur, Cloudflare, Supabase ; pas de traceur facultatif actif constaté |
| Support | Email de demande, références, habilitation motivée | Assistance, obligations / KIDIGITAL et instructions pro | IONOS, compte fondatrice MFA, audit sans valeurs de dossier |
| Sauvegardes | Archives DB/objets/config chiffrées, empreintes, tests de restauration | Continuité / instructions | GitHub privé, clé de récupération hors GitHub, copies ordinateur et Drive personnel, dont copies lisibles déclarées, à sécuriser |

## Collecte et export

Les formulaires de réservation imposent les coordonnées nécessaires, les adresses seulement selon la modalité, et séparent conditions d’annulation, lecture de la notice et choix commerciaux. Les imports sont lus localement dans un Worker jetable ; notes, enfants et coparent ne sont pas proposés dans le mapping RGPD. Les chemins historiques d’import restent limités aux contacts de test tant qu’ils ne sont pas habilités pour le réel. Ne pas importer une base familiale réelle pour les vérifier.

La copie automatique famille couvre le contact vérifié, les réservations liées et leurs liens de visio privés, sans les données des autres participants ni les notes historiques. Un complément peut être dû après examen d’autorité parentale et de droits des tiers. La réversibilité pro couvre les données métier bornées ; configuration, photos, éléments historiques écartés et prestataires externes exigent un complément. Les limites sont explicites, sans clôture automatique du droit.

## Enfants et santé indirecte

Un prénom d’enfant, son âge et un lien avec un atelier peuvent constituer des données personnelles et révéler indirectement un état de santé. La mention « non médical » ne fait pas disparaître le risque. Une photo, un intitulé précis, un historique de rendez-vous ou un email transmis à une mauvaise personne peuvent suffire. Les données médicales, questionnaires, pièces patient, diagnostics et usages entrant dans L1111-8 restent hors périmètre et fermés jusqu’à analyse et hébergement adaptés.

Les exports de visio ne comprennent ni le stock de liens non attribués, ni les tokens OAuth, ni les liens d’un autre tenant. Le retrait local d’un lien ne supprime pas sa copie dans un email livré ou dans Google/WhatsApp ; la procédure de droits conserve cet examen externe.
