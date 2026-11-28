# GéoPilot sur Google Apps Script : installation

## Ce que fait cette version

- **La même application que la page autonome :** projets, sondages, laboratoire, GéoLab, GéoPressio, GéoFond, GéoPieu, finances et rapports.
- **Une base partagée.** Les données ne restent plus dans le navigateur de chacun : elles sont enregistrées dans le fichier `GeoPilot-donnees.json`, sur le Google Drive du compte qui déploie.
- **Plusieurs personnes en même temps.**
  - Chaque modification part sur le serveur en moins d'une seconde. Un badge en bas à droite indique « Enregistré sur le serveur ».
  - Les modifications des collègues arrivent toutes les 45 secondes, et dès que l'on revient sur l'onglet.
  - Si deux personnes enregistrent en même temps, les deux versions sont fusionnées projet par projet. Si c'est le même projet, la version la plus récente est gardée et un message prévient.
- **Sans connexion,** les modifications restent sur le poste et repartent dès que le serveur répond.
- **Une copie de la base chaque jour,** dans le dossier Drive `GeoPilot-sauvegardes`. Les 60 dernières sont gardées.

> **Qui a accès ?** L'application est publiée pour « Tout utilisateur disposant d'un compte Google ». Toute personne connectée à Google et **qui a le lien** peut lire et modifier tous les projets. Ne diffusez le lien qu'à l'équipe. Pour restreindre l'accès plus tard, changez « Qui a accès » dans le déploiement.

## 1. Construire les fichiers

Sur le poste, dans le dossier du projet :

```powershell
npm run build
```

Cette commande crée `apps-script/dist/` avec trois fichiers : `Code.gs`, `Index.html` et `appsscript.json`. `Index.html` contient l'application complète. Les bibliothèques (Tailwind, Chart.js, Lucide) sont chargées en ligne, en versions figées.

Les mêmes fichiers sont aussi disponibles dans GitHub. Ouvrez l'onglet **Actions**, puis la dernière exécution « Tests », puis l'artefact `geopilot-…`.

## 2. Créer le projet Apps Script (une seule fois)

1. Ouvrez <https://script.google.com>, cliquez sur **Nouveau projet** et nommez-le `GéoPilot`.
2. **Code.gs** : remplacez tout le contenu par celui de `apps-script/dist/Code.gs`.
3. **Index** :
   - Cliquez sur ➕ à côté de « Fichiers », puis sur **HTML**.
   - Nommez le fichier exactement `Index`.
   - Collez-y tout le contenu de `apps-script/dist/Index.html`.
4. **Manifeste** :
   - Dans ⚙️ **Paramètres du projet**, cochez « Afficher le fichier manifeste appsscript.json ».
   - Remplacez son contenu par celui de `apps-script/dist/appsscript.json`.
5. Cliquez sur 💾 **Enregistrer**.
6. Choisissez la fonction **`initialiser`** dans la liste en haut, puis cliquez sur ▶ **Exécuter**.
   - Acceptez les autorisations : Drive, pour la base et les sauvegardes.
   - Le journal affiche l'adresse du fichier `GeoPilot-donnees.json` qui vient d'être créé.
7. Cliquez sur **Déployer**, puis **Nouveau déploiement**, puis ⚙️ et **Application Web**.
   - Exécuter en tant que : **Moi**.
   - Qui a accès : **Tout utilisateur disposant d'un compte Google**.
   - Cliquez sur **Déployer**. Copiez l'**URL de l'application Web** (à donner à l'équipe) et l'**ID de déploiement** (pour l'étape 4).

Lors de la première ouverture, la base partagée est créée à partir des données d'exemple.

## 3. Reprendre les données de la version autonome

1. Dans la page autonome (le fichier HTML ouvert sur le poste), ouvrez la fenêtre **Sauvegarde & Multi-appareils**. Elle s'ouvre par l'icône 🛡 en bas de la barre latérale, ou par le bouton de **Synthèse & Rapports**. Cliquez ensuite sur **Exporter l'archive GéoPilot (.json)**.
2. Dans l'application Apps Script, ouvrez la même fenêtre, choisissez le fichier, puis cliquez sur **Importer et écraser**.

⚠️ Dans la version Apps Script, l'import **remplace la base de toute l'équipe**. La copie du jour se trouve dans `GeoPilot-sauvegardes` en cas d'erreur.

## 4. Déploiement automatique depuis GitHub (facultatif)

À chaque **version publiée** dans GitHub (onglet **Releases**), le workflow « Déploiement Apps Script » fait trois choses :

1. Il lance tous les tests et le dossier de validation. **Rien n'est déployé si un test échoue.**
2. Il envoie les fichiers dans le projet Apps Script.
3. Il crée une nouvelle version du déploiement existant. **L'adresse de l'application ne change pas.**

Préparation (une seule fois) :

1. Activez l'API Apps Script du compte Google qui déploie : <https://script.google.com/home/usersettings>.
2. Sur le poste, connectez clasp à ce compte :

   ```powershell
   npx @google/clasp@2.4.2 login
   ```

   Une page Google s'ouvre : connectez-vous et acceptez. Le fichier `%USERPROFILE%\.clasprc.json` est alors créé.
3. Dans GitHub, ouvrez **Settings**, puis **Environments**, puis **New environment**. Nommez-le `production`. Ajoutez-y trois **secrets** :

   | Secret | Valeur |
   |---|---|
   | `CLASPRC_JSON` | tout le contenu du fichier `%USERPROFILE%\.clasprc.json` |
   | `APPS_SCRIPT_ID` | Apps Script, ⚙️ **Paramètres du projet**, **ID du script** |
   | `APPS_SCRIPT_DEPLOYMENT_ID` | l'ID de déploiement copié à l'étape 2.7 |

   `CLASPRC_JSON` donne accès aux projets Apps Script du compte Google. Ne le copiez nulle part ailleurs. Si vous le pouvez, utilisez un compte Google dédié à GéoPilot.
4. Pour publier une version :
   - Ouvrez **Releases**, puis **Draft a new release**.
   - Créez un tag (ex. `v2.5.0`, de préférence le numéro de `package.json`), puis cliquez sur **Publish release**.
   - Suivez le déploiement dans l'onglet **Actions**.

Le workflow peut aussi être lancé à la main : onglet **Actions**, « Déploiement Apps Script », puis **Run workflow**.

## Bon à savoir

- **Ne supprimez pas `GeoPilot-donnees.json`.** Si ce fichier disparaît, une base vide est recréée au prochain enregistrement. Il faut alors réimporter la dernière sauvegarde.
- **Taille maximale de la base : 10 Mo.** Les notes de calcul n'enregistrent que des saisies, c'est très en dessous.
- **Modifier l'application :** modifiez la page autonome et les moteurs à la racine du dépôt, jamais `apps-script/dist/`, qui est régénéré à chaque construction.
