# Prestataires, rôles et transferts

Inventaire technique du 6 décembre 2026, à rapprocher des contrats du compte KIDIGITAL. Une URL publique de DPA ne prouve pas sa conclusion ni son applicabilité au plan utilisé. Ne pas recopier une certification d’un prestataire comme certification de Naïtea.

| Prestataire observé | Service et données | Localisation vérifiée / réserves | Pièces et décisions manquantes |
|---|---|---|---|
| Supabase | Auth, base, fichiers privés ; données pros/familles | Projet actif en eu-central-1, Francfort ; accès de support/transferts non déduits de la région | Conditions et DPA incorporé applicables au compte, sous-traitants, SCC/TIA si nécessaires, rétention/backups et suppression, plan et protection des mots de passe |
| Cloudflare | Worker, assets, Turnstile, limitation anti-abus ; IA rédaction si activée | Distribution et traitement mondiaux possibles ; aucune résidence exclusivement UE prouvée | DPA, sous-traitants, accès/journaux, garanties transfert, engagements Workers AI sans entraînement consultés ; options de logs/cache et contrat du compte à rapprocher |
| Brevo | Emails transactionnels et liens de droits | Destinations/rétentions du compte et sous-traitants à vérifier | DPA, règles de rétention des logs et aperçus ; pas de règle de compte constatée, droits des clés transactionnel/contacts, délivrabilité et procédure suppression |
| GitHub | Code public sans secrets ; dépôt privé d’archives chiffrées | Workflows et artifacts privés ; retention des artifacts 7 jours configurée | DPA, accès compte et runners, durée des copies téléchargées, offre et DPA applicables, correctif de couverture RGPD en PR privée n° 1 |
| IONOS | Domaine, boîte de support contact@naitea.fr | Mail du compte et garanties à vérifier | Date du contrat : accord intégré depuis le 19 juillet 2022 pour les nouveaux contrats ; durées emails, accès, sauvegardes et récupération |
| Google | OAuth, Agenda et Meet | Calendrier de la pro ; compte personnel ou Workspace : termes/rôles à déterminer | Conditions et DPA applicables au type de compte, transfert, rétention, révocation, consentement OAuth en production et validation de l’app |
| Drive personnel | Copies téléchargées de l’exploitante, dont copies lisibles déclarées | Compte personnel confirmé le 6 décembre ; protections/partages non contrôlés | Remplacer les copies lisibles après récupération vérifiée ; durée et contrat à qualifier ; ne pas présumer un DPA Workspace |
| WhatsApp | Liens vidéo privés attribués, emails et calendrier ; appel chez WhatsApp | Pas d’API Business ni d’import des messages ; conditions EEE et Business distinctes | Type d’usage de la pro, information famille, alternative, droits et transferts ; export/effacement des liens intégré en staging local |
| Stripe | Connect, transactions et documents de test ; cible paiements réels | Rôles variables (sous-traitant et/ou responsable propre) selon service | Contrats Connect et paiements LIVE, DPA/conditions, garanties transfert, identifiants de comptes et effacement coordonné ; ne pas activer LIVE par cette migration |
| jsDelivr | SDK professionnel Supabase épinglé, requête CDN | Requête réseau technique exposant des métadonnées de connexion | Conditions et rôle, inventaire de requêtes ; envisager hébergement local sans casser le SDK et les tests |

## Sauvegardes examinées en lecture

Dépôt privé `agencekidigital-coder/naitea-backups`. Workflows quotidiens DB 02:17 UTC, objets 02:37 UTC, configuration 02:57 UTC, conditionnés au dépôt privé et à des prérequis. Les artifacts publiés sont des archives chiffrées GPG et empreintes ; retention configurée à 7 jours. Les actions et la CLI sont épinglées ; la clé de déchiffrement n’est pas placée dans GitHub.

Les cycles planifiés des 4, 5 et 6 décembre ont réussi pour la base, les objets et la configuration. Les artifacts du 6 décembre sont présents, avec expiration au 13 décembre. La recette synthétique du 6 décembre réussit 107 contrôles sur PostgreSQL 17, fichiers et configuration, plus 605 contrôles des prérequis ; aucune archive réelle n’a été exportée.

Les rapports techniques du dépôt attestent un essai isolé de restauration SQL du 1er décembre : 70 tables, 77 relations, 19 contrôles. Un rapport distinct vérifie le déchiffrement et les empreintes de six objets privés, sans les réimporter chez le prestataire. Les services Auth/Storage complets et une reprise métier de bout en bout n’ont pas été validés par ces seuls essais. Ce chantier n’a pas restauré de données réelles dans l’environnement de développement.

Le correctif du backup reconnaît `naitea_privacy_private` lorsqu’il existe, conserve les schémas déjà obligatoires et bloque les changements de périmètre pendant l’export. La [PR privée n° 1](https://github.com/agencekidigital-coder/naitea-backups/pull/1) est en brouillon, sans modification de la branche principale. La durée maximale des copies ordinateur/Drive reste à fixer : les purges restent désactivées. Voir [les preuves prestataires](PREUVES_PRESTATAIRES.md) et [la procédure pour les copies lisibles](SECURISER_SAUVEGARDES.md).

## Dossier de transfert à compléter

Pour chaque flux hors EEE ou accès distant : pays, rôle exact, fondement du chapitre V, clauses applicables, analyse des droits locaux et mesures supplémentaires, responsable de revue, date et preuve. Une sauvegarde chiffrée est une mesure importante ; elle n’efface pas à elle seule toutes les obligations de transfert. Les services facultatifs doivent rester fermés tant que leur usage ne dispose pas des garanties appropriées.

Sources officielles et conditions de compte : [registre des preuves](PREUVES_PRESTATAIRES.md). Une référence publique ne suffit pas à prouver l’applicabilité au compte.
