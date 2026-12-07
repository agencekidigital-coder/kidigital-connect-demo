# Mesures de sécurité et limites de preuve

## Contrôles observés et préservés

- Autorisation propriétaire en base et serveur ; RLS sur toutes les tables examinées, admission restrictive et rôle anonyme sans droit direct aux tables métier.
- Authentification par Supabase et vérification de session vivante ; l’administratrice exige AAL2, session AAL2 et facteur TOTP vérifié. Les métadonnées de navigateur ne définissent jamais le rôle.
- Schémas privés sans accès client direct. Fonctions SECURITY DEFINER à `search_path=''`, wrappers publics SECURITY INVOKER, privilèges explicitement révoqués puis attribués par rôle.
- CSRF : origine exacte pour écritures, pas de token de session en query string ; accès par bearer vérifié. Corps bornés, redirections fournisseurs refusées, timeouts, erreurs publiques sans SQL/secrets.
- Textes privés et documents rendus comme texte/HTML échappé. CSP forte sur pages compte et confidentialité ; le grand éditeur historique conserve une politique moins stricte, à durcir progressivement sans déclarer une protection XSS exhaustive.
- Photos privées JPEG ≤2 MiB, chemins propriétaire et publication via projections limitées ; pas de pièces patient. Liens Meet et secrets OAuth gardés hors des projections publiques non nécessaires.
- Webhooks Stripe existants : signature sur corps brut, fenêtre temporelle, idempotence ; flux TEST distincts. Aucune clé secrète dans les réponses publiques. Analyse de l’historique Git complet non réalisée.

## Ajouts de ce chantier

- Demandes RGPD isolées, mutations à révision, preuve email à usage unique et sessions de 15 minutes par dossier. Secrets hachés SHA-256, comparaison en base et état consommé atomique ; corps de demande non journalisé.
- Empreintes des textes, versions publiées immuables, acceptations et dates non modifiables ; notices distinctes des contrats et du consentement marketing.
- Vue fondatrice limitée aux références et délais. Accès support au dossier familial sur grant temporaire, motivé, associé au propriétaire et à la session, journalisé sans valeurs personnelles.
- Notes logistiques fermées et nouvelles valeurs d’enfants bornées ; anciennes notes libres masquées par la nouvelle projection et réservées à un examen distinct. La forme d’un prénom ne peut pas démontrer l’absence de santé : revue de contenu et périmètre toujours nécessaires.
- Données familles exclues de l’API IA ; filtre des coordonnées évidentes en entrée, pas de garantie sémantique complète. Libellé de paiement Stripe générique ; métadonnées limitées à des identifiants opaques.
- Aperçus sans URL/flags d’accès à la base réelle ; refus explicite preview/test et garde des hôtes sur les routes métier. Un staging réel doit avoir un projet et des clés distincts, peuplés exclusivement de synthétique.
- Purges fermées par défaut, plan préalable, gels, lots bornés, preuve d’exécution et marqueurs à rejouer avant restauration.

## Sauvegardes et reprise

Archives chiffrées côté workflow dans un dépôt privé ; clé privée de récupération conservée hors GitHub. Les essais historiques de restauration SQL et de déchiffrement d’objets ont des rapports, sans reprise complète Auth/Storage ni preuve de restauration du nouveau schéma RGPD. Ajouter ce schéma à l’allowlist avant migration, vérifier le planning, toutes les copies téléchargées, les habilitations et les durées. Ne pas restaurer des personnes réelles dans le staging de développement.

## Exploitation à valider

Activer la protection contre mots de passe compromis si disponible sur le plan autorisé ; contrôler les sessions et MFA des comptes fournisseurs, rotation/révocation des clés, accès aux runners/backups, alertes de panne et de livraison, procédure de mise à jour des dépendances, canal d’alerte incident et revue régulière des habilitations. Aucun changement de plan payant ni secret distant n’est exécuté automatiquement.

Les logs d’accès du prestataire, la couverture de journalisation de toutes les lectures métier historiques, les CSP de tous les anciens écrans, la sécurité des postes utilisateurs et un pentest indépendant restent à examiner. La projection RGPD journalise les lectures CRM et exports, mais les droits SELECT historiques des propriétaires ne sont pas encore retirés : ne pas annoncer un audit universel de chaque lecture tant que cette bascule n’est pas validée.
