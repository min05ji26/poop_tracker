import { describe, expect, it } from 'vitest';
import { logEvent, logScreen } from './analytics';
import { analyticsCalls } from './test/setup';

describe('사용 지표', () => {
  it('이벤트 이름과 고정 값만 보낸다', () => {
    logEvent('record_saved', { mode: 'new' });
    logEvent('record_deleted');
    expect(analyticsCalls).toEqual([
      { log_name: 'record_saved', log_type: 'event', params: { mode: 'new' } },
      { log_name: 'record_deleted', log_type: 'event', params: {} },
    ]);
  });

  it('화면 진입은 screen 타입으로', () => {
    logScreen('stats');
    expect(analyticsCalls).toEqual([{ log_name: 'screen_stats', log_type: 'screen', params: { screen: 'stats' } }]);
  });
});
