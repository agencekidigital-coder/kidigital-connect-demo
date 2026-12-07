# Preuves prestataires et réglages

Revue du 6 décembre 2026. Un DPA incorporé aux conditions peut suffire sans signature séparée. Conserver la version applicable au compte, son titulaire, le produit/plan, les garanties de transfert et la liste des sous-traitants. Aucune nouvelle condition n’a été acceptée en ligne pendant cette revue.

| Service | Sources officielles consultées | Conclusion et pièce de compte restante |
|---|---|---|
| Supabase | [DPA](https://supabase.com/legal/customer-resources/data-processing-addendum), [conditions](https://supabase.com/terms), [résidence et transferts](https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq) | DPA incorporé. Les conditions actuelles distinguent l’achat direct auprès de Supabase Pte. Ltd. de certains achats via AWS Marketplace auprès de Supabase Inc. Vérifier le contrat réel avant de fixer l’entité. Francfort ne garantit pas tous les accès dans l’UE. |
| Cloudflare | [DPA](https://www.cloudflare.com/cloudflare-customer-dpa/), [données Workers AI](https://developers.cloudflare.com/workers-ai/platform/data-usage/) | DPA v6.4 du 3 avril 2026 intégré au contrat principal. Workers AI indique ne pas entraîner les modèles sur les contenus ; logs, fonctions avec état et exceptions restent à examiner. Ce constat ne couvre pas automatiquement un fournisseur tiers via AI Gateway. |
| Brevo | [Où trouver le DPA](https://help.brevo.com/hc/en-us/articles/15403782599570-Where-can-I-find-the-Data-Processing-Agreement-DPA), [conditions](https://www.brevo.com/legal/termsofuse/) | Référence officielle au DPA dans l’accord utilisateur. Le corps des conditions n’a pas été restitué par l’outil de lecture : conserver la version du compte avant de renseigner son numéro, l’entité et les annexes. |
| GitHub | [Conditions clients](https://github.com/customer-terms), [DPA actuel](https://github.com/customer-terms/github-data-protection-agreement) | Le catalogue nomme notamment Enterprise, Teams et Copilot. Un dépôt privé ne prouve pas l’applicabilité du DPA à l’offre utilisée ; vérifier le plan. L’ancien lien docs.github.com redirige vers l’index de confidentialité. |
| IONOS | [Accord de sous-traitance](https://www.ionos.fr/assistance/protection-des-donnees/informations-generales-sur-lordonnance-de-base-sur-la-protection-des-donnees-odsgd/accord-de-sous-traitance/) | Accord intégré aux nouveaux contrats depuis le 19 juillet 2022 ; vérifier la date du contrat. Pour un ancien contrat : Menu → Mon compte → Protection des données et confidentialité → Accord de sous-traitance. |
| Google | [Cloud DPA](https://cloud.google.com/terms/data-processing-addendum/), [règles API](https://developers.google.com/terms/api-services-user-data-policy), [Workspace avec compte personnel](https://admin.google.com/terms/workspace/1/5/en/workspace_personal_terms.html) | Le DPA vise les services couverts par un contrat. Le Drive personnel déclaré n’est pas une preuve d’abonnement ni de couverture Workspace. Qualifier séparément ce Drive et l’Agenda/Meet de chaque professionnelle. |
| WhatsApp | [Confidentialité EEE](https://www.whatsapp.com/legal/privacy-policy-eea), [traitements Business](https://www.whatsapp.com/legal/business-data-processing-terms), [transferts Business](https://www.whatsapp.com/legal/business-data-transfer-addendum) | L’entité EEE indiquée est WhatsApp Ireland Limited. Le DPA Business s’analyse pour l’usage Business concerné. La fonctionnalité Naïtea n’utilise pas l’API Business : elle attribue et transmet des liens privés. |
| Stripe | [DPA](https://stripe.com/legal/dpa), [centre de confidentialité](https://stripe.com/legal/privacy-center) | Rôles distincts selon les traitements ; Stripe n’est pas partout simple sous-traitant. Documenter les conditions effectivement acceptées et le traitement des droits, en distinguant TEST et futur LIVE. |

Cette revue ne valide pas intégralement les transferts. Pour chaque flux et accès distant, compléter pays, rôle, mécanisme du chapitre V, clauses, risques, mesures complémentaires, date et responsable de revue. Les contrats et listes de sous-traitants restent à rapprocher des comptes KIDIGITAL.

## Brevo

Dans **Paramètres → Emails transactionnels → Règles de conservation**, relever les règles actuelles avant modification. Proposition : **1 mois pour les journaux Naïtea** et **ne jamais conserver les aperçus HTML des nouveaux messages**. Si le compte sert d’autres activités, cibler les expéditeurs Naïtea.

La [documentation Brevo](https://help.brevo.com/hc/en-us/articles/4415743225746-Configure-a-custom-retention-period-for-your-transactional-logs-and-email-previews) prévoit des journaux conservés indéfiniment sans règle, une plage de 1 à 24 mois et un effet rétroactif des règles sur les logs. Le réglage des aperçus concerne uniquement les futurs emails ; les anciens demandent un traitement distinct. La suppression peut prendre jusqu’à 24 heures après échéance. Le compte n’a pas été modifié ici.

Conserver après décision : expéditeurs ciblés, durée, aperçus, date, identité de Laureen et capture sans clé. Vérifier séparément les contacts de la liste d’attente : une règle de logs transactionnels ne les supprime pas.

## Sauvegardes planifiées

| Copie du 6 décembre | Exécution GitHub | Résultat et artifact |
|---|---|---|
| Base | [47637745943](https://github.com/agencekidigital-coder/naitea-backups/actions/runs/47637745943) | Succès ; artifact privé présent, expiration 13 décembre |
| Fichiers | [47640631654](https://github.com/agencekidigital-coder/naitea-backups/actions/runs/47640631654) | Succès ; artifact privé présent, expiration 13 décembre |
| Configuration | [47642030946](https://github.com/agencekidigital-coder/naitea-backups/actions/runs/47642030946) | Succès ; artifact privé présent, expiration 13 décembre |

Les cycles des 4 et 5 décembre ont également réussi. La [PR privée n° 1](https://github.com/agencekidigital-coder/naitea-backups/pull/1), en brouillon, couvre le futur schéma RGPD sans casser l’ancienne base. Recette : PostgreSQL 17 réel isolé, CLI épinglée et clé temporaire ; 41 contrôles avant RGPD, 44 après, 22 fichiers/configuration ; matrice de 605 contrôles des prérequis. Aucune archive réelle exportée ou déchiffrée, aucune écriture chez les prestataires ; clé réelle inchangée.

La branche principale des sauvegardes reste inchangée. Fusionner le correctif avant l’activation du schéma RGPD. Les services Auth/Storage hébergés complets et la clé privée de Laureen ne sont pas validés par cette recette fictive.

## Vérifications du 7 décembre

Laureen confirme avoir effectué les vérifications demandées et retient les règles 12 mois / 7 jours / 15 jours. La PR privée n° 1 est fusionnée, commit e36b02c. Les workflows de contrôle 47786420554 (base), 47786426504 (fichiers), 47786431546 (configuration) ont réussi sur ce commit. Les archives restent chiffrées ; aucune archive réelle n’a été déchiffrée dans le développement.

Sources légales actualisées : les conditions et le DPA de Cloudflare mentionnent Cloudflare, Inc., 101 Townsend Street, San Francisco CA 94107 ; la page officielle About fournit le numéro +1 650 319 8930. Les conditions Supabase précisent Supabase Pte. Ltd. pour l’achat direct et son adresse à Singapour. La politique de Brevo mentionne Brevo SAS, 17 rue Salneuve, 75017 Paris. Le DPA GitHub nomme GitHub, Inc. Les documents de la bêta utilisent ces sources, sans présenter les contrats et services optionnels de chaque professionnelle comme identiques.
