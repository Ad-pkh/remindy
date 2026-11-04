import Clutter from 'gi://Clutter';
import St from 'gi://St';

// St.BoxLayout uses vertical on Shell 46–47 and orientation on newer releases.
export function verticalBox(properties = {}) {
    const direction = St.BoxLayout.find_property('orientation')
        ? {orientation: Clutter.Orientation.VERTICAL}
        : {vertical: true};
    return new St.BoxLayout({...properties, ...direction});
}
