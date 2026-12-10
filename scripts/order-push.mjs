/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/order-push.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
const topic="com.ziidiassist.portfolio";
export const configured=env=>Boolean(env.APNS_KEY_P8 && env.APNS_TEAM_ID && env.APNS_KEY_ID && ["sandbox","production"].includes(env.APNS_ENV));
const encoded=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
let cache;
async function bearer(env) {
  const now=Math.floor(Date.now()/1000);
  if(cache && cache.key===env.APNS_KEY_ID && now-cache.at<2400) return cache.jwt;
  const key=await crypto.subtle.importKey("pkcs8",Buffer.from(env.APNS_KEY_P8.replace(/-----[^-]+-----|\s/g,""),"base64"),
    {name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const head=encoded({alg:"ES256",kid:env.APNS_KEY_ID})+"."+encoded({iss:env.APNS_TEAM_ID,iat:now});
  const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,new TextEncoder().encode(head));
  const jwt=head+"."+Buffer.from(signature).toString("base64url");
  cache={key:env.APNS_KEY_ID,at:now,jwt}; return jwt;
}
export async function sendPush(env,item) {
  const activity=Boolean(item.order_id), host=env.APNS_ENV==="sandbox"?"api.sandbox.push.apple.com":"api.push.apple.com";
  const collapse=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(item.event_key))).toString("hex");
  const response=await fetch("https://"+host+"/3/device/"+item.token,{method:"POST",headers:{
    authorization:"bearer "+await bearer(env),"apns-topic":topic+(activity?".push-type.liveactivity":""),
    "apns-push-type":activity?"liveactivity":"alert","apns-priority":"10","apns-collapse-id":collapse,
    "apns-expiration":String(Math.floor(item.expires/1000))},body:item.payload});
  if(response.ok) return "sent";
  const reason=(await response.json().catch(()=>({}))).reason;
  if(response.status===410 || reason==="Unregistered") return "invalid";
  console.warn("Apple delivery deferred",response.status,reason);
  return "retry";
}
