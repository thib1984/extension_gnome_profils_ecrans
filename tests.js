import GLib from 'gi://GLib';
import {
    appelerMutter, capturerConfiguration, decoderProfils, decrireConfiguration,
    empreinteEdid, lireEmpreintes,
    preparerConfiguration, SIGNATURE_APPLICATION,
} from './configurations.js';

function verifier(condition, message) {
    if (!condition)
        throw new Error(message);
}

function refuse(action, texte) {
    let erreur;
    try {
        action();
    } catch (cause) {
        erreur = cause;
    }
    verifier(erreur?.message.includes(texte), `Erreur attendue : ${texte}`);
}

const b = valeur => new GLib.Variant('b', valeur);
const u = valeur => new GLib.Variant('u', valeur);
const identite = ['DP-1', 'ACME', 'Ecran', '123'];
const mode = ['mode-1', 1920, 1080, 60, 1, [1, 2], {'is-current': b(true)}];
const etat = [
    7,
    [[identite, [mode], {'is-underscanning': b(false)}]],
    [[0, 0, 1, 0, true, [identite], {}]],
    {'layout-mode': u(1), 'supports-changing-layout-mode': b(true)},
];
const copie = objet => JSON.parse(JSON.stringify(objet));
const profil = capturerConfiguration(' Bureau ', etat);
verifier(profil.nom === 'Bureau', 'Le nom doit être normalisé.');
verifier(decoderProfils(JSON.stringify([profil, null, null, null, null]))[0].nom === 'Bureau',
    'Les profils doivent survivre à la sérialisation.');
const parametres = preparerConfiguration(profil, etat);
verifier(parametres[0] === 7 && parametres[1] === 2, 'Série actuelle et confirmation native requises.');
verifier(parametres[2][0][5][0][2].underscanning.deepUnpack() === false,
    'Le sous-balayage désactivé doit être conservé.');
new GLib.Variant(SIGNATURE_APPLICATION, parametres);

const deplace = [
    8, [[['HDMI-1', ...identite.slice(1)], [['nouveau-mode', ...mode.slice(1)]], {}]],
    [], etat[3],
];
const restauration = preparerConfiguration(profil, deplace);
verifier(restauration[0] === 8 &&
    restauration[2][0][5][0][0] === 'HDMI-1' &&
    restauration[2][0][5][0][1] === 'nouveau-mode',
    'Un écran unique doit être retrouvé après changement de port et identifiant de mode.');
refuse(() => preparerConfiguration(profil, [9, [], [], {}]), 'absent ou ambigu');
refuse(() => preparerConfiguration(profil, [
    9,
    [['HDMI-1', ...identite.slice(1)], ['HDMI-2', ...identite.slice(1)]]
        .map(id => [id, [mode], {}]),
    [], etat[3],
]), 'absent ou ambigu');

const autreMode = copie(profil);
autreMode.logiques[0].ecrans[0].frequence = 75;
refuse(() => preparerConfiguration(autreMode, etat), 'indisponible');
const autreEchelle = copie(profil);
autreEchelle.logiques[0].echelle = 1.5;
refuse(() => preparerConfiguration(autreEchelle, etat), 'indisponible');
refuse(() => preparerConfiguration(profil, [10, etat[1], [], {'layout-mode': u(2)}]),
    'disposition');
refuse(() => decoderProfils('{}'), 'cinq emplacements');
const invalide = copie(profil);
invalide.logiques[0].principal = false;
refuse(() => decoderProfils(JSON.stringify([invalide, null, null, null, null])), 'principal');

const identique = ['DP-2', ...identite.slice(1)];
const double = [
    11, [...etat[1], [identique, [mode], {}]],
    [...etat[2], [1920, 0, 1, 0, false, [identique], {}]], etat[3],
];
const doubleProfil = capturerConfiguration('Deux écrans identiques', double);
const doubleParametres = preparerConfiguration(doubleProfil, double);
verifier(doubleParametres[2][1][0] === 1920 &&
    doubleParametres[2][1][5][0][0] === 'DP-2',
    'Deux écrans identiques doivent conserver leurs ports et positions.');
const miroir = capturerConfiguration('Miroir', [
    12, double[1], [[0, 0, 2, 1, true, [identite, identique], {}]], etat[3],
]);
const miroirParametres = preparerConfiguration(miroir, double);
verifier(miroirParametres[2][0][2] === 2 &&
    miroirParametres[2][0][3] === 1 && miroirParametres[2][0][5].length === 2,
    'Le mode miroir, la rotation et l’échelle doivent être conservés.');
new GLib.Variant(SIGNATURE_APPLICATION, miroirParametres);

const edid = new Uint8Array(128);
edid.set([0, 255, 255, 255, 255, 255, 255, 0]);
edid[127] = (256 - edid.reduce((somme, valeur) => somme + valeur, 0) % 256) % 256;
const empreinte1 = empreinteEdid(edid);
const edid2 = edid.slice();
edid2[13] = 1;
edid2[127]--;
const empreinte2 = empreinteEdid(edid2);
verifier(empreinte1 !== empreinte2, 'Deux séries numériques différentes doivent distinguer les EDID.');
refuse(() => empreinteEdid(edid.slice(0, 127)), 'tronqué');
const corrompu = edid.slice();
corrompu[13]++;
refuse(() => empreinteEdid(corrompu), 'contrôle');
const extensionEdid = new Uint8Array(256);
extensionEdid.set(edid);
extensionEdid[126] = 1;
extensionEdid[127]--;
verifier(empreinteEdid(extensionEdid) !== empreinte1, 'L’empreinte doit couvrir les extensions EDID.');
extensionEdid[128] = 1;
refuse(() => empreinteEdid(extensionEdid), 'contrôle');

const empreintes = new Map([['DP-1', empreinte1], ['DP-2', empreinte2]]);
const profilEdid = capturerConfiguration('Deux EDID distincts', double, empreintes);
verifier(decoderProfils(JSON.stringify([profilEdid, null, null, null, null]))
    [0].logiques[0].ecrans[0].edid === empreinte1, 'L’empreinte doit être persistée.');
const inversees = new Map([['DP-1', empreinte2], ['DP-2', empreinte1]]);
const permutation = preparerConfiguration(profilEdid, double, inversees);
verifier(permutation[2][0][5][0][0] === 'DP-2' &&
    permutation[2][1][5][0][0] === 'DP-1',
    'L’EDID doit primer sur le port après permutation des deux écrans.');
const ancienProfil = preparerConfiguration(doubleProfil, double, inversees);
verifier(ancienProfil[2][0][5][0][0] === 'DP-1',
    'Les anciens profils sans empreinte doivent conserver leur comportement.');
const illisibles = preparerConfiguration(profilEdid, double);
verifier(illisibles[2][0][5][0][0] === 'DP-1', 'Sans EDID, le port d’origine reste utilisable.');
refuse(() => preparerConfiguration(profilEdid, double,
    new Map([['DP-1', empreinte2], ['DP-2', empreinte2]])), 'absent ou ambigu');
const seulProfil = copie(profilEdid);
seulProfil.logiques.pop();
const seulDeplace = [
    13, [[['HDMI-1', ...identite.slice(1)], [mode], {}]], [], etat[3],
];
verifier(preparerConfiguration(seulProfil, seulDeplace, new Map([['HDMI-1', empreinte1]]))
    [2][0][5][0][0] === 'HDMI-1', 'Un écran avec EDID doit rester identifiable sans son jumeau.');
refuse(() => preparerConfiguration(seulProfil, seulDeplace,
    new Map([['HDMI-1', empreinte2]])), 'absent ou ambigu');
refuse(() => preparerConfiguration(seulProfil, seulDeplace), 'absent ou ambigu');
const memesEdid = new Map([['DP-1', empreinte1], ['DP-2', empreinte1]]);
const indiscernables = capturerConfiguration('Mêmes EDID', double, memesEdid);
verifier(preparerConfiguration(indiscernables, double, memesEdid)[2][1][5][0][0] === 'DP-2',
    'Des EDID identiques doivent conserver la distinction par port.');
const mauvaisEdid = copie(profilEdid);
mauvaisEdid.logiques[0].ecrans[0].edid = '../edid';
refuse(() => decoderProfils(JSON.stringify([mauvaisEdid, null, null, null, null])), 'invalide');
verifier((await lireEmpreintes(etat)).size === 0,
    'Un écran unique sans empreinte enregistrée ne nécessite aucune lecture EDID.');

const description = decrireConfiguration(profilEdid);
verifier(description.includes(empreinte1) && description.includes(empreinte2) &&
    description.includes('x=1920, y=0') && description.includes('1920 × 1080 à 60.000 Hz') &&
    description.includes('Série GNOME : 123'),
    'Les informations doivent exposer identités, EDID et positions sans confondre les doublons.');
const descriptionMiroir = decrireConfiguration(miroir);
verifier(descriptionMiroir.includes('Miroir : DP-1 + DP-2') &&
    descriptionMiroir.includes('200 % — rotation : 90°') &&
    descriptionMiroir.includes('EDID SHA-256 : non renseigné'),
    'Les détails doivent expliquer miroir, rotation et absence d’EDID dans un ancien profil.');

if (ARGV.includes('--live')) {
    const courant = await appelerMutter('GetCurrentState');
    const avertissements = [];
    const avertir = message => avertissements.push(message);
    const empreintesReelles = await lireEmpreintes(courant, null, null, avertir);
    const sauvegarde = capturerConfiguration('Vérification', courant, empreintesReelles);
    const relues = await lireEmpreintes(courant, sauvegarde, null, avertir);
    const toutes = await lireEmpreintes(courant, null, null, avertir, true);
    verifier(!avertissements.length, avertissements.join('\n'));
    verifier(toutes.size === courant[1].length,
        'Les informations doivent lire aussi les EDID des écrans sans doublon.');
    for (const [connecteur, empreinte] of empreintesReelles) {
        verifier(relues.get(connecteur) === empreinte, 'Les lectures EDID doivent être stables.');
        print(`EDID ${connecteur} : ${empreinte}`);
    }
    const verification = preparerConfiguration(sauvegarde, courant, relues);
    verification[1] = 0;
    await appelerMutter('ApplyMonitorsConfig',
        new GLib.Variant(SIGNATURE_APPLICATION, verification));
    print('Mutter accepte la configuration actuelle (vérification seule, aucun changement).');
}
print('Vérifications réussies.');
