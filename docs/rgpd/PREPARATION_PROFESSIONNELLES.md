# Préparation des professionnelles — mise en ligne autorisée le 7 décembre

Laureen a validé les six textes le 7 décembre 2026, avec son compte fondatrice et la référence « Validation exploitante du 07/12/2026 ». Les CGV payantes et le texte de prospection restent en brouillon. Le contrôle agrégé effectué après cette validation trouve six professionnelles actives hors fondatrice, sans acceptation des nouveaux documents ni confirmation du périmètre non médical.

L’objectif de ce lot est de recueillir leurs confirmations avant d’appliquer les nouvelles conditions aux réservations. Le mode complet reste désactivé : les réservations actuelles suivent le parcours bêta existant et les données déjà saisies sont conservées.

## Parcours prévu

Depuis /confidentialite-rgpd, la professionnelle utilise sa connexion Naïtea habituelle. Elle peut lire les six textes publiés, confirmer les CGU professionnelles et le DPA et prendre connaissance de la politique de confidentialité. Chaque confirmation est liée à son propre compte, au document et à son empreinte ; un texte remplacé doit être relu. Aucune acceptation n’est enregistrée à sa place.

Elle confirme aussi que son activité sur Naïtea est non médicale et renseigne sa règle de conservation, proposée à 365 jours. La confirmation reste cochée après actualisation. Les litiges et obligations légales gardent leurs règles propres. Cette étape ne lance ni suppression, ni purge, ni message commercial.

Seuls les comptes vérifiés disposant d’un accès actif à la cohorte peuvent utiliser ce parcours. Les comptes non invités, suspendus, anonymes ou expirés sont refusés. Les demandes de droits, exports, dossiers familles, incidents et tâches planifiées du nouveau module restent fermés pendant cette préparation.

## Déploiement autorisé

1. Recontrôler la branche en production, les migrations et les six versions publiées ; intégrer les changements applicatifs plus récents s’il y en a.
2. Appliquer uniquement la migration additive privacy_professional_document_preparation. Son nouveau booléen est faux par défaut ; elle n’active aucun parcours.
3. Vérifier la sauvegarde, puis exécuter ACTIVER_PREPARATION_PROFESSIONNELLES.sql. Ce script vérifie les six empreintes relues et active uniquement la préparation professionnelle.
4. Publier le code avec NAITEA_PRIVACY_PROFESSIONAL_PREPARATION_ENABLED=true. Conserver NAITEA_PRIVACY_ENABLED=false, les suppressions et purges fermées et les previews sans accès aux données réelles.
5. Vérifier le refus sans connexion, le parcours professionnel, la persistance des confirmations et le maintien des formulaires existants. Laureen transmet elle-même le lien aux professionnelles.

Le retour arrière ferme le nouveau booléen serveur et le booléen de préparation en base. ROLLBACK.sql ferme aussi ce mode sans retirer les documents, les confirmations ni les données métier. L’ouverture publique complète des nouveaux droits et des nouvelles conditions de réservation constituera une étape distincte après les confirmations des professionnelles.

## Message WhatsApp préparé, à envoyer après mise en ligne

Tu peux préparer les nouvelles conditions de Naïtea depuis ton compte : https://naitea.fr/confidentialite-rgpd

Lis puis confirme les CGU professionnelles, l’accord de sous-traitance et la politique de confidentialité. Confirme ensuite que ton activité sur Naïtea est non médicale et enregistre ta règle de conservation. Tes données déjà saisies sont conservées et les réservations actuelles continuent pendant cette préparation. Les suppressions automatiques restent désactivées.

Ce message est un brouillon ; aucun envoi n’est effectué par ce lot.

L’accord explicite de Laureen a été reçu pour cette préparation professionnelle. La migration distante porte la version 20261207130002 ; le fichier local est aligné sur cet historique sans modification du SQL. Les contrôles de publication et le résultat de sauvegarde sont consignés dans le dossier de suivi après la bascule.
