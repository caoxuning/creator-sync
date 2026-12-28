/**
 * 市场页外围的静态背景点缀：只做装饰，不承载信息、不响应指针、不参与动画。
 * 色值全部来自市场页自己作用域内的日/夜令牌，不改动壳层 F 令牌。
 */
export function MarketBackdrop(){
  return <div className="market-backdrop" aria-hidden="true">
    <span className="market-orn market-orn-glow market-orn-glow-a"/>
    <span className="market-orn market-orn-glow market-orn-glow-b"/>
    <span className="market-orn market-orn-dots market-orn-dots-a"/>
    <span className="market-orn market-orn-dots market-orn-dots-b"/>
    <span className="market-orn market-orn-ring market-orn-ring-a"/>
    <span className="market-orn market-orn-ring market-orn-ring-b"/>
    <span className="market-orn market-orn-chip market-orn-chip-a"/>
    <span className="market-orn market-orn-chip market-orn-chip-b"/>
    <span className="market-orn market-orn-pill market-orn-pill-a"/>
    <span className="market-orn market-orn-dot market-orn-dot-a"/>
    <span className="market-orn market-orn-dot market-orn-dot-b"/>
    <span className="market-orn market-orn-plus market-orn-plus-a"/>
    <span className="market-orn market-orn-plus market-orn-plus-b"/>
  </div>;
}
