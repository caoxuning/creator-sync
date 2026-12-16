import {allowProjectCenter,projectData} from '../_server/catalog';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:Request){
 if(!allowProjectCenter(request.headers))return new Response(null,{status:404});
 try{return Response.json(await projectData(),{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
 catch{return Response.json({error:'项目文档读取失败，请重试。'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
