// GLUniverse Dice build additions, kept out of rollup.config.js so the upstream config diff stays small.
import replace from '@rollup/plugin-replace';

export const MODULE_ID = 'gluniverse-dice';

// Upstream source hardcodes the package id in two places that must follow the real id:
//  - asset/template URLs "modules/dice-so-nice/..." (Foundry serves the package at modules/<id>/)
//  - the socket channel "module.dice-so-nice" (the server only relays module.<id> for the real id)
// Rewriting them at build time keeps ~110 upstream lines untouched. Everything else that says
// "dice-so-nice" (settings, flags, keybindings, CSS classes, hooks) stays as-is on purpose: see FORK.md.
export function gluIdentityReplace() {
  return replace({
    preventAssignment: false,
    delimiters: ['', ''],
    values: {
      'modules/dice-so-nice/': `modules/${MODULE_ID}/`,
      'module.dice-so-nice': `module.${MODULE_ID}`
    }
  });
}
