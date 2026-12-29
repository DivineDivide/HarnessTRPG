import { phrases } from '../../../worker/say';

/** The icons that come with the site, by their files in `public/icons`. */
export const ICONS = [
	{ id: 'swords', name: phrases('Crossed swords') },
	{ id: 'key', name: phrases('Key') },
	{ id: 'rings', name: phrases('Rings') },
	{ id: 'book', name: phrases('Book') },
	{ id: 'lens', name: phrases('Magnifying glass') },
	{ id: 'eye', name: phrases('Eye') },
	{ id: 'hourglass', name: phrases('Hourglass') },
	{ id: 'house', name: phrases('House') },
	{ id: 'place', name: phrases('Place') },
	{ id: 'people', name: phrases('Two people') },
	{ id: 'blood', name: phrases('Drop of blood') },
	{ id: 'omen', name: phrases('Red sun') },
	{ id: 'spark', name: phrases('Spark') },
	{ id: 'rise', name: phrases('Rising arrow') },
	{ id: 'dots', name: phrases('Three dots') }
].map((x) => ({ ...x, address: `/icons/${x.id}.svg` }));
