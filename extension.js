import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {ajouterInfobulle, ajouterVersion} from './informations.js';

import {
    appelerMutter, capturerConfiguration, decoderProfils, decrireConfiguration, lireEmpreintes,
    preparerConfiguration, SIGNATURE_APPLICATION,
} from './configurations.js';

export default class ProfilsEcrans extends Extension {
    enable() {
        this._actif = true;
        this._occupe = false;
        this._annulation = new Gio.Cancellable();
        this._settings = this.getSettings();
        this._bouton = new PanelMenu.Button(0.0, this.metadata.name);
        this._bouton.add_child(new St.Icon({
            icon_name: 'video-display-symbolic',
            style_class: 'system-status-icon',
        }));
        Main.panel.addToStatusArea(this.uuid, this._bouton);
        ajouterInfobulle(this, this._bouton);
        this._signal = this._settings.connect('changed::profils', () => this._actualiserMenu());
        this._actualiserMenu();
    }

    disable() {
        this._actif = false;
        this._annulation.cancel();
        this._dialogue?.destroy();
        this._dialogue = null;
        this._settings.disconnect(this._signal);
        this._bouton.destroy();
        this._bouton = null;
        this._settings = null;
    }

    _lireProfils() {
        return decoderProfils(this._settings.get_string('profils'));
    }

    _ecrireProfils(profils) {
        if (!this._settings.set_string('profils', JSON.stringify(profils)))
            throw new Error('Impossible d’enregistrer les profils dans GSettings.');
    }

    _signaler(erreur) {
        console.error(`[${this.uuid}] ${erreur.stack ?? erreur}`);
        Main.notifyError('Profils d’écrans', erreur.message);
    }

    _lireEmpreintes(etat, profil, annulation, tous = false) {
        return lireEmpreintes(etat, profil, annulation, message => {
            console.warn(`[${this.uuid}] ${message}`);
            if (this._actif && !annulation.is_cancelled())
                Main.notify('Profils d’écrans', message);
        }, tous);
    }

    _actualiserMenu() {
        this._bouton.menu.removeAll();
        try {
            this._lireProfils().forEach((profil, index) => {
                const entree = new PopupMenu.PopupSubMenuMenuItem(
                    `${index + 1}. ${profil?.nom ?? 'Emplacement libre'}`);
                this._bouton.menu.addMenuItem(entree);
                if (profil) {
                    entree.menu.addAction('Appliquer…', () =>
                        this._executer(async annulation => {
                            const etat = await appelerMutter('GetCurrentState', null, annulation);
                            const empreintes = await this._lireEmpreintes(etat, profil, annulation);
                            if (!this._actif || annulation.is_cancelled())
                                return;
                            await appelerMutter('ApplyMonitorsConfig',
                                new GLib.Variant(SIGNATURE_APPLICATION,
                                    preparerConfiguration(profil, etat, empreintes)), annulation);
                        }));
                    entree.menu.addAction('Renommer…', () => this._demanderNom(index, false));
                    entree.menu.addAction('Détails du profil…', () => this._afficherInformations(profil));
                }
                entree.menu.addAction(profil ? 'Remplacer par la configuration actuelle…' :
                    'Sauvegarder la configuration actuelle…',
                () => this._demanderNom(index, true));
            });
        } catch (erreur) {
            const entree = new PopupMenu.PopupMenuItem('Profils illisibles — voir notification');
            entree.setSensitive(false);
            this._bouton.menu.addMenuItem(entree);
            this._signaler(erreur);
        }
        this._bouton.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._bouton.menu.addAction('Informations sur les écrans…', () => this._afficherInformations());
        this._bouton.menu.addSettingsAction('Paramètres des écrans', 'gnome-display-panel.desktop');
        ajouterVersion(this, this._bouton.menu);
    }

    _afficherInformations(profil = null) {
        if (this._dialogue)
            return;
        this._executer(async annulation => {
            let texte;
            if (profil) {
                texte = `Configuration enregistrée : ${profil.nom}\n` +
                    'Ces réglages ne sont pas forcément ceux actuellement appliqués.\n\n' +
                    decrireConfiguration(profil);
            } else {
                const etat = await appelerMutter('GetCurrentState', null, annulation);
                const empreintes = await this._lireEmpreintes(etat, null, annulation, true);
                const configuration = capturerConfiguration('Configuration actuelle', etat, empreintes);
                const actifs = new Set(configuration.logiques.flatMap(logique =>
                    logique.ecrans.map(ecran => ecran.identite[0])));
                const inactifs = etat[1].filter(([id]) => !actifs.has(id[0]));
                texte = 'Configuration actuelle — lecture seule\n' +
                    'Les EDID sont lus pour information, sans modifier les profils sauvegardés.\n\n' +
                    decrireConfiguration(configuration) +
                    `\n\nÉcrans connectés désactivés : ${inactifs.map(([id]) =>
                        `${id[0]} (${id[1]} ${id[2]})`).join(', ') || 'aucun'}`;
            }
            if (!this._actif || annulation.is_cancelled())
                return;
            const dialogue = new ModalDialog.ModalDialog();
            this._dialogue = dialogue;
            dialogue.connect('destroy', () => {
                if (this._dialogue === dialogue)
                    this._dialogue = null;
            });
            dialogue.contentLayout.add_child(new St.Label({
                text: profil ? `Profil : ${profil.nom}` : 'Informations sur les écrans',
                style_class: 'headline',
            }));
            const moniteur = Main.layoutManager.monitors[global.display.get_current_monitor()] ??
                Main.layoutManager.primaryMonitor;
            const facteur = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const defilement = new St.ScrollView({
                style: `width: ${Math.min(720, Math.floor(moniteur.width / facteur * 0.75))}px; ` +
                    `height: ${Math.min(440, Math.floor(moniteur.height / facteur * 0.55))}px;`,
                hscrollbar_policy: St.PolicyType.NEVER,
                vscrollbar_policy: St.PolicyType.AUTOMATIC,
            });
            const contenu = new St.BoxLayout({vertical: true, x_expand: true});
            const description = new St.Label({text: texte, x_expand: true});
            description.clutter_text.set_line_wrap(true);
            description.clutter_text.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
            description.clutter_text.set_ellipsize(Pango.EllipsizeMode.NONE);
            description.clutter_text.set_selectable(true);
            contenu.add_child(description);
            defilement.set_child(contenu);
            dialogue.contentLayout.add_child(defilement);
            dialogue.setButtons([
                {label: 'Copier', action: () =>
                    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, texte)},
                {label: 'Fermer', key: Clutter.KEY_Escape, default: true,
                    action: () => dialogue.close()},
            ]);
            if (!dialogue.open()) {
                dialogue.destroy();
                throw new Error('Impossible d’ouvrir les informations des écrans.');
            }
        });
    }

    async _executer(action) {
        if (this._occupe) {
            Main.notify('Profils d’écrans', 'Une opération est déjà en cours.');
            return;
        }
        this._occupe = true;
        const annulation = this._annulation;
        try {
            await action(annulation);
        } catch (erreur) {
            if (!annulation.is_cancelled() && this._actif)
                this._signaler(erreur);
        } finally {
            if (this._annulation === annulation)
                this._occupe = false;
        }
    }

    _demanderNom(index, capturer) {
        if (this._dialogue)
            return;
        this._executer(async () => {
            const profil = this._lireProfils()[index];
            const dialogue = new ModalDialog.ModalDialog();
            this._dialogue = dialogue;
            dialogue.connect('destroy', () => {
                if (this._dialogue === dialogue)
                    this._dialogue = null;
            });
            dialogue.contentLayout.add_child(new St.Label({
                text: capturer ? 'Sauvegarder la configuration actuelle' : 'Renommer le profil',
                style_class: 'headline',
            }));
            if (capturer && profil) {
                dialogue.contentLayout.add_child(new St.Label({
                    text: 'Cette sauvegarde remplacera cet emplacement.',
                }));
            }
            const saisie = new St.Entry({
                text: profil?.nom ?? `Position ${index + 1}`,
                hint_text: 'Nom du profil (60 caractères maximum)',
                can_focus: true,
                x_expand: true,
                accessible_name: 'Nom du profil',
            });
            saisie.clutter_text.set_max_length(60);
            dialogue.contentLayout.add_child(saisie);
            const enregistrer = () => {
                const nom = saisie.get_text().trim();
                if (!nom) {
                    Main.notifyError('Profils d’écrans', 'Saisissez un nom non vide.');
                    return;
                }
                dialogue.close();
                this._executer(async annulation => {
                    let nouveau;
                    if (capturer) {
                        const etat = await appelerMutter('GetCurrentState', null, annulation);
                        const empreintes = await this._lireEmpreintes(etat, null, annulation);
                        nouveau = capturerConfiguration(nom, etat, empreintes);
                    } else {
                        nouveau = {...profil, nom};
                    }
                    if (!this._actif || annulation.is_cancelled())
                        return;
                    const profils = this._lireProfils();
                    profils[index] = nouveau;
                    this._ecrireProfils(profils);
                    Main.notify('Profils d’écrans', `« ${nom} » enregistré.`);
                });
            };
            dialogue.setButtons([
                {label: 'Annuler', key: Clutter.KEY_Escape, action: () => dialogue.close()},
                {label: 'Enregistrer', default: true, action: enregistrer},
            ]);
            saisie.clutter_text.connect('activate', enregistrer);
            dialogue.setInitialKeyFocus(saisie);
            if (!dialogue.open()) {
                dialogue.destroy();
                throw new Error('Impossible d’ouvrir la fenêtre de saisie.');
            }
        });
    }
}
