import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {mkdir,readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('real operations queries reconcile registrations, expose safe queue facts and clear revoked access',async({browser})=>{
  test.setTimeout(120000);
  const f=await platformFixture(browser);
  try{
    const creator=await f.account('用量验收创作者'),ws=await f.json(creator.context,'/workspaces','POST',{name:'隔离用量验收',kind:'creator'});
    const base=`/workspaces/${ws.id}/marketplace`;
    const listing=await f.json(creator.context,base+'/listings','POST',{kind:'service',payload:{title:'仅计数构造条目',description:'不应进入运维响应的私有说明',content_type:'image',quantity:1,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]}});
    const upload=await creator.context.request.post(f.apiBase+'/api/v1'+base+'/uploads',{headers,multipart:{file:{name:'private-usage.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
    expect(upload.status()).toBe(201);
    const seeded=JSON.parse(execFileSync(resolve(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python'),['-c',`
import json,os,re,sys
from app.db import Database
from app.models import MediaCleanup,MarketplaceMedia
from sqlalchemy import select,func
schema=sys.argv[1]
assert re.fullmatch(r'test_[0-9a-f]{32}',schema)
db=Database(os.environ['DATABASE_URL'],schema=schema)
with db.sessions() as s:
    s.add_all([MediaCleanup(storage_key='queue-%s.jpg'%i,attempts=0,last_error='') for i in range(24)])
    s.add(MediaCleanup(storage_key='SECRET-storage-path.jpg',attempts=3,last_error='storage_unavailable'))
    s.add(MediaCleanup(storage_key='SECRET-other-path.jpg',attempts=2,last_error='SECRET SQL /private/path'))
    s.commit()
    print(json.dumps({'file_bytes':s.scalar(select(func.sum(MarketplaceMedia.size)))}))
db.engine.dispose()
`,f.schema],{env:{...process.env,PYTHONPATH:'apps/api'},windowsHide:true,stdio:'pipe',encoding:'utf8'}));
    const usage=await f.json(f.admin,'/platform/operations/usage');
    expect(usage.users).toEqual({total:2,suspended:0});expect(usage.workspaces).toEqual({total:1,client:0,creator:1});
    expect(usage.listings).toEqual({total:1,draft:1,published:0,work:0,service:1,demand:0});
    expect(usage.files.records).toBe(1);expect(usage.files.bytes).toBe(seeded.file_bytes);expect(usage.files.sources.find((s:{source:string})=>s.source==='marketplace').bytes).toBe(seeded.file_bytes);
    expect(usage.ai).toEqual({embedding:{runs:0,succeeded:0,failed:0,total_latency_ms:0},generation:{requests:0,succeeded:0,failed:0,pending:0,total_latency_ms:0,prompt_tokens:0,completion_tokens:0}});
    expect(JSON.stringify(usage)).not.toMatch(/private-usage|私有说明|storage_key|amount_minor|filename/);
    const before=await f.json(f.admin,'/platform/operations/cleanup');
    expect(before.total).toBe(26);expect(before.pending).toBe(24);expect(before.failed).toBe(2);
    expect(JSON.stringify(before)).not.toMatch(/SECRET|storage_key/);
    expect((await creator.context.request.get(f.apiBase+'/api/v1/platform/operations/usage')).status()).toBe(403);
    const page=await f.admin.newPage();
    for(const route of ['/platform/users','/platform/content','/platform/complaints']){
      await page.goto(route);await expect(page.getByRole('navigation',{name:'平台导航'}).getByRole('link',{name:'运行与用量'})).toBeVisible();
      for(const width of [1024,390]){
        await page.setViewportSize({width,height:900});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      }
    }
    await page.getByRole('navigation',{name:'平台导航'}).getByRole('link',{name:'运行与用量'}).click();
    await expect(page.getByRole('heading',{name:'运行与用量',exact:true})).toBeVisible();
    await expect(page.getByRole('table',{name:'清理记录'}).getByText('storage_unavailable',{exact:true})).toBeVisible();
    await expect(page.getByRole('table',{name:'清理记录'}).getByText('unclassified',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'下一页',exact:true}).click();await expect(page.getByRole('navigation',{name:'清理分页'})).toContainText('第 2 页');
    await page.getByLabel('清理状态',{exact:true}).selectOption('failed');await expect(page.getByRole('navigation',{name:'清理分页'})).toContainText('共 2 条');
    await mkdir('.runtime/roles',{recursive:true});
    for(const width of [1440,1024,390]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/roles/operations-cleanup-${width}.png`,fullPage:true});
    }
    await page.getByRole('tab',{name:'平台用量',exact:true}).click();
    await expect(page.getByRole('region',{name:'AI 运行观测'})).toContainText('资料向量索引');await expect(page.getByRole('region',{name:'AI 运行观测'})).toContainText('局部内容生成');
    await expect(page.getByRole('region',{name:'文件登记用量'})).toContainText(seeded.file_bytes.toLocaleString());
    for(const width of [1440,1024,390]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/roles/operations-usage-${width}.png`,fullPage:true});
    }
    const securityTarget=await f.account('安全日志验收目标');
    const secretReason='SECRET-仅办理原因不应进入安全日志';
    await f.json(f.admin,'/platform/users/'+securityTarget.user.id+'/status','POST',{request_id:crypto.randomUUID(),version:0,suspended:true,reason:secretReason});
    await f.json(f.admin,'/platform/users/'+securityTarget.user.id+'/status','POST',{request_id:crypto.randomUUID(),version:1,suspended:false,reason:'安全日志恢复验收'});
    await page.getByRole('tab',{name:'安全日志',exact:true}).click();
    await expect(page.getByRole('table',{name:'安全日志'})).toContainText('账户状态变更');
    await expect(page.getByRole('table',{name:'安全日志'})).toContainText('已暂停');
    await expect(page.getByRole('table',{name:'安全日志'})).toContainText('已恢复');
    await expect(page.locator('.po')).not.toContainText(secretReason);
    await page.getByLabel('日志操作类型',{exact:true}).selectOption('platform.account.status');
    await expect(page.getByRole('navigation',{name:'日志分页'})).toContainText('共 2 条');
    for(const width of [1440,1024,390]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/roles/operations-security-${width}.png`,fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole('tab',{name:'平台用量',exact:true}).click();
    await expect(page.getByRole('region',{name:'文件登记用量'})).toBeVisible();
    await page.route('**/api/v1/platform/operations/usage',route=>route.fulfill({status:503,json:{error:{message:'SECRET-path'}}}));
    await page.getByRole('button',{name:'刷新查询',exact:true}).click();await expect(page.locator('.po').getByRole('alert')).toBeVisible();await expect(page.getByRole('region',{name:'文件登记用量'})).toHaveCount(0);await expect(page.locator('.po')).not.toContainText('SECRET');
    await page.unroute('**/api/v1/platform/operations/usage');await page.getByRole('button',{name:'重试',exact:true}).click();await expect(page.getByRole('region',{name:'文件登记用量'})).toBeVisible();
    expect(await f.json(f.admin,'/platform/operations/cleanup')).toEqual(before);
    expect((await f.json(creator.context,base+'/listings/'+listing.id)).version).toBe(listing.version);
    await f.revokeAdmin();await page.getByRole('button',{name:'刷新查询',exact:true}).click();await expect(page.locator('.po').getByRole('alert')).toContainText('无平台访问权限');await expect(page.getByRole('region',{name:'文件登记用量'})).toHaveCount(0);
  }finally{await f.close();}
});
