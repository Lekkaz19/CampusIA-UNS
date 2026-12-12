import { useEffect, useRef, useState, type RefObject } from 'react';
import type { GpsMeasurement } from '../navigation/gpsModel';
import { assistantValidationCase, mimiApi, type AssistantContext, type AssistantReply } from './mimiService';
import { conversationOrigin, currentConversationReply, freshContext, type AssistantThread } from './conversationModel';

const visibleTurns = 24;

export function useMimiConversation(assistantThread: RefObject<AssistantThread | undefined>,
  token: string | undefined, manualOrigin: number | undefined, gps: { status: string; approved?: GpsMeasurement }) {
  const [input, setInput] = useState(() => assistantThread.current?.input ?? '');
  const [turns, setTurns] = useState(() => (assistantThread.current?.turns ?? []).map(turn =>
    turn.reply || turn.error ? turn : { ...turn, error: 'Consulta interrumpida. Puedes volver a enviarla.' }));
  const [busy, setBusy] = useState(false);
  const lastContext = useRef(assistantThread.current?.updatedAt ?? 0);
  const context = useRef<AssistantContext>(freshContext(assistantThread.current?.context ?? {}, lastContext.current));
  const request = useRef<AbortController>(null);
  const activeTurn = useRef<number | undefined>(undefined);
  const validationStarted = useRef<{ id: number; at: number }>(undefined);
  const nextId = useRef(assistantThread.current?.nextId ?? 0);
  const latestToken = useRef(token);
  latestToken.current = token;

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    assistantThread.current = { input, turns, context: context.current, nextId: nextId.current, updatedAt: lastContext.current };
  }, [assistantThread, input, turns]);

  async function send(value: string, retryId?: number) {
    const clean = value.trim();
    if (!clean || request.current) return;
    const id = retryId ?? ++nextId.current;
    const controller = new AbortController();
    const current = () => currentConversationReply(controller.signal, token, latestToken.current);
    request.current = controller;
    activeTurn.current = id;
    setBusy(true);
    if (retryId === undefined) {
      setTurns(items => [...items.slice(-(visibleTurns - 1)), { id, question: clean }]);
      setInput('');
    } else {
      setTurns(items => items.map(item => item.id === id ? { id, question: clean } : item));
    }
    try {
      const testCase = assistantValidationCase(clean);
      if (testCase !== undefined) {
        validationStarted.current = { id, at: performance.now() };
        const reply = await mimiApi.assistantValidation(testCase, controller.signal);
        if (current()) setTurns(items => items.map(item => item.id === id ? { ...item, reply } : item));
        return;
      }
      context.current = freshContext(context.current, lastContext.current);
      const reply = await mimiApi.assistant(clean, context.current, controller.signal,
        conversationOrigin(clean, context.current, manualOrigin, gps.status === 'ready' ? gps.approved : undefined), token);
      if (!current()) return;
      context.current = reply.contexto;
      lastContext.current = Date.now();
      setTurns(items => items.map(item => item.id === id ? { ...item, reply } : item));
    } catch (error) {
      if (current()) {
        if (retryId === undefined) setInput(current => current || clean);
        setTurns(items => items.map(item => item.id === id ? {
          ...item, error: error instanceof Error ? error.message : 'No se pudo consultar el asistente.',
        } : item));
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        activeTurn.current = undefined;
        if (!controller.signal.aborted) {
          setBusy(false);
          if (!current()) setTurns(items => items.map(item => item.id === id ? {
            ...item, error: 'Consulta interrumpida. Puedes volver a enviarla.',
          } : item));
        }
      }
    }
  }

  function recordValidationLayout(id: number, timing: NonNullable<AssistantReply['prueba']>) {
    const started = validationStarted.current;
    if (started?.id !== id) return;
    validationStarted.current = undefined;
    requestAnimationFrame(() => console.info('Mimi prueba', {
      ...timing,
      red_y_cliente_ms: timing.solicitud_ms === undefined ? undefined
        : Math.max(0, timing.solicitud_ms - timing.servidor_ms),
      hasta_presentacion_ms: performance.now() - started.at,
    }));
  }

  function cancel() {
    if (!request.current) return;
    request.current.abort();
    request.current = null;
    const id = activeTurn.current;
    activeTurn.current = undefined;
    setBusy(false);
    setTurns(items => items.map(item => item.id === id ? { ...item, error: 'Consulta cancelada.' } : item));
  }

  function restart() {
    cancel();
    context.current = {};
    lastContext.current = 0;
    validationStarted.current = undefined;
    setInput('');
    setTurns([]);
  }

  return { restart, input, setInput, turns, busy, nextId, send, cancel, recordValidationLayout };
}
