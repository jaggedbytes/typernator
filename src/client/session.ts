import { createPlayStore } from '../shared/play/session';
import { seedFromDay } from '../shared/words/pick-bank';

export const playStore = createPlayStore(seedFromDay(new Date()));
