# Recette de la mise à jour IndexNow et du référentiel commercial

Cette livraison est indépendante de la PR #13 Acquisition et Marketing. Elle ne modifie ni la clé, ni les variables Brevo, ni les pages et ressources ajoutées par la PR #14. Le correctif harmonise les montants de la landing et les états des fonctionnalités. La migration de la PR #13 ne doit pas être rejouée telle quelle après cette livraison. Elle devra être limitée à l’acquisition après réintégration de cette branche.

## Tests réalisés

- Les colonnes, contraintes, RLS et fonctions de la file ont été lues dans le catalogue de production sans lecture de données personnelles. Les trois RPC conservent leurs permissions exécutables par le seul rôle service, hors propriétaire.
- Sur Supabase Recette PostgreSQL 17.12, ces définitions ont été recréées dans une transaction avec une seule échéance fictive. Migration, nouvelle empreinte sous délai, permissions et retour arrière ont passé les assertions. La transaction a été annulée et l’absence de la table temporairement créée a été vérifiée.
- Dans une instance PGlite 19, un fichier de sauvegarde compressé contenant le même schéma et deux lignes fictives a été restauré dans une seconde instance après fermeture de la première. Comparaison exacte des lignes et droits après restauration, échéance future inchangée, reprise d’un lot expiré et conservation des lignes par le retour arrière. Ce test n’est pas une restauration d’un instantané géré Supabase de production.
- 543 tests applicatifs passent, dont le contrôle de pause, et le build Wrangler à blanc réussit. Aucune soumission réelle n’a été déclenchée.

## Procédure avant intervention

Identifier la version du Worker à restaurer et relever les échéances en cours. Si une restauration Supabase gérée fait partie du plan de secours, confirmer sa disponibilité, son point de restauration et tester une restauration sur un projet isolé. La procédure SQL ciblée, plus étroite, conserve les lignes et les délais à l’exécution du retour arrière.

Déployer la migration IndexNow seule avant le Worker. En cas de 429 persistants, livrer le Worker avec `NAITEA_INDEXNOW_SUBMISSIONS_PAUSED=true`. La projection continue, le Worker ne réclame aucun lot, ne vérifie aucune URL pour soumission et ne contacte aucun fournisseur. La purge de l’historique à 90 jours reste indépendante. Un lot déjà parti avant la bascule peut se terminer. Enlever la variable ou la mettre à `false` pour laisser le cron reprendre selon les échéances enregistrées. Aucun envoi manuel ni changement de clé.

En cas d’erreur, restaurer d’abord le Worker précédent, puis rétablir les fonctions avec `docs/sql/rollback-acquisition-indexnow-review.sql` si nécessaire. Les historiques et les échéances existants sont conservés à l’exécution du script. Le Worker précédent applique ensuite son ancienne politique de reprise. Aucune fusion ni migration de production sans validation.
