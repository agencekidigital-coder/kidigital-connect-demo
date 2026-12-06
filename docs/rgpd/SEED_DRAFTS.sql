begin;
-- Drafts only. Publication requires founder MFA, exact digest, and legal review.

insert into naitea_privacy_private.documents(kind,version,title,body) values('cgu_pro','2026-12-06-draft1','Conditions d’utilisation professionnelles','# Conditions d’utilisation professionnelles

[PROJET] Version de travail du 6 décembre 2026 — validation juridique requise, non publiée.

## 1. Parties, accès et service
Laureen DEMAN, entrepreneur individuel exerçant sous le nom KIDIGITAL, SIREN 943 666 222, SIRET 94366622200014, 31 rue Verte, 59710 Ennevelin, France. Contact : contact@naitea.fr.
Le contrat lie l’exploitante de Naïtea à la professionnelle identifiée par son compte. Le compte est individuel, réservé à une personne majeure autorisée à engager son activité. La professionnelle fournit des informations exactes, protège ses identifiants et signale immédiatement tout accès suspect. L’admission à une bêta ne vaut pas souscription automatique à une offre payante.

## 2. Périmètre fonctionnel
Naïtea propose une fiche publique, des accompagnements et ateliers, des disponibilités, des réservations et un suivi administratif des familles, selon les fonctions réellement activées et l’offre souscrite. Les intégrations Google Agenda/Meet et les paiements nécessitent une connexion autorisée et une configuration propre à la professionnelle. Une fonction annoncée pour une version future n’est pas réputée disponible. Les conditions commerciales sont distinctes des présentes CGU.

## 3. Activité non médicale
Ce périmètre est réservé à l’organisation d’activités non médicales de parentalité. Il ne permet aucun dossier patient, diagnostic, ordonnance, questionnaire médical, suivi clinique ou document de santé. La professionnelle vérifie également qu’un intitulé, une photo ou un motif de réservation ne révèle pas une information de santé. Un hébergement HDS adapté et une validation préalable seraient nécessaires avant tout usage entrant dans ce périmètre. Aucun certificat HDS de Naïtea n’est revendiqué.

## 4. Responsabilités de la professionnelle
La professionnelle répond de ses qualifications, assurances, tarifs, prestations, annulations, obligations de vente aux familles, mentions légales et droits des personnes. Elle ne publie que des textes et photos qu’elle peut utiliser, sans données confidentielles sur une famille ou un enfant. L’accès à un outil ne dispense pas de choisir une base légale, d’informer les familles, de vérifier les droits des tiers ni de traiter leurs demandes. La fiche peut être suspendue pour un contenu illicite ou une menace avérée, avec information et possibilité de contestation proportionnées à la situation.

## 5. Données et intégrations
L’accord de sous-traitance (DPA) encadre les données de familles confiées à Naïtea. La notice de confidentialité encadre les traitements propres de l’exploitante. La connexion à Google peut être retirée ; ses effets et les éventuels événements déjà exportés doivent être examinés. L’assistance ne consulte un dossier professionnel que sur une habilitation exceptionnelle, limitée et journalisée. Les suggestions IA utilisent uniquement des éléments publics d’offre fournis à cette fin ; la professionnelle ne doit y saisir aucune donnée de famille et doit relire la proposition.

## 6. Réversibilité, suspension et fin
La professionnelle peut demander une restitution exploitable ou l’effacement des données confiées, sous réserve d’une conservation légalement requise. L’export en libre-service et ses limites sont indiqués dans l’interface ; les éléments écartés, volumes élevés, photos et données externes font l’objet d’une restitution complémentaire contrôlée. Les preuves contractuelles et documents comptables nécessaires ne sont pas effacés indistinctement.
[À VALIDER : délais de restitution complémentaire, préavis de suspension hors urgence, éventuels frais proportionnés et sort des intégrations.]

## 7. Disponibilité et litiges
Naïtea applique des mesures adaptées à son périmètre, sans garantie absolue de disponibilité ou d’absence d’incident. Aucun SLA, plafond de responsabilité, juridiction exclusive ou limitation impérative n’est inventé ici.
[À VALIDER : engagements de support et de disponibilité, responsabilité, droit applicable, règlement amiable et juridiction compétente selon les dispositions impératives.]
') on conflict(kind,version) do nothing;
insert into naitea_privacy_private.documents(kind,version,title,body) values('cgu_famille','2026-12-06-draft1','Conditions d’utilisation familles','# Conditions d’utilisation familles

[PROJET] Version de travail du 6 décembre 2026 — validation juridique requise, non publiée.

## 1. L’exploitante et la professionnelle
Laureen DEMAN, entrepreneur individuel exerçant sous le nom KIDIGITAL, SIREN 943 666 222, SIRET 94366622200014, 31 rue Verte, 59710 Ennevelin, France. Contact : contact@naitea.fr.
Naïtea fournit l’interface de mise en relation et de réservation. La professionnelle identifiée sur sa fiche propose sa prestation et fixe son prix, ses modalités et ses conditions d’annulation. Le contrat de prestation avec la professionnelle est distinct de l’utilisation de Naïtea. Les CGV de la professionnelle et les informations précontractuelles exigibles doivent être accessibles avant une commande engageante.

## 2. Réserver
La famille choisit une prestation, une date et un horaire et fournit les coordonnées nécessaires à son organisation. Les champs obligatoires sont signalés. Les participants supplémentaires et renseignements facultatifs ne doivent concerner que des personnes que l’utilisateur est autorisé à représenter. Aucun compte famille n’est exigé par le parcours de réservation actuel. La confirmation affichée indique si la réservation a abouti ; un retard d’email ne justifie pas une nouvelle réservation sans vérification.

## 3. Prix, règlement et annulation
Le récapitulatif doit présenter le prix et les modalités de règlement réellement proposés avant confirmation. En bêta sans paiement en ligne, le règlement s’effectue directement auprès de la professionnelle. Un paiement en ligne ne sera proposé que lorsque son activation et son prestataire seront validés, sans assimiler une transaction de test à un encaissement réel. Les conditions d’annulation et de report de la professionnelle sont présentées séparément et leur acceptation est tracée.
[À VALIDER avant lancement payant : articulation avec les CGV de chaque professionnelle, droit de rétractation et exceptions applicables, remboursement, médiateur de la consommation de la professionnelle, périmètre des prestations.]

## 4. Données et droits
La professionnelle est responsable de l’organisation de sa relation avec la famille. Naïtea traite les données de réservation pour son compte et traite certaines données techniques pour ses propres finalités de sécurité. La lecture de la notice de confidentialité ne constitue pas un consentement publicitaire. Le refus de marketing n’empêche pas de réserver. Les messages transactionnels nécessaires restent distincts des nouvelles commerciales. L’espace « Mes données personnelles » permet de vérifier son adresse, suivre une demande et télécharger une copie disponible. Les droits des autres participants et des enfants peuvent nécessiter un examen complémentaire.

## 5. Limites non médicales et visioconférence
Aucune information de santé, pièce médicale, diagnostic ou dossier patient ne doit être transmis dans Naïtea. La plateforme n’est pas un service d’urgence ou de téléconsultation médicale et ne revendique aucune certification HDS. Un lien Google Meet permet de rejoindre un service Google soumis à ses conditions ; Naïtea n’enregistre pas la conversation.

## 6. Réclamations et garanties
Pour la prestation, la famille contacte la professionnelle indiquée sur la fiche. Pour un problème technique ou les traitements propres de Naïtea : contact@naitea.fr. Les voies de réclamation auprès de la CNIL et les recours juridictionnels restent ouverts.
[À VALIDER : règles applicables aux consommateurs, traitement des réclamations, médiation de Naïtea si requise pour le service concerné et juridiction compétente.]
') on conflict(kind,version) do nothing;
insert into naitea_privacy_private.documents(kind,version,title,body) values('cgv_pro','2026-12-06-draft1','Conditions de vente des abonnements professionnels','# Conditions de vente des abonnements professionnels

[PROJET] Version de travail du 6 décembre 2026 — validation juridique requise, non publiée.

## 1. Vendeur et clientèle
Laureen DEMAN, entrepreneur individuel exerçant sous le nom KIDIGITAL, SIREN 943 666 222, SIRET 94366622200014, 31 rue Verte, 59710 Ennevelin, France. Contact : contact@naitea.fr.
Les abonnements sont proposés aux professionnelles agissant pour leur activité. Les prestations vendues par celles-ci aux familles relèvent de leurs propres conditions. La bêta et la liste d’attente ne déclenchent pas une facturation d’abonnement.

## 2. Offres et prix confirmés
Fiche professionnelle : gratuite. Naïtea PRO : 9,90 € par mois. Naïtea PRO+ : 19,90 € par mois. Abonnements mensuels sans engagement de durée minimale. Selon la déclaration de l’exploitante : TVA non applicable, article 293 B du Code général des impôts. Cette mention décrit une franchise en base déclarée ; elle ne qualifie pas l’activité de soin ou de micro-crèche.
[À VALIDER : maintien de l’éligibilité fiscale et présentation des prix en cas de changement de régime.]
L’offre PRO vise les réservations, l’agenda connecté, les ateliers, la visioconférence, le suivi des familles et les rappels. PRO+ ajoute les fonctions de paiements, facturation, bons cadeaux, communication et automatisations lorsqu’elles sont réellement activées. La liste contractuelle des fonctions disponibles est celle du récapitulatif de commande accepté ; les fonctions futures ne doivent pas être vendues comme opérationnelles.

## 3. Souscription, règlement et facturation
Avant tout paiement, un récapitulatif présente l’offre choisie, le prix mensuel, les fonctions ouvertes et les présentes conditions. Le contrat applicable, sa version, sa date et l’identifiant du compte sont conservés. Une authentification ou une invitation à la bêta ne vaut pas acceptation d’un abonnement payant.
[À COMPLÉTER : prestataire de facturation des abonnements, date du premier prélèvement, échéancier, moyen de paiement, proratisation éventuelle, coordonnées de facturation et politique d’échec de paiement.]
La production d’un PDF ou son envoi par email ne démontre pas à elle seule la conformité au dispositif français de facturation électronique. La franchise en base n’exclut pas automatiquement ce dispositif.
[À VALIDER : plateforme agréée retenue, réception et émission, e-reporting et calendrier applicable à KIDIGITAL.]

## 4. Résiliation et évolution
La cliente peut demander la résiliation d’un abonnement mensuel sans engagement. Aucune durée minimale supplémentaire n’est annoncée.
[À VALIDER : canal de résiliation, prise d’effet à l’échéance ou immédiate, accès restant jusqu’au terme payé, remboursement/prorata, déclassement vers la fiche gratuite, export et suppression.]
[À VALIDER : préavis et information des changements de prix ou de fonctionnalités, conditions d’acceptation ou de refus et garanties légales applicables.]

## 5. Retards, responsabilités et contestations
[À COMPLÉTER avec le conseil juridique/comptable : échéance de paiement, pénalités de retard B2B, indemnité légale de recouvrement lorsque applicable, réclamations, éventuelles modalités légales de rétractation d’un professionnel et règlement des litiges.]
Aucun taux de pénalité, plafond de responsabilité, durée d’engagement ou tribunal exclusif non décidé n’est présenté comme accepté.
') on conflict(kind,version) do nothing;
insert into naitea_privacy_private.documents(kind,version,title,body) values('dpa','2026-12-06-draft1','Accord de sous-traitance — article 28 du RGPD','# Accord de sous-traitance — article 28 du RGPD

[PROJET] Version de travail du 6 décembre 2026 — validation juridique requise, non publiée.

## 1. Parties et objet
La professionnelle identifiée dans son compte agit comme responsable du traitement des données de ses familles. Le sous-traitant est Laureen DEMAN, entrepreneur individuel exerçant sous le nom KIDIGITAL, SIREN 943 666 222, SIRET 94366622200014, 31 rue Verte, 59710 Ennevelin, France. Contact : contact@naitea.fr.
Cet accord encadre l’hébergement et les opérations nécessaires à la configuration de la fiche, aux prestations, aux réservations, aux confirmations, au suivi administratif et aux intégrations effectivement activées. Il s’applique pendant ces opérations puis leur clôture et restitution. Les finalités propres de sécurité, compte et facturation de l’exploitante sont décrites séparément dans sa notice.

## 2. Personnes, données, opérations et instructions
Personnes : professionnelles, parents, participants et enfants représentés par une personne autorisée. Données : identifiants techniques, coordonnées minimales, réservations, créneaux, tarifs, statut, adresses nécessaires à une visite ou à la facturation, consentements et preuves. Opérations : collecte, enregistrement, organisation, consultation autorisée, transmission nécessaire, restitution, limitation et effacement encadré. Aucun dossier médical, questionnaire de santé ou usage soumis à HDS n’est autorisé par ce périmètre.
Les instructions documentées résultent du contrat, des réglages et des actions autorisées dans Naïtea. Une instruction complémentaire est vérifiée et tracée. Le sous-traitant signale immédiatement une instruction qui lui paraît contraire au RGPD et informe, sauf interdiction légale, d’une obligation juridique imposant un traitement ou un transfert.

## 3. Confidentialité et sécurité
Seules les personnes habilitées et soumises à une obligation de confidentialité ont accès aux données. Les accès inter-professionnels sont contrôlés au serveur et en base ; l’administration exige une double authentification. L’assistance est temporaire, motivée et journalisée. Le transport chiffré, les sauvegardes chiffrées, la limitation des secrets, les fichiers privés et les vérifications de restauration contribuent aux mesures de sécurité. Leur détail, leurs limites réelles et les preuves sont annexés dans MESURES_SECURITE.md ; aucun niveau HDS ou disponibilité absolue n’est garanti.
[À VALIDER : engagements contractuels de sécurité, habilitations et confidentialité des intervenants, annexe technique opposable et périmètre exact des sauvegardes.]

## 4. Sous-traitants ultérieurs et transferts
Les prestataires identifiés sont recensés dans SOUS_TRAITANTS.md : Supabase, Cloudflare, Brevo, GitHub et, selon les finalités, IONOS, Google, Stripe et jsDelivr. Les rôles de Google et Stripe doivent être déterminés service par service ; tous leurs traitements ne sont pas qualifiés automatiquement de sous-traitance.
[À COMPLÉTER : raisons sociales et coordonnées contractuelles, liste exacte, DPA conclus, lieux, accès de support, mécanismes de transfert et évaluations de transfert.]
Le sous-traitant impose à ses sous-traitants ultérieurs les obligations requises par l’article 28 et reste responsable de leur respect dans les conditions légales. Avant ajout ou remplacement, il informe la professionnelle et permet une objection motivée. [À VALIDER : délai proposé de 15 jours, procédure d’objection et solution en cas de désaccord.] Aucun traitement exclusivement européen de bout en bout n’est affirmé.

## 5. Droits, incidents et coopération
Le sous-traitant assiste la professionnelle, compte tenu de la nature du traitement et des informations disponibles, pour les droits des personnes, la sécurité, les violations, les AIPD et les éventuelles consultations préalables. Il transmet sans délai injustifié les demandes qui relèvent d’elle et l’informe sans délai injustifié d’une violation dont il a connaissance. Les informations sont complétées progressivement, sans attendre une enquête achevée. Il ne décide pas à la place du responsable de notifier la CNIL ou les personnes, sauf mandat approprié. Le délai CNIL de 72 heures n’est pas le délai accordé au sous-traitant pour avertir son client.

## 6. Fin, restitution et preuves
Au choix de la professionnelle, le sous-traitant restitue ou efface les données confiées et les copies, sauf conservation imposée par le droit. La restitution comprend les limites signalées de l’export et un traitement complémentaire sécurisé. Les archives légalement nécessaires sont isolées ; les suppressions opérationnelles sont distinguées de la pseudonymisation des identifiants et des copies de sauvegarde. Un registre empêche de réintroduire des données effacées pendant une restauration.
[À VALIDER : délai maximal toutes copies comprises, copies téléchargées par l’exploitante, format complet, canal sécurisé, coûts éventuels et attestation d’exécution.]

## 7. Contrôle et audit
Le sous-traitant fournit les informations nécessaires pour démontrer ses obligations et permet des audits, y compris inspections, par la professionnelle ou un auditeur mandaté, dans des modalités proportionnées qui protègent les autres clientes et la sécurité. Les limites pratiques, préparation et coûts éventuels restent à convenir sans neutraliser ce droit.
[À VALIDER : coordonnées opérationnelles, modalités d’audit, approbation des annexes et validation juridique avant publication.]
') on conflict(kind,version) do nothing;
insert into naitea_privacy_private.documents(kind,version,title,body) values('privacy','2026-12-06-draft1','Politique de confidentialité de Naïtea','# Politique de confidentialité de Naïtea

[PROJET] Version de travail du 6 décembre 2026 — validation juridique requise, non publiée.

## Qui traite les données ?
Laureen DEMAN, entrepreneur individuel exerçant sous le nom KIDIGITAL, SIREN 943 666 222, SIRET 94366622200014, 31 rue Verte, 59710 Ennevelin, France. Contact : contact@naitea.fr.
KIDIGITAL est responsable des traitements propres de Naïtea : gestion des comptes professionnels, accès, relation contractuelle, support, sécurité et obligations légales. La professionnelle est responsable de la relation avec ses familles ; Naïtea agit pour son compte pour la réservation et le suivi administratif, selon le DPA. Le contact dédié aux droits est contact@naitea.fr ; aucun DPO officiellement désigné n’est inventé.

## Données, finalités et bases proposées
Comptes professionnels : identité, activité, email, accès et preuves de contrat, nécessaires au service demandé et au contrat. Abonnement et facturation : données de commande et justificatifs pour le contrat et les obligations comptables applicables. Sécurité : sessions, événements minimisés, lutte contre les abus, sur intérêt légitime à protéger le service, avec mise en balance à documenter. Support et droits : coordonnées et suivi de demande, pour répondre et respecter les obligations légales. Communications commerciales : uniquement sur la base appropriée au public et, pour le marketing des professionnelles aux familles dans ce périmètre, d’un accord facultatif vérifié et retirable.
Pour les familles : coordonnées, créneau, prestation, statut et adresses conditionnelles sont nécessaires à l’organisation demandée. Les champs facultatifs sont identifiés. La notice propre à la professionnelle précise ses finalités et modalités. Aucun champ médical ou fichier patient n’est autorisé. Un intitulé ou une photo peut néanmoins révéler indirectement la santé ; ce risque exige une revue du périmètre et des contenus.

## Destinataires et intégrations
Accès limités à la professionnelle concernée et, exceptionnellement, à l’assistance habilitée. Supabase assure base, authentification et fichiers ; le projet examiné est à Francfort. Cloudflare sert et protège l’application ; Brevo transmet les emails ; GitHub conserve des archives chiffrées privées ; IONOS traite les échanges de support. Le SDK de connexion est actuellement distribué par jsDelivr. Google reçoit les titres publics d’offres, horaires et identifiants techniques sur connexion à Agenda/Meet, sans coordonnées des familles dans les événements exportés. Les disponibilités privées sont traitées comme intervalles occupés. Le service de visio reste soumis aux conditions de Google ; Naïtea n’enregistre pas les conversations.
Pour WhatsApp, Naïtea attribue un lien vidéo privé par rendez-vous, le transmet par email et peut le placer dans le calendrier Google connecté. L’appel et les métadonnées nécessaires au service relèvent du fournisseur choisi. Naïtea n’importe pas les messages et n’enregistre pas les conversations. Les liens ne sont pas publiés dans l’annuaire. Leur copie, leur conservation et leur retrait sont intégrés aux procédures de droits ; les copies déjà envoyées demandent un examen distinct.
L’IA de rédaction reçoit uniquement les éléments publics d’offre autorisés, jamais le CRM ou l’agenda des familles. L’envoi de données personnelles à cet outil est interdit. Stripe, lorsque le paiement est réellement ouvert, reçoit ce qui est nécessaire à la transaction ; les métadonnées et le libellé de paiement sont minimisés. Les flux Stripe actuellement présents sont de test, distincts d’un encaissement réel.
[À VALIDER : contrats exacts, rôles, durées des prestataires, transferts hors EEE, clauses et garanties applicables. Une région de base européenne ne prouve pas l’absence de transferts.]

## Conservation et droits
La règle proposée pour une fiche famille est 365 jours sans activité, ajustable entre 30 et 1095 jours avec justification. Elle ne s’applique pas aveuglément aux factures, litiges et réservations futures. Les durées propres aux comptes, contrats, preuves, journaux et sauvegardes sont détaillées dans la politique de conservation et doivent être validées avant activation des purges.
[À VALIDER : politique finale, obligations spécifiques, délais de fin de compte et durée maximale des copies indépendantes.]
La personne peut exercer, selon les conditions légales, accès, rectification, effacement, limitation, opposition et portabilité. Le retrait d’un accord marketing ne modifie pas les messages nécessaires à une réservation. Une réponse est due en principe dans un mois calendaire de la réception ; une prolongation légale motivée doit être portée à connaissance dans ce premier délai. Une vérification d’identité proportionnée et l’examen des droits des tiers peuvent être nécessaires. La copie immédiate proposée ne clôture pas automatiquement une demande plus large.
Réclamation : https://www.cnil.fr/fr/plaintes . Les recours juridictionnels restent ouverts. Aucune décision individuelle produisant des effets juridiques n’est prise par l’aide à la rédaction IA.
') on conflict(kind,version) do nothing;
insert into naitea_privacy_private.documents(kind,version,title,body) values('cookies','2026-12-06-draft1','Cookies, stockage local et préférences','# Cookies, stockage local et préférences

[PROJET] Version de travail du 6 décembre 2026 — validation juridique requise, non publiée.

## Fonctionnement nécessaire
La session professionnelle et les mécanismes de sécurité nécessitent des données techniques, dont le stockage de session du navigateur. Les brouillons locaux servent à ne pas perdre une saisie et ne doivent pas contenir de dossiers de familles. Turnstile protège les formulaires publics ; sa qualification et son usage sans traçage publicitaire sont à examiner dans leur configuration effective.

## État constaté
Aucun traceur facultatif analytics ou publicitaire actif n’a été constaté dans le périmètre audité. Les catégories facultatives restent désactivées. L’absence de bandeau de choix publicitaire n’autorise pas l’ajout d’un outil facultatif sans mécanisme préalable de choix. Le SDK professionnel chargé depuis jsDelivr implique une requête technique au distributeur, ce qui doit être indiqué même sans cookie publicitaire.

## En cas d’ajout futur
Le refus doit être aussi accessible que l’acceptation, sans case précochée. Les scripts facultatifs doivent rester bloqués avant un choix positif, et après son retrait. Un choix doit être spécifique, daté, prouvable et renouvelé selon la politique justifiée. Le paramétrage du navigateur ne remplace pas ce mécanisme. Aucun outil Meta ou analytics ne doit recevoir d’information familiale ou sensible.

[À VALIDER : inventaire final par parcours et navigateur, noms et durées exactes des stockages, exemption éventuelle des fonctions de sécurité, durée et interface des préférences en cas d’activation de traceurs facultatifs.]
Contact : contact@naitea.fr.
') on conflict(kind,version) do nothing;
insert into naitea_privacy_private.documents(kind,version,title,body) values('mentions_legales','2026-12-06-draft1','Mentions légales — projet de complément','# Mentions légales — projet de complément

Laureen DEMAN, entrepreneur individuel exerçant sous le nom KIDIGITAL, SIREN 943 666 222, SIRET 94366622200014, 31 rue Verte, 59710 Ennevelin, France. Contact : contact@naitea.fr.

Directrice de publication proposée : Laureen DEMAN. Application servie par Cloudflare ; base, authentification et photos professionnelles via Supabase, projet examiné à Francfort.

[À COMPLÉTER : raisons sociales, adresses et coordonnées légales exactes des hébergeurs correspondant aux contrats de KIDIGITAL ; validation de toutes les mentions légalement requises.]

Chaque professionnelle répond de ses contenus, photos et mentions propres. Les droits de propriété intellectuelle, le signalement de contenu et les limites fonctionnelles doivent être présentés selon les services réellement ouverts. Ne pas reprendre une mention « réservations fermées » si elles sont ouvertes.
') on conflict(kind,version) do nothing;
insert into naitea_privacy_private.documents(kind,version,title,body) values('marketing','2026-12-06-draft1','Choix facultatif des nouvelles de la professionnelle','# Choix facultatif des nouvelles de la professionnelle

[PROJET] Version de travail du 6 décembre 2026 — validation juridique requise, non publiée.

## Votre choix
Je souhaite recevoir par email les nouvelles et offres de la professionnelle identifiée dans cet espace. Ce choix est facultatif. Je peux le retirer dans cet espace ou en contactant cette professionnelle, sans affecter une réservation ni les confirmations et annulations nécessaires à son exécution.

## Preuve et portée
L’accord s’applique à cette professionnelle uniquement, pour cette finalité et l’adresse que j’ai vérifiée. Il n’autorise ni la prospection d’une autre professionnelle ni la transmission de mon dossier de famille à une plateforme publicitaire. Une simple déclaration saisie par la professionnelle ou importée dans un fichier ne constitue pas cette preuve.

## Information complémentaire
La professionnelle responsable, son contact, la finalité, la durée et les destinataires sont précisés dans sa notice. Aucune case facultative n’est précochée. Une limitation du traitement ou un changement d’adresse retire cet accord, qui ne se réactive pas automatiquement.
[À VALIDER : information propre à chaque professionnelle, contenu et fréquence de la prospection, durée des preuves et mécanisme de désinscription de chaque futur envoi marketing. Aucun envoi marketing ne sera activé sur la seule présence de ce texte.]
') on conflict(kind,version) do nothing;
commit;
