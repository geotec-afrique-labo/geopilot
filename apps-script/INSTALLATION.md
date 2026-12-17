# GéoPilot sur Google Sheets + Apps Script : installation

## Ce que fait cette version

- **La même application que la page autonome :** projets, sondages, laboratoire, GéoLab, GéoPressio, GéoFond, GéoPieu, finances et rapports.
- **Protégée par un code d'accès,** comme les autres applications du laboratoire.
  - L'adresse n'ouvre qu'une page de connexion : **Identifiant** et **Code d'accès**.
  - L'application et les données ne sont envoyées qu'après une connexion réussie.
  - Les personnes autorisées sont listées dans la feuille **Utilisateurs** du Google Sheet « GéoPilot ».
- **Une base partagée,** dans le fichier `GeoPilot-donnees.json`, à côté du Sheet dans le dossier Drive « GéoPilot ».
- **Plusieurs personnes en même temps.**
  - Chaque modification part sur le serveur en moins d'une seconde.
  - Les modifications des collègues arrivent toutes les 45 secondes.
  - Si deux personnes modifient en même temps, les deux versions sont fusionnées projet par projet.
- **Sans connexion,** les modifications restent sur le poste et repartent dès que le serveur répond.
- **Une copie de la base chaque jour,** dans le sous-dossier `GeoPilot-sauvegardes`. Les 60 dernières sont gardées.
- **Les PDF déposés dans les affaires** (rapports, PV, contrats) sont rangés dans le sous-dossier `GeoPilot-documents`, sous le nom « identifiant - code de l'affaire nom du fichier.pdf ». 10 Mo au plus par fichier.
- **Une application de terrain** installable sur tablette et utilisable sans réseau (voir plus bas).

## Où se trouve quoi

Tout est rangé dans le dossier Drive **APPLICATIONS LABO › VIA CLAUDE › GéoPilot** :

| Élément | Rôle |
|---|---|
| Google Sheet **GéoPilot** | feuilles **Utilisateurs** (accès) et **Journal** (connexions) ; menu **GéoPilot** ; script de l'application (Extensions › Apps Script) |
| `GeoPilot-donnees.json` | la base de toute l'équipe — **ne pas supprimer** |
| `GeoPilot-sauvegardes/` | une copie de la base par jour |

## Gérer les accès (feuille « Utilisateurs »)

| Identifiant | Nom et prénom | Code d'accès | Rôle | Actif | E-mail | Récapitulatif hebdomadaire |
|---|---|---|---|---|---|---|
| ex. `B.GUEYE` | GUEYE Bassirou | code choisi | Technicien, Laborantin, Ingénieur, Direction ou Administrateur | Oui / Non | adresse (facultative) | Oui / Non |

### Rôles

| Rôle | Peut modifier |
|---|---|
| Technicien | terrain : sondages, programme, journal de chantier, photos, relevés piézométriques |
| Laborantin | essais de laboratoire (et photos d'échantillons) |
| Ingénieur | terrain, laboratoire, fiche de l'affaire, jalons, documents et notes de calcul, ressources ; création et suppression d'affaires |
| Direction | tout, finances comprises |
| Administrateur | tout, finances comprises |

- Tous les rôles consultent les affaires et impriment les rapports. Les montants (budget, factures, marges) ne s'affichent qu'aux rôles Direction et Administrateur.
- Le **serveur refuse** tout enregistrement qui modifie une partie interdite au rôle ; le refus est noté dans la feuille **Journal**.
- ⚠️ **Rôle vide ou inconnu = Technicien.** Avant de mettre à jour une installation existante, vérifiez la colonne « Rôle » de chaque personne.

- **Ajouter une personne :** une nouvelle ligne. L'identifiant ne tient pas compte des majuscules.
- **Retirer l'accès :** mettre **Non** dans « Actif ». La session en cours est coupée à son prochain enregistrement.
- **Un code vide n'ouvre jamais l'application.**
- **Après 5 codes faux,** l'identifiant est bloqué 15 minutes.
- Une session dure 6 heures sans activité. Le bouton **Déconnexion** (en bas à droite) ferme la session. Il efface aussi la copie des données gardée dans le navigateur, ce qui est utile sur une tablette partagée.
- La feuille **Journal** note chaque connexion, refus et déconnexion.

⚠️ Ne partagez pas le Google Sheet en modification : quiconque peut le modifier peut lire les codes.

## Première mise en service (une seule fois)

1. Ouvrez le Google Sheet **GéoPilot**. Patientez quelques secondes : le menu **GéoPilot** apparaît.
2. Cliquez sur **GéoPilot**, puis **Installer / vérifier**.
   - Google demande une autorisation : choisissez votre compte, puis **Autoriser**.
   - Si un écran « Google n'a pas validé cette application » s'affiche, cliquez sur **Paramètres avancés**, puis **Accéder à GéoPilot**.
3. Dans la feuille **Utilisateurs**, saisissez votre **code d'accès** dans la colonne C.
4. Menu **GéoPilot**, puis **Ouvrir l'application** : l'adresse de l'application s'affiche. C'est elle qu'il faut donner à l'équipe.

## Récapitulatif hebdomadaire par e-mail

Chaque lundi entre 7 h et 8 h, les personnes actives qui ont une adresse dans « E-mail » et **Oui** dans « Récapitulatif hebdomadaire » reçoivent :

- les remises de rapport dépassées et celles des 14 prochains jours ;
- les jalons en retard et ceux de la semaine ;
- les sondages en refus et les essais de laboratoire en attente ;
- le matériel dont l'étalonnage est expiré ou expire dans les 30 jours ;
- les factures échues non réglées (rôles Direction et Administrateur seulement).

Menu **GéoPilot** du Google Sheet :

- **Programmer le récapitulatif du lundi** : active l'envoi automatique. Google demande une fois l'autorisation d'envoyer des e-mails.
- **Envoyer le récapitulatif maintenant** : envoi immédiat, pour essayer.
- **Arrêter le récapitulatif du lundi** : coupe l'envoi automatique.

Après une mise à jour, lancez une fois **Installer / vérifier** : les en-têtes de la feuille « Utilisateurs » sont complétés (les lignes existantes ne changent pas).

## Application de terrain (tablettes, sans réseau)

C'est une copie de GéoPilot que l'on **installe** sur la tablette (« Installer l'application » ou « Ajouter à l'écran d'accueil »). Elle s'ouvre et s'utilise **sans réseau** ; les saisies partent vers la base partagée dès que le réseau revient.

- Même identifiant, même code, mêmes droits et même base que la version Apps Script.
- Première ouverture : réseau obligatoire, pour se connecter et charger la base.
- Ensuite, sans réseau : l'application s'ouvre avec la dernière base et l'identité de la personne ; les saisies restent sur l'appareil.
- Au retour du réseau : envoi automatique et fusion avec les saisies des collègues. Si la session a expiré (6 h sans échange), le code est redemandé ; les saisies sont gardées.
- Si le serveur refuse des saisies (droits insuffisants), un bouton **Télécharger mes saisies** permet de les récupérer (format sauvegarde, à réimporter par un administrateur).
- **Déconnexion** efface les données et l'identité de l'appareil : à faire sur une tablette prêtée.

### Construire et publier

```powershell
npm run build:terrain
```

Le dossier `terrain-dist/` est à publier tel quel dans le dossier `terrain/` du site GitHub Pages. Une seule application de terrain sert toutes les installations : chaque tablette est reliée à son GéoPilot par le lien que donne l'assistant d'installation (`…/terrain/?serveur=<adresse /exec>`). Pour une application liée à un seul serveur, renseignez `serveur` dans `build/terrain.config.json`. Le serveur doit avoir été mis à jour (`clasp push` puis nouvelle version du même déploiement) pour répondre à l'application de terrain.

## Mettre à jour l'application

Sur le poste, dans le dossier du projet :

```powershell
npm run build
```

Cette commande crée `apps-script/dist/` : `Code.gs`, `Droits.gs`, `Recap.gs`, `Login.html`, `Index.html` et `appsscript.json`.

```powershell
npx.cmd clasp push --force
```

```powershell
npx.cmd clasp deploy --deploymentId <ID de déploiement> --description "GéoPilot x.y.z"
```

L'ID de déploiement est celui de l'adresse de l'application (`.../macros/s/<ID>/exec`). Avec cet ID, l'adresse ne change pas.

### Depuis GitHub (facultatif)

Le workflow « Déploiement Apps Script » ne se lance plus tout seul. Pour l'utiliser :

1. Ouvrez **Settings**, puis **Environments**, puis **production**.
2. Mettez à jour deux secrets :
   - `APPS_SCRIPT_ID` : dans Apps Script, ⚙️ **Paramètres du projet**, **ID du script**.
   - `APPS_SCRIPT_DEPLOYMENT_ID` : l'ID de déploiement de l'application.
3. Lancez-le à la main : onglet **Actions**, « Déploiement Apps Script », puis **Run workflow**.

## Reprendre les données de la version autonome

1. Dans la page autonome, ouvrez la fenêtre **Sauvegarde & Multi-appareils** (icône 🛡). Cliquez sur **Exporter l'archive GéoPilot (.json)**.
2. Dans l'application, ouvrez la même fenêtre, choisissez le fichier, puis cliquez sur **Importer et écraser**.

⚠️ L'import **remplace la base de toute l'équipe**. La copie du jour se trouve dans `GeoPilot-sauvegardes` en cas d'erreur.

## Bon à savoir

- **Taille maximale de la base : 10 Mo.**
- **Modifier l'application :** modifiez la page autonome et les moteurs à la racine du dépôt, jamais `apps-script/dist/`, qui est régénéré à chaque construction.
