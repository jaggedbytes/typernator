import { createPlayStore } from '../shared/play/session';
import { randomSeed } from '../shared/words/pick-bank';

export const playStore = createPlayStore(randomSeed());
