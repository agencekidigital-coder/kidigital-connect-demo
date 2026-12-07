# Acquisition et Marketing

Les corrections IndexNow et du référentiel commercial sont dans la [PR #15](https://github.com/agencekidigital-coder/kidigital-connect-demo/pull/15). Cette branche ne contient que le lot Acquisition et Marketing. Les deux indicateurs d’activation restent absents de la configuration de production.

La fondatrice accède au tableau agrégé après contrôle de la session et de la MFA. « Nouveaux contacts Brevo confirmés » compte les créations HTTP 201 consenties. Un HTTP 204 ne permet pas de confirmer une nouvelle adhésion d’un contact existant. Les filtres, l’export et le tableau présentent ce périmètre.

## Recette Brevo isolée

Créer un espace ou un compte de recette Brevo avec une clé dédiée, une liste vide et aucune automatisation reliée à la production. Utiliser uniquement des alias contrôlés pour la recette. Préparer un alias absent, un contact présent hors liste, et un contact préinscrit. Confirmer l’état initial et final des adhésions via l’API de la liste, séparément des réponses HTTP.

| Cas | Procédure et résultat attendu |
| --- | --- |
| Nouveau contact | Soumettre avec consentement. Vérifier la création, l’adhésion et un incrément HTTP 201. |
| Contact existant hors liste | Soumettre avec consentement. Vérifier l’adhésion effective. Relever le code HTTP et confirmer que le compteur provisoire n’augmente pas sur 204. |
| Déjà inscrit | Ressoumettre. Confirmer que l’état d’adhésion reste identique et que le compteur reste stable. |
| Soumissions simultanées | Envoyer deux demandes parallèles sur un alias absent, puis sur un alias existant hors liste. Comparer les deux réponses, l’état final et les agrégats. Chaque nouvelle adhésion effective doit correspondre à un seul changement. |
| Consentement refusé | Soumettre sans cocher la mesure. Confirmer l’inscription et l’absence d’incrément. |
| Erreurs et délais | Simuler 4xx, 429, 5xx, délai dépassé avant traitement et délai dépassé après écriture avec un proxy de recette. Vérifier l’absence de faux succès côté mesure, le comportement de la nouvelle tentative et l’état final du contact. |

Le relevé de recette utilise les codes HTTP, horodatages et variations d’agrégats, sans adresses dans les rapports ou journaux statistiques. Détruire les alias de test et la liste à la clôture selon les règles de recette. Valider séparément la version de notice, le libellé et la preuve du choix de consentement avant toute activation de l’attribution et de sa rétention. Conserver le libellé « Nouveaux contacts Brevo confirmés » jusqu’à validation d’un indicateur exhaustif.

## Recette Brevo à préparer par la titulaire du compte

1. Dans un compte ou sous-compte Brevo réservé à la recette, ouvrir **CRM → Contacts → Listes**, puis **Créer une liste**. Choisir le dossier de recette et nommer la liste `Naïtéa | RECETTE liste d’attente`. Vérifier que la liste est vide, exclue des segments d’envoi et sans automatisation. Si le seul compte accessible réutilise automatiquement tous les contacts ou toutes les nouvelles listes dans ses scénarios, utiliser un compte réellement isolé.
2. Préparer cinq alias distincts et contrôlés. Si ta messagerie accepte l’adressage avec `+`, utiliser `boite+naitea-nouveau@ton-domaine`, `boite+naitea-existant@ton-domaine`, `boite+naitea-inscrit@ton-domaine`, `boite+naitea-parallele@ton-domaine` et `boite+naitea-refus@ton-domaine`. Remplacer les exemples par ton domaine de test et vérifier la réception. Sinon créer cinq alias réels de la même boîte. N’utiliser aucune adresse de cliente.
3. Dans les contacts du compte de recette, créer l’alias **existant** dans une liste témoin distincte. Inscrire **inscrit** à la liste de recette. Laisser **nouveau**, **parallèle** et **refus** absents. Prévoir un second alias pour la concurrence sur un contact existant si le cas **existant** a déjà été joué.
4. Relever l’ID numérique de la liste de recette. Dans **Paramètres → Clés SMTP et API → Clés API**, créer une clé depuis le compte dédié. Renseigner cette clé uniquement dans le gestionnaire de secrets de la recette sous `NAITEA_WAITLIST_BREVO_KEY` et l’ID sous `NAITEA_WAITLIST_BREVO_LIST_ID`. Ne communiquer que l’ID, la confirmation que les alias de test sont autorisés et leur canal de partage privé. Ne jamais coller la clé dans le chat.
5. Pour tester la mesure tout en gardant la production désactivée, utiliser une instance de recette isolée avec la liste dédiée et une origine de test contrôlée. Le Worker de la PR limite la mesure au domaine de production. Les cas HTTP et le consentement peuvent être simulés localement en injectant les réponses de recette. Une recette intégrée hors production nécessite un raccord explicite à l’origine de test avant exécution.

## Preuve et notice versionnées

Le libellé et la notice v1 sont dans `server/acquisition.mjs`. Le serveur exige une case cochée et la version de notice attendue. Uniquement après un HTTP 201 Brevo, une transaction écrit la preuve et incrémente l’agrégat. La preuve contient un HMAC d’adresse normalisée, la version de notice et la date serveur. La clé de 32 octets est dédiée à la finalité, conservée dans un secret Worker et nécessaire pour activer le formulaire de mesure. Le HMAC est une donnée pseudonymisée. La preuve est privée, séparée des statistiques et sans adresse en clair ni données de navigation. Un rejeu pour le même sujet et la même version ne réincrémente pas. Les refus et les inscriptions sans version attendue n’empêchent pas l’inscription à Brevo.

Pour une demande de droits, l’équipe habilitée vérifie la demande par le canal habituel, calcule le HMAC hors ligne à partir de l’adresse normalisée et avec la version de clé appropriée, puis recherche ou efface la preuve dans Supabase via le rôle d’administration. Les agrégats déjà dissociés ne sont pas reliés au HMAC. Le retrait laisse la liste d’attente intacte. Tester ce parcours en recette avant activation, avec contrôles d’accès et destruction des preuves fictives. Archiver chaque texte de notice avec sa version. Prévoir la gestion des clés antérieures lors d’une rotation et limiter la conservation des preuves à 400 jours, sous réserve de validation de la notice et de la durée.
