import type { Layer } from 'engine/layout';
import type { IconName } from '../icons';
import { t } from '../text';

/** The ways through the layers, uppermost first: each has a button and keys that do the same. */
export const layers = (): { to: Layer; icon: IconName; name: string; keys: string }[] => [
	{ to: 'front', icon: 'front', name: t('To the front'), keys: 'mod+shift+]' },
	{ to: 'forward', icon: 'forward', name: t('One forward'), keys: 'mod+]' },
	{ to: 'backward', icon: 'backward', name: t('One back'), keys: 'mod+[' },
	{ to: 'back', icon: 'behind', name: t('Behind all'), keys: 'mod+shift+[' }
];
