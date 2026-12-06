# Prestataires, rôles et transferts

Inventaire technique du 6 décembre 2026, à rapprocher des contrats du compte KIDIGITAL. Une URL publique de DPA ne prouve pas sa conclusion ni son applicabilité au plan utilisé. Ne pas recopier une certification d’un prestataire comme certification de Naïtea.

| Prestataire observé | Service et données | Localisation vérifiée / réserves | Pièces et décisions manquantes |
|---|---|---|---|
| Supabase | Auth, base, fichiers privés ; données pros/familles | Projet actif en eu-central-1, Francfort ; accès de support/transferts non déduits de la région | DPA du compte, sous-traitants, SCC/TIA si nécessaires, rétention/backups et suppression, plan et protection des mots de passe |
| Cloudflare | Worker, assets, Turnstile, limitation anti-abus ; IA rédaction si activée | Distribution et traitement mondiaux possibles ; aucune résidence exclusivement UE prouvée | DPA, sous-traitants, accès/journaux, garanties transfert, politique IA exacte et absence d’entraînement à confirmer contractuellement |
| Brevo | Emails transactionnels et liens de droits | Destinations/rétentions du compte et sous-traitants à vérifier | DPA, conservation messages/logs, droits de la clé restreinte, délivrabilité et procédure suppression |
| GitHub | Code public sans secrets ; dépôt privé d’archives chiffrées | Workflows et artifacts privés ; retention des artifacts 7 jours configurée | DPA, accès compte et runners, durée des copies téléchargées, preuve de premier cycle planifié, schéma RGPD à sauvegarder |
| IONOS | Domaine, boîte de support contact@naitea.fr | Mail du compte et garanties à vérifier | Contrat/DPA, durées emails, accès, sauvegardes et récupération |
| Google | OAuth, Agenda et Meet | Calendrier de la pro ; compte personnel ou Workspace : termes/rôles à déterminer | Conditions et DPA applicables au type de compte, transfert, rétention, révocation, consentement OAuth en production et validation de l’app |
| Stripe | Connect, transactions et documents de test ; cible paiements réels | Rôles variables (sous-traitant et/ou responsable propre) selon service | Contrats Connect et paiements LIVE, DPA/conditions, garanties transfert, identifiants de comptes et effacement coordonné ; ne pas activer LIVE par cette migration |
| jsDelivr | SDK professionnel Supabase épinglé, requête CDN | Requête réseau technique exposant des métadonnées de connexion | Conditions et rôle, inventaire de requêtes ; envisager hébergement local sans casser le SDK et les tests |

## Sauvegardes examinées en lecture

Dépôt privé `agencekidigital-coder/naitea-backups`. Workflows quotidiens DB 02:17 UTC, objets 02:37 UTC, configuration 02:57 UTC, conditionnés au dépôt privé et à des prérequis. Les artifacts publiés sont des archives chiffrées GPG et empreintes ; retention configurée à 7 jours. Les actions et la CLI sont épinglées ; la clé de déchiffrement n’est pas placée dans GitHub.

Les rapports techniques du dépôt attestent un essai isolé de restauration SQL du 1er décembre : 70 tables, 77 relations, 19 contrôles. Un rapport distinct vérifie le déchiffrement et les empreintes de six objets privés, sans les réimporter chez le prestataire. Les services Auth/Storage complets et une reprise métier de bout en bout n’ont pas été validés par ces seuls essais. Ce chantier n’a pas restauré de données réelles dans l’environnement de développement.

La liste des schémas de `scripts/backup.py` est explicite : ajouter `naitea_privacy_private` et rejouer les contrôles avant d’appliquer les nouvelles migrations. Préparer cette évolution dans le dépôt privé après revue ; aucune mutation distante n’a été exécutée ici. La durée maximale des copies indépendantes téléchargées est encore inconnue : les purges restent désactivées.

## Dossier de transfert à compléter

Pour chaque flux hors EEE ou accès distant : pays, rôle exact, fondement du chapitre V, clauses applicables, analyse des droits locaux et mesures supplémentaires, responsable de revue, date et preuve. Une sauvegarde chiffrée est une mesure importante ; elle n’efface pas à elle seule toutes les obligations de transfert. Les services facultatifs doivent rester fermés tant que leur usage ne dispose pas des garanties appropriées.

Sources prestataires : https://supabase.com/legal/dpa ; https://www.cloudflare.com/cloudflare-customer-dpa/ ; https://www.brevo.com/legal/termsofuse/ ; https://docs.github.com/en/site-policy/privacy-policies/github-data-protection-agreement ; https://stripe.com/legal/dpa . Applicabilité au compte à valider.
