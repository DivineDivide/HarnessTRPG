// What people can ask of a room, a file per topic. A handler's name is its message's `t`, and
// its third parameter what the page sends. Anyone can write to the socket by hand, so each
// handler checks what it is given and who gives it.
import { access } from './access';
import { clocks } from './clocks';
import { dice } from './dice';
import { fields } from './fields';
import { files } from './files';
import { formulas } from './formulas';
import { kinds } from './kinds';
import { layout } from './layout';
import { maps } from './maps';
import { people } from './people';
import { room } from './room';
import { rules } from './rules';
import { tables } from './tables';
import { talk } from './talk';
import { things } from './things';
import { trees } from './trees';

export const handlers = {
	...things,
	...access,
	...fields,
	...dice,
	...talk,
	...room,
	...kinds,
	...layout,
	...formulas,
	...maps,
	...people,
	...tables,
	...trees,
	...clocks,
	...rules,
	...files
};
