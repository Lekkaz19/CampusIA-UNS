import type { IconName } from './CampusUI';

export type DialogAction = { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => unknown };
export type DialogOptions = { icon?: IconName; cancelable?: boolean; onDismiss?: () => void };
export type DialogRequest = { title: string; message: string; actions: DialogAction[]; options: DialogOptions };

export function createDialogState(publish: (request: DialogRequest | undefined) => void) {
  let active: DialogRequest | undefined;
  let source: symbol | undefined;
  function show(title: string, message: string, actions: DialogAction[] = [{ text: 'Entendido' }],
    options: DialogOptions = {}, requester?: symbol) {
    if (active) {
      options.onDismiss?.();
      return;
    }
    source = requester;
    active = { title, message, actions, options };
    publish(active);
  }
  function settle(request: DialogRequest, action?: DialogAction) {
    if (active !== request || (!action && request.options.cancelable === false)) return;
    active = undefined;
    source = undefined;
    publish(undefined);
    if (action) void action.onPress?.();
    else if (request.options.onDismiss) request.options.onDismiss();
    else void request.actions.find(item => item.style === 'cancel')?.onPress?.();
  }
  function cancelSource(requester: symbol) {
    if (active && source === requester) settle(active);
  }
  return { show, settle, cancelSource };
}
