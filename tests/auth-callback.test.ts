import { it, expect, vi, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { linkHelp } from "../app/linkHelp";
import { languages } from "../app/languages";
const jar = vi.hoisted(()=>new Map<string,string>());
vi.mock("next/headers",()=>({cookies:async()=>({
 has:(name:string)=>jar.has(name),
 delete:(name:string)=>jar.delete(name),
 getAll:()=>Array.from(jar,([name,value])=>({name,value})),
 set:(name:string,value:string)=>value?jar.set(name,value):jar.delete(name)
})}));
const origin="https://briefready.example";
async function setup(){
 vi.stubEnv("APP_ORIGIN",origin);
 vi.stubEnv("SUPABASE_URL","https://fixture.supabase.co");
 vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","fixture");
 return import("../app/api/account/route");
}
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();jar.clear();vi.restoreAllMocks()});
const login=()=>new Request(origin+"/api/account",{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify({action:"login",email:"test@example.org"})});
const callback=(query:string)=>new Request(origin+"/api/account?"+query);
it("keeps the original Supabase challenge after a rejected resend",async()=>{
 const {POST,GET}=await setup();
 let challenge="",matches=false;
 vi.stubGlobal("fetch",async (input:string,init:RequestInit)=>{
 const body=JSON.parse(String(init.body));
 if(String(input).includes("/otp")){
 if(challenge)return Response.json({message:"rate limited"},{status:429});
 challenge=body.code_challenge;
 return Response.json({});
 }
 if(!String(input).includes("/token"))throw Error("unexpected request");
 matches=createHash("sha256").update(body.code_verifier).digest("base64url")===challenge;
 return Response.json({user:{id:"fixture"},access_token:"fixture",refresh_token:"fixture",expires_in:3600,token_type:"bearer"});
 });
 expect((await POST(login())).status).toBe(200);
 expect(challenge).toBeTruthy();
 expect(jar.has("br-email-pending")).toBe(true);
 const blocked=await POST(login());
 expect(blocked.status).toBe(429);
 expect(blocked.headers.get("Retry-After")).toBe("60");
 jar.delete("br-email-pending"); // simulate cookie expiry and upstream 429
 const before=new Map(jar);
 expect((await POST(login())).status).toBe(429);
 expect(jar).toEqual(before);
 const res=await GET(callback("code=fixture"));
 expect(matches).toBe(true);
 expect(res.headers.get("location")).toBe(origin+"/?account=open");
});
it("classifies stale and wrong-browser links without leaking the callback",async()=>{
 const {GET}=await setup();
 const log=vi.spyOn(console,"warn").mockImplementation(()=>{});
 for(const [query,reason] of [["code=private","browser"],["error_code=otp_expired","expired"],["","retry"]]){
 const res=await GET(callback(query));
 expect(res.headers.get("location")).toBe(origin+"/?account="+reason);
 expect(res.headers.get("cache-control")).toContain("no-store");
 expect(res.headers.get("referrer-policy")).toBe("no-referrer");
 }
 expect(JSON.stringify(log.mock.calls)).not.toContain("private");
 for(const lang of languages)expect(linkHelp(lang,"browser")).not.toEqual(linkHelp(lang,"expired"));
});
it("reproduces verifier replacement with the previous immediate cookie adapter",async()=>{
 await setup();
 const {client}=await import("../app/api/session");
 let n=0;
 vi.stubGlobal("fetch",async()=>++n===1?Response.json({}):Response.json({message:"rate limited"},{status:429}));
 const request=async()=> (await client()).auth.signInWithOtp({email:"test@example.org"});
 expect((await request()).error).toBeNull();
 const name="sb-fixture-auth-token-code-verifier";
 const before=jar.get(name);
 expect(before).toBeTruthy();
 expect((await request()).error?.status).toBe(429);
 expect(jar.get(name)).not.toBe(before);
});
