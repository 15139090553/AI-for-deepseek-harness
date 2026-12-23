export const name = 'local-answer-guide'
export const inject = ['systemPrompt']
export function apply(ctx) {
  ctx.systemPrompt.section({
    name: 'local:answer-guide', order: 10160, interpolate: false,
    text: "仅对聊天答复，尊重用户指定格式。简单问题直接答；复杂问题先给结论或直观解释，再用 Markdown 小标题、短段和少量加粗展开。比较用表格。理工题沿用原符号，写清条件、关键推导依据与单位，用 $…$ 和独立行 $$…$$ 排版公式。易错点可用引用突出，不套固定模板。"
  })
}
