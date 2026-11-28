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

## Où se trouve quoi

Tout est rangé dans le dossier Drive **APPLICATIONS LABO › VIA CLAUDE › GéoPilot** :

| Élément | Rôle |
|---|---|
| Google Sheet **GéoPilot** | feuilles **Utilisateurs** (accès) et **Journal** (connexions) ; menu **GéoPilot** ; script de l'application (Extensions › Apps Script) |
| `GeoPilot-donnees.json` | la base de toute l'équipe — **ne pas supprimer** |
| `GeoPilot-sauvegardes/` | une copie de la base par jour |

## Gérer les accès (feuille « Utilisateurs »)

| Identifiant | Nom et prénom | Code d'accès | Rôle | Actif |
|---|---|---|---|---|
| ex. `B.GUEYE` | GUEYE Bassirou | code choisi | Technicien ou Administrateur | Oui / Non |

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

## Mettre à jour l'application

Sur le poste, dans le dossier du projet :

```powershell
npm run build
```

Cette commande crée `apps-script/dist/` : `Code.gs`, `Login.html`, `Index.html` et `appsscript.json`.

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
