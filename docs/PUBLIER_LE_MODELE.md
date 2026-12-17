# Publier le modèle d'installation de GéoPilot

À faire **une fois** par le mainteneur de GéoPilot, puis à chaque nouvelle version. Le résultat est un **lien d'installation** à envoyer aux responsables des structures (voir [INSTALLER_GEOPILOT.md](INSTALLER_GEOPILOT.md)).

> ⚠️ N'utilisez **jamais** votre Google Sheet de production comme modèle : sa copie emporterait la feuille « Utilisateurs », donc les codes d'accès de votre équipe. Le modèle est un Sheet **vide**, réservé à la distribution.

## 1. Créer le Sheet modèle (une fois)

1. Dans Google Drive : **Nouveau › Google Sheets**. Nommez-le « GéoPilot ».
2. **Extensions › Apps Script**. Dans le projet qui s'ouvre : ⚙️ **Paramètres du projet** :
   - notez l'**ID du script** ;
   - fuseau horaire : celui de la majorité des utilisateurs (chaque copie peut le changer).
3. Sur le poste, créez le dossier `modele/` à la racine du dépôt, avec un fichier `modele/.clasp.json` (jamais commité) :

   ```json
   { "scriptId": "<ID du script du modèle>", "rootDir": "../apps-script/dist" }
   ```

## 2. Envoyer le code dans le modèle (à chaque version)

```powershell
npm test
```

```powershell
npm run build
```

```powershell
cd modele; npx.cmd clasp push --force; cd ..
```

Ne lancez **pas** l'installation dans le modèle : il doit rester vide (pas de feuille « Utilisateurs » remplie, pas de base).

## 3. Partager le modèle (une fois)

1. Dans le Sheet modèle : **Partager** › Accès général › **Tous les utilisateurs disposant du lien** › rôle **Lecteur**.
2. Copiez l'adresse du Sheet et remplacez la fin `/edit…` par `/copy` :

   ```
   https://docs.google.com/spreadsheets/d/<ID du Sheet modèle>/copy
   ```

C'est le **lien d'installation**. Quiconque l'ouvre obtient sa propre copie (Sheet + script), dans son Drive, avec son compte. Aucune copie n'a accès à vos données, ni vous aux siennes.

Les copies existantes ne se mettent pas à jour toutes seules : pour une nouvelle version, chaque responsable refait une copie et y reprend ses données (sauvegarde puis import), ou vous lui transmettez les fichiers de `apps-script/dist/` à coller dans son projet.

## 4. Publier l'application de terrain (une fois, puis à chaque version)

L'application de terrain est **commune à toutes les structures** : chacune y est reliée par le lien que donne son assistant (`…/terrain/?serveur=<son adresse>`).

```powershell
npm run build:terrain
```

Copiez le contenu de `terrain-dist/` dans le dossier `terrain/` du dépôt GitHub Pages (`pages-site/`), puis envoyez-le. L'adresse publique doit correspondre à `page` dans `build/terrain.config.json` (actuellement `https://geotec-afrique-labo.github.io/terrain/`).

## 5. Lien à diffuser

Sur la page GitHub du projet (README), dans un e-mail ou un message :

> Pour installer GéoPilot avec votre compte Google : ouvrez le lien d'installation, cliquez sur « Créer une copie », puis suivez l'assistant (menu GéoPilot › Assistant d'installation et paramètres). Guide : docs/INSTALLER_GEOPILOT.md
