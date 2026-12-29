import {spawn,type ChildProcess} from 'node:child_process';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {expect,type Browser,type BrowserContext} from '@playwright/test';
import {origin,headers} from './roles';

type PlatformServer={port:number;schema:string;email:string;user_id:string};

export async function platformFixture(browser:Browser,options?:{evidenceEmbeddingUrl?:string;evidenceEmbeddingFingerprint?:string;generationUrl?:string;generationFingerprint?:string;generationTimeoutSeconds?:number;generationTaskLimit?:number;generationEvidenceMode?:'hybrid'|'lexical_baseline'}){
  const python=process.platform==='win32'?resolve('.venv/Scripts/python.exe'):resolve('.venv/bin/python');
  const password=randomUUID()+'!Aa123',child:ChildProcess=spawn(python,['scripts/isolated-platform-api.py'],{cwd:process.cwd(),windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONPATH:'apps/api',PLATFORM_BROWSER_PASSWORD:password,PLATFORM_BROWSER_ORIGIN:origin,PLATFORM_BROWSER_EVIDENCE_URL:options?.evidenceEmbeddingUrl??'',PLATFORM_BROWSER_EVIDENCE_FINGERPRINT:options?.evidenceEmbeddingFingerprint??'',PLATFORM_BROWSER_GENERATION_URL:options?.generationUrl??'',PLATFORM_BROWSER_GENERATION_FINGERPRINT:options?.generationFingerprint??'',PLATFORM_BROWSER_GENERATION_TIMEOUT:String(options?.generationTimeoutSeconds??45),PLATFORM_BROWSER_GENERATION_LIMIT:String(options?.generationTaskLimit??20),PLATFORM_BROWSER_GENERATION_EVIDENCE_MODE:options?.generationEvidenceMode??'hybrid'}});
  let exited=false;const stopped=new Promise<number|null>(done=>child.once('exit',code=>{exited=true;done(code);}));
  let closing=false;
  async function stop(){if(closing)return stopped;closing=true;child.stdin?.write('stop\n');child.stdin?.end();const timer=setTimeout(()=>{if(!exited)child.kill();},25000);try{return await stopped;}finally{clearTimeout(timer);}}
  let ready:PlatformServer;
  try{
    ready=await new Promise<PlatformServer>((done,fail)=>{
      let text='';const timer=setTimeout(()=>fail(Error('Isolated platform API readiness timed out')),45000);
      child.once('error',()=>{clearTimeout(timer);fail(Error('Isolated platform API could not launch'));});
      child.once('exit',()=>{clearTimeout(timer);fail(Error('Isolated platform API exited before readiness'));});
      child.stdout?.on('data',chunk=>{text+=String(chunk);for(;;){const split=text.indexOf('\n');if(split<0)break;const line=text.slice(0,split).trim();text=text.slice(split+1);if(!line.startsWith('{'))continue;try{const value=JSON.parse(line);if(/^test_[a-f0-9]{32}$/.test(value.schema)&&value.port>=9301&&value.port<9400&&typeof value.email==='string'&&typeof value.user_id==='string'){clearTimeout(timer);done(value);}}catch{/* Only the helper's complete JSON readiness line is accepted. */}}});
      child.stderr?.resume();
    });
  }catch(error){await stop();throw error;}
  const apiBase=`http://127.0.0.1:${ready.port}`,contexts:BrowserContext[]=[];
  async function context(){
    const ctx=await browser.newContext({baseURL:origin,reducedMotion:'reduce'});contexts.push(ctx);
    await ctx.route('**/api/v1/**',async route=>{
      const url=new URL(route.request().url());
      // Route browser transport to the real isolated API, not fixture responses.
      const response=await route.fetch({url:apiBase+url.pathname+url.search});
      await route.fulfill({response});
    });
    return ctx;
  }
  async function json(ctx:BrowserContext,path:string,method='GET',data?:unknown){const response=await ctx.request.fetch(apiBase+'/api/v1'+path,{method,headers,data});expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();return response.json();}
  const admin=await context();
  try{
    await json(admin,'/auth/login','POST',{email:ready.email,password});
  }catch(error){for(const ctx of contexts)await ctx.close();await stop();throw error;}
  return {admin,adminId:ready.user_id,adminEmail:ready.email,password,apiBase,schema:ready.schema,context,json,
    async revokeAdmin(){await new Promise<void>((done,fail)=>{let output='';const timer=setTimeout(()=>{child.stdout?.off('data',read);fail(Error('Isolated grant revocation timed out'));},10000);const read=(chunk:Buffer)=>{output+=String(chunk);if(output.includes(`"revoked_test_admin": "${ready.user_id}"`)){clearTimeout(timer);child.stdout?.off('data',read);done();}};child.stdout?.on('data',read);child.stdin?.write('revoke-test-admin\n');});},
    async expireInvitation(id:string){await new Promise<void>((done,fail)=>{let output='';const timer=setTimeout(()=>{child.stdout?.off('data',read);fail(Error('Isolated invitation expiry timed out'));},10000);const read=(chunk:Buffer)=>{output+=String(chunk);if(output.includes(`"expired_invitation": "${id}"`)){clearTimeout(timer);child.stdout?.off('data',read);done();}};child.stdout?.on('data',read);child.stdin?.write(`expire-invitation ${id}\n`);});},
    async buildEvidenceIndex(workspaceId:string,projectId:string,taskId:string){return await new Promise<Record<string,unknown>>((done,fail)=>{let output='';const timer=setTimeout(()=>{child.stdout?.off('data',read);fail(Error('Isolated evidence indexing timed out'));},120000);const read=(chunk:Buffer)=>{output+=String(chunk);for(;;){const split=output.indexOf('\n');if(split<0)break;const line=output.slice(0,split);output=output.slice(split+1);if(!line.startsWith('{'))continue;try{const value=JSON.parse(line);if(value.built_evidence_index){clearTimeout(timer);child.stdout?.off('data',read);done(value.built_evidence_index);return;}if(value.error){clearTimeout(timer);child.stdout?.off('data',read);fail(Error('Isolated evidence indexing failed'));return;}}catch{/* Ignore non-ready lines. */}}};child.stdout?.on('data',read);child.stdin?.write(`build-evidence-index ${workspaceId} ${projectId} ${taskId}\n`);});},
    async account(name:string){const ctx=await context(),email=`platform-user-${randomUUID()}@example.com`,user=await json(ctx,'/auth/register','POST',{email,password,name});return {context:ctx,email,user};},
    async close(){for(const ctx of contexts){await ctx.unrouteAll({behavior:'ignoreErrors'});await ctx.close();}expect(await stop()).toBe(0);},
  };
}
