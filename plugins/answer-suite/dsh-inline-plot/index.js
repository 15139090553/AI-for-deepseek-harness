export const name = 'local-inline-plot'
export const inject = ['systemPrompt']
export function apply(ctx) {
  ctx.systemPrompt.section({
    name: 'local:inline-plot', order: 10161, interpolate: false,
    text: "回答适合画函数、波形或频谱时，优先用 plot 围栏代替字符画。首行写横轴 纵轴 x最小 x最大，可追加 数值=符号 隐去刻度。随后每行一个关于 x 的算式（支持 sin cos exp abs sqrt pi ramp，显式 *），或 x,y 点列（空格分点，| 断开，前缀 stem 表示离散谱）。例：\n```plot\nv_GS i_D 0 5 2=V_TN\nramp(x-2)^2\n```\n示意图注明假设，按实际题意选函数。"
  })
}
