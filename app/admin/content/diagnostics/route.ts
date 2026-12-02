import {authorizedReviewer} from "@/lib/timeline/auth";
import {readContentDiagnostics} from "@/lib/project-content-diagnostics-store";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(request:Request){
 const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex","Vary":"Authorization"};
 if(!authorizedReviewer(request.headers.get("authorization")))return Response.json({error:"Unauthorized"},{status:401,headers});
 const query=new URL(request.url).searchParams,area=query.get("area"),caseId=query.get("case");
 if(!area||!/^[a-z]+(?:-[a-z]+)*$/.test(area)||!caseId||!/^[-\w]{1,100}$/.test(caseId))return Response.json({error:"One jurisdiction and case are required"},{status:400,headers});
 return Response.json({records:await readContentDiagnostics(area,caseId)},{headers});
}
