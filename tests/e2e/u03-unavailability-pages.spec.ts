import {test,expect,type BrowserContext} from '@playwright/test';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';

function futureDay(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(Date.now()+7*86400000));
  const part=(type:string)=>parts.find(item=>item.type===type)!.value;return `${part('year')}-${part('month')}-${part('day')}`;
}
function weekOf(day:string){const date=new Date(`${day}T00:00:00Z`);date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);}
async function expectApiError(context:BrowserContext,method:string,path:string,data:unknown,status:number,code:string){
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.status(),`${method} ${path}`).toBe(status);
  expect((await response.json()).error.code).toBe(code);
}

test('U03-01 real pages: member registers and cancels personal unavailability, bookings block and release, roles and stale-version inputs stay bounded',async({browser})=>{
  test.setTimeout(180000);
  const f=await creativeFixture(browser);
  try{
    const day=futureDay(),week=weekOf(day),reason='本人上午已有其他拍摄安排';
    async function resource(kind:'person'|'equipment',name:string,userId:string|null){
      return creativeJson(f.owner.context,`${f.wp}/resources`,'POST',{request_id:crypto.randomUUID(),kind,name,user_id:userId,skills:kind==='person'?['摄影']:[],notes:'U03-01 独立构造，不是真实对外预约'});
    }
    const self=await resource('person','U03 本人摄影师',f.member.user.id);
    const other=await resource('person','U03 其他摄影师',f.owner.user.id);
    const camera=await resource('equipment','U03 外拍相机',null);
    const range=`from=${day}T00:00:00%2B08:00&to=${day}T23:59:59%2B08:00`;
    const slot={starts_at:`${day}T09:00:00+08:00`,ends_at:`${day}T10:00:00+08:00`};

    // 1. The member registers unavailability for their own person resource on the real detail page.
    const memberPage=await f.member.context.newPage();
    await memberPage.goto(`/app/${f.cw.id}/resources?week=${week}`);
    await expect(memberPage.getByRole('heading',{name:'资源排期',exact:true})).toBeVisible();
    await memberPage.getByRole('tab',{name:'资源',exact:true}).click();
    await memberPage.getByRole('button',{name:'查看资源 U03 本人摄影师',exact:true}).click();
    const detail=memberPage.getByRole('dialog',{name:'资源详情 · U03 本人摄影师',exact:true});
    await detail.getByRole('button',{name:'登记不可用',exact:true}).click();
    await detail.getByLabel('不可用开始（上海）',{exact:true}).fill(`${day}T09:00`);
    await detail.getByLabel('不可用结束（上海）',{exact:true}).fill(`${day}T10:00`);
    await detail.getByLabel('不可用原因',{exact:true}).fill(reason);
    await detail.getByRole('button',{name:'核对不可用时段',exact:true}).click();
    const registerDialog=memberPage.getByRole('alertdialog',{name:'登记不可用',exact:true});
    await expect(registerDialog).toContainText(reason);
    const registerReply=memberPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/resources/${self.id}/unavailability`));
    await registerDialog.getByRole('button',{name:'确认登记不可用',exact:true}).click();
    expect((await registerReply).status()).toBe(200);
    await expect(memberPage.getByRole('alertdialog')).toHaveCount(0);
    const entry=detail.locator('.rs-entries li').filter({hasText:reason});
    await expect(entry).toContainText('不可用 ·');
    await expect(entry.getByRole('button',{name:'取消不可用',exact:true})).toBeVisible();
    const entries=await creativeJson(f.owner.context,`${f.wp}/resources/${self.id}/unavailability?${range}`);
    expect(entries.total).toBe(1);
    const registered=entries.items[0];
    expect(registered.cancelled).toBe(false);
    expect(registered.reason).toBe(reason);

    // 2. The登记 survives a full reload and re-opening the real detail dialog.
    await memberPage.reload();
    await memberPage.getByRole('tab',{name:'资源',exact:true}).click();
    await memberPage.getByRole('button',{name:'查看资源 U03 本人摄影师',exact:true}).click();
    await expect(detail.locator('.rs-entries li').filter({hasText:reason})).toContainText('不可用 ·');

    // 3. The member has no controls on other people's or equipment resources; the backend refuses too.
    await detail.getByRole('button',{name:'关闭对话框',exact:true}).click();
    await expect(detail).toHaveCount(0);
    for(const [name,row] of [['U03 其他摄影师',other],['U03 外拍相机',camera]] as const){
      await memberPage.getByRole('button',{name:`查看资源 ${name}`,exact:true}).click();
      const foreign=memberPage.getByRole('dialog',{name:`资源详情 · ${name}`,exact:true});
      await expect(foreign).toBeVisible();
      await expect(foreign.getByRole('button',{name:'登记不可用',exact:true})).toHaveCount(0);
      await expect(foreign.getByRole('button',{name:'编辑资源',exact:true})).toHaveCount(0);
      await expectApiError(f.member.context,'POST',`${f.wp}/resources/${row.id}/unavailability`,{request_id:crypto.randomUUID(),resource_version:row.version,...slot,reason:'越权登记'},403,'forbidden');
      await foreign.getByRole('button',{name:'关闭对话框',exact:true}).click();
      await expect(foreign).toHaveCount(0);
    }

    // 4. The viewer reads the same calendar without any registration controls.
    const viewerPage=await f.viewer.context.newPage();
    await viewerPage.goto(`/app/${f.cw.id}/resources?week=${week}`);
    await expect(viewerPage.getByText('本方日历只读。非只读成员可管理自己人员资源的不可用登记。',{exact:true})).toBeVisible();
    await expect(viewerPage.getByRole('button',{name:'新建预约',exact:true})).toHaveCount(0);
    await viewerPage.getByRole('tab',{name:'资源',exact:true}).click();
    await expect(viewerPage.getByRole('button',{name:'新建资源',exact:true})).toHaveCount(0);
    await viewerPage.getByRole('button',{name:'查看资源 U03 本人摄影师',exact:true}).click();
    const viewerDetail=viewerPage.getByRole('dialog',{name:'资源详情 · U03 本人摄影师',exact:true});
    await expect(viewerDetail.locator('.rs-entries li').filter({hasText:reason})).toContainText('不可用 ·');
    await expect(viewerDetail.getByRole('button',{name:'登记不可用',exact:true})).toHaveCount(0);
    await expect(viewerDetail.getByRole('button',{name:'取消不可用',exact:true})).toHaveCount(0);
    const currentSelf=await creativeJson(f.owner.context,`${f.wp}/resources/${self.id}`);
    await expectApiError(f.viewer.context,'POST',`${f.wp}/resources/${self.id}/unavailability`,{request_id:crypto.randomUUID(),resource_version:currentSelf.version,...slot,reason:'只读登记'},403,'forbidden');
    await expectApiError(f.viewer.context,'POST',`${f.wp}/resources/${self.id}/unavailability/${registered.id}/cancel`,{version:registered.version,resource_version:currentSelf.version},403,'forbidden');
    await viewerPage.close();

    // 5. The manager sees the block on the real week calendar and can open the same detail from it.
    const ownerPage=await f.owner.context.newPage();
    await ownerPage.goto(`/app/${f.cw.id}/resources?week=${week}`);
    const card=ownerPage.getByRole('button',{name:`登记不可用 U03 本人摄影师 ${reason}`,exact:true});
    await expect(card).toBeVisible();
    await card.click();
    const ownerDetail=ownerPage.getByRole('dialog',{name:'资源详情 · U03 本人摄影师',exact:true});
    await expect(ownerDetail.locator('.rs-entries li').filter({hasText:reason}).getByRole('button',{name:'取消不可用',exact:true})).toBeVisible();
    await ownerDetail.getByRole('button',{name:'关闭对话框',exact:true}).click();

    // 6. A real booking overlapping the登记 fails the conflict check; the backend refuses the same slot.
    await ownerPage.getByRole('button',{name:'新建预约',exact:true}).click();
    const booking=ownerPage.getByRole('dialog',{name:'新建预约',exact:true});
    await booking.getByLabel('预约名称',{exact:true}).fill('U03 阻塞验证预约');
    await booking.getByLabel('开始时间（上海）',{exact:true}).fill(`${day}T09:30`);
    await booking.getByLabel('结束时间（上海）',{exact:true}).fill(`${day}T10:30`);
    await booking.getByRole('checkbox',{name:'U03 本人摄影师',exact:true}).check();
    await booking.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(booking.getByRole('status').filter({hasText:'存在登记冲突，不能预约。'})).toBeVisible();
    await expect(booking.getByRole('status').getByRole('listitem').filter({hasText:'登记不可用'})).toContainText(reason);
    await expect(booking.getByRole('button',{name:'核对预约',exact:true})).toBeDisabled();
    const selfRef=await creativeJson(f.owner.context,`${f.wp}/resources/${self.id}`);
    await expectApiError(f.owner.context,'POST',`${f.wp}/resource-bookings`,{request_id:crypto.randomUUID(),title:'U03 越权时段',resources:[{id:self.id,version:selfRef.version}],starts_at:`${day}T09:30:00+08:00`,ends_at:`${day}T10:30:00+08:00`,notes:'',project_id:null,task_id:null,project_version:null,task_version:null},409,'schedule_conflict');

    // 7. The member cancels their own登记 on the real page; history stays as 已取消.
    await memberPage.getByRole('button',{name:'查看资源 U03 本人摄影师',exact:true}).click();
    const cancelEntry=detail.locator('.rs-entries li').filter({hasText:reason});
    await cancelEntry.getByRole('button',{name:'取消不可用',exact:true}).click();
    const cancelDialog=memberPage.getByRole('alertdialog',{name:'取消不可用',exact:true});
    await expect(cancelDialog).toContainText(reason);
    const cancelReply=memberPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/unavailability/${registered.id}/cancel`));
    await cancelDialog.getByRole('button',{name:'确认取消不可用',exact:true}).click();
    expect((await cancelReply).status()).toBe(200);
    await expect(memberPage.getByRole('alertdialog')).toHaveCount(0);
    await expect(detail.locator('.rs-entries li').filter({hasText:reason})).toContainText('已取消 ·');
    await expect(detail.locator('.rs-entries li').filter({hasText:reason}).getByRole('button',{name:'取消不可用',exact:true})).toHaveCount(0);
    const afterCancel=await creativeJson(f.owner.context,`${f.wp}/resources/${self.id}/unavailability?${range}`);
    expect(afterCancel.items[0].cancelled).toBe(true);
    await detail.getByRole('button',{name:'关闭对话框',exact:true}).click();

    // 8. The same booking dialog now passes the check and creates the booking on the freed slot.
    await booking.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(booking.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await booking.getByRole('button',{name:'核对预约',exact:true}).click();
    const bookingReply=ownerPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/resource-bookings'));
    await ownerPage.getByRole('alertdialog').getByRole('button',{name:'确认创建预约',exact:true}).click();
    expect((await bookingReply).status()).toBe(200);
    await expect(booking).toHaveCount(0);
    await expect(ownerPage.getByText('U03 阻塞验证预约',{exact:true}).first()).toBeVisible();
    const booked=await creativeJson(f.owner.context,`${f.wp}/resource-bookings?${range}`);
    expect(booked.total).toBe(1);
    expect(booked.items[0].state).toBe('confirmed');
    await expect(ownerPage.getByRole('button',{name:`登记不可用 U03 本人摄影师 ${reason}`,exact:true})).toHaveCount(0);

    // 9. A stale registration form hits a real 409 after another manager edits the resource:
    // the confirmation is disabled, the typed reason survives, and nothing is written.
    await memberPage.getByRole('button',{name:'查看资源 U03 本人摄影师',exact:true}).click();
    await detail.getByRole('button',{name:'登记不可用',exact:true}).click();
    await detail.getByLabel('不可用开始（上海）',{exact:true}).fill(`${day}T14:00`);
    await detail.getByLabel('不可用结束（上海）',{exact:true}).fill(`${day}T15:00`);
    await detail.getByLabel('不可用原因',{exact:true}).fill('旧页上的下午安排');
    await detail.getByRole('button',{name:'核对不可用时段',exact:true}).click();
    const staleBase=await creativeJson(f.owner.context,`${f.wp}/resources/${self.id}`);
    await creativeJson(f.owner.context,`${f.wp}/resources/${self.id}`,'PATCH',{version:staleBase.version,notes:'另一管理者更新的备注'});
    const staleDialog=memberPage.getByRole('alertdialog',{name:'登记不可用',exact:true});
    const staleReply=memberPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/resources/${self.id}/unavailability`));
    await staleDialog.getByRole('button',{name:'确认登记不可用',exact:true}).click();
    const staleResponse=await staleReply;
    expect(staleResponse.status()).toBe(409);
    expect((await staleResponse.json()).error.code).toBe('resource_version_conflict');
    await expect(staleDialog.getByRole('alert')).toContainText('资源版本已变化。');
    await expect(staleDialog.getByRole('button',{name:'确认登记不可用',exact:true})).toBeDisabled();
    await staleDialog.getByRole('button',{name:'取消',exact:true}).click();
    await expect(detail.getByLabel('不可用原因',{exact:true})).toHaveValue('旧页上的下午安排');
    await detail.getByRole('button',{name:'关闭对话框',exact:true}).click();
    await memberPage.getByRole('alertdialog',{name:'放弃不可用草稿',exact:true}).getByRole('button',{name:'确认放弃',exact:true}).click();
    await expect(detail).toHaveCount(0);
    const finalEntries=await creativeJson(f.owner.context,`${f.wp}/resources/${self.id}/unavailability?${range}`);
    expect(finalEntries.total).toBe(1);
    expect(finalEntries.items[0].cancelled).toBe(true);
    await memberPage.close();
    await ownerPage.close();
  }finally{await f.close();}
});
