import {test,expect,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {account,fixture,headers,capture,fitViewport} from './helpers/roles';

async function call(context:BrowserContext,path:string,method='GET',data?:unknown) {
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}
const payload=(title:string)=>({title,description:'构造演示内容，不是真实商业作品或承诺。',content_type:'image',quantity:2,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]});

async function publishedWork(context:BrowserContext,creatorWsId:string,title:string) {
  const mp=`/workspaces/${creatorWsId}/marketplace`;
  const buffer=await readFile('apps/web/public/design-lab/mountain.jpg');
  const uploadResponse=await context.request.post(`/api/v1${mp}/uploads`,{headers,multipart:{file:{name:'work.jpg',mimeType:'image/jpeg',buffer}}});
  expect(uploadResponse.status()).toBe(201);
  const upload=await uploadResponse.json();
  let work=await call(context,`${mp}/listings`,'POST',{kind:'work',payload:{...payload(title),media_ids:[upload.id]}});
  return call(context,`${mp}/listings/${work.id}/publish`,'POST',{version:work.version,rights_confirmed:true});
}

test('market home leads with direct search and featured works, then demands with budget and heat',async({browser})=>{
  test.setTimeout(120000);
  const f=await fixture(browser),creator=await account(browser,'市场首页创作者');
  try {
    const cw=await call(creator.context,'/workspaces','POST',{name:'市场首页创作团队',kind:'creator'});
    const stamp=Date.now();
    const workTitle=`首页优质作品 · ${stamp}`,serviceTitle=`首页合作套餐 · ${stamp}`,demandTitle=`首页公开需求 · ${stamp}`;
    const work=await publishedWork(creator.context,cw.id,workTitle);
    let service=await call(creator.context,`/workspaces/${cw.id}/marketplace/listings`,'POST',{kind:'service',payload:payload(serviceTitle)});
    service=await call(creator.context,`/workspaces/${cw.id}/marketplace/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
    let brief=await call(f.owner.context,`${f.base}/briefs`,'POST',{brand_id:f.brand.id,title:'市场首页预算需求',objective:'商品摄影',audience:'',requirements:'保留商品外观',channel:'website',content_type:'image',quantity:3,due_date:'2028-01-20',budget_minor:30000});
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let demand=await call(f.owner.context,`${f.wp}/marketplace/listings`,'POST',{kind:'demand',brief_id:brief.id,payload:{...payload(demandTitle),quantity:3,amount_minor:30000,options:[],due_date:'2028-01-20'}});
    demand=await call(f.owner.context,`${f.wp}/marketplace/listings/${demand.id}/publish`,'POST',{version:demand.version,rights_confirmed:true});
    await call(creator.context,`/workspaces/${cw.id}/marketplace/applications`,'POST',{listing_id:demand.id,listing_version:demand.published_version,message:'独立创作者申请',quantity:1});

    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/marketplace`);
    await expect(page.getByRole('heading',{name:'供需中心',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'发现作品与需求',exact:true})).toHaveCount(0);
    const search=page.getByLabel('搜索市场',{exact:true});
    await expect(search).toBeVisible();
    await expect(search).toHaveAttribute('placeholder','搜索作品、服务或公开需求');
    await expect(page.getByRole('heading',{name:'优质作品',exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'公开需求',exact:true})).toBeVisible();
    const worksBox=await page.getByRole('heading',{name:'优质作品',exact:true}).boundingBox();
    const demandsBox=await page.getByRole('heading',{name:'公开需求',exact:true}).boundingBox();
    const searchBox=await search.boundingBox();
    expect(searchBox&&worksBox&&demandsBox&&searchBox.y<worksBox.y&&worksBox.y<demandsBox.y,'search → 优质作品 → 公开需求 order').toBeTruthy();
    await expect(page.locator('.market-masthead')).toBeVisible();
    await expect(page.getByRole('link',{name:'公开需求',exact:true})).toHaveCount(1);
    await expect(page.getByRole('link',{name:/去发布公开需求|新建公开需求|发布公开需求/})).toHaveCount(0);
    await page.getByRole('button',{name:'作品',exact:true}).click();
    await expect(page).toHaveURL(/search_kind=work/);
    await expect(page.getByRole('heading',{name:'全部作品',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'作品',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.market-result-card').first()).toBeVisible();
    await page.getByRole('button',{name:'返回市场首页',exact:true}).click();
    await expect(page.getByRole('heading',{name:'优质作品',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'查看全部作品'})).toBeVisible();
    await expect(page.getByRole('link',{name:'查看全部需求'})).toBeVisible();
    const row=page.locator('.market-demand-row').filter({hasText:demandTitle});
    await expect(row).toBeVisible();
    await expect(row).toContainText('预算');
    await expect(row).toContainText('¥300.00');
    await expect(row).toContainText('热度');
    await expect(row).toContainText('1 份申请');
    await expect(page.locator('.market-featured-card').first()).toBeVisible();
    await capture(page,'market-home-brand');
    await page.setViewportSize({width:1440,height:900});
    await page.locator('.market-works-section').scrollIntoViewIfNeeded();
    await page.screenshot({path:'.runtime/roles/market-home-works-1440.png'});
    await page.locator('.market-demands-section').scrollIntoViewIfNeeded();
    await page.screenshot({path:'.runtime/roles/market-home-demands-1440.png'});
    await page.setViewportSize({width:390,height:844});
    await page.locator('.market-demands-section').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.screenshot({path:'.runtime/roles/market-home-demands-390.png'});
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>window.scrollTo(0,0));

    await search.fill(workTitle);
    await expect(page.getByRole('heading',{name:`搜索“${workTitle}”`,exact:true})).toBeVisible();
    const workLink=page.getByRole('link',{name:workTitle,exact:true});
    await expect(workLink).toBeVisible();
    await expect(page.getByRole('link',{name:demandTitle,exact:true})).toHaveCount(0);
    await workLink.click();
    await expect(page).toHaveURL(new RegExp(`/discover/${work.id}(\\?|$)`));
    await expect(page.getByRole('link',{name:'返回市场发现',exact:true})).toHaveAttribute('href',new RegExp(`/app/${f.ws.id}/marketplace\\?q=[^&]+`));
    await expect(page.getByRole('heading',{name:'与创作者合作',exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'创作者之间发起邀请',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:serviceTitle,exact:true})).toBeVisible();
    await expect(page.getByLabel('办理品牌工作区',{exact:true})).toHaveValue(f.ws.id);
    await expect(page.locator('dt',{hasText:'热度'})).toBeVisible();
    const cooperate=page.getByRole('link',{name:`用“${serviceTitle}”发起定制需求`,exact:true});
    await expect(cooperate).toHaveAttribute('href',new RegExp(`/app/${f.ws.id}/marketplace\\?service=${service.id}&revision=${service.published_version}$`));
    // 不同浏览器窗口宽度与缩放下：两栏/单栏切换、页面无横向溢出，套餐主按钮始终在合作卡片内。
    for(const width of [1920,1440,1280,1121,1120,1024,1000,900,861,860,768,390]){
      await fitViewport(page,width,900);
      const layout=await page.evaluate(()=>{
        const doc=document.documentElement;
        const btn=document.querySelector('.market-service-picks article .cat-button') as HTMLElement|null;
        const card=document.querySelector('.market-cooperate-block') as HTMLElement|null;
        const grid=document.querySelector('.market-detail-grid') as HTMLElement|null;
        if(!btn||!card||!grid)return null;
        const b=btn.getBoundingClientRect(),c=card.getBoundingClientRect(),cs=getComputedStyle(card);
        return {overflow:doc.scrollWidth-doc.clientWidth,overRight:b.right-(c.right-parseFloat(cs.paddingRight)),overLeft:(c.left+parseFloat(cs.paddingLeft))-b.left,cols:getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length};
      });
      expect(layout,`detail layout missing at ${width}`).toBeTruthy();
      expect(layout!.overflow,`detail horizontal overflow at ${width}`).toBe(0);
      expect(layout!.overRight,`service CTA spills past the cooperate card at ${width}`).toBeLessThanOrEqual(.5);
      expect(layout!.overLeft,`service CTA spills left out of the cooperate card at ${width}`).toBeLessThanOrEqual(.5);
      expect(layout!.cols===2,`detail column count at ${width}`).toBe(width>=861);
    }
    await fitViewport(page,1440,900);
    await cooperate.click();
    await expect(page.getByLabel('所属品牌',{exact:true})).toBeVisible();

    await page.goto(`/discover/${demand.id}`);
    await expect(page.locator('.market-facts dt',{hasText:'预算'})).toBeVisible();
    await expect(page.locator('.market-facts dd').filter({hasText:'¥300.00'})).toBeVisible();
    await expect(page.locator('.market-facts dt',{hasText:'热度'})).toBeVisible();
    await expect(page.locator('.market-facts dd').filter({hasText:'1 份申请'})).toBeVisible();

    // 公开发现列表：搜索框内层输入透明无边框（不出现第二层输入框），且各宽度下都在外壳内。
    const publicPage=await f.owner.context.newPage();
    await publicPage.emulateMedia({reducedMotion:'no-preference'});
    for(const width of [320,390,1000,1440,2560]){
      await fitViewport(publicPage,width,900);
      await publicPage.goto('/discover?kind=work');
      await expect(publicPage.locator('.market-search input')).toBeVisible();
      const field=await publicPage.evaluate(()=>{
        const wrap=document.querySelector('.market-search') as HTMLElement;
        const input=wrap.querySelector('input') as HTMLElement;
        const cs=getComputedStyle(input),wr=wrap.getBoundingClientRect(),ir=input.getBoundingClientRect();
        return {overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,border:cs.borderTopWidth,bg:cs.backgroundColor,inside:ir.left>=wr.left-.5&&ir.right<=wr.right+.5&&ir.top>=wr.top-.5&&ir.bottom<=wr.bottom+.5};
      });
      expect(field.overflow,`discover list overflow at ${width}`).toBe(0);
      expect(field.border,`search input border at ${width}`).toBe('0px');
      expect(field.bg,`search input background at ${width}`).toBe('rgba(0, 0, 0, 0)');
      expect(field.inside,`search input outside its shell at ${width}`).toBe(true);
    }
    await fitViewport(publicPage,390,500);
    await publicPage.goto(`/discover/${work.id}`);
    await expect(publicPage.getByRole('heading',{name:workTitle,exact:true})).toBeVisible();
    await publicPage.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const readPublic=()=>publicPage.evaluate(()=>{
      const host=document.querySelector('.market-public') as HTMLElement;
      const ring=document.querySelector('.market-orn-ring-a') as HTMLElement;
      const m=getComputedStyle(ring).transform;
      return {y:window.scrollY,progress:Number(getComputedStyle(host).getPropertyValue('--market-scroll-progress')),
        scrolled:host.classList.contains('market-scrolled'),
        ringY:!m||m==='none'?0:new DOMMatrixReadOnly(m).m42,
        maxScroll:document.documentElement.scrollHeight-window.innerHeight};
    });
    const publicBase=await readPublic();
    expect(publicBase.maxScroll,'published work detail should be tall enough to scroll').toBeGreaterThan(490);
    expect(publicBase.progress).toBe(0);
    expect(publicBase.scrolled).toBe(false);
    expect(Math.abs(publicBase.ringY)).toBeLessThan(.5);
    await publicPage.evaluate(()=>window.scrollTo(0,520));
    await publicPage.waitForFunction(()=>window.scrollY>480&&Number(getComputedStyle(document.querySelector('.market-public') as HTMLElement).getPropertyValue('--market-scroll-progress'))>0);
    const publicScrolled=await readPublic();
    expect(publicScrolled.scrolled).toBe(true);
    expect(publicScrolled.y).toBeGreaterThan(480);
    expect(Math.abs(publicScrolled.progress-Math.min(1,publicScrolled.y/publicScrolled.maxScroll))).toBeLessThan(.01);
    expect(publicScrolled.ringY-publicBase.ringY).toBeGreaterThan(2);
    await expect(publicPage.locator('.market-to-top')).toHaveAttribute('aria-hidden','false');
    await expect(publicPage.locator('.market-to-top')).toHaveAttribute('tabindex','0');
    await expect(publicPage.locator('.market-to-top')).toBeVisible();
    await publicPage.screenshot({path:'.runtime/roles/market-public-scrolled-390.png'});
    await publicPage.locator('.market-to-top').click();
    await publicPage.waitForFunction(()=>window.scrollY===0);
    await expect(publicPage.locator('.market-to-top')).toHaveAttribute('aria-hidden','true');
    const publicFocus=await publicPage.evaluate(()=>({tag:document.activeElement?.tagName,isButton:document.activeElement?.classList.contains('market-to-top')}));
    expect(publicFocus.isButton).toBe(false);
    expect(publicFocus.tag).toBe('H1');
    await publicPage.close();
  } finally {await f.owner.context.close();await creator.context.close();}
});

test('creator invites another creator from a public work and acceptance opens one shared conversation',async({browser})=>{
  test.setTimeout(120000);
  const sender=await account(browser,'邀请发起创作者'),receiver=await account(browser,'邀请接收创作者');
  try {
    const sw=await call(sender.context,'/workspaces','POST',{name:'邀请发起工作室',kind:'creator'});
    const rw=await call(receiver.context,'/workspaces','POST',{name:'邀请接收工作室',kind:'creator'});
    const stamp=Date.now(),workTitle=`可邀请协作作品 · ${stamp}`;
    const work=await publishedWork(receiver.context,rw.id,workTitle);

    const senderPage=await sender.context.newPage();
    await senderPage.goto(`/app/${sw.id}/marketplace`);
    await expect(senderPage.getByRole('heading',{name:'优质作品',exact:true})).toBeVisible();
    await expect(senderPage.getByRole('heading',{name:'创作者协作邀请',exact:true})).toBeVisible();
    for(const width of [1440,390]) {
      await fitViewport(senderPage,width);
      expect(await senderPage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`creator market home overflow at ${width}`).toBe(0);
    }
    // 创作者端有 6 个页签，390 宽时内层横向滚动不应带走固定在顶栏下的进度线。
    await fitViewport(senderPage,390,844);
    await senderPage.emulateMedia({reducedMotion:'no-preference'});
    await senderPage.evaluate(()=>window.scrollTo(0,180));
    await senderPage.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.market-page') as HTMLElement).getPropertyValue('--market-scroll-progress'))>0);
    const readCreatorTabs=()=>senderPage.evaluate(()=>{
      const wrap=document.querySelector('.market-tabs-scroll') as HTMLElement;
      const nav=document.querySelector('.market-home > .market-tabs') as HTMLElement;
      const line=document.querySelector('.market-scroll-progress') as HTMLElement;
      const bar=document.querySelector('.brand-frame .topbar') as HTMLElement;
      const navRect=nav.getBoundingClientRect(),lineRect=line.getBoundingClientRect(),barRect=bar.getBoundingClientRect();
      return {scrollLeft:wrap.scrollLeft,scrollWidth:wrap.scrollWidth,clientWidth:wrap.clientWidth,
        navLeft:navRect.left,navTop:navRect.top,navWidth:navRect.width,
        lineLeft:lineRect.left,lineTop:lineRect.top,lineWidth:lineRect.width,lineLayout:line.offsetWidth,
        progress:Number(getComputedStyle(document.querySelector('.market-page') as HTMLElement).getPropertyValue('--market-scroll-progress')),
        topbarBottom:barRect.bottom};
    });
    const tabsBefore=await readCreatorTabs();
    expect(tabsBefore.scrollWidth,'creator tabs should overflow horizontally at 390').toBeGreaterThan(tabsBefore.clientWidth+20);
    expect(tabsBefore.navTop).toBeGreaterThanOrEqual(tabsBefore.topbarBottom-.5);
    expect(tabsBefore.lineLeft).toBeLessThanOrEqual(.5);
    expect(Math.abs(tabsBefore.lineWidth-tabsBefore.lineLayout*tabsBefore.progress)).toBeLessThan(2);
    await senderPage.evaluate(()=>{const el=document.querySelector('.market-tabs-scroll') as HTMLElement;el.scrollLeft=el.scrollWidth;});
    await senderPage.waitForFunction(()=>{const el=document.querySelector('.market-tabs-scroll') as HTMLElement;return el.scrollLeft>20;});
    const tabsAfter=await readCreatorTabs();
    expect(tabsAfter.scrollLeft).toBeGreaterThan(20);
    expect(Math.abs(tabsAfter.navLeft-tabsBefore.navLeft)).toBeLessThan(1);
    expect(Math.abs(tabsAfter.lineLeft-tabsBefore.lineLeft)).toBeLessThan(1);
    expect(Math.abs(tabsAfter.lineWidth-tabsBefore.lineWidth)).toBeLessThan(1);
    expect(Math.abs(tabsAfter.lineTop-tabsBefore.lineTop)).toBeLessThan(1);
    expect(Math.abs(tabsAfter.lineLayout-tabsBefore.lineLayout)).toBeLessThan(1);
    await senderPage.screenshot({path:'.runtime/roles/market-home-creator-tabs-390.png'});
    await senderPage.evaluate(()=>window.scrollTo(0,0));
    await fitViewport(senderPage,1440);
    await senderPage.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await senderPage.screenshot({path:'.runtime/roles/market-home-creator-1440.png'});
    await senderPage.goto(`/discover/${work.id}?invite=1`);
    await expect(senderPage.getByRole('heading',{name:'创作者之间发起邀请',exact:true})).toBeVisible();
    await expect(senderPage.getByLabel('以哪个创作者工作区发送',{exact:true})).toHaveValue(sw.id);
    await senderPage.getByLabel('邀请说明',{exact:true}).fill('想邀请你一起完成春季商品拍摄，可以共同分工。');
    await senderPage.getByRole('button',{name:'核对并发送邀请',exact:true}).click();
    const inviteDialog=senderPage.getByRole('alertdialog');
    await expect(inviteDialog).toContainText('确认发送协作邀请');
    await expect(inviteDialog).toContainText('不会自动成立项目、占用档期或产生费用');
    await inviteDialog.getByRole('button',{name:'确认发送邀请',exact:true}).click();
    await expect(senderPage.getByText(`已向邀请接收工作室发出协作邀请，等待对方处理。`)).toBeVisible();
    const sentLink=senderPage.getByRole('link',{name:'查看我发出的邀请',exact:true});
    await expect(sentLink).toBeVisible();
    await capture(senderPage,'market-work-invite-sent');
    await sentLink.click();
    await expect(senderPage).toHaveURL(new RegExp(`/app/${sw.id}/marketplace\\?tab=invitations&direction=sent$`));
    await expect(senderPage.getByRole('button',{name:'我发出的邀请',exact:true})).toHaveAttribute('aria-pressed','true');
    await senderPage.getByRole('button',{name:'我发出的邀请',exact:true}).click();
    const sentRow=senderPage.locator('.market-list article').filter({hasText:workTitle});
    await expect(sentRow).toBeVisible();
    await expect(sentRow).toContainText('邀请接收工作室');
    await expect(sentRow).toContainText('待处理');
    const sentApi=await call(sender.context,`/workspaces/${sw.id}/marketplace/creator-invitations?direction=sent`);
    expect(sentApi.items[0]).toMatchObject({status:'pending',listing_title:workTitle,target_workspace_id:rw.id});

    const receiverPage=await receiver.context.newPage();
    await receiverPage.goto(`/app/${rw.id}/marketplace`);
    await expect(receiverPage.getByText('邀请发起工作室 邀请你协作',{exact:true})).toBeVisible();
    await receiverPage.getByRole('link',{name:'去处理',exact:true}).click();
    await expect(receiverPage).toHaveURL(new RegExp(`/app/${rw.id}/marketplace\\?tab=invitations$`));
    const receivedRow=receiverPage.locator('.market-list article').filter({hasText:workTitle});
    await expect(receivedRow).toContainText('邀请发起工作室');
    await expect(receivedRow).toContainText('想邀请你一起完成春季商品拍摄，可以共同分工。');
    await receivedRow.getByRole('button',{name:'接受邀请 邀请发起工作室',exact:true}).click();
    const acceptDialog=receiverPage.getByRole('alertdialog');
    await expect(acceptDialog).toContainText('接受协作邀请');
    await expect(acceptDialog).toContainText('不会自动成立项目、占用档期或产生费用');
    await acceptDialog.getByRole('button',{name:'确认接受',exact:true}).click();
    await expect(receivedRow).toContainText('已接受');
    const conversationLink=receivedRow.getByRole('link',{name:'打开站内会话',exact:true});
    await expect(conversationLink).toBeVisible();
    await capture(receiverPage,'market-invitations-accepted');
    await conversationLink.click();
    await expect(receiverPage).toHaveURL(new RegExp(`/app/${rw.id}/messages\\?conversation=[0-9a-f-]+$`));
    await expect(receiverPage.locator('.MessagingThreadHeader h2').filter({hasText:`协作邀请：${workTitle}`})).toBeVisible();
    const receivedApi=await call(receiver.context,`/workspaces/${rw.id}/marketplace/creator-invitations?direction=received`);
    expect(receivedApi.items[0]).toMatchObject({status:'accepted',listing_title:workTitle});
    expect(receivedApi.items[0].conversation_id).toBeTruthy();
    const sources=await call(sender.context,`/workspaces/${sw.id}/messaging/sources?kind=creator_invitation`);
    expect(sources.items[0]).toMatchObject({existing_conversation_id:receivedApi.items[0].conversation_id});
  } finally {await sender.context.close();await receiver.context.close();}
});

test('empty market home shows designed empty states with a single demand entry',async({browser})=>{
  test.setTimeout(120000);
  const owner=await account(browser,'空市场品牌');
  try {
    const ws=await call(owner.context,'/workspaces','POST',{name:'空市场品牌团队',kind:'client'});
    const page=await owner.context.newPage();
    await page.route('**/api/v1/marketplace/listings?*',route=>route.fulfill({json:{items:[],total:0}}));
    await page.goto(`/app/${ws.id}/marketplace`);
    await expect(page.getByRole('heading',{name:'供需中心',exact:true})).toBeVisible();
    await expect(page.locator('.market-masthead')).toBeVisible();
    await expect(page.locator('.market-empty-works')).toContainText('还没有公开作品');
    await expect(page.locator('.market-empty-demands')).toContainText('暂无公开需求');
    await expect(page.locator('.market-empty-demands')).toContainText('前往上方「公开需求」页签新建');
    await expect(page.locator('.market-empty-demands a')).toHaveCount(0);
    await expect(page.getByRole('link',{name:'公开需求',exact:true})).toHaveAttribute('href',`/app/${ws.id}/marketplace?tab=demands`);
    await expect(page.getByRole('link',{name:/去发布公开需求|新建公开需求|发布公开需求/})).toHaveCount(0);
    // 白底外围的静态点缀：存在、可看见、无动画且不拦截指针。
    await expect(page.locator('.market-backdrop')).toHaveAttribute('aria-hidden','true');
    await expect(page.locator('.market-orn-ring-a')).toBeVisible();
    expect(await page.locator('.market-backdrop .market-orn').count()).toBeGreaterThanOrEqual(8);
    const ornaments=await page.evaluate(()=>[...document.querySelectorAll('.market-orn')].map(el=>{const style=getComputedStyle(el);return{animation:style.animationName,transition:style.transitionDuration,pointer:style.pointerEvents};}));
    for(const item of ornaments){expect(item.animation).toBe('none');expect(Number.parseFloat(item.transition)).toBeLessThanOrEqual(0.001);expect(item.pointer).toBe('none');}
    for(const width of [1920,1440,1024,390]){
      await fitViewport(page,width);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`empty market overflow at ${width}`).toBe(0);
    }
    await fitViewport(page,1440);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:'.runtime/roles/market-home-empty-1440.png'});
    // account() 的上下文默认 reducedMotion:'reduce'；动态反馈必须在 no-preference 下验证真实位移。
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const toTop=page.locator('.market-to-top');
    await expect(page.locator('.market-scroll-progress')).toHaveAttribute('aria-hidden','true');
    await expect(page.locator('.market-scroll-sentinel')).toHaveAttribute('aria-hidden','true');
    await expect(toTop).toHaveAttribute('aria-hidden','true');
    await expect(toTop).toHaveAttribute('tabindex','-1');
    await expect(toTop).toBeHidden();
    await expect(page.getByRole('button',{name:'回到顶部',exact:true})).toHaveCount(0);
    expect(await toTop.evaluate(el=>{const style=getComputedStyle(el);return{visibility:style.visibility,pointer:style.pointerEvents};})).toEqual({visibility:'hidden',pointer:'none'});
    const motionState=()=>page.evaluate(()=>{
      const host=document.querySelector('.market-page') as HTMLElement;
      const ring=document.querySelector('.market-orn-ring-a') as HTMLElement;
      const copy=document.querySelector('.market-masthead-copy') as HTMLElement;
      const tabs=document.querySelector('.market-home > .market-tabs') as HTMLElement;
      const bar=document.querySelector('.brand-frame .topbar') as HTMLElement;
      const line=document.querySelector('.market-scroll-progress') as HTMLElement;
      const rect=line.getBoundingClientRect(),tabsRect=tabs.getBoundingClientRect(),barRect=bar.getBoundingClientRect();
      const ty=(el:HTMLElement)=>{const m=getComputedStyle(el).transform;return!m||m==='none'?0:new DOMMatrixReadOnly(m).m42;};
      const before=getComputedStyle(tabs,'::before');
      return {y:window.scrollY,maxScroll:document.documentElement.scrollHeight-window.innerHeight,
        progress:Number(getComputedStyle(host).getPropertyValue('--market-scroll-progress')),
        scrollYVar:getComputedStyle(host).getPropertyValue('--market-scroll-y').trim(),
        scrolled:host.classList.contains('market-scrolled'),
        ringY:ty(ring),copyY:ty(copy),
        tabsTop:tabsRect.top,navLeft:tabsRect.left,navWidth:tabsRect.width,topbarBottom:barRect.bottom,
        lineTop:rect.top,lineLeft:rect.left,lineWidth:rect.width,lineLayout:line.offsetWidth,lineHeight:rect.height,lineZ:getComputedStyle(line).zIndex,
        beforeOpacity:Number(before.opacity),beforeBackdrop:before.backdropFilter||before.webkitBackdropFilter||''};
    });
    const base=await motionState();
    expect(base.progress).toBe(0);
    expect(base.scrolled).toBe(false);
    expect(base.scrollYVar).toBe('0px');
    expect(Math.abs(base.ringY)).toBeLessThan(.5);
    expect(Math.abs(base.copyY)).toBeLessThan(.5);
    expect(base.beforeOpacity).toBe(0);
    expect(base.beforeBackdrop).toContain('blur(20px)');
    expect(base.lineWidth).toBeLessThan(1);
    expect(base.maxScroll,'empty market must be scrollable for feedback').toBeGreaterThan(220);
    await page.evaluate(()=>window.scrollTo(0,220));
    await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.market-page') as HTMLElement).getPropertyValue('--market-scroll-progress'))>0);
    await page.waitForTimeout(300);
    const scrolled=await motionState();
    expect(scrolled.scrolled).toBe(true);
    expect(scrolled.progress).toBeGreaterThan(0);
    expect(Math.abs(scrolled.progress-Math.min(1,220/scrolled.maxScroll))).toBeLessThan(.01);
    expect(Math.abs(parseFloat(scrolled.scrollYVar)-scrolled.y)).toBeLessThan(.01);
    expect(scrolled.ringY-base.ringY,'ornament should drift with scroll').toBeGreaterThan(2);
    expect(scrolled.copyY-base.copyY,'masthead copy should drift with scroll').toBeGreaterThan(2);
    expect(scrolled.beforeOpacity,'desktop frosted tabs fade in after scrolling').toBe(1);
    expect(scrolled.tabsTop,'sticky tabs should sit right below the sticky topbar').toBeGreaterThanOrEqual(scrolled.topbarBottom-.5);
    expect(scrolled.tabsTop).toBeLessThan(scrolled.topbarBottom+1.5);
    expect(scrolled.lineTop,'progress line should sit below the topbar').toBeGreaterThanOrEqual(scrolled.topbarBottom-.5);
    expect(Math.abs(scrolled.lineTop-scrolled.tabsTop)).toBeLessThanOrEqual(1);
    expect(scrolled.lineHeight).toBe(2);
    expect(scrolled.lineZ).toBe('2');
    expect(scrolled.lineWidth).toBeGreaterThan(100);
    expect(scrolled.lineWidth,'progress line width should match the scroll fraction').toBeCloseTo(scrolled.lineLayout*scrolled.progress,0);
    expect(Math.abs(scrolled.lineWidth-scrolled.lineLayout*scrolled.progress)).toBeLessThan(2);
    await page.screenshot({path:'.runtime/roles/market-home-empty-states-1440.png'});
    await page.evaluate(()=>window.scrollTo(0,620));
    await page.waitForFunction(()=>window.scrollY>480);
    await page.waitForTimeout(50);
    const deeper=await motionState();
    expect(deeper.progress).toBeGreaterThan(scrolled.progress);
    expect(deeper.lineWidth).toBeGreaterThan(scrolled.lineWidth);
    expect(Math.abs(deeper.lineWidth-deeper.lineLayout*deeper.progress)).toBeLessThan(2);
    expect(deeper.ringY).toBeGreaterThan(scrolled.ringY);
    expect(deeper.copyY).toBeGreaterThan(scrolled.copyY);
    await expect(toTop).toHaveAttribute('aria-hidden','false');
    await expect(toTop).toHaveAttribute('tabindex','0');
    await expect(toTop).toBeVisible();
    await expect(page.getByRole('button',{name:'回到顶部',exact:true})).toHaveCount(1);
    // 系统切换为减弱动态时立即归零视差并取消过渡；回到顶部瞬间定位并把焦点交给标题。
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>window.scrollTo(0,600));
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.market-page') as HTMLElement).getPropertyValue('--market-scroll-y').trim()==='0px');
    await page.waitForTimeout(50);
    const reducedState=await motionState();
    expect(reducedState.scrolled).toBe(true);
    expect(reducedState.scrollYVar).toBe('0px');
    expect(Math.abs(reducedState.ringY)).toBeLessThan(.5);
    expect(Math.abs(reducedState.copyY)).toBeLessThan(.5);
    const reducedButtonStyle=await toTop.evaluate(el=>{const style=getComputedStyle(el);return{transition:style.transitionDuration,transform:style.transform};});
    expect(Number.parseFloat(reducedButtonStyle.transition)).toBeLessThanOrEqual(0.001);
    expect(reducedButtonStyle.transform).toBe('none');
    await toTop.click();
    await page.waitForFunction(()=>window.scrollY===0);
    await expect(toTop).toHaveAttribute('aria-hidden','true');
    await expect(toTop).toHaveAttribute('tabindex','-1');
    await expect(toTop).toBeHidden();
    await expect(page.getByRole('button',{name:'回到顶部',exact:true})).toHaveCount(0);
    const clickFocus=await page.evaluate(()=>({tag:document.activeElement?.tagName,inMasthead:Boolean(document.activeElement?.closest('.market-masthead')),isButton:document.activeElement?.classList.contains('market-to-top')}));
    expect(clickFocus.isButton).toBe(false);
    expect(clickFocus.tag).toBe('H1');
    expect(clickFocus.inMasthead).toBe(true);
    // 焦点停在按钮上时滚回阈值内，也不能让 aria-hidden 控件继续持有焦点。
    await page.evaluate(()=>window.scrollTo(0,600));
    await expect(toTop).toBeVisible();
    await toTop.focus();
    await page.evaluate(()=>window.scrollTo(0,300));
    await page.waitForFunction(()=>document.querySelector('.market-to-top')?.getAttribute('aria-hidden')==='true');
    const hideFocus=await page.evaluate(()=>({tag:document.activeElement?.tagName,inMasthead:Boolean(document.activeElement?.closest('.market-masthead')),isButton:document.activeElement?.classList.contains('market-to-top')}));
    expect(hideFocus.isButton).toBe(false);
    expect(hideFocus.tag).toBe('H1');
    expect(hideFocus.inMasthead).toBe(true);
    // 关闭减弱动态后，change 监听恢复视差变量。
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>window.scrollTo(0,700));
    await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.market-page') as HTMLElement).getPropertyValue('--market-scroll-y').replace('px',''))>0);
    const restored=await motionState();
    expect(parseFloat(restored.scrollYVar)).toBeGreaterThan(10);
    expect(restored.ringY).toBeGreaterThan(2);
    expect(restored.copyY).toBeGreaterThan(2);
    await fitViewport(page,390,844);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await page.evaluate(()=>window.scrollTo(0,240));
    await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.market-page') as HTMLElement).getPropertyValue('--market-scroll-progress'))>0);
    await page.waitForTimeout(300);
    const mobile=await page.evaluate(()=>{
      const tabs=document.querySelector('.market-home > .market-tabs') as HTMLElement;
      const bar=document.querySelector('.brand-frame .topbar') as HTMLElement;
      const line=document.querySelector('.market-scroll-progress') as HTMLElement;
      const inner=document.querySelector('.market-tabs-scroll') as HTMLElement;
      const rect=line.getBoundingClientRect(),tabsRect=tabs.getBoundingClientRect(),style=getComputedStyle(tabs),before=getComputedStyle(tabs,'::before');
      return {tabsTop:tabsRect.top,tabsLeft:tabsRect.left,tabsWidth:tabsRect.width,topbarBottom:bar.getBoundingClientRect().bottom,
        lineTop:rect.top,lineLeft:rect.left,lineWidth:rect.width,lineLayout:line.offsetWidth,lineHeight:rect.height,
        progress:Number(getComputedStyle(document.querySelector('.market-page') as HTMLElement).getPropertyValue('--market-scroll-progress')),
        innerOverflowX:getComputedStyle(inner).overflowX,beforeDisplay:before.display,
        glass:style.backgroundColor,backdrop:style.backdropFilter||style.webkitBackdropFilter||''};
    });
    expect(mobile.tabsTop,'mobile sticky tabs should sit right below the measured topbar').toBeGreaterThanOrEqual(mobile.topbarBottom-.5);
    expect(mobile.tabsTop).toBeLessThan(mobile.topbarBottom+1.5);
    expect(mobile.lineTop,'mobile progress line should sit below the topbar').toBeGreaterThanOrEqual(mobile.topbarBottom-.5);
    expect(Math.abs(mobile.lineTop-mobile.tabsTop)).toBeLessThanOrEqual(1);
    expect(mobile.lineWidth).toBeGreaterThan(40);
    expect(Math.abs(mobile.lineWidth-mobile.lineLayout*mobile.progress)).toBeLessThan(2);
    expect(mobile.lineHeight).toBe(2);
    expect(mobile.innerOverflowX).toBe('auto');
    expect(mobile.beforeDisplay).toBe('none');
    expect(mobile.tabsLeft,'mobile sticky tabs should span the viewport behind the glass surface').toBeLessThanOrEqual(0.5);
    expect(mobile.lineLeft).toBeLessThanOrEqual(0.5);
    expect(mobile.tabsWidth).toBeGreaterThanOrEqual(389);
    expect(mobile.glass,'mobile sticky tabs need an opaque frosted surface since the pseudo-element is clipped').not.toBe('rgba(0, 0, 0, 0)');
    expect(mobile.backdrop).toContain('blur(20px)');
    await page.screenshot({path:'.runtime/roles/market-home-empty-states-390.png'});
    const night=await owner.context.newPage();
    await night.addInitScript(()=>localStorage.setItem('bcp:theme','night'));
    await night.route('**/api/v1/marketplace/listings?*',route=>route.fulfill({json:{items:[],total:0}}));
    await night.setViewportSize({width:1440,height:900});
    await night.goto(`/app/${ws.id}/marketplace`);
    await expect(night.locator('html')).toHaveAttribute('data-theme','night');
    await expect(night.locator('.market-masthead')).toBeVisible();
    await expect(night.locator('.market-orn-ring-a')).toBeVisible();
    expect(await night.evaluate(()=>getComputedStyle(document.querySelector('.market-page') as HTMLElement).backgroundColor)).toBe('rgb(12, 20, 32)');
    expect(await night.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await night.screenshot({path:'.runtime/roles/market-home-empty-night-1440.png'});
    await night.close();
  } finally {await owner.context.close();}
});

test('sticky market tabs realign when the sidebar collapses and when collapsed state is restored on load',async({browser})=>{
  test.setTimeout(90000);
  const owner=await account(browser,'侧栏顶栏品牌');
  try {
    const ws=await call(owner.context,'/workspaces','POST',{name:'侧栏顶栏验证团队',kind:'client'});
    const page=await owner.context.newPage();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.route('**/api/v1/marketplace/listings?*',route=>route.fulfill({json:{items:[],total:0}}));
    await fitViewport(page,1200,500);
    await page.goto(`/app/${ws.id}/marketplace`);
    await expect(page.getByRole('heading',{name:'供需中心',exact:true})).toBeVisible();
    const readOffset=(target:import('@playwright/test').Page)=>target.evaluate(()=>{
      const host=document.querySelector('.market-page') as HTMLElement;
      const tabs=document.querySelector('.market-home > .market-tabs') as HTMLElement;
      const bar=document.querySelector('.brand-frame .topbar') as HTMLElement;
      const line=document.querySelector('.market-scroll-progress') as HTMLElement;
      const barRect=bar.getBoundingClientRect(),tabsRect=tabs.getBoundingClientRect(),lineRect=line.getBoundingClientRect();
      return {barHeight:barRect.height,barBottom:barRect.bottom,tabsTop:tabsRect.top,lineTop:lineRect.top,
        progress:Number(getComputedStyle(host).getPropertyValue('--market-scroll-progress')),
        variable:parseFloat(getComputedStyle(host).getPropertyValue('--market-topbar-height'))};
    });
    const waitAligned=async(target:import('@playwright/test').Page)=>{
      await target.waitForFunction(()=>{
        const host=document.querySelector('.market-page') as HTMLElement;
        const tabs=document.querySelector('.market-home > .market-tabs') as HTMLElement;
        const bar=document.querySelector('.brand-frame .topbar') as HTMLElement;
        if(!host||!tabs||!bar) return false;
        const progress=Number(getComputedStyle(host).getPropertyValue('--market-scroll-progress'));
        return progress>0.05&&Math.abs(tabs.getBoundingClientRect().top-bar.getBoundingClientRect().bottom)<1.5;
      },{timeout:5000});
    };
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const expandedBarHeight=(await readOffset(page)).barHeight;
    expect(expandedBarHeight,'expanded topbar should wrap at 1200px').toBeGreaterThan(70);
    await page.evaluate(()=>window.scrollTo(0,650));
    await waitAligned(page);
    const expanded=await readOffset(page);
    expect(expanded.tabsTop).toBeGreaterThanOrEqual(expanded.barBottom-.5);
    expect(Math.abs(expanded.tabsTop-expanded.barBottom)).toBeLessThan(1.5);
    expect(Math.abs(expanded.variable-expanded.barHeight)).toBeLessThanOrEqual(1);
    expect(expanded.lineTop).toBeGreaterThanOrEqual(expanded.barBottom-.5);
    expect(Math.abs(expanded.lineTop-expanded.tabsTop)).toBeLessThanOrEqual(1);
    await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
    await page.waitForFunction(h=>{const bar=document.querySelector('.brand-frame .topbar') as HTMLElement;return Boolean(bar)&&bar.getBoundingClientRect().height<h-5;},expandedBarHeight);
    await waitAligned(page);
    const collapsed=await readOffset(page);
    expect(collapsed.barHeight).toBeLessThan(expandedBarHeight-5);
    expect(collapsed.tabsTop).toBeGreaterThanOrEqual(collapsed.barBottom-.5);
    expect(Math.abs(collapsed.tabsTop-collapsed.barBottom)).toBeLessThan(1.5);
    expect(Math.abs(collapsed.variable-collapsed.barHeight)).toBeLessThanOrEqual(1);
    expect(collapsed.lineTop).toBeGreaterThanOrEqual(collapsed.barBottom-.5);
    expect(Math.abs(collapsed.lineTop-collapsed.tabsTop)).toBeLessThanOrEqual(1);
    await page.screenshot({path:'.runtime/roles/market-tabs-sidebar-collapsed-1200.png'});
    await page.getByRole('button',{name:'展开侧栏',exact:true}).click();
    await page.waitForFunction(h=>{const bar=document.querySelector('.brand-frame .topbar') as HTMLElement;return Boolean(bar)&&Math.abs(bar.getBoundingClientRect().height-h)<1;},expandedBarHeight);
    await waitAligned(page);
    const reExpanded=await readOffset(page);
    expect(reExpanded.tabsTop).toBeGreaterThanOrEqual(reExpanded.barBottom-.5);
    expect(Math.abs(reExpanded.tabsTop-reExpanded.barBottom)).toBeLessThan(1.5);
    expect(Math.abs(reExpanded.variable-reExpanded.barHeight)).toBeLessThanOrEqual(1);

    // 持久化折叠状态在首次加载就生效时，子组件首次测量可能早于 Shell 恢复折叠；尺寸观察器必须纠正。
    const persisted=await owner.context.newPage();
    await persisted.addInitScript(()=>localStorage.setItem('bcp:rail-collapsed','true'));
    await persisted.emulateMedia({reducedMotion:'no-preference'});
    await persisted.route('**/api/v1/marketplace/listings?*',route=>route.fulfill({json:{items:[],total:0}}));
    await fitViewport(persisted,1200,500);
    await persisted.goto(`/app/${ws.id}/marketplace`);
    await expect(persisted.getByRole('heading',{name:'供需中心',exact:true})).toBeVisible();
    await persisted.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await persisted.evaluate(()=>window.scrollTo(0,650));
    await waitAligned(persisted);
    const persistedOffset=await readOffset(persisted);
    expect(Math.abs(persistedOffset.barHeight-collapsed.barHeight)).toBeLessThan(1.5);
    expect(persistedOffset.tabsTop).toBeGreaterThanOrEqual(persistedOffset.barBottom-.5);
    expect(Math.abs(persistedOffset.tabsTop-persistedOffset.barBottom)).toBeLessThan(1.5);
    expect(Math.abs(persistedOffset.variable-persistedOffset.barHeight)).toBeLessThanOrEqual(1);
    expect(persistedOffset.lineTop).toBeGreaterThanOrEqual(persistedOffset.barBottom-.5);
    await persisted.close();
  } finally {await owner.context.close();}
});
