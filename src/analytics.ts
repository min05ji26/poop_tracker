import { Analytics } from '@apps-in-toss/web-framework';

// 사용 지표(토스 Analytics). "무엇을 몇 번 눌렀나"만 남기고 기록 내용은 절대 넣지 않는다
// - 보내지 않는 것: 모양·색·냄새·걸린 시간·메모·시각·닉네임·생년월일·통계 숫자·AI 한 줄 평 문장
// - 토스가 anonymous_key(익명 키)를 자동으로 붙여요. sandbox(개발)에서는 콘솔에만 찍히고 전송 안 됨
// - 미지원 토스 버전·오류는 조용히 무시 (지표 때문에 앱 동작이 막히면 안 됨)

export type ScreenName = 'home' | 'calendar' | 'record' | 'stats' | 'settings' | 'report' | 'aiConsent' | 'privacy' | 'lockSetup';

// 이벤트 이름 → 함께 보낼 수 있는 값 (전부 고정된 짧은 값만)
export interface AnalyticsEvents {
  record_saved: { mode: 'new' | 'edit' };
  record_deleted: Record<string, never>;
  stats_month_moved: { direction: 'prev' | 'next' };
  summary_image_saved: { from: 'stats' | 'report'; result: 'saved' | 'unsupported' | 'failed' };
  report_banner_clicked: { first_time: boolean };
  report_line_shown: { source: 'ai' | 'cached' | 'fallback' };
  ai_consent_answered: { agreed: boolean; from: 'report' | 'settings' };
  ai_consent_withdrawn: Record<string, never>;
  app_lock_changed: { action: 'set' | 'change' | 'disable' };
  app_lock_reset: Record<string, never>;
}

type Params = Record<string, string | number | boolean>;

function send(logName: string, logType: 'event' | 'screen', params: Params) {
  try {
    Analytics.log({ log_name: logName, log_type: logType, params }).catch(() => {});
  } catch {
    // 토스 앱 밖(브라우저)이나 미지원 버전
  }
}

export function logEvent<K extends keyof AnalyticsEvents>(name: K, ...params: AnalyticsEvents[K] extends Record<string, never> ? [] : [AnalyticsEvents[K]]) {
  send(name, 'event', (params[0] ?? {}) as Params);
}

export function logScreen(screen: ScreenName) {
  send(`screen_${screen}`, 'screen', { screen });
}
