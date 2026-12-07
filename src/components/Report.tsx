import { useEffect, useState } from 'react';
import type { PoopRecord } from '../storage';
import type { MonthlyReport } from '../stats';
import { formatInterval, formatPercent, topLabel } from '../statsFormat';
import { getDayCounts, getFallbackLine, markReportSeen, reportKey } from '../report';
import { logEvent } from '../analytics';
import { getSummaryImageContent, saveSummaryImage, type SaveResult } from '../summaryImage';
import { AppDialog } from './AppDialog';
import './Report.css';

interface ReportProps {
  report: MonthlyReport;
  records: PoopRecord[];
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const SAVE_MESSAGES: Record<SaveResult, string> = {
  saved: '사진첩에 저장했어요.',
  unsupported: '지금 토스 앱 버전에서는 이미지 저장을 지원하지 않아요. 토스 앱을 최신 버전으로 업데이트해 주세요.',
  failed: '이미지를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
};

function diffCell(diff: number | null, unit: string, digits = 0) {
  if (diff === null) return <span className="report-diff">—</span>;
  const rounded = Number(diff.toFixed(digits));
  if (rounded === 0) return <span className="report-diff">비슷</span>;
  return (
    <span className={`report-diff ${rounded > 0 ? 'report-diff-up' : 'report-diff-down'}`}>
      {rounded > 0 ? '▲' : '▼'} {Math.abs(rounded)}
      {unit}
    </span>
  );
}

// 결과지: 숫자·표·달력·한 줄 평 모두 기기에서 계산 (밖으로 보내는 것 없음)
export function Report({ report, records }: ReportProps) {
  const { current, previous, vsLastMonth } = report;
  const month = { year: current.year, month: current.month };
  const key = reportKey(month);
  const line = getFallbackLine(report);
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null);

  useEffect(() => {
    markReportSeen(key);
  }, [key]);

  const lastDay = new Date(current.year, current.month + 1, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dayCounts = getDayCounts(records, month);
  const firstWeekday = new Date(current.year, current.month, 1).getDay();
  const hasPrev = previous.totalCount > 0;
  const shapes = current.shapes.filter((s) => s.count > 0).sort((a, b) => b.count - a.count).slice(0, 3);
  const slot = topLabel(current.timeSlots);
  const duration = topLabel(current.durations);

  return (
    <div className="report-screen">
      <div className="report-head">
        <div>
          <p className="report-title">{current.month + 1}월 풉 결과지</p>
          <p className="report-period">
            {current.year}.{pad(current.month + 1)}.01 – {pad(current.month + 1)}.{pad(lastDay)}
          </p>
        </div>
        <span className="report-stamp">발급 완료</span>
      </div>

      <p className="disclaimer-pill">💡 진단이 아닌 참고·재미용 결과지예요</p>

      <section className="card report-line">
        <span className="report-line-badge">풉트래커 한 줄 평</span>
        <p className="report-line-text">{line}</p>
      </section>

      <section className="card report-section">
        <table className="report-table">
          <thead>
            <tr>
              <th>항목</th>
              <th className="num">{current.month + 1}월</th>
              <th className="num">지난달 대비</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>총 횟수</td>
              <td className="num strong">{current.totalCount}회</td>
              <td className="num">{diffCell(hasPrev ? current.totalCount - previous.totalCount : null, '회')}</td>
            </tr>
            <tr>
              <td>주 평균</td>
              <td className="num strong">{current.weeklyAverage.toFixed(1)}회</td>
              <td className="num">{diffCell(hasPrev ? vsLastMonth.weeklyAverageDiff : null, '회', 1)}</td>
            </tr>
            <tr>
              <td>평균 간격</td>
              <td className="num strong">{current.meanIntervalHours === null ? '-' : formatInterval(current.meanIntervalHours)}</td>
              <td className="num">{diffCell(hasPrev ? vsLastMonth.meanIntervalHoursDiff : null, '시간')}</td>
            </tr>
            <tr>
              <td>기록한 날</td>
              <td className="num strong">
                {current.recordDays} / {lastDay}일
              </td>
              <td className="num">{diffCell(hasPrev ? current.recordDays - previous.recordDays : null, '일')}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="card report-section">
        <h2 className="report-section-title">기록 달력</h2>
        <div className="report-cal" role="img" aria-label={`${current.month + 1}월 날짜별 기록 횟수`}>
          {WEEKDAYS.map((d) => (
            <span key={d} className="report-cal-weekday">
              {d}
            </span>
          ))}
          {Array.from({ length: firstWeekday }, (_, i) => (
            <span key={`blank-${i}`} />
          ))}
          {dayCounts.map((count, i) => (
            <span key={i} className={`report-cal-day level-${Math.min(count, 3)}`}>
              {i + 1}
            </span>
          ))}
        </div>
        <p className="report-cal-legend">
          <span className="level-0" /> 0 <span className="level-1" /> 1 <span className="level-2" /> 2 <span className="level-3" /> 3회+
        </p>
      </section>

      <section className="card report-section">
        <h2 className="report-section-title">많았던 모양</h2>
        <ul className="report-bars">
          {shapes.map((s) => (
            <li key={s.label} className="report-bar-row">
              <span>{s.label}</span>
              <span className="report-bar-track" aria-hidden="true">
                <span className="report-bar-fill" style={{ width: formatPercent(s.ratio) }} />
              </span>
              <span className="num">{formatPercent(s.ratio)}</span>
            </li>
          ))}
        </ul>
        <table className="report-table report-table-compact">
          <tbody>
            <tr>
              <td>자주 기록한 시간대</td>
              <td className="num strong">{slot ? `${slot.label} ${formatPercent(slot.ratio)}` : '-'}</td>
            </tr>
            <tr>
              <td>걸린 시간</td>
              <td className="num strong">{duration ? `${duration.label} ${formatPercent(duration.ratio)}` : '기록 없음'}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <button
        type="button"
        className="btn-primary"
        onClick={async () => {
          const result = await saveSummaryImage(getSummaryImageContent(report, new Date(), line));
          logEvent('summary_image_saved', { from: 'report', result });
          setSaveResult(result);
        }}
      >
        이미지로 저장하기
      </button>

      <AppDialog open={saveResult !== null} message={SAVE_MESSAGES[saveResult ?? 'saved']} onConfirm={() => setSaveResult(null)} />
    </div>
  );
}
