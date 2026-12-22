import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

export function ajouterInfobulle(extension, bouton) {
    const infobulle = new St.Label({
        text: extension.metadata.name,
        style_class: 'dash-label',
        visible: false,
        reactive: false,
    });
    Main.layoutManager.addChrome(infobulle);
    bouton.connect('notify::hover', () => {
        if (!bouton.hover || bouton.menu.isOpen) {
            infobulle.hide();
            return;
        }
        const moniteur = Main.layoutManager.findMonitorForActor(bouton);
        if (!moniteur)
            return;
        const [x, y] = bouton.get_transformed_position();
        const [, largeur] = infobulle.get_preferred_width(-1);
        const [, hauteur] = infobulle.get_preferred_height(largeur);
        infobulle.set_position(
            Math.max(moniteur.x, Math.min(x, moniteur.x + moniteur.width - largeur)),
            Math.min(y + bouton.height + 6, moniteur.y + moniteur.height - hauteur));
        infobulle.show();
    });
    bouton.menu.connect('open-state-changed', () => infobulle.hide());
    bouton.connect('destroy', () => infobulle.destroy());
}

export function ajouterVersion(extension, menu) {
    menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
    menu.addAction(`Version ${extension.metadata.version} — GitHub`, () => {
        try {
            if (Gio.AppInfo.launch_default_for_uri(extension.metadata.url, null) === false)
                throw new Error('Impossible d’ouvrir le dépôt GitHub.');
            extension._definirErreur('github', null);
        } catch (erreur) {
            console.error(`[${extension.metadata.name}] ${erreur.message}`);
            extension._definirErreur('github', erreur.message);
        }
    });
}
