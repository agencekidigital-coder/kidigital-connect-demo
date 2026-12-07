# Analyse d’impact — cadrage et risques à instruire

Ce document prépare une AIPD ; il n’en constitue pas une validation finale. Décision, responsable, conseil indépendant, consultation des personnes si appropriée et approbation résiduelle : à renseigner par KIDIGITAL avec son conseil. La future entrée de consultations de santé nécessite une nouvelle analyse avant activation.

## Description et nécessité

SaaS de parentalité : annuaire pro, rendez-vous/ateliers, contacts et historique, emails, paiements et agendas selon fonctions ouvertes. Parents et enfants potentiellement vulnérables ; santé indirectement déductible d’un intitulé ou d’une succession de prestations. Les données minimales d’organisation peuvent suffire sans notes libres, données cliniques, pièces médicales, publicité ciblée ou export de noms vers Google/IA.

L’ampleur exacte, nombre de familles, fréquence, durée et usages futurs sont à mesurer ; aucune hypothèse de grande échelle ou d’exemption d’AIPD n’est affirmée sans preuve. Évaluer les critères CNIL : données sensibles/hautement personnelles, personnes vulnérables, croisement, suivi systématique et ampleur. Le cumul de critères doit conduire à documenter la décision et, si nécessaire, achever une AIPD avant le traitement concerné.

| Risque pour les personnes | Gravité / exposition initiale | Mesures | Résidu et décision attendue |
|---|---|---|---|
| Fuite inter-pro ou support abusif | Élevée / accès SaaS | RLS, tests inter-tenant, MFA, grants temporaires | Revue prod après migration et pentest ; risque non déclaré nul |
| Santé révélée par texte/photo/intitulé | Élevée / déductions possibles même sans dossier | Notes fermées, pas de questionnaires/fichiers, minimisation emails/Stripe/Google/IA | Revue des contenus et qualifications ; santé/HDS reste fermé |
| Accès indu aux données d’un enfant | Élevée / représentation incertaine | Portail email limité, exclusion tiers/notes de copie auto | Vérifier autorité parentale et droits opposés avant complément |
| Marketing non souhaité | Moyenne à élevée | Accord vérifié, preuve séparée, retrait, audience par pro | Futur outil d’envoi et désinscription à tester avant ouverture |
| Erreur d’identité lors d’un export | Élevée | Lien haché, usage unique, session courte, même tenant/email | Email partagé ne prouve pas tout ; contrôle proportionné cas complexes |
| Surconservation / restauration d’effacés | Élevée | Durées, gels, simulation, marqueur et reprise contrôlée | Durée copies indépendantes et restauration RGPD encore à valider |
| Transfert international non encadré | Élevée / prestataires mondiaux | Cartographie et chiffrement backups | DPA, SCC/TIA, accès support et rôles exacts encore manquants |
| Perte de rendez-vous / indisponibilité | Moyenne à élevée | Backups, essais, idempotence et reprises bornées | Reprise Auth/Storage complète et alertes à exercer |

## Santé et HDS

Le périmètre de L1111-8 ne dépend pas seulement du statut d’une utilisatrice. Analyser la nature et l’origine des données, l’activité de prévention/diagnostic/soin ou suivi social/médico-social, le rôle de Naïtea et chaque activité d’hébergement/exploitation. Un hébergeur certifié ne suffit pas à démontrer la conformité de toute la chaîne. Le consentement d’une famille ne remplace ni les exigences de sécurité ni un hébergement requis.

Conditions préalables à un élargissement médical : qualification juridique écrite, analyse article 6 et article 9, AIPD achevée si nécessaire, architecture et contrats HDS couvrant les activités concernées, contrôle des accès et export, conservation, gestion des incidents et formation. Aucun simple changement de flag n’autorise actuellement cet usage : le réglage médical est contraint à false en base.

Sources : https://www.cnil.fr/fr/gerer-les-risques ; https://www.cnil.fr/fr/RGPD-analyse-impact-protection-des-donnees-aipd ; https://gnius.esante.gouv.fr/fr/reglementation/fiches-reglementation/hebergement-des-donnees-de-sante-hds ; https://esante.gouv.fr/produits-services/cybersecurite/hds .
