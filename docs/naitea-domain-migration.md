# Raccordement de naitea.fr à la bêta

Autorisé par Laureen le 2 décembre 2026 après confirmation que Cloudflare a publié la fiche familles synchronisée. Même dépôt, branche `feature/naitea-workshops-persistence`, même projet Supabase et mêmes comptes. Pas de fusion dans la branche principale.

## État et configuration préparée

- DNS actuellement chez IONOS, MX `mx00.ionos.fr` / `mx01.ionos.fr`. Le domaine n’est pas encore ajouté dans Cloudflare, selon Laureen.
- Pas de connexion d’administration Cloudflare/IONOS ni de session navigateur contrôlable dans ce chat. Les actions de tableau de bord sont réalisées par Laureen. Ne pas demander de mot de passe, clé globale ou capture de secret.
- Le Worker existant `naitea-beta` doit servir la révision validée sur son déploiement stable. Le domaine personnalisé ne doit pas pointer vers une ancienne version ou simplement rediriger vers la longue adresse de prévisualisation.
- Variables de base de `wrangler.jsonc` préparées pour le même mode configuration que la prévisualisation : préparation, accès sur invitation, ateliers, fiche synchronisée. Réservations et toutes les variables financières désactivées. Pas de `routes` ajouté tant que l’import de la zone n’a pas été vérifié.
- `naitea.fr` : landing ; `/pro` : espace professionnel ; `/apercu-familles` : aperçu privé ; `/professionnelle/<slug>` : fiche partageable volontaire. Le portail `/familles` et les réservations restent fermés pour cette phase.
- `www.naitea.fr` et HTTP redirigent vers HTTPS sans www, à chemin et paramètres constants, sans relayer les formulaires soumis. Les redirections ne dépendent ni d’un paramètre `next` ni d’un en-tête Host fourni par le client.
- Aucune création de compte, migration de données, écriture DNS ou modification Auth/Stripe réalisée lors de cette préparation. Les sessions du navigateur ne se transfèrent pas entre domaines : reconnexion nécessaire. Les créations locales du studio sont à télécharger depuis l’ancienne adresse avant le passage au nouveau domaine.

## 1. Préparer la zone, sans changer les serveurs de noms

Dans Cloudflare → Domaines → Ajouter / Onboard a domain, saisir `naitea.fr`, choisir l’analyse des DNS puis Free. Comparer les enregistrements importés avec la liste DNS complète IONOS. L’analyse automatique peut manquer les sélecteurs DKIM et les sous-domaines ; elle ne constitue pas un export complet.

Conserver exactement les MX, les TXT de SPF/DMARC/vérification, les CNAME de DKIM et les éventuels sous-domaines mail/autodiscover/autoconfig. Les CNAME mail doivent rester DNS only, sans proxy. Ne pas activer Email Routing Cloudflare, qui modifierait les MX IONOS.

Un relevé DNS public partiel est disponible localement : `/workspace/artifacts/naitea-domain-migration/dns-before-cloudflare.json`. Il ne doit pas être importé comme zone complète. Aucun DS observé lors de ce relevé ; revérifier dans IONOS avant le changement. Si DNSSEC est actif avec une ancienne clé, suivre la procédure de changement de serveurs de noms Cloudflare avant activation du nouveau DNSSEC.

## 2. Déployer la bonne version stable, avant d’y attacher le domaine

Dans Workers & Pages → `naitea-beta` → Settings → Builds :

- Dépôt `agencekidigital-coder/kidigital-connect-demo`.
- Champ Cloudflare **Production branch** : `feature/naitea-workshops-persistence`. Ce libellé désigne le déploiement stable du Worker ; aucune fusion Git dans `main` n’est nécessaire.
- Build command : `npm run build:cloudflare` ; deploy command : `npx wrangler deploy` ; répertoire racine `/`.
- Vérifier les variables/secrets du déploiement stable : `SUPABASE_PUBLISHABLE_KEY` du projet actuel et `NAITEA_BOOKING_SUPABASE_SECRET` déjà utilisé pour les photos/fiches publiques. La seconde reste un secret serveur. Aucun secret Stripe/Brevo n’est nécessaire pour ouvrir cette phase de configuration.
- Déployer le commit préparé, vérifier `/api/deployment` sur le Worker stable : `preparationOnly`, `professionalSetup`, `familyProfile`, `cohortAccess`, `servicePersistence` et `publicProfilePersistence` vrais ; `realBookings`, `payments` et `invoices` faux.
- Pour le partage public, vérifier également `publicFamilyProfileConfigured=true`. Cet indicateur contrôle la présence et le format de la clé serveur, jamais sa valeur ni la validité distante de la connexion. L’aperçu privé du compte fonctionne avec son JWT ; la page publique et les photos ont besoin de `NAITEA_BOOKING_SUPABASE_SECRET` dans les **Runtime variables and secrets / Production**, pas seulement dans Previews Base ou les variables de build. Malgré son nom historique, cette clé n’active ni réservation ni paiement. Utiliser une clé serveur moderne du projet actuel, saisie directement comme Secret ; ne jamais la partager dans le chat ou le dépôt.
- Changer le champ Production branch n’a pas valeur de confirmation du déploiement. Un « Retry » sur un ancien build peut reprendre son ancien commit. Vérifier la branche et le SHA du **nouveau** build, son succès, puis le déploiement Production correspondant. Un nouveau push sur la branche configurée déclenche un nouveau build. L’API de diagnostic expose désormais `commit`, issu du dépôt lors du build, pour distinguer précisément les versions ; il ne s’agit pas d’un secret ou d’un changement de droits.

## 3. Activer le DNS et les domaines personnalisés

Une fois la zone complète vérifiée, reporter dans IONOS les deux serveurs de noms exactement attribués par Cloudflare ; ne pas en inventer et ne pas transférer le domaine chez un autre registrar. Attendre la zone **Active**.

Dans Workers & Pages → `naitea-beta` → Settings → Domains & Routes → Add → Custom Domain : ajouter `naitea.fr`, puis `www.naitea.fr`. Cloudflare crée le routage et les certificats. Si une ancienne entrée CNAME web bloque l’ajout, examiner et remplacer uniquement cette entrée web identifiée. Conserver les entrées email.

Vérifier HTTPS, le domaine principal, la redirection www, les capacités et les enregistrements mail après propagation. Ne pas utiliser un CNAME manuel vers l’URL de prévisualisation de branche comme substitut au domaine personnalisé du Worker.

## 4. Adapter Auth après validation HTTPS

Dans Supabase → Authentication → URL Configuration du projet actuel :

- Ajouter la Redirect URL exacte `https://naitea.fr/connexion.html`.
- Conserver temporairement les deux retours existants du Worker et de sa prévisualisation pour les liens déjà envoyés et le repli.
- Après vérification que la nouvelle page de connexion fonctionne, Site URL : `https://naitea.fr/connexion.html`. Cette application traite les confirmations/récupérations sur cette page, et non à la racine de la landing.
- Ne pas utiliser de wildcard sur les origines officielles. Le code calcule déjà le retour depuis l’origine courante et les emails utilisent `{{ .ConfirmationURL }}`.
- Les images des emails versionnés utilisent encore le Worker court, qui reste disponible. Leur remplacement par le domaine officiel peut être fait après contrôle HTTPS ; ne pas casser les confirmations pendant la propagation.

## 5. Recette et liens définitifs

Vérifier avec les comptes existants : connexion, données conservées, aperçu familles, accès fondatrice avec le facteur MFA existant, refus d’un compte non invité. Effectuer un nouvel email de récupération contrôlé et confirmer son retour sur `naitea.fr/connexion.html`, sans transmettre le lien ou le jeton dans le chat. Confirmer réception et envoi depuis la boîte IONOS après le basculement DNS.

Les URL à transmettre **uniquement après ces contrôles et les invitations** :

- Inscription : `https://naitea.fr/connexion.html?mode=signup`.
- Connexion : `https://naitea.fr/connexion.html?mode=login`.
- Guide : `https://naitea.fr/bienvenue.html`.
- Espace pro : `https://naitea.fr/pro`.

Le message WhatsApp se trouve dans `docs/beta-configuration-launch.md` : remplacer ses deux liens par les adresses officielles seulement après validation. Ne pas annoncer une réservation ou un paiement réel comme ouvert.

## Retour arrière

Le domaine et la prévisualisation utilisent la même base. Si le nouveau domaine n’est pas validé, continuer sur la prévisualisation déjà confirmée ; garder ses retours Auth autorisés. Ne pas vider les tables, réinitialiser les comptes, réémettre la MFA ni remplacer les clés Supabase pour un problème de domaine. Le routage Cloudflare et le DNS disposent d’un relevé à conserver avant toute modification.
