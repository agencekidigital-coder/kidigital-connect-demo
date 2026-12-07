# Conservation, effacement et réversibilité

Les règles familles (douze mois sans activité) et sauvegardes (sept jours maximum) sont confirmées par Laureen le 7 décembre 2026. Les purges automatiques ne sont pas activées en production. Aucun effacement de données réelles autorisé par le simple déploiement. L’exploitante et les professionnelles doivent justifier les durées ; les valeurs techniques ne remplacent pas cette décision.

| Données | Règle préparée / proposition | Limite et validation |
|---|---|---|
| Fiche famille sans activité | Défaut 365 jours, configurable 30–1095 ; dernière modification ou dernier rendez-vous/atelier | Justifier finalité, prospect/client, règles spécifiques ; réservations futures, litiges et finance empêchent l’auto-effacement |
| Liens de vérification | Secret haché ; utilisable 2 jours, usage unique | Métadonnées de demande distinctes ; anti-abus borné |
| Session portail famille | Secret haché, 15 minutes, lié à une demande et à un responsable | Pas de token dans URL de requête ni stockage local ; fermeture/retrait invalide la session |
| Préparation technique des emails | Proposition 30 jours pour les files terminées existantes | Délivrabilité et conservation côté Brevo à vérifier |
| Coordonnées d’un dossier de droits clôturé | Réduction après technical_days (défaut 30) si notifications acceptées | Une remise à Brevo ne prouve pas la réception finale ; vérifier les échecs et traiter hors ligne si nécessaire |
| Demandes non vérifiées | Nettoyage borné après technical_days + 15 (défaut 45 jours) | Distinguer abus et demande légitime à accompagner |
| Preuves de droits | Paramètre requests_days 1095 par défaut, plage 365–1826 proposée | Nettoyage des preuves liées, contentieux et consentements à valider ; ne pas promettre une suppression déjà automatisée partout |
| Journal RGPD | Défaut 365 jours, plage 90–1095 ; purge par lots de 100 | Accès restreint, sans coordonnées ni contenu du dossier |
| Preuves de contrats et consentements | Document, empreinte, identifiant, date, retrait | Durée finale et règles probatoires à valider ; aucune destruction automatique des versions publiées |
| Factures comptables réelles | Archivage légal isolé selon obligations applicables | Généralement 10 ans pour documents comptables à vérifier avec le conseil ; les factures TEST actuelles ne deviennent pas légalement obligatoires du seul fait de leur nom |
| Sauvegardes | Artifacts GitHub configurés 7 jours ; durée maximale de 7 jours confirmée aussi pour les copies téléchargées | Déterminer le maximum toutes copies comprises avant d’activer l’effacement ; intégrations Auth/Storage et snapshots fournisseur à inclure |
| Marqueur de non-restauration | backup_max_days + 30 jours après effacement | Appliquer les marqueurs avant réouverture d’une restauration ; identifiant pseudonyme, pas une anonymisation irréversible |

## Mécanisme préparé

La maintenance fonctionne d’abord en simulation. Un lancement destructif exige les flags serveur et DB, une durée maximale des sauvegardes renseignée et une validation datée de leur politique. Les lots de familles sont plafonnés à 25 ; les nettoyages techniques et de journaux sont bornés. Les candidats sont revérifiés dans une transaction avec verrouillage de la fiche. Les gels juridiques ont une raison prédéfinie, un auteur et une date de revue ; leur expiration ne lève pas automatiquement la conservation.

Un effacement opérationnel retire ou remplace les coordonnées des fiches/réservations concernées et supprime l’adresse de facturation opérationnelle. Il conserve les identifiants, preuves limitées et marqueurs nécessaires : c’est une pseudonymisation des liens résiduels, pas une anonymisation garantie. Aucune facture ni référence Stripe n’est modifiée automatiquement. Les dossiers financiers et cas complexes restent ouverts pour un examen, y compris les données chez les prestataires.

## Fin de contrat

Proposer à la professionnelle un choix écrit de restitution ou effacement, une copie lisible et structurée, et un complément sécurisé pour les volumes, fichiers/photos, historiques écartés et systèmes externes. Le libre-service a des bornes explicites (2000 familles, 5000 rendez-vous/inscriptions dans l’export métier) ; un dépassement refuse l’export au lieu de le tronquer silencieusement. La fiche CRM affiche au plus 500 contacts et le précise. Tester le téléchargement puis convenir d’un délai de clôture et des archives légalement conservées.

Les documents et empreintes publiés sont conservés sans réécriture afin de prouver l’acceptation d’une version. Leur politique d’archivage probatoire et de réduction des liens personnels doit être arrêtée avant toute purge de preuve. Le paramètre de durée de preuve n’est pas, à lui seul, une preuve d’exécution.

## Liens de visio et copies téléchargées

La migration de préparation `20261206203419_privacy_conference_links` ajoute les liens attribués aux exports isolés et à l’effacement opérationnel supervisé. La maintenance propose le retrait des liens de rendez-vous terminés et des liens WhatsApp expirés après le délai technique (30 jours par défaut), par lots de 100. Les gels juridiques et rendez-vous futurs sont préservés ; la simulation ne modifie rien. Les flags de purge et la preuve de politique des sauvegardes restent obligatoires.

Après retrait d’un lien WhatsApp, le lien brut et son association au rendez-vous sont supprimés ; une empreinte technique anti-réutilisation demeure dans le stock privé pour empêcher qu’un ancien lien soit réattribué. Elle ne contient pas l’identité de la famille et n’est pas incluse dans l’export famille. Sa finalité est la sécurité des rendez-vous ; sa conservation suit celle du compte professionnel, avec revue lors de sa clôture. Ce résidu n’est pas présenté comme une anonymisation générale du dossier. Les copies déjà transmises par email et calendrier relèvent d’un examen distinct.

Les copies lisibles sur ordinateur et Drive personnel ont été confirmées par Laureen. Leur remplacement, les versions/corbeilles et leur durée maximale restent à traiter selon SECURISER_SAUVEGARDES.md. La rotation de 7 jours pour les téléchargements est confirmée par Laureen le 7 décembre ; son exécution sur le poste/Drive n’a pas été contrôlée directement par ce chantier. Le délai des marqueurs anti-restauration ne peut pas être fixé à partir des seuls 7 jours d’artifacts GitHub.
