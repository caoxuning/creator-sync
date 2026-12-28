'use client';

/**
 * 市场标题区：参考 Apple Store 的居中大标题排版，留白交给页面与外围静态点缀。
 * 子页使用 compact 版本，只保留标题层级。
 */
export function MarketMasthead({title,creator,compact=false}:{title:string;creator:boolean;compact?:boolean}){
  return <header className={`market-masthead${compact?' compact':''}`}>
    <div className="market-masthead-copy">
      {!compact&&<span className="market-masthead-kicker">内容合作市场</span>}
      <h1>{title}</h1>
      {!compact&&<p className="market-masthead-lead">{creator
        ?'展示你的作品，发现同行佳作；看到合适的创作伙伴，可以直接发出协作邀请。'
        :'发现值得合作的创作者，把需求公开给整个市场，让合适的人来找你。'}</p>}
      {!compact&&<div className="market-masthead-steps" aria-hidden="true">
        <span>看作品</span><i/><span>找创作者</span><i/><span>谈合作</span>
      </div>}
    </div>
  </header>;
}
