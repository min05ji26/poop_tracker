import { useCallback, useEffect, useRef, useState } from 'react';
import { Character } from './components/Character';
import { Calendar } from './components/Calendar';
import { Record } from './components/Record';
import { Onboarding } from './components/Onboarding';
import { Stats } from './components/Stats';
import { Settings } from './components/Settings';
import { AiConsent } from './components/AiConsent';
import { PrivacyPolicy } from './components/PrivacyPolicy';
import { Report } from './components/Report';
import { LockScreen } from './components/LockScreen';
import { LockSetup, type LockSetupMode } from './components/LockSetup';
import { isLockEnabled } from './appLock';
import { buildMonthReport, isReportSeen, reportKey } from './report';
import { getCharacterStatus } from './character';
import { AI_CONSENT_VERSION, isAiConsentActive, loadAiConsent, loadProfile, loadRecords, migrateRecords, type AiConsent as AiConsentState, type PoopRecord } from './storage';
import { getRandomGreetingMessage } from './greetings';
import { onBackButton, closeApp } from './tossBridge';
import { logEvent, logScreen, type ScreenName } from './analytics';
import './App.css';
import './components/Report.css';

type Screen = 'loading' | 'onboarding' | 'home' | 'calendar' | 'record' | 'stats' | 'settings' | 'aiConsent' | 'privacy' | 'report' | 'locked' | 'lockSetup';

interface HomeSummary {
  recordedToday: boolean;
  monthRecordDays: number;
}

function getHomeSummary(records: PoopRecord[]): HomeSummary {
  const now = new Date();
  const monthDays = new Set<number>();
  let recordedToday = false;
  for (const record of records) {
    const date = new Date(record.date);
    if (date.getFullYear() !== now.getFullYear() || date.getMonth() !== now.getMonth()) continue;
    monthDays.add(date.getDate());
    if (date.getDate() === now.getDate()) recordedToday = true;
  }
  return { recordedToday, monthRecordDays: monthDays.size };
}

function App() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [status, setStatus] = useState(() => getCharacterStatus([]));
  const [summary, setSummary] = useState<HomeSummary>({ recordedToday: false, monthRecordDays: 0 });
  const [recordDate, setRecordDate] = useState(() => new Date());
  const [calendarFocusDate, setCalendarFocusDate] = useState<Date | null>(null);
  const [editingRecord, setEditingRecord] = useState<PoopRecord | null>(null);
  const [nickname, setNickname] = useState('');
  const [greetingMessage, setGreetingMessage] = useState(() => getRandomGreetingMessage());
  const [records, setRecords] = useState<PoopRecord[]>([]);
  const [aiConsent, setAiConsent] = useState<AiConsentState | null>(null);
  const [reportSeen, setReportSeen] = useState(true);
  // AI 동의 화면을 어디서 열었는지 (설정 / 결과지)
  const [consentReturn, setConsentReturn] = useState<'settings' | 'report'>('settings');
  const [lockSetupMode, setLockSetupMode] = useState<LockSetupMode>('set');
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const monthReport = buildMonthReport(records);
  const backHandlerRef = useRef<() => void>(() => closeApp());
  // 기록·설정 화면이 자기 화면의 뒤로가기 동작(미저장 확인 포함)을 여기에 등록해요
  const screenBackRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    loadAiConsent().then(setAiConsent);
    migrateRecords().then(refreshCharacterStatus);
    Promise.all([loadProfile(), isLockEnabled()]).then(([profile, locked]) => {
      if (profile) {
        setNickname(profile.nickname);
        // 앱 잠금이 켜져 있으면 홈 대신 잠금 화면부터
        setScreen(locked ? 'locked' : 'home');
      } else {
        setScreen('onboarding');
      }
    });
  }, []);

  const goHome = useCallback(() => {
    setGreetingMessage(getRandomGreetingMessage());
    setScreen('home');
  }, []);

  const goCalendar = useCallback(() => setScreen('calendar'), []);

  const registerScreenBackHandler = useCallback((handler: (() => void) | null) => {
    screenBackRef.current = handler;
  }, []);

  // 사용 지표: 화면 진입 (온보딩·잠금·로딩은 제외)
  useEffect(() => {
    const tracked: ScreenName[] = ['home', 'calendar', 'record', 'stats', 'settings', 'report', 'aiConsent', 'privacy', 'lockSetup'];
    if ((tracked as string[]).includes(screen)) logScreen(screen as ScreenName);
  }, [screen]);

  // 토스 내비게이션 바 뒤로가기: 최초 화면이면 앱 종료, 하위 화면이면 앱 내 이동
  useEffect(() => onBackButton(() => backHandlerRef.current()), []);

  useEffect(() => {
    backHandlerRef.current = () => {
      if (screen === 'calendar' || screen === 'stats') {
        goHome();
      } else if (screen === 'record') {
        // 기록 화면은 미저장 확인을 포함한 자체 핸들러를 씀
        (screenBackRef.current ?? goCalendar)();
      } else if (screen === 'settings') {
        (screenBackRef.current ?? goHome)();
      } else if (screen === 'privacy') {
        setScreen('settings');
      } else if (screen === 'onboarding') {
        // 처리방침을 펼쳐 둔 경우만 그걸 닫고, 아니면 최초 화면이라 앱 종료
        (screenBackRef.current ?? closeApp)();
      } else if (screen === 'aiConsent') {
        if (consentReturn === 'report') goHome();
        else setScreen('settings');
      } else if (screen === 'lockSetup') {
        setScreen('settings');
      } else if (screen === 'report') {
        goHome();
      } else {
        // loading · home · locked = 최초 화면 → 미니앱 종료
        closeApp();
      }
    };
  }, [screen, goHome, goCalendar, consentReturn]);

  function refreshCharacterStatus() {
    loadRecords().then((loaded) => {
      setRecords(loaded);
      setStatus(getCharacterStatus(loaded));
      setSummary(getHomeSummary(loaded));
      const report = buildMonthReport(loaded);
      if (report) isReportSeen(reportKey(report.current)).then(setReportSeen);
    });
  }

  // 결과지 배너: AI 동의를 한 번도 정하지 않았으면 동의 화면을 먼저 보여준다
  function openReport() {
    logEvent('report_banner_clicked', { first_time: !reportSeen });
    setReportSeen(true);
    // 동의를 정한 적 없거나, 예전 문구에 동의했던 경우(문구 버전 변경) 동의 화면부터
    if (aiConsent === null || (aiConsent.agreed && aiConsent.version !== AI_CONSENT_VERSION)) {
      setConsentReturn('report');
      setScreen('aiConsent');
    } else {
      setScreen('report');
    }
  }

  async function handleAiConsentDone(agreed: boolean) {
    logEvent('ai_consent_answered', { agreed, from: consentReturn === 'report' ? 'report' : 'settings' });
    setAiConsent(await loadAiConsent());
    setScreen(consentReturn === 'report' ? 'report' : 'settings');
  }

  // 비밀번호를 잊어 초기화하면 처음(온보딩)부터
  function handleLockReset() {
    logEvent('app_lock_reset');
    setNickname('');
    setAiConsent(null);
    refreshCharacterStatus();
    setScreen('onboarding');
  }

  function handleOnboardingComplete(newNickname: string) {
    setNickname(newNickname);
    goHome();
  }

  function handleNewRecord(date: Date) {
    setRecordDate(date);
    setEditingRecord(null);
    setScreen('record');
  }

  function handleEditRecord(date: Date, record: PoopRecord) {
    setRecordDate(date);
    setEditingRecord(record);
    setScreen('record');
  }

  function handleRecordSaved() {
    logEvent('record_saved', { mode: editingRecord ? 'edit' : 'new' });
    refreshCharacterStatus();
    setCalendarFocusDate(recordDate);
    setScreen('calendar');
  }

  function handleRecordDeleted() {
    logEvent('record_deleted');
    refreshCharacterStatus();
    setCalendarFocusDate(recordDate);
    setScreen('calendar');
  }

  return (
    <div id="screen">
      {screen === 'onboarding' && (
        <Onboarding onComplete={handleOnboardingComplete} registerBackHandler={registerScreenBackHandler} />
      )}
      {screen === 'home' && (
        <>
          <div className="home-header">
            <p className="greeting-hello">
              <span className="greeting-name">{nickname}</span>님, 안녕하세요
            </p>
            <p className="greeting-message">{greetingMessage}</p>
          </div>
          <Character mood={status.mood} headline={status.headline} subtext={status.subtext} hint={status.hint} />
          <div className="home-summary">
            <div className="home-summary-item">
              <span className="home-summary-label">오늘 기록</span>
              {summary.recordedToday ? (
                <span className="home-summary-value home-summary-value-done">
                  완료
                  <span className="home-summary-check" aria-hidden="true">
                    ✓
                  </span>
                </span>
              ) : (
                <span className="home-summary-value">아직이에요</span>
              )}
            </div>
            <div className="home-summary-item">
              <span className="home-summary-label">이번 달</span>
              <span className="home-summary-value">
                {summary.monthRecordDays}일<span className="home-summary-unit">기록</span>
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setCalendarFocusDate(null);
              setScreen('calendar');
            }}
          >
            달력 보기
          </button>
          <button type="button" className="btn-secondary" onClick={() => setScreen('stats')}>
            이번 달 통계 보기
          </button>
          {monthReport && (
            <button
              type="button"
              className={`report-banner ${reportSeen ? 'report-banner-seen' : ''}`}
              onClick={openReport}
            >
              <span className="report-banner-icon" aria-hidden="true">
                📮
              </span>
              <span className="report-banner-body">
                {!reportSeen && <span className="report-banner-new">NEW</span>}
                <span className="report-banner-title">
                  {monthReport.current.month + 1}월 풉 결과지{reportSeen ? '' : '가 도착했어요'}
                </span>
                <span className="report-banner-sub">{reportSeen ? '다시 보기 ›' : '눌러서 받아보기 ›'}</span>
              </span>
            </button>
          )}
          <button type="button" className="home-settings-link" onClick={() => setScreen('settings')}>
            <span aria-hidden="true">⚙️</span> 설정
          </button>
        </>
      )}
      {screen === 'calendar' && (
        <Calendar focusDate={calendarFocusDate} onNewRecord={handleNewRecord} onEditRecord={handleEditRecord} />
      )}
      {screen === 'stats' && <Stats />}
      {screen === 'settings' && (
        <Settings
          onBack={goHome}
          registerBackHandler={registerScreenBackHandler}
          onNicknameChange={setNickname}
          onOpenAiConsent={() => {
            setConsentReturn('settings');
            setScreen('aiConsent');
          }}
          onOpenPrivacy={() => setScreen('privacy')}
          onOpenLockSetup={(mode) => {
            setSettingsNotice(null);
            setLockSetupMode(mode);
            setScreen('lockSetup');
          }}
          notice={settingsNotice}
        />
      )}
      {screen === 'privacy' && <PrivacyPolicy />}
      {screen === 'locked' && <LockScreen onUnlock={goHome} onReset={handleLockReset} />}
      {screen === 'lockSetup' && (
        <LockSetup
          mode={lockSetupMode}
          onDone={(message) => {
            logEvent('app_lock_changed', { action: lockSetupMode });
            setSettingsNotice(message);
            setScreen('settings');
          }}
        />
      )}
      {screen === 'aiConsent' && <AiConsent onDone={handleAiConsentDone} />}
      {screen === 'report' && monthReport && (
        <Report report={monthReport} records={records} aiEnabled={isAiConsentActive(aiConsent)} />
      )}
      {screen === 'record' && (
        <Record
          date={recordDate}
          existingRecord={editingRecord}
          onBack={goCalendar}
          registerBackHandler={registerScreenBackHandler}
          onSave={handleRecordSaved}
          onDelete={handleRecordDeleted}
        />
      )}
    </div>
  );
}

export default App;
