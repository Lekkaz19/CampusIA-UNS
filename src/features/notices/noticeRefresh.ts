import { noticeRefreshDelay, type NoticeMap } from './mapNotices.ts';

type Options = {
  foreground: boolean;
  load: (signal: AbortSignal) => Promise<NoticeMap>;
  onRequest: () => void;
  setResult: (result: NoticeMap | undefined) => void;
};

export function createNoticeRefresh({ foreground, load, onRequest, setResult }: Options) {
  let flight: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let active = foreground;
  let queued = false;
  let lastFetch = 0;
  let mounted = true;

  function refresh(force = false) {
    if (!mounted || !active) return;
    if (flight) { queued ||= force; return; }
    if (!force && Date.now() - lastFetch < 2000) return;
    clearTimeout(timer);
    const controller = new AbortController();
    flight = controller;
    lastFetch = Date.now();
    onRequest();
    let delay = 15_000;
    void load(controller.signal).then(value => {
      if (!mounted || controller.signal.aborted) return;
      setResult(value);
      delay = noticeRefreshDelay(value);
    }).catch(() => {
      if (!mounted || controller.signal.aborted) return;
      setResult(undefined);
    }).finally(() => {
      if (!mounted) return;
      flight = undefined;
      if (!active) return;
      if (queued) { queued = false; refresh(true); }
      else timer = setTimeout(() => refresh(true), delay);
    });
  }

  return {
    refresh,
    foreground(value: boolean) {
      if (value && !active) { active = true; refresh(true); }
      else if (!value) { active = false; clearTimeout(timer); }
    },
    dispose() {
      mounted = false;
      clearTimeout(timer);
      flight?.abort();
    },
  };
}
