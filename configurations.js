import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const SIGNATURE_APPLICATION = '(uua(iiduba(ssa{sv}))a{sv})';

Gio._promisify(Gio.File.prototype, 'enumerate_children_async', 'enumerate_children_finish');
Gio._promisify(Gio.File.prototype, 'load_contents_async', 'load_contents_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async', 'next_files_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'close_async', 'close_finish');

export function empreinteEdid(octets) {
    const entete = [0, 255, 255, 255, 255, 255, 255, 0];
    if (octets.length < 128 || octets.length !== (octets[126] + 1) * 128 ||
        !entete.every((valeur, i) => octets[i] === valeur))
        throw new Error('EDID absent, tronqué ou invalide.');
    for (let debut = 0; debut < octets.length; debut += 128) {
        if (octets.slice(debut, debut + 128).reduce((somme, valeur) => somme + valeur, 0) % 256)
            throw new Error('Somme de contrôle EDID invalide.');
    }
    return GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, octets);
}

export async function lireEmpreintes(etat, profil = null, annulation = null,
    avertir = message => console.warn(message), tous = false) {
    const ecrans = etat[1];
    const clesEnregistrees = new Set(
        (profil?.logiques ?? []).flatMap(logique => logique.ecrans)
            .filter(ecran => ecran.edid)
            .map(ecran => JSON.stringify(ecran.identite.slice(1))));
    const cles = ecrans.map(([id]) => JSON.stringify(id.slice(1)));
    const requis = ecrans.filter((ecran, i) =>
        tous || clesEnregistrees.has(cles[i]) || cles.some((cle, j) => j !== i && cle === cles[i]));
    const empreintes = new Map();
    if (!requis.length)
        return empreintes;
    const avertissements = [];
    try {
        const dossier = Gio.File.new_for_path('/sys/class/drm');
        const enumeration = await dossier.enumerate_children_async(
            'standard::name', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, annulation);
        const chemins = new Map();
        try {
            let fichiers;
            while ((fichiers = await enumeration.next_files_async(
                64, GLib.PRIORITY_DEFAULT, annulation)).length) {
                for (const fichier of fichiers) {
                    const nom = fichier.get_name();
                    const correspondance = /^card\d+-(.+)$/.exec(nom);
                    if (correspondance) {
                        const connecteur = correspondance[1];
                        const liste = chemins.get(connecteur) ?? [];
                        liste.push(dossier.get_child(nom).get_child('edid'));
                        chemins.set(connecteur, liste);
                    }
                }
            }
        } finally {
            await enumeration.close_async(GLib.PRIORITY_DEFAULT, null);
        }
        for (const [identite] of requis) {
            const connecteur = identite[0];
            try {
                const candidats = chemins.get(connecteur) ?? [];
                if (candidats.length !== 1)
                    throw new Error('Correspondance entre connecteur GNOME et DRM absente ou ambiguë.');
                const [octets] = await candidats[0].load_contents_async(annulation);
                empreintes.set(connecteur, empreinteEdid(octets));
            } catch (erreur) {
                if (annulation?.is_cancelled())
                    throw erreur;
                avertissements.push(`${connecteur} : ${erreur.message}`);
            }
        }
    } catch (erreur) {
        if (annulation?.is_cancelled())
            throw erreur;
        avertissements.push(erreur.message);
    }
    if (avertissements.length)
        avertir(`Identification EDID indisponible ; repli sur les ports si possible.\n${avertissements.join('\n')}`);
    return empreintes;
}

export function appelerMutter(methode, parametres = null, annulation = null) {
    return new Promise((resolve, reject) => {
        Gio.DBus.session.call(
            'org.gnome.Mutter.DisplayConfig',
            '/org/gnome/Mutter/DisplayConfig',
            'org.gnome.Mutter.DisplayConfig',
            methode, parametres, null, Gio.DBusCallFlags.NONE, 10000,
            annulation,
            (connexion, resultat) => {
                try {
                    resolve(connexion.call_finish(resultat).deepUnpack());
                } catch (erreur) {
                    reject(erreur);
                }
            });
    });
}

export function decoderProfils(texte) {
    const profils = JSON.parse(texte);
    if (!Array.isArray(profils) || profils.length !== 5)
        throw new Error('Le stockage doit contenir exactement cinq emplacements.');
    const entier = nombre => Number.isInteger(nombre) && nombre >= 0;
    for (const profil of profils) {
        if (profil === null)
            continue;
        if (!profil || typeof profil.nom !== 'string' ||
            !profil.nom.trim() || profil.nom.length > 60 ||
            ![1, 2].includes(profil.disposition) ||
            !Array.isArray(profil.logiques) || !profil.logiques.length)
            throw new Error('Profil enregistré invalide.');
        let principaux = 0;
        for (const logique of profil.logiques) {
            if (!logique || !entier(logique.x) || !entier(logique.y) ||
                !Number.isFinite(logique.echelle) || logique.echelle <= 0 ||
                !entier(logique.rotation) || logique.rotation > 7 ||
                typeof logique.principal !== 'boolean' ||
                !Array.isArray(logique.ecrans) || !logique.ecrans.length)
                throw new Error('Disposition enregistrée invalide.');
            principaux += Number(logique.principal);
            for (const ecran of logique.ecrans) {
                if (!ecran || !Array.isArray(ecran.identite) ||
                    ecran.identite.length !== 4 ||
                    !ecran.identite.every(champ => typeof champ === 'string') ||
                    !ecran.identite[0] || typeof ecran.mode !== 'string' ||
                    !ecran.mode || !entier(ecran.largeur) || !ecran.largeur ||
                    !entier(ecran.hauteur) || !ecran.hauteur ||
                    !Number.isFinite(ecran.frequence) || ecran.frequence <= 0 ||
                    typeof ecran.entrelace !== 'boolean' ||
                    !['fixed', 'variable'].includes(ecran.typeFrequence) ||
                    (ecran.edid !== undefined &&
                     (typeof ecran.edid !== 'string' || !/^[0-9a-f]{64}$/.test(ecran.edid))) ||
                    (ecran.sousBalayage !== null &&
                     typeof ecran.sousBalayage !== 'boolean'))
                    throw new Error('Écran enregistré invalide.');
            }
        }
        if (principaux !== 1)
            throw new Error('Un profil doit avoir exactement un écran principal.');
    }
    return profils;
}

export function capturerConfiguration(nom, etat, empreintes = new Map()) {
    const [, ecrans, logiques, proprietes] = etat;
    const profil = {
        nom: nom.trim(),
        disposition: proprietes['layout-mode']?.deepUnpack() ?? 1,
        logiques: logiques.map(([x, y, echelle, rotation, principal, identites]) => ({
            x, y, echelle, rotation, principal,
            ecrans: identites.map(identite => {
                const ecran = ecrans.find(([id]) => id[0] === identite[0]);
                const mode = ecran?.[1].find(m => m[6]['is-current']?.deepUnpack());
                if (!mode)
                    throw new Error(`Mode actif introuvable pour ${identite[0]}.`);
                return {
                    identite,
                    ...(empreintes.has(identite[0]) ? {edid: empreintes.get(identite[0])} : {}),
                    mode: mode[0],
                    largeur: mode[1],
                    hauteur: mode[2],
                    frequence: mode[3],
                    entrelace: mode[6]['is-interlaced']?.deepUnpack() ?? false,
                    typeFrequence: mode[6]['refresh-rate-mode']?.deepUnpack() ?? 'fixed',
                    sousBalayage: ecran[2]['is-underscanning']?.deepUnpack() ?? null,
                };
            }),
        })),
    };
    decoderProfils(JSON.stringify([profil, null, null, null, null]));
    return profil;
}

export function decrireConfiguration(profil) {
    const rotations = ['0°', '90°', '180°', '270°',
        '0° avec réflexion', '90° avec réflexion', '180° avec réflexion', '270° avec réflexion'];
    const blocs = [
        `Disposition : coordonnées ${profil.disposition === 1 ? 'logiques' : 'physiques'}.`,
        'L’identité GNOME regroupe fabricant, modèle et série textuelle.\n' +
        'L’empreinte SHA-256 résume l’EDID complet, ce n’est pas un numéro de série.\n' +
        'Des empreintes différentes distinguent les écrans, même si leurs séries GNOME sont identiques.\n' +
        'Sans empreinte ou avec des EDID identiques, le port sert de repli.',
    ];
    for (const logique of profil.logiques) {
        for (const ecran of logique.ecrans) {
            const [port, fabricant, modele, serie] = ecran.identite;
            blocs.push([
                `${port} — ${fabricant} ${modele}`,
                `Série GNOME : ${serie || 'non renseignée'}`,
                `EDID SHA-256 : ${ecran.edid ?? 'non renseigné'}`,
                `Position : x=${logique.x}, y=${logique.y}${logique.principal ? ' — principal' : ''}`,
                `Résolution : ${ecran.largeur} × ${ecran.hauteur} à ${ecran.frequence.toFixed(3)} Hz`,
                `Échelle : ${logique.echelle * 100} % — rotation : ${rotations[logique.rotation]}`,
                `Mode : ${ecran.mode} — fréquence ${ecran.typeFrequence === 'variable' ? 'variable' : 'fixe'}` +
                    (ecran.entrelace ? ' — entrelacé' : ''),
                `Sous-balayage : ${ecran.sousBalayage === null ? 'non proposé' :
                    ecran.sousBalayage ? 'activé' : 'désactivé'}`,
                ...(logique.ecrans.length > 1 ? [
                    `Miroir : ${logique.ecrans.map(m => m.identite[0]).join(' + ')}`,
                ] : []),
            ].join('\n'));
        }
    }
    return blocs.join('\n\n');
}

export function preparerConfiguration(profil, etat, empreintes = new Map()) {
    decoderProfils(JSON.stringify([profil, null, null, null, null]));
    const [serie, ecrans, , proprietes] = etat;
    const utilises = new Set();
    const logiques = profil.logiques.map(logique => [
        logique.x, logique.y, logique.echelle, logique.rotation, logique.principal,
        logique.ecrans.map(sauvegarde => {
            const memeMateriel = ([identite]) =>
                identite.slice(1).every((champ, i) => champ === sauvegarde.identite[i + 1]);
            const candidats = ecrans.filter(memeMateriel);
            let admissibles = candidats;
            if (sauvegarde.edid) {
                admissibles = candidats.filter(([id]) => empreintes.get(id[0]) === sauvegarde.edid);
                if (!admissibles.length) {
                    // Sans EDID lisible, seul le port d’origine reste exploitable.
                    admissibles = candidats.filter(([id]) =>
                        id[0] === sauvegarde.identite[0] && !empreintes.has(id[0]));
                }
            }
            let ecran = admissibles.find(([id]) => id[0] === sauvegarde.identite[0]);
            if (!ecran && admissibles.length === 1)
                [ecran] = admissibles;
            if (!ecran)
                throw new Error(`Écran absent ou ambigu : ${sauvegarde.identite[0]}. Rebranchez-le sur son port d’origine.`);
            const connecteur = ecran[0][0];
            if (utilises.has(connecteur))
                throw new Error(`Écran utilisé plusieurs fois : ${connecteur}.`);
            utilises.add(connecteur);
            const compatibles = ecran[1].filter(mode =>
                mode[1] === sauvegarde.largeur && mode[2] === sauvegarde.hauteur &&
                Math.abs(mode[3] - sauvegarde.frequence) < 0.01 &&
                (mode[6]['is-interlaced']?.deepUnpack() ?? false) === sauvegarde.entrelace &&
                (mode[6]['refresh-rate-mode']?.deepUnpack() ?? 'fixed') === sauvegarde.typeFrequence &&
                mode[5].some(echelle => Math.abs(echelle - logique.echelle) < 0.000001));
            const mode = compatibles.find(m => m[0] === sauvegarde.mode) ?? compatibles[0];
            if (!mode)
                throw new Error(`Résolution, fréquence ou échelle indisponible : ${connecteur}.`);
            const options = {};
            if (sauvegarde.sousBalayage !== null) {
                if (!ecran[2]['is-underscanning'] && sauvegarde.sousBalayage)
                    throw new Error(`Sous-balayage indisponible : ${connecteur}.`);
                if (ecran[2]['is-underscanning'])
                    options.underscanning = new GLib.Variant('b', sauvegarde.sousBalayage);
            }
            return [connecteur, mode[0], options];
        }),
    ]);
    const options = {};
    if (proprietes['supports-changing-layout-mode']?.deepUnpack())
        options['layout-mode'] = new GLib.Variant('u', profil.disposition);
    else if (profil.disposition !== (proprietes['layout-mode']?.deepUnpack() ?? 1))
        throw new Error('Le mode de disposition enregistré n’est plus disponible.');
    return [serie, 2, logiques, options];
}
