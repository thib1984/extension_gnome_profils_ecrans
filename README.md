# Profils de configuration d’écrans

Extension développée et vérifiée sur **GNOME Shell 46**. Les versions 47 à 50
sont aussi déclarées compatibles, sans avoir été vérifiées sur chacune.
Elle utilise directement Mutter, sous Wayland comme sous Xorg, sans `xrandr`
ni dépendance supplémentaire.

<img width="517" height="506" alt="image" src="https://github.com/user-attachments/assets/94d861a9-8868-4385-ab01-22127cbd7e88" />


## Installation

Depuis un terminal dans votre session GNOME, clonez le dépôt puis lancez
l'installation :

```sh
git clone https://github.com/thib1984/extension_gnome_profils_ecrans.git
cd extension_gnome_profils_ecrans
./install.sh
```

Le script crée le paquet `dist/profils-ecrans@local.shell-extension.zip`, puis
l’installe uniquement pour votre utilisateur dans
`~/.local/share/gnome-shell/extensions/profils-ecrans@local/`.
Il ne modifie ni vos écrans ni vos profils et ne demande pas `sudo`.
En cas de réinstallation, il remplace les fichiers de cette extension.

**Fermez puis rouvrez votre session**, après avoir enregistré votre travail.
Sous Wayland, `Alt` + `F2`, `r` ne redémarre pas GNOME Shell.
Activez ensuite l’extension :

```sh
gnome-extensions enable profils-ecrans@local
```

Si toutes les extensions utilisateur sont désactivées, réactivez leur
interrupteur général dans l’application **Extensions**.

### Mise à jour

Depuis le dossier du dépôt :

```sh
git pull
./install.sh
```

Fermez puis rouvrez votre session et réactivez l'extension si nécessaire.

## Utilisation

Une icône d’écran apparaît dans la barre supérieure.
Survolez-la pour afficher le nom de l'extension ; la dernière entrée du menu
affiche sa version et ouvre le dépôt GitHub.

1. Réglez vos écrans dans **Paramètres → Écrans**. Le menu propose un raccourci.
2. Ouvrez un des cinq emplacements, puis **Sauvegarder la configuration actuelle…**.
3. Donnez-lui un nom, par exemple « Bureau », « Télétravail » ou « Présentation ».
4. Pour changer de disposition, ouvrez le profil puis choisissez **Appliquer…**.
5. Confirmez dans la fenêtre native de GNOME pour conserver cette disposition.
   Sans confirmation avant la fin du compte à rebours, GNOME restaure la précédente.

Chaque profil peut être renommé sans toucher aux écrans, ou remplacé par la
configuration actuelle. Une sauvegarde de remplacement indique explicitement
qu’elle écrase l’emplacement. Les cinq profils persistent entre les sessions.

Sont conservés : positions, écrans actifs et inactifs, écran principal,
résolutions, fréquences, échelles, rotations, mode miroir et sous-balayage
lorsque le matériel le propose. Il ne s’agit pas de positions de fenêtres.
Les réglages de luminosité, couleurs, HDR et profils ICC ne sont pas sauvegardés.

### Informations et détails des profils

Le menu **Informations sur les écrans…** ouvre une fenêtre défilante avec la
configuration actuelle : connecteurs, fabricant, modèle, série GNOME, empreinte
EDID complète (SHA-256), positions, écran principal, résolution, fréquence,
échelle, rotation, miroir et sous-balayage. Les écrans connectés désactivés sont
listés séparément. Le bouton **Copier** copie les informations dans le
presse-papiers ; **Fermer** ou `Échap` ferme la fenêtre.

Les EDID sont lus à l’ouverture, même pour les écrans sans doublon. Cette
consultation ne change ni les écrans ni les profils sauvegardés.
L’empreinte résume l’EDID complet : ce n’est pas le numéro de série textuel
fourni par GNOME.

Chaque profil propose aussi **Détails du profil…**, qui affiche ses réglages
enregistrés, sans lecture du matériel ni application. Un ancien profil sans
EDID indique « non renseigné » : sauvegardez-le à nouveau pour ajouter
l’identification des doublons.

## Sécurité et limites

- Un écran requis absent ou un mode devenu indisponible bloque l’application
  avant toute modification. Aucune disposition dégradée n’est inventée.
- Les écrans connectés mais absents du profil sont **désactivés** par ce profil.
- Un écran unique peut être retrouvé après changement de port. Si plusieurs
  écrans ont la même identité GNOME (fabricant, modèle et série textuelle),
  l’extension lit leurs EDID complets dans `/sys/class/drm`, sans `sudo`,
  et sauvegarde une empreinte SHA-256. Des EDID différents permettent de
  retrouver les écrans même après permutation des ports.
- La lecture EDID est asynchrone, à la sauvegarde, à l’application et à
  l’ouverture des informations.
  Elle reste nécessaire pour un écran avec empreinte enregistrée même si son
  jumeau est débranché. Un EDID différent sur le port attendu n’est jamais
  accepté à la place de celui enregistré.
- Si les EDID sont identiques, les ports restent nécessaires. Si la lecture
  échoue, une notification prévient du repli sur les ports ; une correspondance
  ambiguë est refusée. Plusieurs sorties DRM portant le même nom ne sont pas
  associées arbitrairement à un connecteur GNOME.
- Les anciens profils restent utilisables par connecteur. Après mise à jour,
  réglez la disposition voulue puis remplacez chaque profil concerné pour y
  enregistrer les empreintes EDID. Un simple renommage ne les ajoute pas.
  Un changement d’EDID (dock, pilote ou firmware) peut nécessiter une nouvelle
  sauvegarde du profil.
- Un branchement modifié pendant une opération peut provoquer un refus de
  Mutter : attendez la stabilisation des écrans, puis réessayez.
- Les configurations incompatibles avec le matériel, le pilote ou la politique
  d’administration sont refusées par Mutter, avec notification d’erreur.
- Après confirmation, GNOME conserve aussi la disposition dans sa configuration
  habituelle. L’extension n’applique aucun profil automatiquement au démarrage
  ou au branchement d’un écran.
- Le support déclaré couvre GNOME 46 à 50. Seule la version 46 a été vérifiée ;
  les autres versions peuvent comporter des changements d’API ou de Mutter.

## Vérification

Les contrôles utilisent GJS, déjà fourni avec GNOME :

```sh
gjs -m tests.js
gjs -m tests.js --live
node tests-informations.cjs
```

La seconde commande lit vos écrans et demande à Mutter de **vérifier seulement**
la configuration reconstruite (`ApplyMonitorsConfig`, méthode `0`).
Elle ne change pas la disposition.

## Sauvegarde des profils et diagnostic

Depuis ce dossier, après installation :

```sh
gsettings --schemadir schemas get org.gnome.shell.extensions.profils-ecrans profils > profils.gvariant
```

Pour restaurer cette sauvegarde :

```sh
gsettings --schemadir schemas set org.gnome.shell.extensions.profils-ecrans profils "$(cat profils.gvariant)"
```

Les données sont dans GSettings, chemin
`/org/gnome/shell/extensions/profils-ecrans/`, clé `profils`.
Pour consulter les erreurs :

```sh
journalctl --user -b -o cat | grep -F 'profils-ecrans@local'
```

## Désactivation et désinstallation

```sh
gnome-extensions disable profils-ecrans@local
gnome-extensions uninstall profils-ecrans@local
```

Les profils sont conservés dans GSettings. Pour les effacer volontairement
(opération irréversible sans sauvegarde), depuis ce dossier :

```sh
gsettings --schemadir schemas reset org.gnome.shell.extensions.profils-ecrans profils
```
