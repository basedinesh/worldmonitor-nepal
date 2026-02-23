import { Panel } from './Panel';
import { sanitizeUrl } from '@/utils/sanitize';
import { t } from '@/services/i18n';
import { h, replaceChildren } from '@/utils/dom-utils';
import { localizeGdeltArticlesForView, type FocusMapView } from '@/services/focus-localization';
import {
  getIntelTopics,
  fetchTopicIntelligence,
  formatArticleDate,
  extractDomain,
  type GdeltArticle,
  type IntelTopic,
  type TopicIntelligence,
} from '@/services/gdelt-intel';

export class GdeltIntelPanel extends Panel {
  private activeTopic: IntelTopic = getIntelTopics()[0]!;
  private topicData = new Map<string, TopicIntelligence>();
  private tabsEl: HTMLElement | null = null;
  private mapView: FocusMapView = 'global';

  constructor() {
    super({
      id: 'gdelt-intel',
      title: t('panels.gdeltIntel'),
      showCount: true,
      trackActivity: true,
      infoTooltip: t('components.gdeltIntel.infoTooltip'),
    });
    this.createTabs();
    this.loadActiveTopic();
  }

  private createTabs(): void {
    this.tabsEl = h('div', { className: 'gdelt-intel-tabs' },
      ...getIntelTopics().map(topic =>
        h('button', {
          className: `gdelt-intel-tab ${topic.id === this.activeTopic.id ? 'active' : ''}`,
          dataset: { topicId: topic.id },
          title: topic.description,
          onClick: () => this.selectTopic(topic),
        },
          h('span', { className: 'tab-icon' }, topic.icon),
          h('span', { className: 'tab-label' }, topic.name),
        ),
      ),
    );

    this.element.insertBefore(this.tabsEl, this.content);
  }

  private selectTopic(topic: IntelTopic): void {
    if (topic.id === this.activeTopic.id) return;

    this.activeTopic = topic;

    this.tabsEl?.querySelectorAll('.gdelt-intel-tab').forEach(tab => {
      tab.classList.toggle('active', (tab as HTMLElement).dataset.topicId === topic.id);
    });

    const cached = this.topicData.get(this.getTopicCacheKey(topic.id));
    if (cached && Date.now() - cached.fetchedAt.getTime() < 5 * 60 * 1000) {
      this.renderTopicData(cached);
    } else {
      this.loadActiveTopic();
    }
  }

  public setMapView(view: FocusMapView): void {
    if (this.mapView === view) return;
    this.mapView = view;
    const cached = this.topicData.get(this.getTopicCacheKey(this.activeTopic.id));
    if (cached) {
      this.renderTopicData(cached);
      return;
    }
    void this.loadActiveTopic();
  }

  private async loadActiveTopic(): Promise<void> {
    this.showLoading();

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        let data = await fetchTopicIntelligence(this.getScopedTopic(this.activeTopic));
        if (this.mapView === 'nepal' && data.articles.length === 0) {
          // Fallback to full topic query when scoped Nepal query returns no rows.
          data = await fetchTopicIntelligence(this.activeTopic);
        }
        this.topicData.set(this.getTopicCacheKey(this.activeTopic.id), data);

        if (data.articles.length === 0 && attempt < 2) {
          this.showRetrying();
          await new Promise(r => setTimeout(r, 15_000));
          continue;
        }

        this.renderTopicData(data);
        return;
      } catch (error) {
        if (this.isAbortError(error)) return;
        console.error(`[GdeltIntelPanel] Load error (attempt ${attempt + 1}):`, error);
        if (attempt < 2) {
          this.showRetrying();
          await new Promise(r => setTimeout(r, 15_000));
          continue;
        }
        this.showError(t('common.failedIntelFeed'));
      }
    }
  }

  private getScopedTopic(topic: IntelTopic): IntelTopic {
    if (this.mapView !== 'nepal') return topic;
    return {
      ...topic,
      query: `(${topic.query}) AND (Nepal OR Kathmandu OR Pokhara OR "South Asia" OR Himalaya OR India OR Bhutan)`,
    };
  }

  private getTopicCacheKey(topicId: string): string {
    const scope = this.mapView === 'nepal' ? 'nepal' : 'global';
    return `${topicId}:${scope}`;
  }

  private renderArticles(articles: GdeltArticle[]): void {
    if (articles.length === 0) {
      replaceChildren(this.content, h('div', { className: 'empty-state' }, t('components.gdelt.empty')));
      return;
    }

    replaceChildren(this.content,
      h('div', { className: 'gdelt-intel-articles' },
        ...articles.map(article => this.buildArticle(article)),
      ),
    );
  }

  private renderTopicData(data: TopicIntelligence): void {
    const localized = localizeGdeltArticlesForView(data.articles, this.mapView, {
      allowGlobalFallback: true,
      maxFallbackItems: 8,
    });
    this.renderArticles(localized);
    this.setCount(localized.length);
    if (localized.length === 0) {
      this.setDataBadge(data.articles.length > 0 ? 'cached' : 'unavailable', data.articles.length > 0 ? 'localized' : undefined);
      return;
    }
    this.setDataBadge('live');
  }

  private buildArticle(article: GdeltArticle): HTMLElement {
    const domain = article.source || extractDomain(article.url);
    const timeAgo = formatArticleDate(article.date);
    const toneClass = article.tone ? (article.tone < -2 ? 'tone-negative' : article.tone > 2 ? 'tone-positive' : '') : '';

    return h('a', {
      href: sanitizeUrl(article.url),
      target: '_blank',
      rel: 'noopener',
      className: `gdelt-intel-article ${toneClass}`.trim(),
    },
      h('div', { className: 'article-header' },
        h('span', { className: 'article-source' }, domain),
        h('span', { className: 'article-time' }, timeAgo),
      ),
      h('div', { className: 'article-title' }, article.title),
    );
  }

  public async refresh(): Promise<void> {
    await this.loadActiveTopic();
  }

  public async refreshAll(): Promise<void> {
    this.topicData.clear();
    await this.loadActiveTopic();
  }
}
