import { Panel } from './Panel';
import type { CyberThreat } from '@/types';
import { t } from '@/services/i18n';
import { escapeHtml } from '@/utils/sanitize';

const SEVERITY_RANK: Record<CyberThreat['severity'], number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'unknown';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'unknown';
  const deltaSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (deltaSec < 60) return 'just now';
  const mins = Math.floor(deltaSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatThreatType(type: CyberThreat['type']): string {
  return type.replace(/_/g, ' ');
}

function formatSeverity(severity: CyberThreat['severity']): string {
  return severity.toUpperCase();
}

function severityClass(severity: CyberThreat['severity']): string {
  switch (severity) {
    case 'critical':
    case 'high':
      return 'down';
    case 'medium':
      return 'neutral';
    default:
      return 'up';
  }
}

export class CyberThreatsPanel extends Panel {
  private threats: CyberThreat[] = [];

  constructor() {
    super({
      id: 'cyber-threats',
      title: `${t('components.deckgl.layers.cyberThreats')} / Attacks`,
      showCount: true,
      trackActivity: true,
    });
    this.showLoading(t('common.loading'));
  }

  public setThreats(threats: CyberThreat[]): void {
    this.threats = threats;
    this.setCount(threats.length);
    this.renderContent();
  }

  private renderContent(): void {
    if (this.threats.length === 0) {
      this.setContent(`<div class="panel-empty">${t('common.noDataAvailable')}</div>`);
      return;
    }

    const sorted = this.threats
      .slice()
      .sort((a, b) => {
        const severityDelta = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        if (severityDelta !== 0) return severityDelta;
        const aTime = Date.parse(a.lastSeen || a.firstSeen || '') || 0;
        const bTime = Date.parse(b.lastSeen || b.firstSeen || '') || 0;
        return bTime - aTime;
      });

    const visible = sorted.slice(0, 30);
    const rows = visible.map((threat) => {
      const country = threat.country || 'Unknown';
      const source = threat.source.toUpperCase();
      const indicator = threat.indicator.length > 52
        ? `${threat.indicator.slice(0, 49)}...`
        : threat.indicator;
      const seen = formatRelativeTime(threat.lastSeen || threat.firstSeen);
      return `
        <div class="market-item">
          <div class="market-info">
            <span class="market-name">${escapeHtml(indicator)}</span>
            <span class="market-symbol">${escapeHtml(country)} • ${escapeHtml(source)} • ${escapeHtml(formatThreatType(threat.type))}</span>
          </div>
          <div class="market-data">
            <span class="market-change ${severityClass(threat.severity)}">${escapeHtml(formatSeverity(threat.severity))}</span>
            <span class="market-symbol">${escapeHtml(seen)}</span>
          </div>
        </div>
      `;
    }).join('');

    const remaining = sorted.length - visible.length;
    const moreHtml = remaining > 0
      ? `<div class="panel-more">${remaining.toLocaleString()} more indicators not shown</div>`
      : '';

    this.setContent(`${rows}${moreHtml}`);
  }
}
