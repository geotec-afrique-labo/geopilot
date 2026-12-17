# GéoPilot

Gestion des projets géotechniques (missions NF P 94-500, sondages, laboratoire, planning, finances) et suite de calcul intégrée :

| Module | Objet | Norme |
|---|---|---|
| **GéoLab** | essais d'identification et classification des sols | NF P 11-300 (GTR) |
| **GéoPressio** | dépouillement de l'essai pressiométrique Ménard | NF EN ISO 22476-4 |
| **GéoFond** | fondations superficielles : portance, excentrement, tassement | NF P 94-261 |
| **GéoPieu** | fondations profondes : pointe, frottement, compression et traction | NF P 94-262 |

> ⚠️ **Valeurs de norme à confirmer.** Les coefficients des tableaux normatifs ont été programmés sans confrontation au texte officiel. La liste figure dans [`validation/points-norme.js`](validation/points-norme.js) et dans la section 5 du dossier de validation. Les résultats sont une aide au dimensionnement, à valider par un ingénieur.

## Deux façons d'utiliser GéoPilot

1. **Page autonome :** ouvrir [`g_opilot_application_de_gestion_g_otechnique.html`](g_opilot_application_de_gestion_g_otechnique.html) dans un navigateur.
   - Fonctionne hors ligne, grâce au dossier `lib/`.
   - Les données restent dans ce navigateur.
2. **Application web liée au Google Sheet « GéoPilot » :**
   - Accès protégé par identifiant et code (feuille « Utilisateurs »).
   - Une base partagée par toute l'équipe sur Google Drive.
   - Fusion des modifications simultanées.
   - Une sauvegarde par jour.
   - Installation : [`apps-script/INSTALLATION.md`](apps-script/INSTALLATION.md).

## Installer GéoPilot dans une autre structure

Chaque structure installe sa propre copie avec son compte Google, sans toucher au code : un lien « Créer une copie » du Google Sheet modèle, puis un assistant (menu GéoPilot) pour le compte administrateur, les paramètres (nom, dossier Drive des PDF, copie des PDF par e-mail, récapitulatif) et la publication.

**[➜ Installer GéoPilot](https://geotec-afrique-labo.github.io/geopilot/installer/)** (page d'installation)

- Guide du responsable : [`docs/INSTALLER_GEOPILOT.md`](docs/INSTALLER_GEOPILOT.md)
- Lanceur de GEOTEC : [geotec-afrique-labo.github.io/geopilot](https://geotec-afrique-labo.github.io/geopilot/) ouvre l'application de GEOTEC (fichier `index.html` à la racine du dépôt, servi par GitHub Pages)
- Publier le modèle et l'application de terrain : [`docs/PUBLIER_LE_MODELE.md`](docs/PUBLIER_LE_MODELE.md)

## Organisation du dépôt

```
g_opilot_application_de_gestion_g_otechnique.html   application (interface)
geolab.js · geopressio.js · geofond.js · geopieu.js  moteurs de calcul (sans interface, testés sous Node)
droits.js                                             droits par rôle, partagés par la page et le serveur Apps Script
xlsx.js                                               exports Excel (.xlsx écrit sans bibliothèque)
lib/                                                  Tailwind, Chart.js, Lucide (copies locales)
apps-script/src/                                      serveur Apps Script (Code.gs), paramètres et assistant (Installation.gs, Assistant.html), connexion (Login.html), synchronisation (cloud.js, sync.js), récapitulatif hebdomadaire (recap.js)
build/apps-script.js                                  construit apps-script/dist/ (un seul Index.html)
build/terrain.js                                      construit terrain-dist/ : application de terrain installable, hors ligne
tests/                                                tests node:test
validation/                                           cas de vérification et dossier de validation
.github/workflows/                                    tests à chaque envoi, déploiement Apps Script (manuel)
```

## Commandes

Il faut Node 20 ou plus récent. Aucune dépendance n'est nécessaire pour les tests.

```powershell
npm test
```

Lance tous les tests : moteurs, dossier de validation, serveur Apps Script simulé, fusion, construction.

```powershell
npm run validation
```

Régénère `validation/dossier-validation.html`.

```powershell
npm run build
```

Construit `apps-script/dist/`.

## Publier une version

1. Mettre à jour `version` dans `package.json`.
2. Envoyer les modifications sur GitHub : le workflow **Tests** doit être vert.
3. Mettre à jour l'application web avec `npm run build`, puis `clasp push` et `clasp deploy` (voir [`apps-script/INSTALLATION.md`](apps-script/INSTALLATION.md)).

## Licence

Logiciel propriétaire, tous droits réservés.
