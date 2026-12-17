# GéoPilot : diagnostic et plan d'optimisation

*Analyse du 17/12/2026. Version analysée : GéoPilot 2.5.0 (commit 7f60e13).*

## 1. Ce qui est déjà solide

| Domaine | Acquis |
|---|---|
| Affaires | Fiche projet, missions NF P 94-500, statut, échéance, budget, client |
| Terrain | Sondages (type, profondeurs prévue / atteinte, état, observations SPT) |
| Programme | Programme général du marché, sondages restants, cadence, diagramme de Gantt |
| Chantier | Journal (horaires, équipe, mètres forés), photos d'échantillons |
| Laboratoire | Registre des essais, GéoLab (classification GTR) |
| Calcul | GéoPressio (NF EN ISO 22476-4), GéoFond (NF P 94-261), GéoPieu (NF P 94-262) |
| Pilotage | Alertes, finances (devis, factures, dépenses), rapport client paramétrable avec logo |
| Technique | Base partagée sur Drive, fusion des modifications, sauvegarde quotidienne, 56 tests automatiques |

## 2. Manques constatés

### A. Gestion des programmes et des projets

1. **L'avancement du projet est saisi à la main.** Le champ « Avancement % » n'est pas relié au programme, aux essais ni aux jalons. Le tableau de bord peut donc afficher 75 % alors que le terrain est à 40 %.
2. **Les phases de mission ne sont pas modélisées.** Une G2 AVP ou une G5 ne crée ni tâches types, ni livrables, ni délais. Chaque programme est ressaisi de zéro.
3. **Aucun planning de référence.** Les dates prévues peuvent être modifiées sans trace. On ne peut donc pas mesurer le glissement par rapport au planning signé.
4. **Pas d'enchaînement des tâches.** Le terrain, le laboratoire et le rapport ne sont pas reliés, donc le retard d'un sondage ne décale pas la date de remise.
5. **Pas de plan de charge des ateliers.** Une foreuse ou une équipe peut être affectée à deux chantiers le même jour sans alerte.
6. **Pas de vue multi-projets sur un même axe de temps.** Le planning global affiche un Gantt par projet, et non le portefeuille entier.
7. **Les délais des essais longs ne sont pas planifiés.** L'œdomètre (3 à 4 semaines), le CBR avec imbibition (4 jours) et le cisaillement ne sont pas pris en compte, alors qu'ils déterminent souvent la date du rapport.

### B. Métier géotechnique

8. **Les sondages n'ont pas de coordonnées** (X, Y, Z, système). Il n'y a donc ni plan d'implantation ni contrôle de l'écart entre position prévue et position réelle.
9. **Pas de log de sondage.** Il manque la coupe lithologique par passes, avec les profils SPT, pression limite pl\*, EM et la nappe en fonction de la profondeur. C'est le premier document que le client attend.
10. **Nappe non suivie dans le temps.** Les relevés piézométriques ne sont pas enregistrés, alors qu'ils sont décisifs pour GéoFond et GéoPieu et pour les terrassements.
11. **Valeurs de norme à confirmer.** Le README signale que les coefficients des tableaux normatifs n'ont pas été vérifiés sur le texte officiel. Tant que ce n'est pas fait, les notes de calcul ne peuvent pas être signées.
12. **Pas de circuit de vérification des essais.** Il manque l'opérateur, le vérificateur, la date de validation et le matériel utilisé, avec son étalonnage. C'est exigé pour une démarche ISO 17025 ou une accréditation.

### C. Logiciel

13. **Les rôles ne sont pas appliqués.** Le serveur transmet le rôle (Technicien, etc.), mais l'interface ne l'utilise pas : un technicien voit les marges et les factures et peut tout modifier.
14. **Pas d'historique des modifications.** On ne sait pas qui a changé une profondeur ou un montant, ni quand.
15. **La fusion travaille au niveau du projet entier.** Deux collègues qui modifient deux sondages différents du même projet sont en conflit, et l'une des saisies est perdue.
16. **Le mode hors ligne n'est pas complet sur le terrain.** La version en ligne ne fonctionne pas sans réseau (pas de service worker), alors que les chantiers sont souvent sans couverture.
17. **Les documents ne sont que des fiches.** Les PDF (PV, rapports, plans) ne sont pas stockés, contrairement aux photos qui le sont sur Drive.
18. **Les alertes ne sortent pas de l'application.** Il n'y a pas de récapitulatif par e-mail des échéances et des retards.
19. **Le code tient dans un fichier unique de 7 400 lignes.** Il est plus difficile à maintenir et à tester : l'interface n'a aucun test automatique.

## 3. Plan d'optimisation proposé

Chaque lot est livrable et utilisable seul, dans l'ordre conseillé.

### Lot 1 : Pilotage fiable du programme (priorité haute, environ 2 jours)
- **Avancement calculé.** Il combine le programme de terrain, le laboratoire, les jalons et le rapport, avec une pondération réglable par mission. La saisie manuelle reste possible en forçage, signalée comme telle.
- **Gabarits de programme par mission** (G1 à G5). Ils proposent les lignes de sondages, les essais de laboratoire types, les jalons et les délais, à ajuster.
- **Planning de référence.** Un bouton « Figer le planning » enregistre les dates du programme signé ; le Gantt montre ensuite l'écart en jours.
- **Durées des essais de laboratoire.** Chaque type d'essai a une durée par défaut ; l'essai apparaît dans le Gantt et repousse la date de remise du rapport s'il finit trop tard.
- **Date de remise prévisionnelle.** Elle tient compte du terrain restant au rythme actuel, des essais de laboratoire et du temps de rédaction. Une alerte se déclenche si elle dépasse l'échéance contractuelle.

### Lot 2 : Portefeuille et ressources (environ 2 jours)
- **Gantt multi-projets** sur un axe commun, avec filtres par chef de projet, mission et statut.
- **Plan de charge des ateliers et équipes**, avec détection des doubles affectations, à partir du journal et des affectations.
- **Indicateurs** : rendement m/j par atelier et par type de sondage, taux de refus, délai moyen de remise par mission, marge par mission.

### Lot 3 : Données géotechniques (environ 3 jours)
- **Coordonnées des sondages** (X, Y, Z, système, prévu / réel) et plan d'implantation hors ligne, avec export CSV pour un logiciel de SIG.
- **Log de sondage** : passes lithologiques, niveau d'eau, profils N SPT, pl\*, EM et EM/pl\* en fonction de la profondeur. Il peut être imprimé et inséré dans le rapport.
- **Suivi piézométrique** : relevés datés et courbe, avec un niveau de calcul proposé à GéoFond et GéoPieu.
- **Circuit de vérification des essais** (saisi, vérifié, validé), avec le matériel utilisé et son étalonnage.

### Lot 4 : Sécurité et travail en équipe (environ 2 jours)
- **Droits par rôle** : Technicien (terrain, journal, photos), Laborantin (essais), Ingénieur (calculs et rapports), Direction (finances et marges).
- **Historique des modifications** par projet : qui, quand, quoi, avec retour arrière possible.
- **Fusion fine** sondage par sondage, essai par essai et ligne par ligne, pour qu'il n'y ait plus de conflit sur un projet entier.
- **Récapitulatif hebdomadaire par e-mail** des échéances, retards et factures impayées, envoyé chaque lundi par Apps Script.

### Lot 5 : Terrain et documents (environ 2 jours)
- **Application installable hors ligne (PWA)** pour les tablettes de chantier : saisie sans réseau, envoi au retour du réseau.
- **Pièces jointes PDF** stockées sur Drive, avec le même mécanisme que les photos.
- **Exports Excel** du programme, du journal et du registre de laboratoire.

### En parallèle : validation normative (indispensable avant tout usage contractuel)
Confronter les points listés dans `validation/points-norme.js` aux textes NF P 94-261, NF P 94-262 et NF EN ISO 22476-4, puis compléter le dossier de validation avec des cas publiés. Ce travail demande l'accès aux normes et la relecture d'un ingénieur ; il ne peut pas être fait par le logiciel seul.

## 4. Recommandations d'architecture

- Découper l'interface en modules (affaires, programme, terrain, laboratoire, rapports) tout en gardant la construction en un seul `Index.html` pour Apps Script.
- Ajouter des tests de l'interface (scénarios dans un navigateur sans fenêtre) pour les parcours principaux : créer un projet, saisir le programme, imprimer le rapport.
- Ajouter un numéro de version du schéma de données, pour migrer les bases existantes sans perte à chaque évolution.
