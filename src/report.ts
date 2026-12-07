import { Storage } from '@apps-in-toss/web-framework';
import type { PoopRecord } from './storage';
import { getMonthlyReport, type MonthlyReport } from './stats';
import { topLabel } from './statsFormat';

// 월간 결과지: 끝난 달(지난달)만, 매월 1일부터 홈 배너로 도착한다
// 숫자·표·달력·한 줄 평은 전부 기기에서 계산한다 (밖으로 보내는 것 없음)

export interface ReportMonth {
  year: number;
  month: number; // 0~11 (Date와 같음)
}

export function getReportMonth(now: Date = new Date()): ReportMonth {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function reportKey({ year, month }: ReportMonth): string {
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

// 지난달에 기록이 하나라도 있어야 결과지가 도착한다
export function buildMonthReport(records: PoopRecord[], now: Date = new Date()): MonthlyReport | null {
  const { year, month } = getReportMonth(now);
  const report = getMonthlyReport(records, year, month, now);
  return report.current.totalCount > 0 ? report : null;
}

// 달력에 칠할 날짜별 기록 횟수 (index 0 = 1일)
export function getDayCounts(records: PoopRecord[], { year, month }: ReportMonth): number[] {
  const counts = Array<number>(new Date(year, month + 1, 0).getDate()).fill(0);
  for (const r of records) {
    const d = new Date(r.date);
    if (d.getFullYear() === year && d.getMonth() === month) counts[d.getDate() - 1] += 1;
  }
  return counts;
}

// 결과지 한 줄 평: 가장 많았던 모양·시간대로 만든다
export function getFallbackLine(report: MonthlyReport): string {
  const shape = topLabel(report.current.shapes);
  const slot = topLabel(report.current.timeSlots);
  if (!shape) return '차곡차곡 기록한 한 달 💩';
  return slot ? `${slot.label}형 ${shape.label} 수집가의 한 달 💩` : `${shape.label} 수집가의 한 달 💩`;
}

// ───────────── 기기 저장 ─────────────

const SEEN_KEY = 'poop_report_seen';

// 배너의 NEW 표시: 그 달 결과지를 열어봤는지
export async function isReportSeen(key: string): Promise<boolean> {
  return (await Storage.getItem(SEEN_KEY)) === key;
}

export async function markReportSeen(key: string): Promise<void> {
  await Storage.setItem(SEEN_KEY, key);
}
