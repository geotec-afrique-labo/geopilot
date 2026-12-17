# Installer GéoPilot dans votre structure

Ce guide s'adresse au **responsable de GéoPilot** dans une structure (laboratoire, bureau d'études). Il ne demande aucune connaissance en programmation : tout se fait depuis Google Sheets, avec votre propre compte Google.

## Ce qu'il faut

- Un compte Google (Gmail ou Google Workspace). C'est **ce compte** qui fait fonctionner GéoPilot :
  - la base de données, les photos et les PDF sont rangés dans **son Google Drive** ;
  - les e-mails (récapitulatif hebdomadaire, copie des PDF) partent de **son adresse**.
- Le **lien d'installation** que vous avez reçu. Il se termine par `/copy`.
- Environ 15 minutes.

## 1. Faire votre copie

1. Ouvrez le lien d'installation.
2. Si Google le demande, choisissez le compte qui portera GéoPilot (en haut à droite).
3. Cliquez sur **Créer une copie**. Le Google Sheet « Copie de GéoPilot » s'ouvre : il est à vous, et personne d'autre n'y a accès.

Vous pouvez le renommer (par exemple « GéoPilot — Mon laboratoire »).

## 2. Suivre l'assistant

Attendez quelques secondes que le menu **GéoPilot** apparaisse en haut, puis cliquez sur **GéoPilot › Assistant d'installation et paramètres**. Le panneau de droite vous guide en cinq étapes.

| Étape | Ce que vous faites |
|---|---|
| 1. Préparer GéoPilot | Cliquez sur **Préparer**, puis autorisez GéoPilot avec votre compte. Si « Google n'a pas validé cette application » s'affiche : **Paramètres avancés** › **Accéder à GéoPilot**. Un dossier « GéoPilot » est créé dans votre Drive. |
| 2. Votre compte administrateur | Choisissez votre identifiant et votre code d'accès pour ouvrir l'application. |
| 3. Paramètres | Nom de votre structure, dossier Drive des PDF, adresse qui reçoit une copie des PDF, jour et heure du récapitulatif. |
| 4. Publier l'application | Suivez les sept indications du panneau (**Déployer › Nouveau déploiement › Application Web**, exécuter en tant que **Moi**, accès **Tout le monde**), puis **Vérifier**. Les deux liens à donner à l'équipe s'affichent. |
| 5. Récapitulatif hebdomadaire | **Programmer l'envoi**. |

## 3. Ajouter l'équipe

Dans la feuille **Utilisateurs**, une ligne par personne :

| Identifiant | Nom et prénom | Code d'accès | Rôle | Actif | E-mail | Récapitulatif hebdomadaire |
|---|---|---|---|---|---|---|
| ex. `M.SOW` | SOW Moussa | code choisi | Technicien | Oui | facultatif | Oui / Non |

Rôles : **Technicien** (terrain), **Laborantin** (essais), **Ingénieur** (calculs, rapports, documents), **Direction** et **Administrateur** (tout, finances comprises).

Envoyez ensuite à chacun :
- **l'adresse de l'application**, à ouvrir au bureau ;
- **le lien de l'application de terrain**, pour les tablettes : à ouvrir une fois avec réseau, puis « Installer l'application ». Elle fonctionne ensuite sans réseau.

## Où vont les PDF ?

- Par défaut, dans le sous-dossier **GeoPilot-documents** du dossier « GéoPilot » de votre Drive.
- Pour les ranger ailleurs : ouvrez le dossier voulu dans Google Drive, copiez son adresse et collez-la dans le paramètre **Dossier Drive des PDF**. Un dossier d'un Drive partagé convient, si votre compte peut y écrire.
- Pour recevoir chaque nouveau PDF par e-mail : renseignez **Copie des PDF par e-mail** (une ou plusieurs adresses, séparées par des virgules).

## Changer un réglage plus tard

Tout se modifie sans toucher au code :
- **réglages** : menu GéoPilot › Assistant d'installation et paramètres, ou directement la feuille **Paramètres** ;
- **personnes et codes** : la feuille **Utilisateurs** (« Non » dans « Actif » retire l'accès) ;
- **jour ou heure du récapitulatif** : modifiez le paramètre, puis menu GéoPilot › Programmer le récapitulatif hebdomadaire.

## Sécurité

- Ne partagez pas le Google Sheet en modification : il contient les codes d'accès.
- L'application n'envoie aucune donnée sans identifiant et code valides ; après 5 codes faux, l'identifiant est bloqué 15 minutes.
- Une copie de la base est faite chaque jour dans **GeoPilot-sauvegardes** (60 jours gardés).
