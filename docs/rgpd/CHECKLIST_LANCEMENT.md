# Checklist de lancement et décisions

Cette checklist conditionne l’activation du chantier RGPD ; elle ne bloque pas arbitrairement une exploration synthétique locale. Ne pas activer la santé, LIVE, les abonnements payants ou le marketing au motif que les écrans sont présents.

## Avant toute migration distante

- [ ] Relire le diff de la branche dédiée et les résultats de tests. Conserver la version actuelle et le plan de retour arrière.
- [ ] Ajouter `naitea_privacy_private` à l’allowlist du backup privé ; vérifier sauvegarde, restauration synthétique du nouveau schéma, empreintes et marqueurs anti-restauration.
- [ ] Confirmer les habilitations des comptes Cloudflare/Supabase/GitHub/Brevo, MFA et clés restreintes. Protection mots de passe compromis à vérifier selon plan autorisé.
- [ ] Déployer et exercer un staging à données exclusivement synthétiques et clés distinctes ; aucun héritage du projet de production.
- [ ] Valider le déploiement et les migrations avec Laureen, conformément au cahier des charges. Aucune autorisation de suppression destructive implicite.

## Avant activation de l’espace juridique et des nouveaux contrats

- [ ] Identité EI vérifiée ; CGU pro/famille, CGV, DPA et notices relus par un conseil compétent ; supprimer les champs manquants seulement après décisions étayées.
- [ ] Préciser dates de paiement/résiliation/prorata, responsabilités, modalités de support et de restitution. Prix confirmés : gratuit, PRO 9,90 €/mois, PRO+ 19,90 €/mois ; mensuel sans engagement ; franchise 293 B déclarée à vérifier.
- [ ] Collecter les contrats de sous-traitance, rôles et garanties de transfert de chaque prestataire ; ne pas promettre « tout en France/UE ».
- [ ] Publier des versions complètes par fondatrice MFA avec référence de validation ; aucun projet publiable. Faire accepter CGU pro/DPA et lire la notice applicable avant ouverture des nouvelles réservations sous ce mécanisme.
- [ ] Vérifier à deux professionnelles les liens, documents, dates/empreintes et absence de fuite. Refaire une réservation atelier et accompagnement avec les deux cases distinctes contrat/notice ; tester une version devenue obsolète.
- [ ] Tester le lien famille personnel, retrait marketing, copie partielle signalée, droit hors portail, email partagé et demande relative à un enfant. Vérifier réception réelle séparément des réponses API de Brevo.
- [ ] Adapter l’information familles à chaque activité, destinataires, durée et droits. Valider les mentions obligatoires de chaque prestation et les règles consommateurs.

## Avant activation des purges

- [ ] Justifier les durées, archives légales, preuve contractuelle et traitement des documents TEST ; valider avec le conseil juridique/comptable.
- [ ] Inventorier toutes les copies téléchargées et snapshots, arrêter backup_max_days et dater la validation. Le paramètre ne peut pas deviner ces durées.
- [ ] Faire relire une simulation, tester le gel et le refus financier, la remise en état et l’absence de réapparition après restauration ; contrôler volumes et métriques.
- [ ] Prévoir le traitement des preuves/consentements liés et des prestataires, puis autoriser explicitement les suppressions ciblées. Les flags destructifs restent false jusque-là.

## Avant site complet payant et éventuel médical

- [ ] Stripe LIVE, Connect de chaque pro, remboursements, rapprochement, abonnement et facture légale testés et autorisés séparément ; aucun paiement réel par ce chantier.
- [ ] Facturation électronique : plateforme agréée, réception et émission/e-reporting validés pour KIDIGITAL et les pros concernées. Un PDF email ne suffit pas ; la franchise en base n’est pas une exclusion automatique.
- [ ] Outil marketing : audience vérifiée uniquement, désinscription effective dans chaque email, retraits/limitations et journalisation testés.
- [ ] Accès aux consultations de santé et dossiers médicaux fermé ; décision de périmètre HDS, architecture/contrats et AIPD achevés avant tout changement.
- [ ] Organiser un exercice d’incident et une reprise bout en bout ; assurer le suivi des échéances et une suppléance humaine.

Sources facturation consultées le 6 décembre 2026 : https://www.impots.gouv.fr/professionnel/questions/franchise-en-base-micro-entrepreneur-ou-auto-entrepreneur-suis-je-concerne ; https://www.impots.gouv.fr/professionnel/questions/partir-de-quand-suis-je-concerne-par-la-reforme-de-la-facturation . Le calendrier public indique réception depuis septembre 2026 et émission/e-reporting PME/micro à partir de septembre 2027, selon le champ applicable à confirmer avec le comptable.
