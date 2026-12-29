import {request} from 'node:https'
import {lookup} from 'node:dns'
import {isIP,BlockList} from 'node:net'

// Reads one public page. The address is checked at the moment of connecting, so
// a name that points into this Mac or the home network never gets a request.
const plain=text=>Object.assign(Error(text),{plain:true})
const inside=new BlockList()
for(const [net,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.168.0.0',16],['198.18.0.0',15],['224.0.0.0',3]])inside.addSubnet(net,bits,'ipv4')
export const publicAddress=ip=>{
  if(isIP(ip)===4)return !inside.check(ip,'ipv4')
  // Only global unicast, minus the ranges that carry an IPv4 address inside.
  return isIP(ip)===6&&/^[23]/i.test(ip)&&!/^(?:2002:|2001:0{0,4}:|2001:db8:)/i.test(ip)
}
export function address(value){
  let url
  try{url=new URL(/^[a-z][a-z0-9+.-]*:/i.test(value)?value:'https://'+value)}catch{throw plain('endereço inválido')}
  if(url.protocol==='http:')url.protocol='https:'
  if(url.protocol!=='https:'||url.username||url.password||url.port||isIP(url.hostname.replace(/^\[|\]$/g,''))||!url.hostname.includes('.')||/\.(?:local|localhost|internal|home|lan|arpa|test)\.?$/i.test(url.hostname))throw plain('esse endereço não é permitido')
  url.hash=''
  return url
}
const guarded=(host,options,done)=>lookup(host,{...options,all:true},(error,list)=>{
  if(error)return done(error)
  if(!list.length||list.some(a=>!publicAddress(a.address)))return done(plain('esse endereço aponta para uma rede interna'))
  options.all?done(null,list):done(null,list[0].address,list[0].family)
})
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}
export function readable(html,base){
  const title=html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||''
  const decode=s=>s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi,(m,k)=>k[0]==='#'?String.fromCodePoint(Math.min(0x10ffff,parseInt(k.slice(/x/i.test(k[1])?2:1),/x/i.test(k[1])?16:10)||32)):entities[k.toLowerCase()]??m)
  const links=[]
  const body=html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,(_,href,inner)=>{
      const name=decode(inner.replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
      try{const u=new URL(decode(href),base);if(u.protocol==='https:'&&name&&links.length<60)links.push(name.slice(0,80)+' '+u.href)}catch{}
      return ' '+name+' '
    })
    .replace(/<\/(?:p|div|li|tr|h\d|section|article)>|<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,' ')
  return {title:decode(title).replace(/\s+/g,' ').trim().slice(0,200),text:decode(body).replace(/[^\S\n]+/g,' ').replace(/\s*\n\s*/g,'\n').trim(),links}
}
function get(url,signal){
  return new Promise((yes,no)=>{
    const req=request(url,{signal,lookup:guarded,headers:{'User-Agent':'Mozilla/5.0 (Macintosh) PersonalAssistant','Accept':'text/html,text/plain,application/json;q=0.8','Accept-Encoding':'identity'}},res=>{
      let size=0
      const parts=[]
      res.on('data',d=>{size+=d.length;if(size>3000000){res.destroy();no(plain('a página é grande demais'))}else parts.push(d)})
      res.on('end',()=>yes({code:res.statusCode,headers:res.headers,body:Buffer.concat(parts).toString('utf8')}))
      res.on('error',no)
    })
    req.on('error',no);req.end()
  })
}
export async function readPage(value,signal,fetcher=get){
  let url=address(value)
  for(let hop=0;hop<5;hop++){
    const res=await fetcher(url,signal)
    if([301,302,303,307,308].includes(res.code)&&res.headers.location){url=address(new URL(res.headers.location,url).href);continue}
    if(res.code!==200)throw plain('o site respondeu com o código '+res.code)
    const type=res.headers['content-type']||''
    if(!/text\/|json|xml/i.test(type))throw plain('não é uma página de texto')
    const page=/html/i.test(type)?readable(res.body,url):{title:'',text:res.body,links:[]}
    return {url:url.href,...page,text:page.text.slice(0,14000),cut:page.text.length>14000}
  }
  throw plain('redirecionamentos demais')
}
