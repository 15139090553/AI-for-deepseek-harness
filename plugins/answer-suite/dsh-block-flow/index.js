export const name = 'local-block-flow'
export const inject = ['systemPrompt']
export function apply(ctx) {
  ctx.systemPrompt.section({
    name: 'local:block-flow', order: 10162, interpolate: false,
    text: "讲解串联系统或多步流程时，可用 flow 围栏画简洁框图，节点用短语，每行一条链。例如\n```flow\n输入 -> 低通滤波 -> 采样 -> 输出\n```"
  })
}
