import {allowProjectCenter,projectRoot,readDocument} from '../_server/catalog';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:Request){
 if(!allowProjectCenter(request.headers))return new Response(null,{status:404});
 try{
  const doc=await readDocument(projectRoot(),new URL(request.url).searchParams.get('id')??'');
  if(!doc)return new Response(null,{status:404});
  return Response.json(doc,{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return Response.json({error:'文档暂不可读取，请重试。'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
