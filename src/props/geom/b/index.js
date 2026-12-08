// Prop builders of the props-b set: natural features, hazards, tomb and sewer fixtures, miniatures.
// v2 builders take (variant, { detail: 'high' | 'medium' | 'low' }); calling with just the variant
// gives high detail. The miniatures are shelved (SPEC 7.1) and keep their v1 builders.
import * as rock from './rock.js';
import * as organic from './organic.js';
import * as worked from './worked.js';
import * as minis from './minis.js';

/** @type {Record<string, (variant:number, opts?:{detail?:'high'|'medium'|'low'}) => {slot:string, geometry:import('three').BufferGeometry}[]>} */
export const BUILDERS = { ...rock.BUILDERS, ...organic.BUILDERS, ...worked.BUILDERS, ...minis.BUILDERS };
/** Variant counts per type. */
export const VARIANTS = { ...rock.VARIANTS, ...organic.VARIANTS, ...worked.VARIANTS, ...minis.VARIANTS };
