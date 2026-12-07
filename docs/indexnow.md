# IndexNow et maillage public

Le cron existant du Worker vérifie chaque minute les changements d’URL canoniques sur naitea.fr. La migration crée une file privée dans Supabase et réutilise la projection du sitemap. Le processus vérifie la réponse HTML anonyme avant toute notification. La référence initiale est vérifiée par lots sans envoi massif. Les traces Cloudflare ne contiennent que des compteurs et le statut du fournisseur.

## Mise en service

1. Appliquer la migration Supabase avant de déployer le Worker. Vérifier que le sitemap reste accessible et que les RPC IndexNow sont inaccessibles avec les rôles `anon` et `authenticated`.
2. Déployer avec `NAITEA_INDEXNOW_MODE=simulate`. Dans Cloudflare, ouvrir **Workers & Pages → naitea-beta → Triggers** pour vérifier le cron existant puis **Observability → Logs** pour observer les compteurs ; activer temporairement les journaux si nécessaire. Vérifier en HTTPS que `/<NAITEA_INDEXNOW_KEY>.txt` répond HTTP 200 et retourne exactement le jeton public configuré dans `wrangler.jsonc`. Ce jeton est le fichier de preuve IndexNow, distinct des secrets Supabase.
3. Vérifier que la file initiale est traitée avant l’activation. Les entrées encore à vérifier et les résultats permanents peuvent être comptés depuis Supabase avec `select pending, verified, count(*) from naitea_private.indexnow_urls group by 1, 2;`.
4. Après validation, passer la variable de production à `live` dans la configuration de déploiement. Laisser le mode absent dans les previews. Une vraie modification publique ultérieure sert de premier signal. Dans [Bing Webmaster Tools](https://www.bing.com/webmasters/), vérifier la propriété naitea.fr et consulter le rapport **IndexNow** s’il est disponible. La propriété Bing sert au suivi ; le fichier à la racine suffit à la preuve de domaine pour le protocole.
5. Les réponses 400, 403 ou 422 suspendent les révisions touchées. Corriger la cause et examiner les entrées avant de remettre ces révisions en file. Les échecs transitoires se relancent automatiquement. Un lot dont toutes les URL ont déjà fait l’objet d’une tentative passe par le point d’entrée IndexNow de Bing. Le champ privé `last_result` relève le statut de la tentative. À partir de 10 001 URL dynamiques, IndexNow suspend l’observation jusqu’à l’introduction d’instantanés segmentés ; le sitemap proprement dit possède déjà ses segments.

Aucun changement des réglages AI Crawl Control ou des permissions WAF n’est requis pour IndexNow. La route du fichier de preuve doit répondre publiquement.

## Contrôle du maillage

Lancer `node scripts/check-public-links.mjs` après déploiement. Le contrôle parcourt le sitemap et le HTML initial, suit les pages de l’annuaire et signale les URL indexables inaccessibles depuis l’accueil par les liens audités.
