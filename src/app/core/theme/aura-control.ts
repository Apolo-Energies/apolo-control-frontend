import base from '@primeuix/themes/aura/base';
import css from '@primeuix/themes/aura/css';
import autocomplete from '@primeuix/themes/aura/autocomplete';
import button from '@primeuix/themes/aura/button';
import chip from '@primeuix/themes/aura/chip';
import confirmdialog from '@primeuix/themes/aura/confirmdialog';
import dialog from '@primeuix/themes/aura/dialog';
import inputtext from '@primeuix/themes/aura/inputtext';
import ripple from '@primeuix/themes/aura/ripple';
import toast from '@primeuix/themes/aura/toast';
import virtualscroller from '@primeuix/themes/aura/virtualscroller';

/**
 * Aura solo con los componentes de PrimeNG que usa la app (y los que estos pintan dentro).
 * El preset completo trae ~90 componentes y es lo más pesado del bundle inicial.
 * Al usar un componente PrimeNG nuevo, añadir aquí su módulo de tokens.
 */
export const AuraControl = {
  ...base,
  components: { autocomplete, button, chip, confirmdialog, dialog, inputtext, ripple, toast, virtualscroller },
  css,
};
