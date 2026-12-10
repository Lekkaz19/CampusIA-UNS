import { accountRequest } from '../../shared/services/privateSession.ts';
import { announceNoticeChange } from './noticeEvents.ts';
import type { Notice, NoticeDraft, NoticeMap } from './types.ts';

export const noticeApi = {
  mapNotices: (signal?: AbortSignal) => accountRequest<NoticeMap>('/avisos/mapa', 'GET', undefined, undefined, signal),
  notice: (id: string, signal?: AbortSignal) => accountRequest<Notice>('/avisos/' + id, 'GET', undefined, undefined, signal),
  noticesAt: (fid: number, signal?: AbortSignal) => accountRequest<Notice[]>('/avisos?fid=' + fid, 'GET', undefined, undefined, signal),
  notices: (token?: string, signal?: AbortSignal) =>
    accountRequest<Notice[]>(token ? '/gestion/avisos' : '/avisos', 'GET', undefined, token, signal),
  saveNotice: (token: string, data: NoticeDraft, id?: string) =>
    accountRequest<Notice>('/gestion/avisos' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data, token).then(announceNoticeChange),
  noticeStatus: (token: string, id: string, estado: 'publicado' | 'retirado') =>
    accountRequest<Notice>('/gestion/avisos/' + id + '/estado', 'PUT', { estado }, token).then(announceNoticeChange),
};
