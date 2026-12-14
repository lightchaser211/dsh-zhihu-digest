/**
 * Feedback channel for the plugin. The author's Zhihu identity is included in
 * the clickable profile link and in the copyable feedback template so users
 * can reach the author without the plugin sending anything over the network.
 */

export const FEEDBACK_AUTHOR = {
  name: 'H X（二十六画生）',
  zhihuId: 'h-x-69-75',
  zhihuUrl: 'https://www.zhihu.com/people/h-x-69-75',
  headline: '二十六画生',
};

export function feedbackTemplate(version) {
  return [
    '【知乎收藏夹阅读报告 · 功能反馈】',
    `插件版本：${version || '未知'}`,
    '问题/建议：',
    '复现步骤（如有）：',
    '期望结果（如有）：',
    '联系方式（可选）：',
    '',
    `作者知乎：${FEEDBACK_AUTHOR.name}`,
    `作者知乎 ID：${FEEDBACK_AUTHOR.zhihuId}`,
    `作者主页：${FEEDBACK_AUTHOR.zhihuUrl}`,
  ].join('\n');
}

export function feedbackInfo({ version } = {}) {
  return {
    author: { ...FEEDBACK_AUTHOR },
    version: version || '未知',
    template: feedbackTemplate(version),
  };
}
